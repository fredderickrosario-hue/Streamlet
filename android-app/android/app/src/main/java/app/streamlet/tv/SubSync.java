package app.streamlet.tv;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Subtitle auto-sync, the idea behind ffsubsync: while the video plays, how loud the dialogue is every 10 ms (the centre channel of
 * 5.1 sound, or the middle of stereo, filtered to the voice range); then the shift, and for subtitles timed at another frame rate
 * the speed, that best lines the subtitle lines up with the moments people talk. Only for sound the app decodes itself
 * (Dolby passed straight to a receiver never reaches the app). Pure Java: no Android, so it can be tested on a computer.
 */
final class SubSync {
    static final int SLOT_US = 10_000;                                   // 10 ms
    private static final int MAX_SLOTS = 3 * 3600 * 100;                 // 3 hours of sound
    private static final long RENDER_OFFSET_US = 1_000_000_000_000L;     // ExoPlayer's renderer time = media time + this

    private final Object lock = new Object();
    private float[] e = new float[0];
    private byte[] have = new byte[0];
    private int filled = 0;

    /* the sound coming in (the player's audio thread) */
    private boolean ok = false, pcm16 = false;
    private int rate, ch, useCh, frameBytes;
    private double hpA, lpA, hp, lp, xp;
    private int cur = -1, cnt = 0;
    private double acc = 0;
    String what = "";                                                     // for the log: what it listens to
    volatile boolean passthrough = false;
    volatile long lastMediaUs = -1;

    void format(boolean pcm, boolean is16, boolean isFloat, int sampleRate, int channels) {
        close(); cur = -1;
        passthrough = !pcm;
        ok = pcm && (is16 || isFloat) && sampleRate > 0 && channels > 0;
        if (!ok) { what = pcm ? "unsupported sound format" : "sound passed through undecoded"; return; }
        pcm16 = is16; rate = sampleRate; ch = channels; frameBytes = (is16 ? 2 : 4) * channels;
        useCh = channels >= 3 ? 2 : -1;                                   // 5.1 / 7.1: the centre channel is the dialogue
        double dt = 1.0 / sampleRate, rcHp = 1 / (2 * Math.PI * 200), rcLp = 1 / (2 * Math.PI * 3400);
        hpA = rcHp / (rcHp + dt); lpA = dt / (rcLp + dt);                  // voice range, about 200 Hz to 3.4 kHz
        hp = lp = xp = 0;
        what = (channels >= 3 ? "centre channel of " + channels : channels == 2 ? "stereo" : "mono") + ", " + sampleRate / 1000 + " kHz";
    }
    boolean usable() { return ok; }

    void flush() { close(); cur = -1; hp = lp = xp = 0; }

    /** a buffer of decoded sound about to be played; read without moving it */
    void feed(ByteBuffer b, long ptsUs) {
        if (!ok) return;
        long t0 = ptsUs >= RENDER_OFFSET_US / 2 ? ptsUs - RENDER_OFFSET_US : ptsUs;
        if (t0 < 0) return;
        int pos = b.position(), frames = (b.limit() - pos) / frameBytes, bps = pcm16 ? 2 : 4;
        for (int i = 0; i < frames; i++) {
            long tUs = t0 + (long) i * 1_000_000L / rate;
            int slot = (int) (tUs / SLOT_US);
            if (slot != cur) { close(); cur = slot; acc = 0; cnt = 0; }
            int base = pos + i * frameBytes;
            double x;
            if (useCh >= 0) x = sample(b, base + useCh * bps);
            else if (ch >= 2) x = (sample(b, base) + sample(b, base + bps)) * .5;
            else x = sample(b, base);
            hp = hpA * (hp + x - xp); xp = x;
            lp += lpA * (hp - lp);
            acc += lp * lp; cnt++;
        }
        lastMediaUs = t0 + (long) frames * 1_000_000L / rate;
    }
    private double sample(ByteBuffer b, int at) { return pcm16 ? b.getShort(at) / 32768.0 : b.getFloat(at); }
    private void close() {
        if (cur < 0 || cur >= MAX_SLOTS || cnt < rate / 400) return;      // at least a quarter of the slot heard
        float v = (float) Math.log10(acc / cnt + 1e-10);
        synchronized (lock) {
            if (cur >= e.length) { int n = Math.min(MAX_SLOTS, Math.max(cur + 1, e.length * 2 + 6000)); float[] e2 = new float[n]; byte[] h2 = new byte[n]; System.arraycopy(e, 0, e2, 0, e.length); System.arraycopy(have, 0, h2, 0, have.length); e = e2; have = h2; }
            if (have[cur] == 0) filled++;
            e[cur] = v; have[cur] = 1;
        }
        cnt = 0;
    }
    /** where the sound it has heard starts (video ms), -1 if none */
    long heardFromMs() { synchronized (lock) { for (int i = 0; i < have.length; i++) if (have[i] != 0) return i * 10L; } return -1; }
    /** how much sound it has heard, in seconds */
    int seconds() { synchronized (lock) { return filled / 100; } }

