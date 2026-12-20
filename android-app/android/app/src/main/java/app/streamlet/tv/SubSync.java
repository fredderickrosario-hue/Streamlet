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

    static final class Result {
        long offsetMs; double ratio = 1; double conf; double margin; int lines; boolean sure;
        @Override public String toString() { return String.format(java.util.Locale.US, "%+.2f s%s, confidence %.1f, margin %.2f, %d lines heard", offsetMs / 1000.0, ratio == 1 ? "" : String.format(java.util.Locale.US, ", speed %.4f", ratio), conf, margin, lines); }
    }
    static final double[] RATIOS = {1.0, 25.0 / 23.976, 23.976 / 25.0};

    /** the best shift (and speed) for these lines; sure = the match stands well clear of every other shift */
    Result align(List<long[]> cues, long maxOffMs) {
        float[] E; byte[] H; int n;
        synchronized (lock) { n = e.length; E = e.clone(); H = have.clone(); }
        Result r = new Result();
        if (n == 0 || cues.size() < 10) return r;
        /* dialogue against pauses: each slot's loudness against the 3 s around it (scenes differ in level), in standard units */
        double[] ps = new double[n + 1]; int[] pc = new int[n + 1];
        for (int i = 0; i < n; i++) { ps[i + 1] = ps[i] + (H[i] != 0 ? E[i] : 0); pc[i + 1] = pc[i] + (H[i] != 0 ? 1 : 0); }
        double[] z = new double[n]; double sum = 0, sq = 0; int k = 0;
        for (int i = 0; i < n; i++) {
            if (H[i] == 0) continue;
            int a = Math.max(0, i - 300), b = Math.min(n, i + 301), c = pc[b] - pc[a];
            double v = E[i] - (ps[b] - ps[a]) / Math.max(1, c);
            z[i] = v; sum += v; sq += v * v; k++;
        }
        if (k < 3000) return r;
        double mean = sum / k, sd = Math.sqrt(Math.max(1e-9, sq / k - mean * mean));
        double[] P = new double[n + 1];
        for (int i = 0; i < n; i++) { double v = H[i] != 0 ? Math.max(-3, Math.min(3, (z[i] - mean) / sd)) : 0; P[i + 1] = P[i] + v; }
        int M = (int) (maxOffMs / 10);
        double bestAll = -1e18; int bestOff = 0; double bestRatio = 1; double[] bestS = null;
        for (double ratio : RATIOS) {
            int m = cues.size(); int[] A = new int[m], B = new int[m];
            for (int i = 0; i < m; i++) { A[i] = (int) Math.round(cues.get(i)[0] * ratio / 10.0); B[i] = (int) Math.round(cues.get(i)[1] * ratio / 10.0); }
            double[] S = new double[2 * M + 1];
            for (int o = -M; o <= M; o++) {
                double s = 0;
                for (int i = 0; i < m; i++) {
                    int a = A[i] + o, b = B[i] + o;
                    if (b <= 0 || a >= n) continue;
                    s += P[Math.min(n, Math.max(0, b))] - P[Math.min(n, Math.max(0, a))];
                }
                S[o + M] = s;
            }
            int bo = 0; for (int i = 1; i < S.length; i++) if (S[i] > S[bo]) bo = i;
            double pen = ratio == 1 ? 0 : Math.abs(S[bo]) * 0.12;            // another speed has to win clearly
            if (S[bo] - pen > bestAll) { bestAll = S[bo] - pen; bestOff = bo - M; bestRatio = ratio; bestS = S; }
        }
        double mu = 0, var = 0; for (double s : bestS) mu += s; mu /= bestS.length; for (double s : bestS) var += (s - mu) * (s - mu);
        double sdS = Math.sqrt(var / bestS.length), top = bestS[bestOff + M], second = -1e18;
        for (int i = 0; i < bestS.length; i++) if (Math.abs(i - (bestOff + M)) > 150 && bestS[i] > second) second = bestS[i];
        int lines = 0;
        for (long[] c : cues) { int a = (int) Math.round(c[0] * bestRatio / 10.0) + bestOff; if (a >= 0 && a < n && H[a] != 0) lines++; }
        r.offsetMs = bestOff * 10L; r.ratio = bestRatio; r.lines = lines;
        r.conf = sdS > 0 ? (top - mu) / sdS : 0;
        r.margin = top - mu > 0 ? (second - mu) / (top - mu) : 1;
        r.sure = lines >= 20 && r.conf >= 5.5 && r.margin <= 0.8;
        return r;
    }
}