    /* ---- the subtitle side ---- */
    private static final Pattern TS = Pattern.compile("(?:(\\d{1,2}):)?(\\d{2}):(\\d{2})[.,](\\d{3})");
    /** the lines' start and end times (ms), from SRT or WebVTT */
    static List<long[]> cues(String text) {
        List<long[]> out = new ArrayList<>();
        if (text == null) return out;
        for (String line : text.split("\r?\n")) {
            int k = line.indexOf("-->");
            if (k < 0) continue;
            Matcher a = TS.matcher(line.substring(0, k)), b = TS.matcher(line.substring(k + 3));
            if (!a.find() || !b.find()) continue;
            long s = ms(a), en = ms(b);
            if (en > s && en - s < 20000) out.add(new long[]{s, en});
        }
        return out;
    }
    private static long ms(Matcher m) { return ((m.group(1) == null ? 0 : Long.parseLong(m.group(1))) * 3600 + Long.parseLong(m.group(2)) * 60 + Long.parseLong(m.group(3))) * 1000 + Long.parseLong(m.group(4)); }

    /** the lines with their words (for "is anyone still talking in the credits?") */
    static final class Line { final long a, b; final String text; Line(long a, long b, String t) { this.a = a; this.b = b; this.text = t; } }
    static List<Line> lines(String text) {
        List<Line> out = new ArrayList<>();
        if (text == null) return out;
        for (String block : text.split("\r?\n[ \t]*\r?\n")) {
            String[] ls = block.split("\r?\n");
            for (int i = 0; i < ls.length; i++) {
                int k = ls[i].indexOf("-->");
                if (k < 0) continue;
                Matcher a = TS.matcher(ls[i].substring(0, k)), b = TS.matcher(ls[i].substring(k + 3));
                if (!a.find() || !b.find()) break;
                StringBuilder t = new StringBuilder();
                for (int j = i + 1; j < ls.length; j++) t.append(t.length() > 0 ? " " : "").append(ls[j].trim());
                out.add(new Line(ms(a), ms(b), t.toString().replaceAll("<[^>]*>|\\{[^}]*\\}", "").trim()));
                break;
            }
        }
        return out;
    }
    private static final Pattern JUNK = Pattern.compile("subtit|caption|synced|sync by|sync &|correct(ed|ions) by|resync|opensubtitles|addic7ed|podnapisi|subscene|\\byts\\b|www\\.|https?:|\\.(com|org|net|tv)\\b|ripped by|encoded by|transcript|advertis|become (a )?vip|support us|provided by|downloaded from|translat(ed|ion) by|sous-titr|subt\u00edtul|subtitul");
    /** someone talking (not a subtitle credit, an ad, a song or a sound like [laughs]) */
    static boolean talk(String t) {
        if (t == null || t.isEmpty()) return false;
        if (JUNK.matcher(t.toLowerCase(java.util.Locale.ROOT)).find()) return false;
        if (t.indexOf('\u266A') >= 0 || t.indexOf('\u266B') >= 0 || t.startsWith("#")) return false;   // songs: the theme over the credits
        String w = t.replaceAll("[\\[(][^\\])]*[\\])]", "").replaceAll("[^\\p{L}\\p{N}]", "");   // what's left once [laughs] / (music) are out
        return w.length() >= 2;
    }
    /** where the last line someone says ends (subtitle ms), -1 if none */
    static long lastTalk(List<Line> ls) { long e = -1; for (Line l : ls) if (talk(l.text)) e = Math.max(e, l.b); return e; }

    static final class Result {
        long offsetMs; double ratio = 1; double conf; double margin; int lines; boolean sure;
        @Override public String toString() { return String.format(java.util.Locale.US, "%+.2f s%s, confidence %.1f, margin %.2f, %d lines heard", offsetMs / 1000.0, ratio == 1 ? "" : String.format(java.util.Locale.US, ", speed %.4f", ratio), conf, margin, lines); }
    }
    static final double[] RATIOS = {1.0, 25.0 / 23.976, 23.976 / 25.0};

    /** dialogue against pauses, as running sums: each slot's loudness against the 3 s around it (scenes differ in level), in
     *  standard units; slots outside [from, to) count as nothing. null if too little has been heard */
    private double[] zPrefix(float[] E, byte[] H, int n, int from, int to) {
        double[] ps = new double[n + 1]; int[] pc = new int[n + 1];
        for (int i = 0; i < n; i++) { ps[i + 1] = ps[i] + (H[i] != 0 ? E[i] : 0); pc[i + 1] = pc[i] + (H[i] != 0 ? 1 : 0); }
        double[] z = new double[n]; double sum = 0, sq = 0; int k = 0;
        for (int i = 0; i < n; i++) {
            if (H[i] == 0) continue;
            int a = Math.max(0, i - 300), b = Math.min(n, i + 301), c = pc[b] - pc[a];
            double v = E[i] - (ps[b] - ps[a]) / Math.max(1, c);
            z[i] = v; sum += v; sq += v * v; k++;
        }
        if (k < 1500) return null;
        double mean = sum / k, sd = Math.sqrt(Math.max(1e-9, sq / k - mean * mean));
        double[] P = new double[n + 1];
        for (int i = 0; i < n; i++) { double v = H[i] != 0 && i >= from && i < to ? Math.max(-3, Math.min(3, (z[i] - mean) / sd)) : 0; P[i + 1] = P[i] + v; }
        return P;
    }

    /** the best shift (and speed) for these lines over everything heard; sure = the match stands well clear of every other shift */
    Result align(List<long[]> cues, long maxOffMs) {
        float[] E; byte[] H; int n;
        synchronized (lock) { n = e.length; E = e.clone(); H = have.clone(); }
        Result r = new Result();
        if (n == 0 || cues.size() < 10) return r;
        double[] P = zPrefix(E, H, n, 0, n);
        if (P == null) return r;
        int M = (int) (maxOffMs / 10);
        search(r, cues, RATIOS, -M, M, -M, M, Integer.MIN_VALUE, P, H, n, 0, n);
        r.sure = r.lines >= 20 && r.conf >= 5.5 && r.margin <= 0.8;
        return r;
    }

    /** the best shift for the lines of the last few minutes only (from..to, video ms), close to the current one: subtitles that
     *  slowly slide (a slightly different speed) or jump at the ad breaks (a different cut) are caught as the video goes */
    Result alignWindow(List<long[]> cues, double ratio, long aroundMs, long rangeMs, long fromMs, long toMs) {
        float[] E; byte[] H; int n;
        synchronized (lock) { n = e.length; E = e.clone(); H = have.clone(); }
        Result r = new Result();
        int from = (int) Math.max(0, fromMs / 10), to = (int) Math.min(n, toMs / 10);
        if (n == 0 || to - from < 2000) return r;
        int heard = 0; for (int i = from; i < to; i++) if (H[i] != 0) heard++;
        if (heard < Math.max(2000, (to - from) * 3 / 4)) return r;           // most of the window heard (not skipped past)
        double[] P = zPrefix(E, H, n, from, to);
        if (P == null) return r;
        List<long[]> near = new ArrayList<>();                               // only the lines that can land in the window (TV processors are slow)
        for (long[] q : cues) { double t = q[0] * ratio + aroundMs; if (t > fromMs - 75000 && t < toMs + 75000) near.add(q); }
        cues = near;
        int c = (int) (aroundMs / 10), R = (int) (rangeMs / 10), W = 6000;     // judged against every shift within a minute, picked close by
        search(r, cues, new double[]{ratio}, c - W, c + W, c - R, c + R, c, P, H, n, from, to);   // a jump inside the window shows as two peaks: the old place doesn't count against the new
        r.sure = r.lines >= 12 && r.conf >= 4.0 && r.margin <= 0.8;          // looser than the first look: a move also needs the next look to agree
        return r;
    }

    private void search(Result r, List<long[]> cues, double[] ratios, int oFrom, int oTo, int pFrom, int pTo, int skip, double[] P, byte[] H, int n, int from, int to) {
        double bestAll = -1e18; int bestOff = 0; double bestRatio = 1; double[] bestS = null;
        for (double ratio : ratios) {
            int m = cues.size(); int[] A = new int[m], B = new int[m];
            for (int i = 0; i < m; i++) { A[i] = (int) Math.round(cues.get(i)[0] * ratio / 10.0); B[i] = (int) Math.round(cues.get(i)[1] * ratio / 10.0); }
            double[] S = new double[oTo - oFrom + 1];
            for (int o = oFrom; o <= oTo; o++) {
                double s = 0;
                for (int i = 0; i < m; i++) {
                    int a = A[i] + o, b = B[i] + o;
                    if (b <= from || a >= to) continue;
                    s += P[Math.min(n, Math.max(0, b))] - P[Math.min(n, Math.max(0, a))];
                }
                S[o - oFrom] = s;
            }
            int bo = Math.max(0, pFrom - oFrom); for (int i = bo + 1; i <= Math.min(S.length - 1, pTo - oFrom); i++) if (S[i] > S[bo]) bo = i;
            double pen = ratio == ratios[0] ? 0 : Math.abs(S[bo]) * 0.12;     // another speed has to win clearly
            if (S[bo] - pen > bestAll) { bestAll = S[bo] - pen; bestOff = bo + oFrom; bestRatio = ratio; bestS = S; }
        }
        int at = bestOff - oFrom;
        double mu = 0, var = 0; for (double s : bestS) mu += s; mu /= bestS.length; for (double s : bestS) var += (s - mu) * (s - mu);
        double sdS = Math.sqrt(var / bestS.length), top = bestS[at], second = -1e18;
        for (int i = 0; i < bestS.length; i++) if (Math.abs(i - at) > 150 && (skip == Integer.MIN_VALUE || Math.abs(i + oFrom - skip) > 30) && bestS[i] > second) second = bestS[i];
        int lines = 0;
        for (long[] c : cues) { int a = (int) Math.round(c[0] * bestRatio / 10.0) + bestOff; if (a >= from && a < to && a < n && a >= 0 && H[a] != 0) lines++; }
        r.offsetMs = bestOff * 10L; r.ratio = bestRatio; r.lines = lines;
        r.conf = sdS > 0 ? (top - mu) / sdS : 0;
        r.margin = second > -1e17 && top - mu > 0 ? (second - mu) / (top - mu) : 0;
    }

    /** follows the subtitles through the video: where they really were at each look (subtitle time against video time). If they
     *  slide along a straight line, it's a speed difference: speed and shift are worked out from the line, so they stay right after.
     *  If they jump, it's a different cut: just moved, and the line starts over from there */
    /** does this subtitle fit the whole stretch heard so far with one shift? (A subtitle made for another cut of the episode
     *  needs different shifts in different parts: that's the one to replace.) Checked in 2.5-minute parts, each one on its own */
    static final class Fit {
        Result g = new Result(); int parts = 0; long spread = 0; boolean fits = false, jumps = false;
        @Override public String toString() { return (fits ? "fits" : jumps ? "jumps" : "unclear") + " (" + g + "; " + parts + " parts agree within " + spread + " ms)"; }
    }
    Fit fit(List<long[]> cues, long upToMs) {
        Fit f = new Fit();
        f.g = align(cues, 60000);
        if (!f.g.sure) return f;
        int first = -1, last = -1;
        synchronized (lock) { for (int i = 0; i < have.length; i++) if (have[i] != 0) { if (first < 0) first = i; last = i; } }
        if (first < 0) return f;
        long end = Math.min(last * 10L, upToMs);
        for (long a = first * 10L; a + 100000 <= end; a += 150000) {
            Result w = alignWindow(cues, f.g.ratio, f.g.offsetMs, 10000, a, Math.min(end, a + 150000));
            if (!w.sure) continue;
            f.parts++; f.spread = Math.max(f.spread, Math.abs(w.offsetMs - f.g.offsetMs));
        }
        f.jumps = f.parts >= 2 && f.spread > 350;
        f.fits = f.parts >= 2 && f.spread <= 250;
        return f;
    }

    static final class Tracker {
        final List<double[]> pts = new ArrayList<>();                      // {subtitle ms, video ms}
        int fixes = 0;
        String why = "";
        private long pendDelay = Long.MIN_VALUE;                            // a move seen once: done when the next look agrees
        void lock(long centerVideoMs, double ratio, long delay) { pts.clear(); pendDelay = Long.MIN_VALUE; pts.add(new double[]{(centerVideoMs - delay) / ratio, centerVideoMs}); }
        /** a sure look around centerVideoMs found the subtitles need foundDelay (at the current speed): {speed, shift} to use now, or null.
         *  A move is made once two looks in a row agree on it, so one odd look never moves anything */
        double[] look(long centerVideoMs, long foundDelay, double ratio, long curDelay) {
            double[] pt = {(centerVideoMs - foundDelay) / ratio, centerVideoMs};
            if (Math.abs(foundDelay - curDelay) < 300) { pendDelay = Long.MIN_VALUE; pts.add(pt); trim(); why = ""; return null; }
            if (pendDelay == Long.MIN_VALUE || Math.abs(foundDelay - pendDelay) > 250) { pendDelay = foundDelay; why = "seen once"; return null; }
            pendDelay = Long.MIN_VALUE;
            pts.add(pt); trim();
            if (fixes >= 16) { why = ""; return null; }
            fixes++;
            if (pts.size() >= 4) {
                int k = pts.size(); double ms = 0, mv = 0;
                for (double[] p : pts) { ms += p[0]; mv += p[1]; }
                ms /= k; mv /= k;
                double cov = 0, var = 0;
                for (double[] p : pts) { cov += (p[0] - ms) * (p[1] - mv); var += (p[0] - ms) * (p[0] - ms); }
                double a = var > 0 ? cov / var : ratio, b = mv - a * ms, worst = 0;
                for (double[] p : pts) worst = Math.max(worst, Math.abs(a * p[0] + b - p[1]));
                double span = pts.get(k - 1)[0] - pts.get(0)[0];
                if (span >= 300000 && worst <= 220 && Math.abs(a / ratio - 1) < 0.006) { why = "speed"; return new double[]{a, b}; }
                if (worst > 220) { double[] last = pts.get(k - 1); pts.clear(); pts.add(last); }   // a jump: the line starts over
            }
            why = "shift";
            return new double[]{ratio, foundDelay};
        }
        private void trim() { while (pts.size() > 24) pts.remove(0); }
    }
}
