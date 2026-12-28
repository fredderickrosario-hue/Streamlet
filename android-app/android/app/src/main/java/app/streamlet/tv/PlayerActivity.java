package app.streamlet.tv;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Outline;
import android.util.LruCache;
import android.view.ViewOutlineProvider;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import android.graphics.Rect;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.animation.Animation;
import android.view.animation.LinearInterpolator;
import android.view.animation.RotateAnimation;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.graphics.drawable.StateListDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.MotionEvent;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.media3.common.Format;
import androidx.media3.common.text.Cue;
import androidx.media3.common.text.CueGroup;
import androidx.media3.common.Tracks;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.ui.CaptionStyleCompat;
import androidx.media3.ui.SubtitleView;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Toast;

import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.audio.AudioCapabilities;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;
import androidx.media3.exoplayer.audio.ForwardingAudioSink;
import androidx.media3.extractor.text.CuesWithTiming;
import androidx.media3.extractor.text.SubtitleParser;
import androidx.media3.extractor.text.subrip.SubripParser;
import androidx.media3.extractor.text.webvtt.WebvttParser;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;
import androidx.media3.exoplayer.mediacodec.MediaCodecInfo;
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector;
import androidx.media3.exoplayer.mediacodec.MediaCodecUtil;
import java.util.Collections;
import java.util.Comparator;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.extractor.mkv.MatroskaExtractor;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import androidx.media3.session.MediaSession;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Full-screen ExoPlayer (Media3). The built-in controls work with a TV remote (D-pad, OK, media keys). */
public class PlayerActivity extends Activity {
    private ExoPlayer player;
    private PlayerView view;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean reported = false;
    private long lastPos = 0, lastDur = 0;
    private String wnProfile, wnItem, wnKind, wnTitle, wnPoster;          // Continue watching on the home screen (Watch Next)
    private int wnSeason = 1, wnEpisode = 0;
    private long wnLast = 0;

    // ---- failed source dialog
    private FrameLayout errLayer;
    private TextView errMsg, errCode;
    private TextView errNextLabel;
    private View errNextBtn;
    private boolean errOn = false;
    /* automatic source pick on: an error is retried on the same source behind the loading logo, then the next source takes over at the same spot */
    private boolean autoRecover = false, recovering = false, played = false, pendingReload = false;
    private int lastHttp = -1;
    private JSONArray alts = new JSONArray();
    private int altAt = -1, retries = 0;
    private long goodPos = 0;
    private final Runnable retryReset = () -> { retries = 0; };
    private final Runnable stallRun = new Runnable() { @Override public void run() { if (!errOn && !reported && (autoRecover || wantLang != null) && recover(true, "STALLED")) return; if (!errOn && !reported) { AppLog.add("STALL", "no data for 45 s from " + String.valueOf(android.net.Uri.parse(String.valueOf(getIntent().getStringExtra("url"))).getHost())); showError("This source isn't loading.", "STALLED"); } } };
    private MediaItem mediaItem;
    private TrackSelectionParameters trackParams;
    private Player.Listener playerListener;
    private String streamSubtitle = "";
    private TextView subTx;
    private String streamUrl = "", streamTitle = "";
    static final String UA = "Mozilla/5.0 (Linux; Android 12; TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
    private int countdown = 0;
    private final Runnable tick = new Runnable() { @Override public void run() {
        if (!errOn) return;
        countdown--;
        if (countdown <= 0) { failAndLeave(true); return; }
        if (errNextLabel != null) errNextLabel.setText("Try next source (" + countdown + ")");
        handler.postDelayed(this, 1000);
    } };

    // ---- Streamlet control layer
    private static final int CYAN = 0xFF22D3EE;
    private FrameLayout root, controls, menuLayer;
    private Scrub seek;
    private TextView posTx, durTx, titleTx, flashTx;
    private View spinner;
    private int accent = 0xFF8B5CFF, accent2 = 0;
    private DefaultTrackSelector tsel;
    private String nextTitle = "";
    private boolean isEpisode = false, nextOn = false, skipDone = false, overDone = false, delayInit = false;
    private long startMsIn = 0;
    private long expectMs = 0; private boolean lenChecked = false;      // the episode's length from the database: a file far off is another / a double episode
    /* audio language: English / Français / Español (Latino). A language the file doesn't have comes from another source */
    private JSONObject langAlts = new JSONObject();                     // en / fr / es -> sources tagged with it, best first ({url, v:0 when the Spanish isn't known to be Latino})
    private String audioWant = "";                                      // the language this title should play in (the profile's or the one picked for it)
    private boolean audioAuto = false, wantChecked = false;             // move to another source by itself when the first one lacks it
    private String wantLang = null, langPicked = null;                  // a search in progress; a language picked in the menu (sent back to the app)
    private boolean wantAuto = false, langUnverified = false;
    private final Set<String> langTried = new HashSet<>();
    private String langHomeUrl = null;                                  // where the search started: back to it if no source has the language
    private long langFromPos = -1, langFromDur = 0;                     // position and length when the source changed (French releases can run 4% faster)
    private boolean resumeChecked = false;
    private TextView overChip, nextCount, segBtn;
    private long[] segIntro, segRecap, segOutro;
    private int segMode = 0;
    private long segTarget = 0, creditsShownAt = 0;
    private boolean creditsDismissed = false;
    private boolean subsWanted = false;
    /** subtitles marked "flat" (Québec / TVA+): every line at the bottom, centred, whatever position the file asks for */
    private boolean subFlat = false;
    private final Player.Listener flatCues = new Player.Listener() {
        @Override public void onCues(CueGroup cg) {
            if (view == null || view.getSubtitleView() == null) return;
            if (ownOn) { view.getSubtitleView().setCues(ownShown); return; }   // the app draws these subtitles itself (at the synced times)
            if (!subFlat) return;
            List<Cue> out = new ArrayList<>();
            for (Cue c : cg.cues) out.add(c.buildUpon().setLine(Cue.DIMEN_UNSET, Cue.TYPE_UNSET).setLineAnchor(Cue.TYPE_UNSET)
                    .setPosition(Cue.DIMEN_UNSET).setPositionAnchor(Cue.TYPE_UNSET).setSize(Cue.DIMEN_UNSET)
                    .setTextAlignment(android.text.Layout.Alignment.ALIGN_CENTER).setVerticalType(Cue.TYPE_UNSET).build());
            view.getSubtitleView().setCues(out);                      // runs after PlayerView's own listener, so this is what shows
        }
    };
    private boolean autoNextOn = true, autoSkipOn = false;           // settings: start the next episode by itself, skip intros and recaps by themselves
    private long skippedIntro = -1, skippedRecap = -1;
    private FrameLayout nextLayer;
    private int nextSecs = 0;
    private final Runnable nextTick = new Runnable() { @Override public void run() {
        if (!nextOn) return;
        nextSecs--;
        if (nextSecs <= 0) { ExoPlayerPlugin.autoNext = true; ExoPlayerPlugin.byTimer = true; finishWith(true); return; }
        if (nextCount != null) nextCount.setText("Starting in " + nextSecs + " s");
        handler.postDelayed(this, 1000);
    } };
    private boolean optHw = true, optFps = true, optTunnel = false;
    private LinearLayout presetBox;
    private final List<Combo> presets = new ArrayList<>();
    private String presetSig = "";
    private View playBtn, menuOpener;
    private GIcon playIcon;
    private boolean controlsOn = false, menuOn = false, seekPending = false;
    private float speed = 1f;
    private boolean phone = false;
    private boolean tapHid = false;
    private boolean allowPassthrough = true;
    private int skipMs = 10000;
    private String epsJson = "";
    private int curS = 1, curE = 0;
    private static class SubCfg { String url, mime, lang, label; boolean shiftable, vtt; }
    private final List<SubCfg> subCfgs = new ArrayList<>();
    private final Map<String, String> subText = new HashMap<>();
    private long subDelayMs = 0;
    private double subRatio = 1.0;                                         // auto-sync: a subtitle timed at 25 fps on a 23.976 video runs this much slower
    /* subtitle auto-sync (SubSync.java): the player listens to the dialogue and lines the subtitles up with it */
    private final SubSync sync = new SubSync();
    private boolean autoSync = true, syncUser = false, syncBusy = false, syncNoted = false;
    private int syncPass = 0;
    private String syncLabel = null, syncState = "";
    private boolean delayDirty = false;
    private String pendingSubLabel = null;
    private final Runnable delayRun = new Runnable() { @Override public void run() { applyDelay(); } };
    private SharedPreferences prefs;
    private static final float[] SPEEDS = {0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f};
    private static final float[] SUB_SCALES = {0.8f, 1f, 1.3f, 1.7f};
    private static final String[] SUB_NAMES = {"Small", "Medium", "Large", "Extra large"};
    private final Runnable hideRun = new Runnable() { @Override public void run() {
        if (player != null && player.isPlaying() && !menuOn) hideControls(); else scheduleHide(); } };
    private long seekTo = -1, seekAt = 0;
    private boolean scrubbing = false, scrubResume = false, justCommitted = false;
    /** remote on the seek bar: the video pauses and only the marker (and the preview) move */
    private void scrubKey(int p) {
        if (player == null) return;
        if (!scrubbing) { scrubbing = true; seekPending = true; scrubResume = player.isPlaying(); player.pause(); }
        handler.removeCallbacks(hideRun); handler.removeCallbacks(thumbHide);
        posTx.setText(fmt(p)); remainAt(p);
        showThumbs(p);
    }
    /** the time left, counted from where the marker is (moves with it while scrubbing) */
    private void remainAt(long p) {
        long d = player == null ? C.TIME_UNSET : player.getDuration();
        if (d != C.TIME_UNSET && d > 0 && durTx != null) durTx.setText("\u2212" + fmt(d - Math.max(0, p)));
    }
    /** OK: jump to the marker and carry on as before */
    private void scrubCommit() {
        if (!scrubbing || player == null) return;
        scrubbing = false; justCommitted = true;
        seekTo = seek.getProgress(); seekAt = System.currentTimeMillis();
        player.seekTo(seekTo); seekPending = false;
        if (scrubResume) player.play();
        thumbHide.run(); scheduleHide();
    }
    /** Back, or leaving the bar: the marker returns to where the video is */
    private void scrubCancel() {
        if (!scrubbing) return;
        scrubbing = false; seekPending = false;
        if (player != null) { seek.setProgress((int) player.getCurrentPosition()); posTx.setText(fmt(player.getCurrentPosition())); remainAt(player.getCurrentPosition()); if (scrubResume) player.play(); }
        thumbHide.run(); scheduleHide();
    }                                  // the last jump: a retry after it resumes there, not before it
    private final Runnable seekRun = new Runnable() { @Override public void run() {
        if (player != null) { seekTo = seek.getProgress(); seekAt = System.currentTimeMillis(); player.seekTo(seekTo); } seekPending = false; } };
    private final Runnable uiTick = new Runnable() { @Override public void run() {
        refreshProgress();
        if (player != null && player.isPlaying()) { goodPos = Math.max(0L, player.getCurrentPosition()); if (fx == null && !thumbsBroken && startPos >= 0 && player.getCurrentPosition() - startPos > (ownLink() ? 3000 : 20000) && player.getTotalBufferedDuration() > (ownLink() ? 8000 : 25000)) thumbWarm(); }
        if (player != null && player.isPlaying() && System.currentTimeMillis() - wnLast > 60000) wnSync(false);   // keep the home-screen position about a minute fresh
        handler.postDelayed(this, 500);
    } };
    /** Continue watching on the home screen: this title's entry follows the position; a finished title leaves the row */
    private void wnSync(boolean finished) {
        if (wnItem == null || wnItem.isEmpty() || wnProfile == null || wnProfile.isEmpty()) return;
        wnLast = System.currentTimeMillis();
        long pos = player != null ? Math.max(0L, player.getCurrentPosition()) : lastPos;
        long dur = player != null && player.getDuration() != C.TIME_UNSET ? player.getDuration() : lastDur;
        if (finished || (dur > 0 && pos >= dur * 0.95)) { WatchNext.remove(this, wnProfile, wnItem); return; }
        boolean ep = "episode".equals(wnKind);
        WatchNext.publish(this, wnProfile, wnItem, ep, wnTitle, streamSubtitle, wnSeason, wnEpisode, wnPoster, pos, dur);
    }
    private final Runnable flashHide = new Runnable() { @Override public void run() { flashTx.setVisibility(View.GONE); } };

    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            if (player == null) return;
            snapshot();
            ExoPlayerPlugin.progress(lastPos, lastDur);
            probeTick();
            syncTick();
            talkLoad();
            handler.postDelayed(this, 5000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        { PlayerActivity old = live == null ? null : live.get(); live = new java.lang.ref.WeakReference<>(this);
          if (old != null && old != this && !old.isFinishing()) { boolean h = old.handing; old.reported = true; old.handler.removeCallbacksAndMessages(null); AppLog.add("PLAYER", h ? "the next episode took over" : "a new video replaced the one still opening"); if (h) old.handler.postDelayed(old::finish, 700); else old.finish(); } }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("streamlet_player", MODE_PRIVATE);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        view = new PlayerView(this);
        view.setBackgroundColor(Color.BLACK);
        view.setUseController(false);
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER);
        root.addView(view, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        hideSystemUi();
        styleSubtitles();

        Intent in = getIntent();
        loadArt(in.getStringExtra("bgArt"));
        String url = in.getStringExtra("url");
        String title = in.getStringExtra("title");
        streamUrl = url == null ? "" : url; streamTitle = title == null ? "" : title;
        String st = in.getStringExtra("subtitle"); streamSubtitle = st == null ? "" : st;
        wnProfile = in.getStringExtra("wnProfile"); wnItem = in.getStringExtra("wnItem"); wnKind = in.getStringExtra("wnKind");
        wnTitle = in.getStringExtra("wnTitle"); wnPoster = in.getStringExtra("wnPoster");
        wnSeason = in.getIntExtra("curSeason", 1); wnEpisode = in.getIntExtra("curEpisode", 0);
        long startMs = in.getLongExtra("startMs", 0L);
        String nt = in.getStringExtra("nextTitle"); nextTitle = nt == null ? "" : nt;
        autoRecover = in.getBooleanExtra("autoPick", false);
        try { alts = new JSONArray(in.getStringExtra("alts") == null ? "[]" : in.getStringExtra("alts")); } catch (Exception e) { alts = new JSONArray(); }
        autoSync = in.getBooleanExtra("autoSync", true);
        autoNextOn = in.getBooleanExtra("autoNext", true); autoSkipOn = in.getBooleanExtra("autoSkip", false); chainN = in.getIntExtra("chain", 0); stillOn = in.getBooleanExtra("stillOn", false);
        askStill = in.getBooleanExtra("askStill", false) || (stillOn && chainN >= 2 && !nextTitle.isEmpty());   // the 3rd episode in a row with no one touching the remote
        isEpisode = in.getBooleanExtra("episode", false);
        try {                                                                  // intro / recap / credits times from the intro database
            String sg = in.getStringExtra("segs");
            if (sg != null && !sg.isEmpty()) {
                JSONObject so = new JSONObject(sg);
                segIntro = seg(so.optJSONArray("intro")); segRecap = seg(so.optJSONArray("recap")); segOutro = seg(so.optJSONArray("outro"));
            }
        } catch (Exception ignored) { }
        String ej = in.getStringExtra("eps"); epsJson = ej == null ? "" : ej;
        skipMs = Math.max(1, in.getIntExtra("skip", 10)) * 1000;
        curS = in.getIntExtra("curSeason", 1); curE = in.getIntExtra("curEpisode", 0);
        phone = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_TYPE_MASK) != android.content.res.Configuration.UI_MODE_TYPE_TELEVISION;
        subDelayMs = in.getLongExtra("subDelay", 0L);
        startMsIn = in.getLongExtra("startMs", 0L);
        expectMs = in.getLongExtra("expectMs", 0L);
        String ac = in.getStringExtra("accent");
        try { if (ac != null && !ac.isEmpty()) accent = Color.parseColor(ac); } catch (Exception ignored) { }
        String ac2 = in.getStringExtra("accent2");
        try { if (ac2 != null && !ac2.isEmpty()) accent2 = Color.parseColor(ac2); } catch (Exception ignored) { }
        if (accent2 == 0) accent2 = accent;
        optHw = in.getBooleanExtra("hw", true); optFps = in.getBooleanExtra("fps", true); optTunnel = in.getBooleanExtra("tunnel", false);
        String audioLang = in.getStringExtra("audioLang");
        try { String la = in.getStringExtra("langAlts"); if (la != null && !la.isEmpty()) langAlts = new JSONObject(la); } catch (Exception ignored) { }
        String aw = in.getStringExtra("audioWant"); audioWant = aw == null ? "" : aw;
        audioAuto = in.getBooleanExtra("audioAuto", false);
        String subLang = in.getStringExtra("subLang");
        subsWanted = subLang != null && !subLang.isEmpty();                  // Subtitles Off in Settings: nothing turns them on later

        player = makePlayer(false);
        view.setPlayer(player);
        buildControls(title == null ? "" : title);

        MediaItem.Builder item = new MediaItem.Builder()
                .setUri(Uri.parse(url))
                .setMediaMetadata(new MediaMetadata.Builder().setTitle(title == null ? "" : title).build());
        List<MediaItem.SubtitleConfiguration> subs = new ArrayList<>();
        try {
            subFlat = false;
            JSONArray arr = new JSONArray(in.getStringExtra("subs") == null ? "[]" : in.getStringExtra("subs"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                String su = o.optString("url", "");
                if (su.isEmpty()) continue;
                String lower = su.toLowerCase(Locale.ROOT);
                String mime = (lower.contains(".vtt") || lower.startsWith("data:text/vtt")) ? MimeTypes.TEXT_VTT
                        : (lower.contains(".ass") || lower.contains(".ssa")) ? MimeTypes.TEXT_SSA
                        : MimeTypes.APPLICATION_SUBRIP;
                SubCfg sc = new SubCfg();
                sc.url = su; sc.mime = mime; sc.lang = o.optString("lang", null); sc.label = o.optString("label", null);
                sc.vtt = MimeTypes.TEXT_VTT.equals(mime);
                if (o.optBoolean("flat", false)) subFlat = true;
                sc.shiftable = !MimeTypes.TEXT_SSA.equals(mime);
                subCfgs.add(sc);
                subs.add(new MediaItem.SubtitleConfiguration.Builder(Uri.parse(su))
                        .setMimeType(mime)
                        .setLanguage(o.optString("lang", null))
                        .setLabel(o.optString("label", null))
                        .build());
            }
        } catch (Exception ignored) { }
        if (!subs.isEmpty()) item.setSubtitleConfigurations(subs);

        TrackSelectionParameters.Builder tp = player.getTrackSelectionParameters().buildUpon();
        if (!audioWant.isEmpty()) tp.setPreferredAudioLanguage(audioWant);
        else if (audioLang != null && !audioLang.isEmpty()) tp.setPreferredAudioLanguage(audioLang);
        if (subLang != null && !subLang.isEmpty()) {
            tp.setPreferredTextLanguage(subLang);
            tp.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
        } else {
            tp.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true); // subtitles off until chosen from the CC button
        }
        trackParams = tp.build();
        player.setTrackSelectionParameters(trackParams);
        if (optTunnel && tsel != null) tsel.setParameters(tsel.buildUponParameters().setTunnelingEnabled(true));

        playerListener = new Player.Listener() {
            @Override
            public void onRenderedFirstFrame() {
                artGone();
                if (handAt > 0) { long ms = System.currentTimeMillis() - handAt; handAt = 0; if (ms < 120000) AppLog.add("PLAYER", "next episode on screen " + String.format(java.util.Locale.US, "%.1f", ms / 1000.0) + " s after the last one ended"); }
            }
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) onEnded();
                if (state == Player.STATE_READY && !lenChecked && expectMs > 0 && player.getDuration() != C.TIME_UNSET && player.getDuration() > 0) {
                    lenChecked = true;                                               // a file far longer or shorter than the episode: another one (or a double) - next source
                    long d = player.getDuration(); double r = (double) d / expectMs;
                    if ((r > 1.6 || r < 0.55) && altAt + 1 < alts.length()) {
                        AppLog.add("LENGTH", "file is " + d / 60000 + " min, the episode " + expectMs / 60000 + " min: trying the next source");
                        lastHttp = 410; retries = 99; handler.post(() -> recover(true, "wrong length"));   // no retrying the same file
                    }
                }
                if (state == Player.STATE_READY && langFromPos >= 0 && player.getDuration() != C.TIME_UNSET && player.getDuration() > 0) {
                    long nd = player.getDuration(), from = langFromPos; langFromPos = -1;   // another release of the same thing: same spot in the story, not the same minute
                    if (langFromDur > 0) { double r = (double) nd / langFromDur; if (r > 0.9 && r < 1.1 && Math.abs(r - 1) > 0.015) { long to = Math.round(from * r); AppLog.add("AUDIO", "lengths differ (" + String.format(Locale.US, "%.3f", r) + "): " + from / 1000 + " s -> " + to / 1000 + " s"); player.seekTo(to); } }
                }
                if (state == Player.STATE_READY && startPos < 0) startPos = player.getCurrentPosition();   // where this video started (a resume point counts as the start)
                if (state == Player.STATE_READY && !resumeChecked) {                 // some files ignore the start position until they know their length: seek again once
                    resumeChecked = true;
                    long want = startMsIn, got = Math.max(0L, player.getCurrentPosition());
                    if (want > 20000) {
                        AppLog.add("RESUME", "wanted " + want / 1000 + " s, at " + got / 1000 + " s, seekable=" + player.isCurrentMediaItemSeekable());
                        if (got < want - 5000 && player.isCurrentMediaItemSeekable()) player.seekTo(want);
                    }
                }
                spinner.setVisibility(state == Player.STATE_BUFFERING || recovering ? View.VISIBLE : View.GONE);
                if (state == Player.STATE_READY && recovering) { recovering = false; spinner.setVisibility(View.GONE); handler.removeCallbacks(retryReset); handler.postDelayed(retryReset, 20000); }
                handler.removeCallbacks(stallRun);                                   // a source that sits buffering for 45 s counts as failed (the next-source screen takes over)
                if (state == Player.STATE_BUFFERING && !errOn && !reported) handler.postDelayed(stallRun, 45000);
                refreshProgress();
            }

            @Override
            public void onTracksChanged(Tracks tracks) {
                if (!delayInit) { delayInit = true; if (subDelayMs != 0 && !subCfgs.isEmpty()) handler.post(() -> applyDelay()); }
                if (pendingSubLabel != null) {
                    List<TrackRef> tx = tracksOf(C.TRACK_TYPE_TEXT);
                    for (TrackRef t : tx) {
                        if (pendingSubLabel.equals(t.label)) {
                            pendingSubLabel = null;
                            if (!t.sel) applyTrack(C.TRACK_TYPE_TEXT, tx, tx.indexOf(t) + 1);
                            break;
                        }
                    }
                }
                defaultRegularAudio();
                langCheck();
                updateAvLabel();
            }

            @Override
            public void onIsPlayingChanged(boolean playing) {
                playIcon.setImageResource(playing ? R.drawable.ic_p_pause : R.drawable.ic_p_play);
                if (playing) played = true;
                if (playing) scheduleHide(); else if (controlsOn) handler.removeCallbacks(hideRun);
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                int ec = error.errorCode;
                int http = httpCode(error);
                AppLog.add("EXO", error.getErrorCodeName() + " (" + ec + ")" + (http > 0 ? " HTTP " + http : "") + " " + String.valueOf(error.getMessage()) + (http > 0 ? " · " + hostOf(String.valueOf(finalOf(streamUrl) != null ? finalOf(streamUrl) : streamUrl)) : ""));
                boolean network = ec >= 2000 && ec < 3000;            // connection / HTTP problems: the other player would fail too
                lastHttp = http;
                for (Throwable t = error; t != null; t = t.getCause()) if ("ARCHIVE".equals(t.getMessage())) { lastHttp = 410; network = true; }   // a RAR: no retry, next source straight away
                if (http != 429 && http != 503 && network) forgetFinal(streamUrl);   // the real link may have expired: ask the addon again next time
                if (pendingReload) return;                             // a retry is already on its way: one at a time
                if ((autoRecover || wantLang != null) && recover(network, error.getErrorCodeName() + (http > 0 ? " HTTP " + http : ""))) return;
                showError(friendly(error), error.getErrorCodeName());
            }
        };
        player.addListener(playerListener); player.addListener(flatCues);

        mediaItem = item.build();
        player.setMediaItem(mediaItem, Math.max(0L, startMs));
        player.prepare();
        player.play();
        handler.postDelayed(ticker, 5000);
        handler.post(uiTick);
        handler.post(ownTick);
        controls.setVisibility(View.GONE); controls.setAlpha(0f); controlsOn = false;           // the video starts clean: no controls until you press OK or tap
    }

    /* Addons like Torrentio hand out a link that redirects to the real file, and every opening of that link
       makes the addon ask the debrid service again. The player opens the file many times (start, cues, seeks,
       reconnects, preview frames), so the addon starts refusing (HTTP 429). The redirect is followed once and
       the real file link is reused for a few hours. */
    static final java.util.concurrent.ConcurrentHashMap<String, String> FINAL = new java.util.concurrent.ConcurrentHashMap<>();
    static final java.util.concurrent.ConcurrentHashMap<String, Long> FINAL_AT = new java.util.concurrent.ConcurrentHashMap<>();
    static String finalOf(String u) { Long t = u == null ? null : FINAL_AT.get(u); return t != null && System.currentTimeMillis() - t < 3 * 3600_000L ? FINAL.get(u) : null; }
    static void forgetFinal(String u) { if (u != null) { FINAL.remove(u); FINAL_AT.remove(u); } }
    /** a source that can never play: the torrent is packed in a RAR/ZIP archive (Real-Debrid can't stream those) */
    static final String DEAD = "streamlet:archive";
    static String resolveFinal(String u) {
        if (u == null || !u.startsWith("http")) return u;
        String hit = finalOf(u); if (hit != null) return hit;
        String rd = rdDirect(u);                                                 // a Torrentio Real-Debrid link: ask Real-Debrid ourselves, Torrentio is never called
        if (DEAD.equals(rd)) return DEAD;
        if (rd != null) { FINAL.put(u, rd); FINAL_AT.put(u, System.currentTimeMillis()); return rd; }
        for (int attempt = 0; attempt < 3; attempt++) {
            String cur = u; int rc = -1; String retryAfter = null;
            try {
                for (int hop = 0; hop < 6; hop++) {
                    HttpURLConnection c = (HttpURLConnection) new URL(cur).openConnection();
                    c.setInstanceFollowRedirects(false); c.setConnectTimeout(10000); c.setReadTimeout(10000);
                    c.setRequestProperty("User-Agent", UA); c.setRequestProperty("Range", "bytes=0-0");
                    rc = c.getResponseCode();
                    if (rc / 100 == 3) { String loc = c.getHeaderField("Location"); c.disconnect(); if (loc == null) break; cur = new URL(new URL(cur), loc).toString(); continue; }
                    retryAfter = c.getHeaderField("Retry-After"); c.disconnect(); break;
                }
            } catch (Exception e) { AppLog.add("LINK", "couldn't follow the link: " + e.getClass().getSimpleName()); return u; }
            if ((rc == 200 || rc == 206) && cur.contains("torrentio.strem.fun/videos/")) { AppLog.add("LINK", "the addon answered with its 'can't play this' video (" + cur.replaceAll(".*/videos/", "") + ")"); return DEAD; }   // e.g. a RAR it can't open
            if (rc == 200 || rc == 206) {
                AppLog.add("LINK", cur.equals(u) ? "direct link, HTTP " + rc : "real file link found (" + hostOf(cur) + "), reused for this video");
                FINAL.put(u, cur); FINAL_AT.put(u, System.currentTimeMillis()); return cur;
            }
            if (rc != 429 && rc != 503) { AppLog.add("LINK", "the link answered HTTP " + rc + " (" + hostOf(cur) + ")"); return u; }
            long wait = 4000L * (attempt + 1);
            try { if (retryAfter != null) wait = Math.min(10000L, Math.max(1000L, Long.parseLong(retryAfter.trim()) * 1000L)); } catch (Exception ignored) { }
            AppLog.add("LINK", "addon busy (HTTP " + rc + "): waiting " + wait / 1000 + " s before asking again");
            try { Thread.sleep(wait); } catch (InterruptedException ie) { return u; }
        }
        return u;
    }
    /* ---- Real-Debrid direct ----
       A Torrentio link /resolve/realdebrid/<key>/<hash>/<cache>/<fileIndex>/<name> holds everything Torrentio
       itself uses: your Real-Debrid key, the torrent and the file. Real-Debrid is asked directly (the torrent
       already in your account is reused when it can be), so Torrentio's limits never stop a video. */
    static final java.util.regex.Pattern TIO_RD = java.util.regex.Pattern.compile("/resolve/realdebrid/([^/]+)/([a-fA-F0-9]{40})/[^/]+/([^/]+)(?:/([^/?#]+))?");
    static final String RD = "https://api.real-debrid.com/rest/1.0";
    static String rdCall(String method, String path, String key, String form) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(RD + path).openConnection();
        c.setRequestMethod(method); c.setConnectTimeout(10000); c.setReadTimeout(15000);
        c.setRequestProperty("Authorization", "Bearer " + key);
        if (form != null) { c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded"); try (java.io.OutputStream o = c.getOutputStream()) { o.write(form.getBytes("UTF-8")); } }
        int rc = c.getResponseCode();
        InputStream in = rc >= 400 ? c.getErrorStream() : c.getInputStream();
        String body = "";
        if (in != null) { java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) b.write(buf, 0, n); in.close(); body = b.toString("UTF-8"); }
        c.disconnect();
        if (rc >= 400) { String why = body; try { why = new JSONObject(body).optString("error", body); } catch (Exception ignored) { } throw new Exception("HTTP " + rc + " " + why); }
        return body;
    }
    static String rdDirect(String u) {
        java.util.regex.Matcher m = TIO_RD.matcher(u);
        if (!m.find()) return null;
        String key = m.group(1), hash = m.group(2).toLowerCase(Locale.ROOT), idxS = m.group(3), name = m.group(4);
        try { name = name == null ? null : java.net.URLDecoder.decode(name, "UTF-8"); } catch (Exception ignored) { }
        int fileIdx = -1; try { fileIdx = Integer.parseInt(idxS); } catch (Exception ignored) { }
        long t0 = System.currentTimeMillis(); String added = null;
        try {
            String id = null;
            org.json.JSONArray list = new org.json.JSONArray(rdCall("GET", "/torrents?limit=200", key, null));   // already in your account?
            for (int i = 0; i < list.length(); i++) { JSONObject t = list.getJSONObject(i); if (hash.equals(t.optString("hash").toLowerCase(Locale.ROOT)) && "downloaded".equals(t.optString("status"))) { id = t.getString("id"); break; } }
            String link = id == null ? null : rdLinkFor(key, id, fileIdx, name, false);
            if (link == null) {                                                  // not there (or another file of it): add it, pick the file
                id = new JSONObject(rdCall("POST", "/torrents/addMagnet", key, "magnet=" + java.net.URLEncoder.encode("magnet:?xt=urn:btih:" + hash, "UTF-8"))).getString("id"); added = id;
                link = rdLinkFor(key, id, fileIdx, name, true);
            }
            if (link == null) { AppLog.add("RD", "not ready on Real-Debrid (still downloading): falling back to the addon's link"); if (added != null) try { rdCall("DELETE", "/torrents/delete/" + added, key, null); } catch (Exception ignored) { } return null; }
            String dl = new JSONObject(rdCall("POST", "/unrestrict/link", key, "link=" + java.net.URLEncoder.encode(link, "UTF-8"))).getString("download");
            AppLog.add("RD", "file link straight from Real-Debrid in " + (System.currentTimeMillis() - t0) + " ms (" + hostOf(dl) + "), the addon wasn't needed");
            return dl;
        } catch (ArchiveException e) {
            AppLog.add("RD", "this torrent is packed in a RAR archive: Real-Debrid can't play it, skipping the source");
            if (added != null) try { rdCall("DELETE", "/torrents/delete/" + added, key, null); } catch (Exception ignored) { }
            return DEAD;
        } catch (Exception e) {
            AppLog.add("RD", "Real-Debrid direct failed (" + e.getMessage() + "): using the addon's link");
            return null;
        }
    }
    static class ArchiveException extends Exception { ArchiveException() { super("packed in an archive"); } }
    /** the Real-Debrid link of the wanted file in a torrent; picks the file first when the torrent waits for it */
    static String rdLinkFor(String key, String id, int fileIdx, String name, boolean select) throws Exception {
        for (int round = 0; round < 8; round++) {
            JSONObject info = new JSONObject(rdCall("GET", "/torrents/info/" + id, key, null));
            org.json.JSONArray files = info.optJSONArray("files"); String st = info.optString("status");
            if (files == null || files.length() == 0) { Thread.sleep(700); continue; }
            int want = -1; long big = -1; int bigId = -1;
            for (int i = 0; i < files.length(); i++) {
                JSONObject f = files.getJSONObject(i); String p = f.optString("path"); int fid = f.optInt("id");
                if (name != null && !name.isEmpty() && p.endsWith("/" + name) || (name != null && p.equals(name))) want = fid;
                if (f.optLong("bytes") > big && p.toLowerCase(Locale.ROOT).matches(".*\\.(mkv|mp4|avi|m4v|webm|ts|mov)$")) { big = f.optLong("bytes"); bigId = fid; }
            }
            if (want < 0 && fileIdx >= 0) for (int i = 0; i < files.length(); i++) if (files.getJSONObject(i).optInt("id") == fileIdx + 1) want = fileIdx + 1;
            if (want < 0) want = bigId;
            if (want < 0) { for (int i = 0; i < files.length(); i++) if (files.getJSONObject(i).optString("path").toLowerCase(Locale.ROOT).matches(".*\\.(rar|r\\d\\d|zip|7z)$")) throw new ArchiveException(); return null; }
            if ("waiting_files_selection".equals(st)) {
                if (!select) return null;
                rdCall("POST", "/torrents/selectFiles/" + id, key, "files=" + want); continue;
            }
            if (!"downloaded".equals(st)) { if (round < 3 && ("magnet_conversion".equals(st) || "queued".equals(st))) { Thread.sleep(800); continue; } return null; }   // not cached: a real download would take minutes
            org.json.JSONArray links = info.optJSONArray("links"); if (links == null) return null;
            int n = 0;                                                           // links follow the selected files in order
            for (int i = 0; i < files.length(); i++) { JSONObject f = files.getJSONObject(i); if (f.optInt("selected") == 1) { if (f.optInt("id") == want) return n < links.length() ? links.getString(n) : null; n++; } }
            return null;                                                         // that file isn't part of this copy
        }
        return null;
    }
    /** the video plays from its real file link (Real-Debrid or direct): preview frames cost the addon nothing, so they can start early */
    private boolean ownLink() { return finalOf(streamUrl) != null; }
    static String hostOf(String u) { try { return new URL(u).getHost(); } catch (Exception e) { return "?"; } }
    static int httpCode(Throwable e) {                                       // the HTTP status behind a player error, or -1
        for (Throwable t = e; t != null; t = t.getCause()) if (t instanceof androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException) return ((androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException) t).responseCode;
        return -1;
    }
    /* only one player at a time: a second one (a double press, a relaunch) silences the first so they never retry side by side */
    private static java.lang.ref.WeakReference<PlayerActivity> live = null;
    /** more sources per language, found by the app after the video started (merged, nothing tried twice) */
    static void addLang(final String json) {
        final PlayerActivity a = live == null ? null : live.get(); if (a == null || json == null || a.handing) return;   // the player waiting for the next episode: not for it
        a.runOnUiThread(() -> {
            try {
                JSONObject in = new JSONObject(json);
                JSONObject tags = a.langAlts.optJSONObject("tags"); if (tags == null) { tags = new JSONObject(); a.langAlts.put("tags", tags); }
                JSONObject it = in.optJSONObject("tags");
                if (it != null) for (java.util.Iterator<String> k = it.keys(); k.hasNext(); ) { String u = k.next(); if (!tags.has(u)) tags.put(u, it.get(u)); }
                for (String L : LANGS) {
                    JSONArray add = in.optJSONArray(L); if (add == null) continue;
                    JSONArray cur = a.langAlts.optJSONArray(L); if (cur == null) { cur = new JSONArray(); a.langAlts.put(L, cur); }
                    Set<String> have = new HashSet<>(); for (int i = 0; i < cur.length(); i++) { JSONObject o = cur.optJSONObject(i); if (o != null) have.add(o.optString("url", "")); }
                    for (int i = 0; i < add.length(); i++) { JSONObject o = add.optJSONObject(i); if (o != null && !have.contains(o.optString("url", ""))) cur.put(o); }
                }
                AppLog.add("AUDIO", "more sources by language: fr " + (a.langAlts.optJSONArray("fr") == null ? 0 : a.langAlts.optJSONArray("fr").length()) + ", es " + (a.langAlts.optJSONArray("es") == null ? 0 : a.langAlts.optJSONArray("es").length()));
            } catch (Exception ignored) { }
        });
    }

    private ExoPlayer makePlayer(boolean compat) {
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent(UA)
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(15000)
                .setReadTimeoutMs(25000);
        DefaultExtractorsFactory ex = new DefaultExtractorsFactory();
        if (compat) ex.setMatroskaExtractorFlags(MatroskaExtractor.FLAG_DISABLE_SEEK_FOR_CUES);
        DefaultRenderersFactory rf = new DefaultRenderersFactory(this) {
            @Override protected AudioSink buildAudioSink(Context ctx, boolean enableFloatOutput, boolean enableAudioTrackPlaybackParams) {
                // speed changes need decoded sound: with Dolby/DTS passed straight to the TV the speed would stay 1x
                return new SyncTap(new DefaultAudioSink.Builder(ctx)
                        .setAudioCapabilities(allowPassthrough ? AudioCapabilities.getCapabilities(ctx) : AudioCapabilities.DEFAULT_AUDIO_CAPABILITIES)
                        .setEnableFloatOutput(enableFloatOutput)
                        .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)   // ExoPlayer's own speed change (Sonic), not the phone's: the phone's version chirps on pause and seek on some devices
                        .build(), sync);                                    // the dialogue is heard on its way out, for subtitle auto-sync
            }
        }.setEnableDecoderFallback(true);
        if (!optHw) rf.setMediaCodecSelector(new MediaCodecSelector() {          // software decoders first
            @Override public List<MediaCodecInfo> getDecoderInfos(String mime, boolean secure, boolean tunneling) throws MediaCodecUtil.DecoderQueryException {
                List<MediaCodecInfo> l = new ArrayList<>(MediaCodecUtil.getDecoderInfos(mime, secure, tunneling));
                Collections.sort(l, new Comparator<MediaCodecInfo>() { @Override public int compare(MediaCodecInfo a, MediaCodecInfo b) { return Boolean.compare(a.hardwareAccelerated, b.hardwareAccelerated); } });
                return l;
            }
        });
        tsel = new DefaultTrackSelector(this);
        ExoPlayer p = new ExoPlayer.Builder(this, rf)
                .setTrackSelector(tsel)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(new androidx.media3.datasource.ResolvingDataSource.Factory(new DefaultDataSource.Factory(this, http),
                        spec -> { String u = spec.uri.toString(); if (!u.equals(streamUrl)) return spec;   // only the video link itself (not subtitles or stream pieces)
                            String f = resolveFinal(u); if (DEAD.equals(f)) throw new java.io.IOException("ARCHIVE"); return f == null || f.equals(u) ? spec : spec.withUri(Uri.parse(f)); }), ex))
                .build();
        // a movie counts as media: it asks for audio focus (music or YouTube in the background stop; a call or another video pauses it)
        // and pauses when headphones are unplugged or Bluetooth drops
        p.setAudioAttributes(new androidx.media3.common.AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true);
        p.setHandleAudioBecomingNoisy(true);
        p.setVideoChangeFrameRateStrategy(optFps ? C.VIDEO_CHANGE_FRAME_RATE_STRATEGY_ONLY_IF_SEAMLESS : C.VIDEO_CHANGE_FRAME_RATE_STRATEGY_OFF);
        return p;
    }

    /** Retry this source (3 times, a little longer each time), then move to the next one, at the same spot and behind the loading logo.
     *  A file this player can't read at all (never played, not a connection problem) still goes to the backup player. */
    private boolean recover(boolean network, String why) {
        if (reported || errOn || player == null) return false;
        if (wantLang != null) { handler.removeCallbacks(stallRun); AppLog.add("AUDIO", why + ": next source for " + wantLang); langNext(); return true; }   // looking for a language: its next source
        if (!played && !network) return false;
        handler.removeCallbacks(stallRun); handler.removeCallbacks(retryReset);
        final long pos = seekTo >= 0 && System.currentTimeMillis() - seekAt < 20000 ? seekTo : goodPos > 0 ? goodPos : Math.max(0L, startMsIn);
        boolean busy = lastHttp == 429 || lastHttp == 503, dead = lastHttp == 401 || lastHttp == 403 || lastHttp == 404 || lastHttp == 410 || lastHttp == 451;
        int max = dead ? (played ? 1 : 0) : busy ? 2 : 3;                      // a refused / missing file won't come back by retrying: next source straight away
        if (retries < max) {
            retries++; recovering = true; pendingReload = true; spinner.setVisibility(View.VISIBLE); hideControls();
            long wait = busy ? 10000L * retries : 1500L * retries;               // a busy addon gets real breathing room
            AppLog.add("RECOVER", why + ": retrying this source (" + retries + "/" + max + ") in " + wait / 1000 + " s at " + pos / 1000 + " s");
            handler.postDelayed(() -> { pendingReload = false; reload(pos, null); }, wait);
            return true;
        }
        while (altAt + 1 < alts.length()) {
            altAt++;
            JSONObject a = alts.optJSONObject(altAt); String u = a == null ? "" : a.optString("url", "");
            if (u.isEmpty()) continue;
            retries = 0; recovering = true; spinner.setVisibility(View.VISIBLE); hideControls();
            AppLog.add("RECOVER", why + ": moving to the next source (" + (altAt + 1) + "/" + alts.length() + ") at " + pos / 1000 + " s");
            if (busy) { pendingReload = true; final String nu = u; handler.postDelayed(() -> { pendingReload = false; reload(pos, nu); }, 5000); }   // same addon, so still give it a moment
            else reload(pos, u);
            return true;
        }
        recovering = false;
        return false;                                                    // nothing left to try: the usual message
    }
    private void reload(long pos, String newUrl) {
        if (reported || player == null || mediaItem == null) return;
        if (newUrl != null) { lenChecked = false; streamUrl = newUrl; mediaItem = mediaItem.buildUpon().setUri(Uri.parse(newUrl)).build(); thumbsBroken = newUrl.toLowerCase(Locale.ROOT).contains(".m3u8"); thumbCache.evictAll(); startPos = -1; gridLevel = 0; gridNext = 0; gridDone = false; gridTried.clear(); if (fx != null) { try { fx.release(); } catch (Throwable ignored) { } fx = null; } handler.removeCallbacks(gridRun); }   // the reader restarts on the new source once it plays
        player.setMediaItem(mediaItem, pos);
        player.prepare();
        player.play();
        handler.removeCallbacks(stallRun); handler.postDelayed(stallRun, 45000);
    }

    /* ======================= Streamlet control layer ======================= */
    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    /* ---- seek preview: five frames around the point you are seeking to, read from the stream itself (not for HLS) ---- */
    private LinearLayout thumbStrip;
    private final ImageView[] seekThumbs = new ImageView[5];
    private final long[] thumbKeys = new long[5];
    private final LruCache<Long, Bitmap> thumbCache = new LruCache<Long, Bitmap>(44 * 1024 * 1024) { @Override protected int sizeOf(Long k, Bitmap b) { return b.getByteCount(); } };   // ~44 MB of small 16-bit frames: a whole timeline
    private static final long[] GRID_LEVELS = {60000, 30000, 15000, 10000};   // the timeline is filled in passes: one frame a minute everywhere, then every 30 s, 15 s, 10 s
    private static final int GRID_MAX = 360;                                 // frames that fit in the cache: long movies stop at a coarser pass
    private long startPos = -1;
    private boolean busy = false;
    private int gridLevel = 0; private long gridNext = 0; private boolean gridDone = false;
    private final Set<Long> thumbWant = Collections.synchronizedSet(new HashSet<>());
    private final Set<Long> thumbPending = Collections.synchronizedSet(new HashSet<>());
    private volatile boolean thumbsBroken = false;
    private int thumbFails = 0;
    private static final long THUMB_STEP = 10000;
    private final Runnable thumbHide = () -> { if (thumbStrip != null) thumbStrip.setVisibility(View.GONE); };

    private void buildThumbStrip(LinearLayout parent) {
        thumbStrip = new LinearLayout(this);
        thumbStrip.setOrientation(LinearLayout.HORIZONTAL);
        thumbStrip.setGravity(Gravity.CENTER);
        thumbStrip.setClipChildren(false); thumbStrip.setClipToPadding(false);
        for (int i = 0; i < 5; i++) {
            ImageView iv = new ImageView(this);
            iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
            GradientDrawable bg = new GradientDrawable(); bg.setColor(0xFF15151C); bg.setCornerRadius(dp(10));
            if (i == 2) { bg.setStroke(dp(3), Color.WHITE); iv.setPadding(dp(3), dp(3), dp(3), dp(3)); }
            iv.setBackground(bg);
            iv.setClipToOutline(true);
            int th = i == 2 ? (phone ? 77 : 125) : (phone ? 65 : 106);                  // 16:9 frames; the outer ones run off the edges
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(th * 16f / 9f), dp(th));
            lp.leftMargin = dp(5); lp.rightMargin = dp(5);
            thumbStrip.addView(iv, lp);
            seekThumbs[i] = iv;
        }
        thumbStrip.setVisibility(View.GONE);
        if (streamUrl.toLowerCase(Locale.ROOT).contains(".m3u8") || streamUrl.isEmpty()) thumbsBroken = true;
        LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(-1, dp(phone ? 77 : 125));
        sp.bottomMargin = dp(14);
        parent.addView(thumbStrip, sp);
    }

    private void showThumbs(long pos) {
        if (thumbStrip == null || thumbsBroken || player == null) return;
        long dur = player.getDuration();
        if (dur == C.TIME_UNSET || dur <= 0) return;
        handler.removeCallbacks(thumbHide);
        thumbStrip.setVisibility(View.VISIBLE);
        thumbWant.clear();
        for (int i : new int[]{2, 1, 3, 0, 4}) {                              // the frame you are on first, then its neighbours
            long t = pos + (i - 2) * THUMB_STEP;
            ImageView iv = seekThumbs[i];
            if (t < 0 || t > dur) { iv.setVisibility(View.INVISIBLE); thumbKeys[i] = -1; continue; }
            iv.setVisibility(View.VISIBLE);
            long key = (t / 5000) * 5000;
            thumbKeys[i] = key;
            Bitmap b = thumbCache.get(key);
            iv.setImageBitmap(b != null ? b : thumbNear(key));                   // until the exact frame arrives, the closest one already fetched
            if (b == null) thumbWant.add(key);
        }
        handler.removeCallbacks(thumbKick); handler.postDelayed(thumbKick, 280);   // fetch once the scrubbing pauses, the frame you are on first
    }
    private final Runnable thumbKick = new Runnable() { @Override public void run() {
        if (thumbsBroken || player == null || thumbStrip == null || thumbStrip.getVisibility() != View.VISIBLE) return;
        if (player.getPlaybackState() != Player.STATE_READY) { handler.postDelayed(this, 400); return; }   // the player is loading after a jump: it gets the connection first, the preview waits
        thumbPump();
    } };

    /** the closest frame already fetched, within 45 s */
    private Bitmap thumbNear(long key) {
        Bitmap best = null; long bd = 45001;
        for (java.util.Map.Entry<Long, Bitmap> e : thumbCache.snapshot().entrySet()) { long d = Math.abs(e.getKey() - key); if (d < bd) { bd = d; best = e.getValue(); } }
        return best;
    }
    /** start the frame reader before you seek: the controls are up, or the video has played a little */
    private void thumbWarm() {
        if (thumbsBroken || player == null || fx != null) return;
        try {
            fx = new androidx.media3.transformer.ExperimentalFrameExtractor(this,
                    new androidx.media3.transformer.ExperimentalFrameExtractor.Configuration.Builder().setSeekParameters(androidx.media3.exoplayer.SeekParameters.CLOSEST_SYNC).build());
            String fu = finalOf(streamUrl);                                    // the real file link the player found: preview frames never go through the addon
            fx.setMediaItem(MediaItem.fromUri(fu != null ? fu : streamUrl), Collections.singletonList(androidx.media3.effect.Presentation.createForHeight(180)));
            AppLog.add("thumbs", "frame reader started");
        } catch (Throwable e) { thumbsBroken = true; AppLog.add("thumbs", "seek preview unavailable: " + e); }
        gridLevel = 0; gridNext = 0; gridDone = false; gridTried.clear();
        handler.removeCallbacks(gridRun); handler.postDelayed(gridRun, 400);
    }
    /** from the start, fill the whole timeline back to back: around where you are first, then the passes across the video.
     *  It only steps aside for the frames you are scrubbing to, and while playback itself is short of buffer. */
    private final Runnable gridRun = new Runnable() { @Override public void run() {
        handler.removeCallbacks(this);
        if (thumbsBroken || player == null || isFinishing() || gridDone) return;
        if (fxBusy) return;                                                      // the frame being read calls back here when it is done
        boolean waiting = false;                                                 // frames you are scrubbing to that are still missing come first
        if (thumbStrip != null && thumbStrip.getVisibility() == View.VISIBLE) synchronized (thumbWant) { for (Long w : thumbWant) if (thumbCache.get(w) == null) { waiting = true; break; } }
        if (waiting) { handler.postDelayed(this, 500); return; }
        long dur = player.getDuration();
        boolean ready = player.getPlaybackState() == Player.STATE_READY, roomy = !player.isPlaying() || player.getTotalBufferedDuration() >= (ownLink() ? 12000 : 30000);   // a cushion of video loaded first, so the preview never slows playback
        if (dur == C.TIME_UNSET || dur <= 0 || !ready || !roomy) { handler.postDelayed(this, 700); return; }
        long pos = player.getCurrentPosition(), here = (pos / 10000) * 10000;
        for (long d : new long[]{0, 10000, -10000, 20000, -20000}) { long k = here + d; if (k >= 0 && k <= dur && thumbCache.get(k) == null && !gridTried.contains(k)) { gridTried.add(k); thumbFetch(k, false); return; } }
        while (gridLevel < GRID_LEVELS.length) {
            long step = GRID_LEVELS[gridLevel];
            if (gridLevel > 0 && dur / step > GRID_MAX) break;                   // finer than the cache can hold
            while (gridNext <= dur) { long k = gridNext; gridNext += step; if (thumbCache.get(k) == null && !gridTried.contains(k)) { gridTried.add(k); thumbFetch(k, false); return; } }
            gridLevel++; gridNext = 0;
            AppLog.add("thumbs", "timeline pass done: every " + (step / 1000) + " s (" + thumbCache.size() + " frames)");
        }
        gridDone = true;
    } };
    private final Set<Long> gridTried = new HashSet<>();
    private void refreshThumbs() {
        if (thumbStrip == null) return;
        if (thumbsBroken) { thumbStrip.setVisibility(View.GONE); return; }
        for (int i = 0; i < 5; i++) { if (thumbKeys[i] < 0) continue; Bitmap b = thumbCache.get(thumbKeys[i]); if (b != null) seekThumbs[i].setImageBitmap(b); }
    }

    /** frames come from a second, silent ExoPlayer (Media3's frame extractor): the same fast MKV / MP4 seeking as playback, scaled down on the GPU. One at a time. */
    private androidx.media3.transformer.ExperimentalFrameExtractor fx;
    private boolean fxBusy = false;
    private void thumbPump() {
        if (fxBusy || thumbsBroken || player == null || isFinishing()) return;
        for (int i : new int[]{2, 1, 3, 0, 4}) { long k = thumbKeys[i]; if (k >= 0 && thumbWant.contains(k) && thumbCache.get(k) == null) { thumbFetch(k, true); return; } }
    }
    private void thumbFetch(final long k, final boolean wanted) {
        thumbWarm();
        if (fx == null || fxBusy || thumbsBroken) return;
        fxBusy = true;
        final long t0 = System.currentTimeMillis();
        final com.google.common.util.concurrent.ListenableFuture<androidx.media3.transformer.ExperimentalFrameExtractor.Frame> f = fx.getFrame(k);
        final Runnable dog = () -> { if (fxBusy && !f.isDone()) { thumbsBroken = true; AppLog.add("thumbs", "seek preview off: no frame after 12 s"); refreshThumbs(); } };
        handler.postDelayed(dog, 12000);
        f.addListener(() -> {
            handler.removeCallbacks(dog);
            fxBusy = false;
            try {
                Bitmap b = f.get().bitmap;
                if (b != null && b.getConfig() != Bitmap.Config.RGB_565) { Bitmap s16 = b.copy(Bitmap.Config.RGB_565, false); if (s16 != null) { b.recycle(); b = s16; } }
                if (b != null) { if (thumbCache.size() == 0) AppLog.add("thumbs", "first frame in " + (System.currentTimeMillis() - t0) + " ms (" + b.getWidth() + "x" + b.getHeight() + ")"); thumbCache.put(k, b); thumbFails = 0; }
                if (wanted && System.currentTimeMillis() - t0 > 9000) { thumbsBroken = true; AppLog.add("thumbs", "seek preview off: frames from this stream are too slow"); }
            } catch (Throwable e) { if (++thumbFails >= 2) { thumbsBroken = true; AppLog.add("thumbs", "seek preview unavailable: " + e); } }
            if (thumbStrip != null && thumbStrip.getVisibility() == View.VISIBLE) { for (int i = 0; i < 5; i++) if (thumbKeys[i] >= 0 && thumbCache.get(thumbKeys[i]) == null) { Bitmap nb = thumbNear(thumbKeys[i]); if (nb != null) seekThumbs[i].setImageBitmap(nb); } }
            refreshThumbs();
            thumbPump();
            if (!fxBusy) handler.post(gridRun);                                  // straight on to the next frame of the timeline
        }, handler::post);
    }

    private GradientDrawable shape(boolean oval, int fill, int stroke, int strokeW, float radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(oval ? GradientDrawable.OVAL : GradientDrawable.RECTANGLE);
        g.setColor(fill);
        if (!oval) g.setCornerRadius(dp(radiusDp));
        if (strokeW > 0) g.setStroke(strokeW, stroke);
        return g;
    }


    private Drawable fillBg(int normal, int focused, float radiusDp, boolean oval) {
        StateListDrawable sl = new StateListDrawable();
        GradientDrawable f = shape(oval, focused, 0, 0, radiusDp);
        sl.addState(new int[]{android.R.attr.state_focused}, f);
        sl.addState(new int[]{android.R.attr.state_pressed}, f);
        sl.addState(new int[]{}, shape(oval, normal, 0, 0, radiusDp));
        return sl;
    }

    private int withA(int c, int a) { return (c & 0x00FFFFFF) | ((a & 0xFF) << 24); }

    /** the app's accent as a soft diagonal gradient (the focused look of buttons and chips) */
    private GradientDrawable accentShape(boolean oval, int alpha, float radiusDp) {
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{withA(accent, alpha), withA(accent2, alpha)});
        g.setShape(oval ? GradientDrawable.OVAL : GradientDrawable.RECTANGLE);
        if (!oval) g.setCornerRadius(dp(radiusDp));
        return g;
    }

    private Drawable accentBg(int normal, float radiusDp, boolean oval, int alpha) {
        StateListDrawable sl = new StateListDrawable();
        GradientDrawable f = accentShape(oval, alpha, radiusDp);
        sl.addState(new int[]{android.R.attr.state_focused}, f);
        sl.addState(new int[]{android.R.attr.state_pressed}, f);
        sl.addState(new int[]{}, shape(oval, normal, 0, 0, radiusDp));
        return sl;
    }

    private Drawable softBg(boolean oval, float radiusDp) { return fillBg(0x00000000, 0x38FFFFFF, radiusDp, oval); }


    private TextView text(String t, float sp, boolean bold) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextColor(Color.WHITE);
        v.setTextSize(sp);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setSingleLine(true);
        return v;
    }

    private ImageView icon(int res, int sizeDp) {
        ImageView iv = new ImageView(this);
        iv.setImageResource(res);
        iv.setColorFilter(Color.WHITE);
        iv.setLayoutParams(new LinearLayout.LayoutParams(dp(sizeDp), dp(sizeDp)));
        return iv;
    }

    /** an icon that, focused, is painted with the accent gradient (not one flat color) */
    private class GIcon extends ImageView {
        private boolean grad = false;
        private final Paint gp = new Paint(Paint.ANTI_ALIAS_FLAG);
        GIcon(Context c) { super(c); gp.setXfermode(new android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.SRC_IN)); setColorFilter(Color.WHITE); }
        void setGrad(boolean on) { if (grad != on) { grad = on; invalidate(); } }
        @Override protected void onDraw(Canvas c) {
            if (!grad) { super.onDraw(c); return; }
            int w = getWidth(), h = getHeight(), sc = c.saveLayer(0, 0, w, h, null);
            super.onDraw(c);                                                     // the icon's shape (white)...
            gp.setShader(new android.graphics.LinearGradient(0, 0, w, h, accent, accent2, android.graphics.Shader.TileMode.CLAMP));
            c.drawRect(0, 0, w, h, gp);                                          // ...filled with the gradient
            c.restoreToCount(sc);
        }
    }
    /** text filled with the accent gradient (focused) */
    private void gradText(TextView t, boolean on) {
        t.setTextColor(Color.WHITE);
        t.getPaint().setShader(on && t.getWidth() > 0 ? new android.graphics.LinearGradient(0, 0, t.getWidth(), t.getHeight(), accent, accent2, android.graphics.Shader.TileMode.CLAMP) : null);
        t.invalidate();
    }

    private FrameLayout circleBtn(int iconRes, int sizeDp, int iconDp, String badge, boolean mirror, View.OnClickListener c) {
        final FrameLayout b = new FrameLayout(this);
        b.setFocusable(true);
        b.setClickable(true);
        b.setOnClickListener(c);
        final GIcon iv = new GIcon(this);
        iv.setImageResource(iconRes);
        iv.setAlpha(.6f);
        if (mirror) iv.setScaleX(-1f);
        b.setOnFocusChangeListener((v, f) -> { iv.setGrad(f); iv.animate().alpha(f ? 1f : .6f).setDuration(120).start(); v.animate().scaleX(f ? 1.18f : 1f).scaleY(f ? 1.18f : 1f).setDuration(120).start(); });   // focused: the icon itself turns the accent color
        b.addView(iv, new FrameLayout.LayoutParams(dp(iconDp), dp(iconDp), Gravity.CENTER));
        b.setLayoutParams(new LinearLayout.LayoutParams(dp(sizeDp), dp(sizeDp)));
        return b;
    }

    private void paintChip(TextView t, boolean sel, boolean focus) {
        t.setBackground(focus ? accentShape(false, 0xE6, 15) : shape(false, sel ? 0x33FFFFFF : 0x14FFFFFF, 0, 0, 15));
        t.setTextColor(Color.WHITE);
        t.setTypeface(sel || focus ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        t.setAlpha(focus || sel ? 1f : .85f);
    }

    private TextView chip(String label, boolean sel, View.OnClickListener c) {
        final TextView t = text(label, 13, true);
        t.setPadding(dp(15), 0, dp(15), 0);
        t.setGravity(Gravity.CENTER);
        t.setTag(sel);
        paintChip(t, sel, false);
        t.setFocusable(true);
        t.setClickable(true);
        t.setOnClickListener(c);
        t.setOnFocusChangeListener((v, f) -> { paintChip(t, Boolean.TRUE.equals(t.getTag()), f); t.animate().scaleX(f ? 1.04f : 1f).scaleY(f ? 1.04f : 1f).setDuration(120).start(); });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, dp(30));
        lp.rightMargin = dp(8);
        t.setLayoutParams(lp);
        return t;
    }

    private interface ScrubL { void onChange(int p, boolean fromUser); void onStart(); void onStop(); }

    /** our own progress line: grey track, accent for what has been played, a small dot only while focused */
    private class Scrub extends View {
        private int max = 1, prog = 0, sec = 0, inc = 10000;
        private ScrubL l;
        private final Paint pt = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF rc = new RectF();
        Scrub(Context c) { super(c); setFocusable(true); setClickable(true); }
        void setListener(ScrubL x) { l = x; }
        void setMax(int m) { max = Math.max(1, m); invalidate(); }
        int getMax() { return max; }
        void setProgress(int p) { prog = Math.max(0, Math.min(max, p)); invalidate(); }
        int getProgress() { return prog; }
        void setSecondaryProgress(int p) { sec = Math.max(0, Math.min(max, p)); invalidate(); }
        void setKeyProgressIncrement(int i) { inc = i; }
        @Override protected void onFocusChanged(boolean g, int d, Rect r) { super.onFocusChanged(g, d, r); invalidate(); if (!g && scrubbing) scrubCancel(); }
        @Override protected void onDraw(Canvas cv) {
            float pad = dp(7), x0 = pad, x1 = getWidth() - pad, w = x1 - x0, cy = getHeight() / 2f;
            float h = dp(isFocused() ? 6 : 4), rad = h / 2f;
            pt.setStyle(Paint.Style.FILL);
            pt.setColor(0x887C808A);
            rc.set(x0, cy - h / 2, x1, cy + h / 2);
            cv.drawRoundRect(rc, rad, rad, pt);
            if (sec > prog) { pt.setColor(0x66B4B8C2); rc.set(x0, cy - h / 2, x0 + w * sec / max, cy + h / 2); cv.drawRoundRect(rc, rad, rad, pt); }
            float px = x0 + w * prog / max;
            pt.setColor(accent);
            rc.set(x0, cy - h / 2, Math.max(px, x0 + h), cy + h / 2);
            cv.drawRoundRect(rc, rad, rad, pt);
            if (isFocused()) { pt.setColor(Color.WHITE); cv.drawCircle(px, cy, dp(6), pt); }
        }
        @Override public boolean onKeyDown(int k, KeyEvent e) {
            if (k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT) {   // remote: only the marker moves; OK jumps there, Back cancels
                int step = e.getRepeatCount() > 8 ? inc * 3 : inc;
                setProgress(prog + (k == KeyEvent.KEYCODE_DPAD_LEFT ? -step : step));
                scrubKey(prog);
                return true;
            }
            if ((k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER) && scrubbing) { scrubCommit(); return true; }
            return super.onKeyDown(k, e);
        }
        @Override public boolean onKeyUp(int k, KeyEvent e) {
            if (k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT) return true;
            if ((k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER) && justCommitted) { justCommitted = false; return true; }   // the OK that applied a jump doesn't also pause
            return super.onKeyUp(k, e);
        }
        @Override public boolean onTouchEvent(MotionEvent ev) {
            float pad = dp(7), w = getWidth() - 2 * pad;
            int a = ev.getActionMasked();
            if (a == MotionEvent.ACTION_DOWN && l != null) l.onStart();
            if (a == MotionEvent.ACTION_DOWN || a == MotionEvent.ACTION_MOVE) {
                setProgress((int) (max * Math.max(0f, Math.min(1f, (ev.getX() - pad) / w))));
                if (l != null) l.onChange(prog, true);
            }
            if ((a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) && l != null) l.onStop();
            return true;
        }
    }

    /** buffering indicator: our logo ring with its plug (no play icon) turning counter-clockwise */
    private class Spin extends ImageView {
        private final RotateAnimation turn = new RotateAnimation(0f, -360f, Animation.RELATIVE_TO_SELF, .5f, Animation.RELATIVE_TO_SELF, .5f);
        Spin(Context c) {
            super(c);
            setImageResource(R.drawable.ld_logo);
            setScaleType(ImageView.ScaleType.FIT_CENTER);
            turn.setDuration(1500); turn.setRepeatCount(Animation.INFINITE); turn.setInterpolator(new LinearInterpolator());
        }
        @Override protected void onVisibilityChanged(View v, int vis) {
            super.onVisibilityChanged(v, vis);
            // only spin when the spinner itself is on: leaving the app and coming back makes the whole screen visible again,
            // and that call used to restart the turning on a hidden spinner (a turning view is drawn even when hidden)
            if (vis == View.VISIBLE && getVisibility() == View.VISIBLE) startAnimation(turn); else clearAnimation();
        }
    }

    private LinearLayout pill(int iconRes, String label, View.OnClickListener c, TextView[] holder) {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        l.setPadding(dp(16), dp(10), dp(20), dp(10));
        l.setBackground(accentBg(0x1FFFFFFF, 26, false, 0xCC));
        l.setFocusable(true);
        l.setClickable(true);
        l.setOnClickListener(c);
        ImageView iv = icon(iconRes, 20);
        l.addView(iv);
        TextView t = text(label, 14, true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
        lp.leftMargin = dp(8);
        l.addView(t, lp);
        if (holder != null) holder[0] = t;
        LinearLayout.LayoutParams pl = new LinearLayout.LayoutParams(-2, -2);
        pl.rightMargin = dp(12);
        l.setLayoutParams(pl);
        return l;
    }

    private FrameLayout makePlay(int iconDp, boolean big) {
        FrameLayout play = new FrameLayout(this);
        play.setFocusable(true);
        play.setClickable(true);
        play.setOnClickListener(v -> togglePlay());
        playIcon = new GIcon(this);
        playIcon.setImageResource(R.drawable.ic_p_pause);
        playIcon.setAlpha(big ? 1f : .7f);
        play.setOnFocusChangeListener((v, f) -> { playIcon.setGrad(f); if (!big) playIcon.animate().alpha(f ? 1f : .7f).setDuration(120).start(); v.animate().scaleX(f ? 1.18f : 1f).scaleY(f ? 1.18f : 1f).setDuration(120).start(); });
        play.addView(playIcon, new FrameLayout.LayoutParams(dp(iconDp), dp(iconDp), Gravity.CENTER));
        playBtn = play;
        return play;
    }

    /** round "10 s" button: back (replay arrow) or forward (mirrored) */
    private FrameLayout skipBtn(final boolean fwd) {
        FrameLayout b = new FrameLayout(this);
        b.setFocusable(true); b.setClickable(true);
        GIcon iv = new GIcon(this);
        iv.setImageResource(R.drawable.ic_p_replay);
        if (fwd) iv.setScaleX(-1f);
        b.addView(iv, new FrameLayout.LayoutParams(dp(46), dp(46), Gravity.CENTER));
        TextView t = text(String.valueOf(skipMs / 1000), 11, true);
        t.setShadowLayer(dp(3), 0, 0, 0xCC000000);
        b.addView(t, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
        b.setOnClickListener(v -> seekBy(fwd ? skipMs : -skipMs));
        b.setOnFocusChangeListener((v, f) -> { iv.setGrad(f); gradText(t, f); v.animate().scaleX(f ? 1.15f : 1f).scaleY(f ? 1.15f : 1f).setDuration(120).start(); });
        return b;
    }

    private String speedLabel() { return speed == 1f ? "1\u00d7" : (speed + "\u00d7"); }

    private boolean audioIsPassthroughType() {
        try {
            for (Tracks.Group g : player.getCurrentTracks().getGroups()) {
                if (g.getType() != C.TRACK_TYPE_AUDIO || !g.isSelected()) continue;
                for (int i = 0; i < g.length; i++) {
                    if (!g.isTrackSelected(i)) continue;
                    String m = g.getTrackFormat(i).sampleMimeType;
                    if (MimeTypes.AUDIO_AC3.equals(m) || MimeTypes.AUDIO_E_AC3.equals(m) || MimeTypes.AUDIO_E_AC3_JOC.equals(m) || MimeTypes.AUDIO_TRUEHD.equals(m)
                            || MimeTypes.AUDIO_DTS.equals(m) || MimeTypes.AUDIO_DTS_HD.equals(m) || MimeTypes.AUDIO_DTS_EXPRESS.equals(m)) return true;
                }
            }
        } catch (Exception ignored) { }
        return false;
    }

    /** a new player with the audio path switched (decoded sound can change speed, passed-through Dolby cannot); keeps position, tracks and speed */
    private void rebuildPlayer(boolean passthrough, float newSpeed) {
        if (player == null || mediaItem == null) return;
        long pos = Math.max(0L, player.getCurrentPosition());
        boolean playing = player.getPlayWhenReady();
        try { player.removeListener(playerListener); } catch (Exception ignored) { }
        player.release();
        allowPassthrough = passthrough;
        player = makePlayer(false);
        view.setPlayer(player);
        if (session != null) try { session.setPlayer(player); } catch (Throwable e) { sessionOff(); sessionOn(); }
        if (trackParams != null) player.setTrackSelectionParameters(trackParams);
        if (optTunnel && tsel != null) tsel.setParameters(tsel.buildUponParameters().setTunnelingEnabled(true));
        player.addListener(playerListener); player.addListener(flatCues);
        player.setMediaItem(mediaItem, pos);
        player.prepare();
        player.setPlaybackParameters(new androidx.media3.common.PlaybackParameters(newSpeed, 1f));
        player.setPlayWhenReady(playing);
        AppLog.add("SPEED", "player rebuilt, passthrough=" + passthrough + ", speed=" + newSpeed);
    }

    private void setSpeed(float v) {
        speed = v;
        if (player == null) return;
        if (v != 1f && allowPassthrough && audioIsPassthroughType()) rebuildPlayer(false, v);
        else if (v == 1f && !allowPassthrough) rebuildPlayer(true, v);
        else player.setPlaybackParameters(new androidx.media3.common.PlaybackParameters(v, 1f));
        flash(v == 1f ? "Normal speed" : "Speed " + speedLabel());
    }

    /** small drop-up list above the speed button */
    private void openSpeed(View anchor) {
        menuOpener = anchor;
        menuOn = true;
        handler.removeCallbacks(hideRun);
        menuLayer.removeAllViews();
        menuLayer.setVisibility(View.VISIBLE);
        menuLayer.setBackgroundColor(0x00000000);
        menuLayer.setClickable(true);
        menuLayer.setOnClickListener(v -> closeMenu());
        final LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(8), dp(8), dp(8), dp(8));
        GradientDrawable pbg = new GradientDrawable();
        pbg.setColor(0xEE12121C); pbg.setCornerRadius(dp(18)); pbg.setStroke(dp(1), 0x33FFFFFF);
        panel.setBackground(pbg);
        panel.setClickable(true);
        String[] names = {"0.5\u00d7  Slow", "0.75\u00d7", "1\u00d7  Normal", "1.25\u00d7", "1.5\u00d7", "2\u00d7  Fast"};
        View focus = null;
        for (int i = SPEEDS.length - 1; i >= 0; i--) {                         // fastest on top, like a drop-up
            final float sv = SPEEDS[i];
            boolean cur = sv == speed;
            TextView row = text((cur ? "\u2713  " : "     ") + names[i], 15, cur);
            row.setPadding(dp(16), dp(10), dp(22), dp(10));
            row.setBackground(fillBg(cur ? 0x22FFFFFF : 0x00000000, 0x55FFFFFF, 12, false));
            row.setFocusable(true); row.setClickable(true);
            row.setOnClickListener(v -> { setSpeed(sv); closeMenu(); });
            panel.addView(row, new LinearLayout.LayoutParams(-2, -2));
            if (cur || focus == null) focus = row;
        }
        int[] loc = new int[2];
        anchor.getLocationOnScreen(loc);
        int w = dp(210), rootH = Math.max(root.getHeight(), 1);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(w, -2, Gravity.BOTTOM | Gravity.START);
        lp.leftMargin = Math.max(dp(12), loc[0] + anchor.getWidth() / 2 - w / 2);
        lp.bottomMargin = Math.max(dp(8), rootH - loc[1] + dp(10));
        menuLayer.addView(panel, lp);
        final View f = focus;
        if (f != null) panel.post(f::requestFocus);
    }

    private final ExecutorService thumbPool = Executors.newFixedThreadPool(3);
    private final LruCache<String, Bitmap> thumbs = new LruCache<>(40);
    private void loadThumb(final ImageView iv, final String url) {
        if (url == null || url.isEmpty()) return;
        iv.setTag(url);
        Bitmap c = thumbs.get(url);
        if (c != null) { iv.setImageBitmap(c); return; }
        thumbPool.execute(() -> {
            try {
                HttpURLConnection cn = (HttpURLConnection) new URL(url).openConnection();
                cn.setConnectTimeout(8000); cn.setReadTimeout(8000);
                InputStream in = cn.getInputStream();
                BitmapFactory.Options o = new BitmapFactory.Options(); o.inSampleSize = 2;
                final Bitmap b = BitmapFactory.decodeStream(in, null, o);
                in.close();
                if (b != null) { thumbs.put(url, b); handler.post(() -> { if (url.equals(iv.getTag())) iv.setImageBitmap(b); }); }
            } catch (Exception ignored) { }
        });
    }

    /* ---- the title's picture (a show's, never an episode still) behind the spinner while the video gets ready ---- */
    private FrameLayout artView;
    private void loadArt(final String url) {
        if (url == null || !url.startsWith("http")) return;
        artView = new FrameLayout(this);
        final ImageView img = new ImageView(this);
        img.setScaleType(ImageView.ScaleType.CENTER_CROP);
        artView.addView(img, new FrameLayout.LayoutParams(-1, -1));
        View scrim = new View(this);                                                      // darker, so the spinner and the title read on it
        scrim.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0x99000000, 0x66000000, 0xCC000000}));
        artView.addView(scrim, new FrameLayout.LayoutParams(-1, -1));
        artView.setAlpha(0f);
        root.addView(artView, 1, new FrameLayout.LayoutParams(-1, -1));        // over the (still black) video, under everything else
        thumbPool.execute(() -> {
            try {
                HttpURLConnection cn = (HttpURLConnection) new URL(url).openConnection();
                cn.setConnectTimeout(6000); cn.setReadTimeout(8000); cn.setRequestProperty("User-Agent", UA);
                InputStream is = cn.getInputStream();
                final Bitmap b = BitmapFactory.decodeStream(is);
                is.close();
                if (b != null) handler.post(() -> { if (artView != null && !firstFrame) { img.setImageBitmap(b); artView.animate().alpha(1f).setDuration(260).start(); } });
            } catch (Exception ignored) { }
        });
    }
    private boolean firstFrame = false;
    /** the picture is on screen: the title art fades away for good */
    private void artGone() {
        firstFrame = true;
        if (artView == null) return;
        final FrameLayout v = artView; artView = null;
        v.animate().alpha(0f).setDuration(380).withEndAction(() -> root.removeView(v)).start();
    }

    /** side panel on the right: season chips and a list of episodes with their pictures */
    private void openEpisodes(View opener) {
        JSONArray eps;
        try { eps = new JSONArray(epsJson); } catch (Exception e) { return; }
        menuOpener = opener;
        menuOn = true;
        handler.removeCallbacks(hideRun);
        controls.setVisibility(View.GONE);
        controlsOn = false;
        menuLayer.removeAllViews();
        menuLayer.setVisibility(View.VISIBLE);
        menuLayer.setBackgroundColor(0x00000000);
        menuLayer.setClickable(true);
        menuLayer.setOnClickListener(v -> closeMenu());
        final LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(18), dp(22), dp(14), dp(14));
        GradientDrawable pbg = new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, new int[]{0xD8101018, 0xEE0B0B12});
        panel.setBackground(pbg);
        panel.setClickable(true);
        TextView ttl = text("Episodes", 22, true);
        ttl.setPadding(dp(4), 0, 0, dp(10));
        panel.addView(ttl);
        final List<Integer> seasons = new ArrayList<>();
        for (int i = 0; i < eps.length(); i++) { int sn = eps.optJSONObject(i).optInt("s", 1); if (!seasons.contains(sn)) seasons.add(sn); }
        final HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        hs.setClipChildren(false); hs.setClipToPadding(false);
        final LinearLayout srow = new LinearLayout(this);
        srow.setOrientation(LinearLayout.HORIZONTAL);
        srow.setPadding(dp(8), dp(10), dp(8), dp(12));
        srow.setClipChildren(false);
        hs.addView(srow);
        panel.addView(hs);
        final ScrollView sc = new ScrollView(this);
        sc.setVerticalScrollBarEnabled(false);
        sc.setClipChildren(false); sc.setClipToPadding(false);
        final LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setClipChildren(false);
        sc.addView(list);
        final int[] season = {seasons.contains(curS) ? curS : (seasons.isEmpty() ? 1 : seasons.get(0))};
        final JSONArray fe = eps;
        final Runnable[] draw = new Runnable[1];
        draw[0] = () -> {
            srow.removeAllViews();
            for (final int sn : seasons) srow.addView(chip(sn == 0 ? "Specials" : "Season " + sn, sn == season[0], v -> { season[0] = sn; draw[0].run(); }));
            list.removeAllViews();
            View focus = null;
            for (int i = 0; i < fe.length(); i++) {
                final JSONObject o = fe.optJSONObject(i);
                final int sn = o.optInt("s", 1), en = o.optInt("e", 0);
                if (sn != season[0]) continue;
                final boolean cur = sn == curS && en == curE;
                String t = o.optString("t", "");
                LinearLayout row = new LinearLayout(this);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setPadding(dp(8), dp(8), dp(12), dp(8));
                row.setBackground(fillBg(cur ? 0x26FFFFFF : 0x00000000, 0x44FFFFFF, 14, false));
                row.setFocusable(true); row.setClickable(true);
                final ImageView th = new ImageView(this);
                th.setScaleType(ImageView.ScaleType.CENTER_CROP);
                GradientDrawable ph = new GradientDrawable(); ph.setColor(0x33FFFFFF); ph.setCornerRadius(dp(10)); th.setBackground(ph);
                th.setClipToOutline(true);
                th.setOutlineProvider(new ViewOutlineProvider() { @Override public void getOutline(View v, Outline ol) { ol.setRoundRect(0, 0, v.getWidth(), v.getHeight(), dp(10)); } });
                row.addView(th, new LinearLayout.LayoutParams(dp(128), dp(72)));
                loadThumb(th, o.optString("th", ""));
                LinearLayout col = new LinearLayout(this);
                col.setOrientation(LinearLayout.VERTICAL);
                TextView n = text((cur ? "NOW PLAYING  \u00b7  " : "Episode ") + (cur ? "" : "") + en, 12, true); n.setAlpha(.7f);
                if (cur) n.setTextColor(accent);
                TextView tt = text(t.isEmpty() ? "Episode " + en : t, 15, true);
                tt.setSingleLine(false); tt.setMaxLines(2); tt.setEllipsize(TextUtils.TruncateAt.END);
                col.addView(n); col.addView(tt);
                LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(0, -2, 1f); cl.leftMargin = dp(12);
                row.addView(col, cl);
                row.setOnClickListener(v -> { if (cur) { closeMenu(); return; } ExoPlayerPlugin.pickSeason = sn; ExoPlayerPlugin.pickEpisode = en; finishWith(false); });
                LinearLayout.LayoutParams rl = new LinearLayout.LayoutParams(-1, -2); rl.bottomMargin = dp(6);
                list.addView(row, rl);
                if (cur || focus == null) focus = row;
            }
            final View f = focus;
            if (f != null) sc.post(() -> { sc.scrollTo(0, Math.max(0, f.getTop() - dp(40))); f.requestFocus(); });
        };
        draw[0].run();
        panel.addView(sc, new LinearLayout.LayoutParams(-1, 0, 1f));
        int pw = Math.min(dp(430), (int) (getResources().getDisplayMetrics().widthPixels * (phone ? 0.78f : 0.42f)));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(pw, -1, Gravity.END);
        menuLayer.addView(panel, lp);
        panel.setTranslationX(pw);
        panel.animate().translationX(0).setDuration(220).start();
    }

    private static long[] seg(JSONArray a) { return a != null && a.length() == 2 && a.optLong(1) > a.optLong(0) ? new long[]{a.optLong(0), a.optLong(1)} : null; }

    /** credits rolling (the intro database's, or the last 25 s of an episode it doesn't know): the next-episode card, the credits still playing behind */
    private void creditsCheck(long cp) {
        if (nextOn || nextRefused || nextTitle.isEmpty() || nextLayer == null || errOn || menuOn || player == null || !player.isPlaying()) return;
        long d = player.getDuration(); if (d == C.TIME_UNSET || d <= 0) return;
        boolean credits = segOutro != null ? cp >= segOutro[0] - 5000 && cp < segOutro[1] - 1500 : isEpisode && cp > 60000 && d - cp <= 30000;   // the card comes 5 s before the credits
        if (!credits || (autoSkipOn && segOutro != null && !creditsDismissed)) return;   // credits about to be skipped: the card comes at the end
        if (cp < talkEnd()) return;                                         // a scene still going in the credits: the card waits for its last line
        showNext(true);
    }

    /** the floating Skip intro / Skip recap button, only while the real segment plays */
    private void updateSegments(long cp) {
        if (segBtn == null || (segIntro == null && segRecap == null && segOutro == null)) return;
        int mode = 0; String label = null; long target = 0;
        if (segIntro != null && cp >= segIntro[0] - 500 && cp < segIntro[1] - 1500) { mode = 1; label = "Skip intro"; target = segIntro[1]; }
        else if (segRecap != null && cp >= segRecap[0] - 500 && cp < segRecap[1] - 1500) { mode = 2; label = "Skip recap"; target = segRecap[1]; }
        if (autoSkipOn && player != null && !errOn && !nextOn && (mode == 1 || mode == 2)) {   // once per intro / recap: seeking back into it later plays it
            long key = mode == 1 ? segIntro[0] : segRecap[0];
            if ((mode == 1 ? skippedIntro : skippedRecap) != key) {
                if (mode == 1) skippedIntro = key; else skippedRecap = key;
                player.seekTo(target); flash(mode == 1 ? "Intro skipped" : "Recap skipped");
                segMode = 0; segTarget = 0; segBtn.setVisibility(View.GONE); return;
            }
        }
        if (autoSkipOn && player != null && !errOn && !nextOn && !creditsDismissed && segOutro != null && cp >= Math.max(segOutro[0], talkEnd()) && cp < segOutro[1] - 1500) {   // a scene in the credits plays first
            creditsDismissed = true;                         // credits skipped once; a bonus scene after them plays, then the next-episode card comes up at the end
            long d = player.getDuration();
            player.seekTo(d > 0 && segOutro[1] >= d - 3000 ? d : segOutro[1]); flash("Credits skipped");
            segMode = 0; segTarget = 0; segBtn.setVisibility(View.GONE); return;
        }
        if (mode == segMode && target == segTarget) return;
        segMode = mode; segTarget = target;
        if (mode == 0 || errOn || nextOn) { segBtn.setVisibility(View.GONE); segMode = 0; return; }
        segBtn.setText(label);
        segBtn.setVisibility(View.VISIBLE);
        if (!controlsOn && !menuOn) segBtn.requestFocus();
    }

    private void doSegment() {
        if (segMode == 1 || segMode == 2) { if (player != null) player.seekTo(segTarget); flash(segMode == 1 ? "Intro skipped" : "Recap skipped"); segBtn.setVisibility(View.GONE); segMode = 0; }
    }

    private void buildControls(String title) {
        controls = new FrameLayout(this);
        int pad = dp(36);

        // top: back arrow, title and (for episodes) the episode line
        LinearLayout top = new LinearLayout(this); rowTop = top;
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(40), dp(28), pad, dp(70));
        top.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xC8000000, 0x66000000, 0x00000000}));
        FrameLayout back = circleBtn(R.drawable.ic_p_back, 48, 26, null, false, v -> finishWith(false));
        top.addView(back);
        LinearLayout tcol = new LinearLayout(this);
        tcol.setOrientation(LinearLayout.VERTICAL);
        titleTx = text(title, 24, true);
        titleTx.setEllipsize(TextUtils.TruncateAt.END);
        tcol.addView(titleTx);
        subTx = text(streamSubtitle, 15, false);
        subTx.setAlpha(.7f);
        subTx.setEllipsize(TextUtils.TruncateAt.END);
        subTx.setVisibility(streamSubtitle.isEmpty() ? View.GONE : View.VISIBLE);
        tcol.addView(subTx);
        LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(0, -2, 1f);
        tl.leftMargin = dp(16);
        top.addView(tcol, tl);
        if (!epsJson.isEmpty()) {                                              // top right: episodes list and next episode
            final FrameLayout ec = circleBtn(R.drawable.ic_p_episodes, 50, 28, null, false, null);
            ec.setOnClickListener(v -> openEpisodes(ec));
            ((LinearLayout.LayoutParams) ec.getLayoutParams()).leftMargin = dp(10);
            top.addView(ec);
        }
        if (!nextTitle.isEmpty()) {
            FrameLayout nx = circleBtn(R.drawable.ic_p_next, 50, 28, null, false, v -> { ExoPlayerPlugin.autoNext = true; finishWith(false); });
            ((LinearLayout.LayoutParams) nx.getLayoutParams()).leftMargin = dp(10);
            top.addView(nx);
        }
        top.setClipChildren(false); top.setClipToPadding(false);
        controls.addView(top, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));

        // bottom: [play] elapsed ---- remaining, then one centered row: audio & subtitles + options
        LinearLayout bottom = new LinearLayout(this);
        bottom.setOrientation(LinearLayout.VERTICAL);
        bottom.setPadding(dp(56), dp(110), dp(56), dp(26));
        bottom.setBackground(new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, new int[]{0xF2000000, 0xB0000000, 0x00000000}));

        LinearLayout row = new LinearLayout(this); rowSeek = row;
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        FrameLayout play = makePlay(phone ? 64 : 26, phone);
        if (!phone) row.addView(play, new LinearLayout.LayoutParams(dp(40), dp(40)));
        posTx = text("0:00", 15, true);
        durTx = text("", 15, true);
        posTx.setAlpha(.95f); durTx.setAlpha(.7f);
        seek = new Scrub(this);
        seek.setKeyProgressIncrement(10000);
        seek.setOnClickListener(v -> togglePlay());
        seek.setListener(new ScrubL() {
            @Override public void onChange(int p, boolean fromUser) {
                if (!fromUser) return;
                posTx.setText(fmt(p)); remainAt(p);
                showThumbs(p);
                seekPending = true;
                handler.removeCallbacks(seekRun);
                handler.postDelayed(seekRun, 400);
                scheduleHide();
            }
            @Override public void onStart() { seekPending = true; handler.removeCallbacks(hideRun); }
            @Override public void onStop() { handler.removeCallbacks(seekRun); seekRun.run(); scheduleHide(); handler.removeCallbacks(thumbHide); handler.postDelayed(thumbHide, 2600); }
        });
        LinearLayout.LayoutParams pt = new LinearLayout.LayoutParams(-2, -2);
        pt.leftMargin = dp(14);
        LinearLayout.LayoutParams sl = new LinearLayout.LayoutParams(0, dp(30), 1f);
        sl.leftMargin = dp(16); sl.rightMargin = dp(16);
        row.addView(posTx, pt);
        row.addView(seek, sl);
        row.addView(durTx);
        buildThumbStrip(bottom);
        bottom.addView(row, new LinearLayout.LayoutParams(-1, -2));

        LinearLayout ctl = new LinearLayout(this); rowCtl = ctl;
        ctl.setOrientation(LinearLayout.HORIZONTAL);
        ctl.setGravity(Gravity.CENTER);
        ctl.setPadding(0, dp(12), 0, 0);
        presetBox = new LinearLayout(this);
        presetBox.setOrientation(LinearLayout.HORIZONTAL);
        presetBox.setGravity(Gravity.CENTER_VERTICAL);
        ctl.addView(presetBox);
        overChip = chip("Start over", false, v -> { if (player != null) player.seekTo(0); overDone = true; overChip.setVisibility(View.GONE); flash("From the beginning"); presetBox.requestFocus(); });
        overChip.setVisibility(startMsIn > 20000 ? View.VISIBLE : View.GONE);

        final TextView other = chip("Other\u2026", false, null);
        other.setOnClickListener(v -> openOther(other));
        ctl.addView(other);
        ctl.addView(overChip);
        final FrameLayout spd = circleBtn(R.drawable.ic_p_speed, 44, 24, null, false, null);
        spd.setOnClickListener(v -> openSpeed(spd));
        ctl.addView(spd);
        final FrameLayout gear = circleBtn(R.drawable.ic_p_gear, 44, 24, null, false, null);
        gear.setOnClickListener(v -> openOptions(gear));
        LinearLayout.LayoutParams gp = new LinearLayout.LayoutParams(dp(44), dp(44));
        gp.leftMargin = dp(6);
        ctl.addView(gear, gp);
        ctl.setClipChildren(false); ctl.setClipToPadding(false); presetBox.setClipChildren(false);
        bottom.setClipChildren(false); bottom.setClipToPadding(false); controls.setClipChildren(false); controls.setClipToPadding(false); root.setClipChildren(false);
        bottom.addView(ctl, new LinearLayout.LayoutParams(-1, -2));
        controls.addView(bottom, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        if (phone) {                                                  // phone: pause in the middle of the screen with -10 / +10 beside it
            LinearLayout mid = new LinearLayout(this);
            mid.setOrientation(LinearLayout.HORIZONTAL);
            mid.setGravity(Gravity.CENTER);
            FrameLayout bk = skipBtn(false), fw = skipBtn(true);
            LinearLayout.LayoutParams sp1 = new LinearLayout.LayoutParams(dp(64), dp(64)); sp1.rightMargin = dp(30);
            LinearLayout.LayoutParams sp2 = new LinearLayout.LayoutParams(dp(64), dp(64)); sp2.leftMargin = dp(30);
            mid.addView(bk, sp1);
            mid.addView(play, new LinearLayout.LayoutParams(dp(84), dp(84)));
            mid.addView(fw, sp2);
            controls.addView(mid, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
        }
        root.addView(controls, new FrameLayout.LayoutParams(-1, -1));

        // buffering spinner + quick seek flash
        spinner = new Spin(this);
        spinner.setVisibility(View.GONE);
        root.addView(spinner, new FrameLayout.LayoutParams(dp(96), dp(96), Gravity.CENTER));
        flashTx = text("", 22, true);
        flashTx.setPadding(dp(22), dp(12), dp(22), dp(12));
        flashTx.setBackground(shape(false, 0xAA000000, 0, 0, 30));
        flashTx.setVisibility(View.GONE);
        FrameLayout.LayoutParams fl = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL | Gravity.TOP);
        fl.topMargin = dp(90);
        root.addView(flashTx, fl);

        menuLayer = new FrameLayout(this);
        menuLayer.setVisibility(View.GONE);
        root.addView(menuLayer, new FrameLayout.LayoutParams(-1, -1));

        errLayer = new FrameLayout(this);
        errLayer.setVisibility(View.GONE);
        errLayer.setBackgroundColor(0xE6000000);
        errLayer.setClickable(true);
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(34), dp(30), dp(34), dp(28));
        GradientDrawable cbg = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{0xFF241C3F, 0xFF0F0F18});
        cbg.setCornerRadius(dp(26)); cbg.setStroke(dp(1), 0x33FFFFFF);
        card.setBackground(cbg);
        TextView et = text("This source can't be played", 22, true);
        errMsg = text("", 16, false);
        errMsg.setSingleLine(false); errMsg.setAlpha(.85f);
        errMsg.setPadding(0, dp(10), 0, 0);
        errCode = text("", 12, false);
        errCode.setAlpha(.5f); errCode.setPadding(0, dp(8), 0, dp(22));
        LinearLayout btns = new LinearLayout(this);
        btns.setOrientation(LinearLayout.HORIZONTAL);
        TextView[] hold = new TextView[1];
        LinearLayout nextB = pill(R.drawable.ic_p_play, "Try next source (6)", v -> failAndLeave(true), hold);
        errNextLabel = hold[0]; errNextBtn = nextB;
        LinearLayout backB = pill(R.drawable.ic_p_back, "Back to sources", v -> failAndLeave(false), null);
        LinearLayout otherB = pill(R.drawable.ic_p_speed, "Open in another app", v -> openElsewhere(), null);
        btns.addView(nextB); btns.addView(otherB); btns.addView(backB);
        card.addView(et); card.addView(errMsg); card.addView(errCode); card.addView(btns);
        errLayer.addView(card, new FrameLayout.LayoutParams(dp(720), -2, Gravity.CENTER));
        root.addView(errLayer, new FrameLayout.LayoutParams(-1, -1));
        nextLayer = new FrameLayout(this);
        nextLayer.setVisibility(View.GONE);
        root.addView(nextLayer, new FrameLayout.LayoutParams(-1, -1));
        segBtn = new TextView(this);
        segBtn.setTextColor(Color.WHITE); segBtn.setTextSize(phone ? 14 : 15); segBtn.setTypeface(Typeface.DEFAULT_BOLD);
        segBtn.setGravity(Gravity.CENTER); segBtn.setPadding(dp(22), dp(7), dp(22), dp(7));
        segBtn.setBackground(shape(false, 0x73000000, 0, 0, 12));                      // see-through over the picture
        segBtn.setFocusable(true); segBtn.setClickable(true);
        segBtn.setOnFocusChangeListener((v, f) -> segBtn.setBackground(f ? accentShape(false, 0xF0, 12) : shape(false, 0x73000000, 0, 0, 12)));   // focused: the accent gradient, no border
        segBtn.setOnClickListener(v -> doSegment());
        segBtn.setVisibility(View.GONE);
        FrameLayout.LayoutParams sbp = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.END);
        sbp.rightMargin = dp(48); sbp.bottomMargin = dp(phone ? 28 : 40);                  // controls hidden: down at the bottom
        root.addView(segBtn, sbp);

        final android.view.GestureDetector gd = new android.view.GestureDetector(this, new android.view.GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent e) { return true; }
            @Override public boolean onSingleTapUp(MotionEvent e) { if (controlsOn && !menuOn) { hideControls(); tapHid = true; return true; } return false; }
            @Override public boolean onSingleTapConfirmed(MotionEvent e) { if (tapHid) { tapHid = false; return true; } if (!controlsOn && !menuOn && !errOn && !nextOn) showControls(playBtn); return true; }
            @Override public boolean onDoubleTap(MotionEvent e) {                // controls hidden: double tap the left / right side to skip back / forward
                tapHid = false;
                if (controlsOn || menuOn || errOn || nextOn) return false;
                float x = e.getX() / Math.max(1, root.getWidth());
                if (x < .4f) seekBy(-skipMs); else if (x > .6f) seekBy(skipMs); else togglePlay();
                return true;
            }
        });
        root.setOnTouchListener((v, ev) -> gd.onTouchEvent(ev));
    }


    private static final int[] SUB_COLORS = {0xFFFFFFFF, 0xFFFFE066, 0xFF22D3EE};
    private static final String[] SUB_COLOR_NAMES = {"White", "Yellow", "Cyan"};
    private static final String[] SUB_BG_NAMES = {"None", "Box"};
    private static final String[] SUB_EDGE_NAMES = {"Outline", "Shadow", "None"};

    private void styleSubtitles() {
        SubtitleView sv = view.getSubtitleView();
        if (sv == null) return;
        sv.setApplyEmbeddedStyles(false);
        sv.setApplyEmbeddedFontSizes(false);
        int edge = prefs.getInt("subEdge", 0);
        int edgeType = edge == 0 ? CaptionStyleCompat.EDGE_TYPE_OUTLINE : edge == 1 ? CaptionStyleCompat.EDGE_TYPE_DROP_SHADOW : CaptionStyleCompat.EDGE_TYPE_NONE;
        sv.setStyle(new CaptionStyleCompat(SUB_COLORS[prefs.getInt("subColor", 0)], prefs.getInt("subBg", 0) == 1 ? 0xB3000000 : Color.TRANSPARENT,
                Color.TRANSPARENT, edgeType, Color.BLACK, Typeface.DEFAULT_BOLD));
        sv.setBottomPaddingFraction(0.09f);
        sv.setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * SUB_SCALES[prefs.getInt("subSize", 1)]);
    }

    private static String fmt(long ms) {
        long s = Math.max(0, ms) / 1000, h = s / 3600, m = (s % 3600) / 60, x = s % 60;
        return h > 0 ? String.format(Locale.US, "%d:%02d:%02d", h, m, x) : String.format(Locale.US, "%d:%02d", m, x);
    }

    private void refreshProgress() {
        if (player == null || seekPending || seek == null) return;
        long d = player.getDuration();
        if (d != C.TIME_UNSET && d > 0) {
            seek.setMax((int) Math.min(d, Integer.MAX_VALUE));
            durTx.setText("\u2212" + fmt(d - Math.max(0, player.getCurrentPosition())));
        }
        seek.setProgress((int) Math.min(Math.max(0, player.getCurrentPosition()), seek.getMax()));
        seek.setSecondaryProgress((int) Math.min(Math.max(0, player.getBufferedPosition()), seek.getMax()));
        posTx.setText(fmt(player.getCurrentPosition()));
        long cp = player.getCurrentPosition();
        if (overChip != null && !overDone && cp > startMsIn + 90000) { overDone = true; overChip.setVisibility(View.GONE); }
        creditsCheck(cp);
        updateSegments(cp);
    }

    private void flash(String t) { flash(t, 900); }
    private void flash(String t, long ms) {
        flashTx.setText(t);
        flashTx.setVisibility(View.VISIBLE);
        handler.removeCallbacks(flashHide);
        handler.postDelayed(flashHide, ms);
    }

    private void seekBy(long delta) {
        if (player == null) return;
        long d = player.getDuration();
        long t = player.getCurrentPosition() + delta;
        if (d != C.TIME_UNSET && d > 0) t = Math.min(t, d - 500);
        seekTo = Math.max(0, t); seekAt = System.currentTimeMillis();
        player.seekTo(seekTo);
        refreshProgress();
        showThumbs(Math.max(0, t)); handler.removeCallbacks(thumbHide); handler.postDelayed(thumbHide, 1800);
        flash(delta < 0 ? "\u2212" + Math.abs(delta / 1000) + " s" : "+" + (delta / 1000) + " s");
        scheduleHide();
    }

    private void togglePlay() {
        if (player == null) return;
        if (player.isPlaying()) player.pause(); else { player.play(); quickHideUntil = System.currentTimeMillis() + 1500; }   // pressing play with the controls up: they get out of the way almost at once
        scheduleHide();
    }
    private long quickHideUntil = 0;

    private void showControls(View focus) {
        if (menuOn) return;
        if (seek != null && player != null && player.isPlaying() && startPos >= 0 && player.getCurrentPosition() - startPos > (ownLink() ? 3000 : 20000)) thumbWarm();   // never while the video is starting: the player gets the connection to itself
        controlsOn = true;
        segLift(true);
        controls.setVisibility(View.VISIBLE);
        controls.animate().alpha(1f).setDuration(180).start();
        if (focus != null) focus.requestFocus();
        scheduleHide();
    }

    /** Skip intro sits at the bottom; with the controls up it slides above them */
    private void segLift(boolean up) {
        if (segBtn == null) return;
        float to = up ? -dp(phone ? 82 : 110) : 0f;
        if (segBtn.getTranslationY() == to) return;
        segBtn.animate().translationY(to).setDuration(240).setInterpolator(new android.view.animation.DecelerateInterpolator(1.6f)).start();
    }

    private void hideControls() {
        segLift(false);
        controlsOn = false;
        thumbHide.run();
        handler.removeCallbacks(hideRun);
        controls.animate().alpha(0f).setDuration(180).withEndAction(() -> { if (!controlsOn) controls.setVisibility(View.GONE); }).start();
    }

    private void scheduleHide() {
        handler.removeCallbacks(hideRun);
        if (scrubbing) return;                                              // the bar stays while you pick a spot
        if (controlsOn) handler.postDelayed(hideRun, System.currentTimeMillis() < quickHideUntil ? 700 : 4500);
    }

    /* ---- menus ---- */
    private interface Pick { void on(int index); }


    private void closeMenu() {
        if (!menuOn) return;
        if (delayDirty) applyDelay();
        menuOn = false;
        menuLayer.removeAllViews();
        menuLayer.setVisibility(View.GONE);
        controls.setVisibility(View.VISIBLE);
        controls.setAlpha(1f);
        controlsOn = true;
        if (menuOpener != null) menuOpener.requestFocus();
        scheduleHide();
    }

    private static class TrackRef { Tracks.Group g; int idx; String label; boolean sel; }

    private List<TrackRef> tracksOf(int type) {
        List<TrackRef> out = new ArrayList<>();
        if (player == null) return out;
        int n = 0;
        for (Tracks.Group g : player.getCurrentTracks().getGroups()) {
            if (g.getType() != type) continue;
            for (int i = 0; i < g.length; i++) {
                if (!g.isTrackSupported(i)) continue;
                n++;
                Format f = g.getTrackFormat(i);
                String label = f.label;
                if (label == null || label.isEmpty() || label.equalsIgnoreCase(f.language == null ? "" : f.language)) {
                    label = ownName(f);
                    if (label == null || label.isEmpty()) label = (type == C.TRACK_TYPE_AUDIO ? "Audio " : "Track ") + n;
                }
                if (type == C.TRACK_TYPE_AUDIO && f.channelCount > 2) label += f.channelCount == 6 ? " \u00b7 5.1" : f.channelCount == 8 ? " \u00b7 7.1" : "";
                TrackRef t = new TrackRef();
                t.g = g; t.idx = i; t.label = label; t.sel = g.isTrackSelected(i);
                out.add(t);
            }
        }
        return out;
    }


    /** a language in its own words: English, Français, Español (Latino / España when the track says), not the TV's language */
    private static String ownName(Format f) {
        if (f.language == null || f.language.isEmpty() || "und".equals(f.language)) return null;
        String k = langKey(f);
        if ("es-lat".equals(k)) return "Espa\u00f1ol (Latino)";
        if ("es-es".equals(k)) return "Espa\u00f1ol (Espa\u00f1a)";
        try {
            Locale l = new Locale(norm2(f.language));
            String n = l.getDisplayLanguage(l);
            if (n == null || n.isEmpty() || n.equalsIgnoreCase(f.language)) return null;
            return n.substring(0, 1).toUpperCase(l) + n.substring(1);
        } catch (Exception e) { return null; }
    }

    private void applyTrack(int type, List<TrackRef> refs, int idx) {
        final boolean text = type == C.TRACK_TYPE_TEXT;
        TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
        if (text && idx == 0) {
            b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true);
            b.clearOverridesOfType(C.TRACK_TYPE_TEXT);
        } else {
            TrackRef t = refs.get(idx - (text ? 1 : 0));
            b.setTrackTypeDisabled(type, false);
            b.setOverrideForType(new TrackSelectionOverride(t.g.getMediaTrackGroup(), t.idx));
        }
        player.setTrackSelectionParameters(b.build());
    }

    /* ---- audio languages: English, Français, Español (Latino) ---- */
    private static final Pattern P_LAT = Pattern.compile("latino|latinoam|latam|\\blat\\b|m[eé]xic|419|am[eé]rica|\\bes[-_]?mx\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern P_CAST = Pattern.compile("castellano|castilian|espa[nñ]a|spain|\\bes[-_]es\\b|\\bcast\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern P_EN = Pattern.compile("english|anglais|ingl[eé]s|\\beng?\\b|\\ben[-_](us|gb|uk)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern P_FR = Pattern.compile("fran[cç]ais|francais|french|truefrench|qu[eé]b[eé]c|\\bvf[fqi2]?\\b|\\bvo?f\\b|\\bfre\\b|\\bfra\\b|\\bfr\\b|\\bfr[-_](fr|ca)\\b|\\bqc\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern P_ES = Pattern.compile("espa[nñ]ol|espanol|spanish|\\bspa\\b|\\besp?\\b", Pattern.CASE_INSENSITIVE);
    private static final String[] LANGS = {"en", "fr", "es"};

    /** what a track is: en, fr, es-lat (Latin American), es-es (Spain), es (which Spanish isn't said), or its own language code */
    private static String langKey(Format f) {
        String code = f.language == null ? "" : f.language.toLowerCase(Locale.ROOT).replace('_', '-');
        String lab = f.label == null ? "" : f.label;
        int dash = code.indexOf('-');
        String base = dash > 0 ? code.substring(0, dash) : code, reg = dash > 0 ? code.substring(dash + 1) : "";
        if (base.equals("und") || base.equals("mul") || base.equals("zxx")) base = "";
        if (base.isEmpty()) {                                                // no language code: the label says it
            if (P_LAT.matcher(lab).find() && P_ES.matcher(lab).find() || lab.toLowerCase(Locale.ROOT).contains("latino")) return "es-lat";
            if (P_CAST.matcher(lab).find()) return "es-es";
            if (P_ES.matcher(lab).find()) return "es";
            if (P_FR.matcher(lab).find()) return "fr";
            if (P_EN.matcher(lab).find()) return "en";
            return "und";
        }
        if (base.equals("en") || base.equals("eng")) return "en";
        if (base.equals("fr") || base.equals("fre") || base.equals("fra")) return "fr";
        if (base.equals("es") || base.equals("spa")) {
            if (P_LAT.matcher(lab).find() || reg.equals("419") || reg.equals("mx") || reg.equals("us") || reg.equals("ar") || reg.equals("co") || reg.equals("cl") || reg.equals("pe") || reg.equals("ve")) return "es-lat";
            if (P_CAST.matcher(lab).find() || reg.equals("es")) return "es-es";
            return "es";
        }
        return base;
    }
    private static String langName(String k) { return "en".equals(k) ? "English" : "fr".equals(k) ? "Français" : "es".equals(k) ? "Español (Latino)" : k; }
    /** a track with no language at all, alone in its file: the language its source is tagged with (an untagged release is English) */
    private String keyOf(TrackRef t, int count) {
        String k = langKey(t.g.getTrackFormat(t.idx));
        if (!"und".equals(k)) return k;
        Set<String> tg = srcTags(); if (tg == null) return k;
        Set<String> ls = new HashSet<>();
        for (String x : tg) if (x.equals("en") || x.equals("fr") || x.startsWith("es")) ls.add(x);
        boolean multi = tg.contains("multi");
        if (ls.size() == 1 && (!multi || count == 1)) return ls.iterator().next();   // a French release: its unlabelled tracks are French
        if (ls.isEmpty() && !multi && count == 1) return "en";                        // an untagged release with one track: English
        return k;
    }
    /** what the source playing now says it has (from its name), null if unknown */
    private Set<String> srcTags() {
        JSONObject tags = langAlts.optJSONObject("tags"); JSONArray tg = tags == null ? null : tags.optJSONArray(streamUrl);
        if (tg == null) return null;
        Set<String> out = new HashSet<>(); for (int i = 0; i < tg.length(); i++) out.add(tg.optString(i, ""));
        return out;
    }
    /** this file's tracks that say no language at all (described ones left out) */
    private List<TrackRef> undTracks(List<TrackRef> aud) {
        List<TrackRef> out = new ArrayList<>();
        for (TrackRef t : aud) if (!isDescribed(t.label) && "und".equals(keyOf(t, aud.size()))) out.add(t);
        return out;
    }
    /** no track says it is this language, but the source does and some tracks say nothing: it is probably one of them */
    private boolean langMaybe(List<TrackRef> aud, String want) {
        if (langTrack(aud, want) != null || undTracks(aud).isEmpty()) return false;
        Set<String> tg = srcTags(); if (tg == null) return false;
        if ("en".equals(want)) return tg.contains("en") || !(tg.contains("fr") || tg.contains("es") || tg.contains("es-lat") || tg.contains("es-es"));
        if ("es".equals(want)) return tg.contains("es-lat") || tg.contains("es");
        return tg.contains(want);
    }
    /** an unlabelled track: the next one each time (you tell by ear) */
    private void cycleUnd(List<TrackRef> aud) {
        List<TrackRef> u = undTracks(aud); if (u.isEmpty()) return;
        int cur = -1; for (int i = 0; i < u.size(); i++) if (u.get(i).sel) cur = i;
        int nx = (cur + 1) % u.size(); selectTrack(u.get(nx));
        flash("Unlabelled track " + (nx + 1) + " of " + u.size() + (u.size() > 1 ? ": choose again for the next one" : ""), 2600);
    }
    private TrackRef langTrack(String want) { return langTrack(tracksOf(C.TRACK_TYPE_AUDIO), want); }
    /** the track for a language in this file: for Spanish a Latino one, else one that doesn't say which (never Spain's); null if none */
    private TrackRef langTrack(List<TrackRef> aud, String want) {
        TrackRef best = null; int bestRank = 9;
        for (TrackRef t : aud) {
            if (isDescribed(t.label)) continue;
            String k = keyOf(t, aud.size());
            int r = "es".equals(want) ? ("es-lat".equals(k) ? 0 : "es".equals(k) ? 1 : 9) : want.equals(k) ? 0 : 9;
            if (r < bestRank) { bestRank = r; best = t; }
        }
        return best;
    }
    private boolean langUnsure(TrackRef t) { return t != null && "es".equals(keyOf(t, tracksOf(C.TRACK_TYPE_AUDIO).size())); }
    private void selectTrack(TrackRef t) {
        TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
        b.setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false);
        b.setOverrideForType(new TrackSelectionOverride(t.g.getMediaTrackGroup(), t.idx));
        player.setTrackSelectionParameters(b.build());
    }
    /** sources tagged with a language that haven't been tried yet */
    private int langLeft(String want) {
        JSONArray c = langAlts.optJSONArray(want); int n = 0;
        if (c != null) for (int i = 0; i < c.length(); i++) { JSONObject o = c.optJSONObject(i); String u = o == null ? "" : o.optString("url", ""); if (!u.isEmpty() && !u.equals(streamUrl) && !langTried.contains(u) && !Boolean.FALSE.equals(verdict(u, want))) n++; }
        return n;
    }
    /** a source not tried yet whose file was read and really has the language */
    private boolean langSure(String want) {
        JSONArray c = langAlts.optJSONArray(want);
        if (c != null) for (int i = 0; i < c.length(); i++) { JSONObject o = c.optJSONObject(i); String u = o == null ? "" : o.optString("url", ""); if (!u.isEmpty() && !u.equals(streamUrl) && !langTried.contains(u) && Boolean.TRUE.equals(verdict(u, want))) return true; }
        return false;
    }
    /** the viewer (or the profile) wants this language: this file's track if it has one, otherwise the next source tagged with it */
    private void wantAudio(String want, boolean auto) {
        if (player == null) return;
        TrackRef t = langTrack(want);
        if (t != null) { selectTrack(t); if (!auto) flash(langName(want) + (langUnsure(t) ? " · unverified" : ""), 1400); return; }
        List<TrackRef> aud = tracksOf(C.TRACK_TYPE_AUDIO);
        if (langMaybe(aud, want)) { if (!auto) cycleUnd(aud); return; }             // the source has it, its tracks just aren't labelled
        wantLang = want; wantAuto = auto; langTried.clear();
        langHomeUrl = streamUrl;
        TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();   // the next file opens straight on it
        b.clearOverridesOfType(C.TRACK_TYPE_AUDIO); b.setPreferredAudioLanguage(want);
        player.setTrackSelectionParameters(b.build());
        langNext();
    }
    /** the next source for the language being looked for; none left: back to the one we started from */
    private void langNext() {
        String want = wantLang; if (want == null || player == null) return;
        JSONArray c = langAlts.optJSONArray(want); String next = null; boolean ver = true;
        for (int pass = 0; pass < 2 && next == null && c != null; pass++)                // a source whose file was read and has it, then the ones not read yet
            for (int i = 0; i < c.length() && next == null; i++) {
                JSONObject o = c.optJSONObject(i); String u = o == null ? "" : o.optString("url", "");
                if (u.isEmpty() || u.equals(streamUrl) || langTried.contains(u) || langTried.size() >= 4) continue;
                Boolean v = verdict(u, want);
                if (Boolean.FALSE.equals(v) || (pass == 0) != Boolean.TRUE.equals(v)) continue;
                next = u; ver = o.optInt("v", 1) == 1 || Boolean.TRUE.equals(v);
            }
        long pos = Math.max(0L, player.getCurrentPosition()), dur = player.getDuration();
        if (next == null) {
            wantLang = null; recovering = false;
            AppLog.add("AUDIO", "no source with " + want + " (" + langTried.size() + " tried)");
            flash("No " + langName(want) + " audio found for this title", 2600);
            if (langHomeUrl != null && !langHomeUrl.equals(streamUrl)) { langFromPos = pos; langFromDur = dur == C.TIME_UNSET ? 0 : dur; reload(pos, langHomeUrl); }
            return;
        }
        langTried.add(next); langUnverified = !ver;
        langFromPos = pos; langFromDur = dur == C.TIME_UNSET ? 0 : dur;
        AppLog.add("AUDIO", "looking for " + want + ": source " + langTried.size() + (ver ? "" : " (unverified)") + " at " + pos / 1000 + " s");
        flash((wantAuto ? "Finding " : "Switching to ") + langName(want) + "…", 3000);
        retries = 0; recovering = true; spinner.setVisibility(View.VISIBLE); if (!menuOn) hideControls();
        reload(pos, next);
    }
    /** tracks known: is the language there? (start of the video: the profile's language; after a source change: the one looked for) */
    private void langCheck() {
        if (player == null || tracksOf(C.TRACK_TYPE_AUDIO).isEmpty()) return;
        if (!streamUrl.equals(probeNoted)) {                                            // this file's real languages: remembered for next time
            probeNoted = streamUrl; List<Format> fs = new ArrayList<>();
            for (TrackRef t : tracksOf(C.TRACK_TYPE_AUDIO)) fs.add(t.g.getTrackFormat(t.idx));
            try { probeSave(streamUrl, keysOf(streamUrl, fs)); } catch (Exception ignored) { }
        }
        if (wantLang != null) {
            if (langTried.isEmpty() || !langTried.contains(streamUrl)) return;     // still the old file's tracks
            TrackRef t = langTrack(wantLang);
            if (t == null && langMaybe(tracksOf(C.TRACK_TYPE_AUDIO), wantLang)) {
                String w = wantLang; wantLang = null; recovering = false;
                AppLog.add("AUDIO", "source says " + w + ", its tracks aren't labelled: kept");
                flash(langName(w) + " · unlabelled track: change it in Other… if it isn't this one", 3500);
                return;
            }
            if (t == null) { AppLog.add("AUDIO", "this source has no " + wantLang + " track after all"); langNext(); return; }
            selectTrack(t);
            String w = wantLang; wantLang = null; recovering = false;
            flash(langName(w) + (langUnsure(t) || langUnverified ? " · unverified" : ""), 1800);
            return;
        }
        if (wantChecked || audioWant.isEmpty()) return;
        wantChecked = true;
        TrackRef t = langTrack(audioWant);
        if (t != null) { if (!t.sel) selectTrack(t); return; }                   // a file with both Spanishes: the Latino one
        if (langMaybe(tracksOf(C.TRACK_TYPE_AUDIO), audioWant)) return;            // the source has it in a track that isn't labelled: keep it
        if (audioAuto && langLeft(audioWant) > 0) { AppLog.add("AUDIO", "no " + audioWant + " track in this source: looking for one"); wantAudio(audioWant, true); }
    }
    /* ---- other sources' real audio tracks, read in the background while you watch (only files Real-Debrid has ready: reading
       one adds it to your Real-Debrid list, like playing it would). Remembered on this device, so a language is only offered from a
       source that really has it, and switching goes straight to one that does ---- */
    private final java.util.concurrent.ExecutorService probePool = Executors.newSingleThreadExecutor();
    private boolean probing = false; private int probeCount = 0;
    private final Set<String> probeTried = new HashSet<>();
    private String probeNoted = null;
    private static final Pattern P_HASH = Pattern.compile("([0-9a-fA-F]{40})");
    private static String probeKey(String url) {
        Matcher m = P_HASH.matcher(url);
        if (m.find()) { String t = url.replaceAll("/+$", ""); return m.group(1).toLowerCase(Locale.ROOT) + ":" + t.substring(t.lastIndexOf('/') + 1); }   // the torrent and its file: stable even if the link changes
        return "u" + Integer.toHexString(url.hashCode());
    }
    private SharedPreferences probePrefs() { return getSharedPreferences("audioProbe", MODE_PRIVATE); }
    /** the languages a source's file really has (en, fr, es-lat, es, es-es, und…), null if never read */
    private Set<String> probed(String url) {
        String v = probePrefs().getString(probeKey(url), null); if (v == null) return null;
        int bar = v.indexOf('|'); long at = 0; try { at = Long.parseLong(v.substring(0, bar)); } catch (Exception ignored) { }
        if (System.currentTimeMillis() - at > 60L * 86400000L) return null;           // two months: read it again
        Set<String> out = new HashSet<>(); for (String x : v.substring(bar + 1).split(",")) if (!x.isEmpty()) out.add(x);
        return out;
    }
    private void probeSave(String url, Set<String> langs) {
        SharedPreferences sp = probePrefs();
        SharedPreferences.Editor e = sp.edit();
        if (sp.getAll().size() > 1500) e.clear();                                       // rarely: start over rather than grow forever
        e.putString(probeKey(url), System.currentTimeMillis() + "|" + TextUtils.join(",", langs)).apply();
    }
    /** true: the file has the language; false: it was read and doesn't; null: unknown (not read, or tracks that say nothing) */
    private Boolean verdict(String url, String want) {
        Set<String> l = probed(url); if (l == null) return null;
        boolean has = "es".equals(want) ? (l.contains("es-lat") || l.contains("es")) : l.contains(want);
        if (has) return Boolean.TRUE;
        return l.contains("und") ? null : Boolean.FALSE;
    }
    /** the languages of a list of audio formats; a lone track that says nothing takes the language its source is tagged with */
    private Set<String> keysOf(String url, List<Format> fs) {
        Set<String> out = new HashSet<>();
        for (Format f : fs) { if (isDescribed(f.label)) continue; out.add(langKey(f)); }
        if (fs.size() == 1 && out.contains("und")) {
            JSONObject tags = langAlts.optJSONObject("tags"); JSONArray tg = tags == null ? null : tags.optJSONArray(url);
            if (tg != null) {
                Set<String> ls = new HashSet<>(); boolean multi = false;
                for (int i = 0; i < tg.length(); i++) { String x = tg.optString(i, ""); if (x.equals("multi")) multi = true; else if (x.equals("en") || x.equals("fr") || x.startsWith("es")) ls.add(x); }
                if (ls.size() == 1 && !multi) { out.remove("und"); out.add(ls.iterator().next()); }
                else if (ls.isEmpty() && !multi && tg.length() == 0) { out.remove("und"); out.add("en"); }
            }
        }
        return out;
    }
    /** every 5 s while playing: read the next source worth knowing about (a language this file lacks, a ready one), one at a time */
    private void probeTick() {
        if (probing || probeCount >= 9 || player == null || !player.isPlaying() || wantLang != null || startPos < 0 || player.getCurrentPosition() - startPos < 20000) return;
        List<TrackRef> aud = tracksOf(C.TRACK_TYPE_AUDIO); if (aud.isEmpty()) return;
        String url = null;
        for (int round = 0; round < 3 && url == null; round++)                          // the best of each missing language first, then the next ones
            for (String L : LANGS) {
                if (url != null || langTrack(aud, L) != null) continue;
                JSONArray c = langAlts.optJSONArray(L); if (c == null) continue;
                int seen = 0;
                for (int i = 0; i < c.length() && url == null; i++) {
                    JSONObject o = c.optJSONObject(i); String u = o == null ? "" : o.optString("url", "");
                    if (u.isEmpty() || o.optInt("c", 0) != 1 || u.equals(streamUrl)) continue;
                    if (seen++ != round) continue;
                    if (!probeTried.contains(u) && probed(u) == null) url = u;
                }
            }
        if (url == null) return;
        final String u = url; probing = true; probeCount++; probeTried.add(u);
        try {
            probePool.execute(() -> {
                Set<String> res = null; long t0 = System.currentTimeMillis();
                try {
                    String f = resolveFinal(u);
                    if (DEAD.equals(f)) res = new HashSet<>(Collections.singletonList("none"));       // packed in an archive: nothing to play
                    else {
                        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory().setUserAgent(UA).setAllowCrossProtocolRedirects(true).setConnectTimeoutMs(15000).setReadTimeoutMs(20000);
                        androidx.media3.exoplayer.MetadataRetriever r = new androidx.media3.exoplayer.MetadataRetriever.Builder(null, MediaItem.fromUri(f == null ? u : f))
                                .setMediaSourceFactory(new DefaultMediaSourceFactory(new DefaultDataSource.Factory(this, http), new DefaultExtractorsFactory())).build();
                        try {
                            androidx.media3.exoplayer.source.TrackGroupArray g = r.retrieveTrackGroups().get(30, java.util.concurrent.TimeUnit.SECONDS);
                            List<Format> fs = new ArrayList<>();
                            for (int i = 0; i < g.length; i++) { androidx.media3.common.TrackGroup tg = g.get(i); if (tg.type == C.TRACK_TYPE_AUDIO) for (int j = 0; j < tg.length; j++) fs.add(tg.getFormat(j)); }
                            res = keysOf(u, fs);
                        } finally { r.close(); }
                    }
                } catch (Throwable e) { AppLog.add("AUDIO", "couldn't read a source's tracks: " + e.getClass().getSimpleName()); }
                final Set<String> out = res; final long ms = System.currentTimeMillis() - t0;
                runOnUiThread(() -> {
                    probing = false;
                    if (out == null) return;
                    probeSave(u, out);
                    AppLog.add("AUDIO", "source tracks read in " + ms / 1000 + " s: " + (out.isEmpty() ? "no audio" : TextUtils.join(", ", out)));
                });
            });
        } catch (Exception e) { probing = false; }
    }

    /** the audio column of Other…: the three languages first (here, another source, or not found), then this file's other tracks */
    private static class ARow { String label; TrackRef t; String lang; boolean sel, none, maybe; }
    private List<ARow> audioRows() {
        List<ARow> rows = new ArrayList<>();
        List<TrackRef> aud = tracksOf(C.TRACK_TYPE_AUDIO);
        Set<TrackRef> used = new HashSet<>();
        for (String k : LANGS) {
            ARow r = new ARow(); r.lang = k; r.t = langTrack(aud, k);
            if (r.t != null) { used.add(r.t); r.sel = r.t.sel; r.label = langName(k) + ("es".equals(keyOf(r.t, aud.size())) ? " · unverified" : ""); }
            else if (langMaybe(aud, k)) { r.maybe = true; r.label = langName(k) + " · unlabelled track"; }
            else if (langLeft(k) > 0) r.label = langName(k) + (langSure(k) ? " · from another source ✓" : " · from another source");
            else { r.label = langName(k) + " · not found"; r.none = true; }
            rows.add(r);
        }
        for (TrackRef t : aud) {
            if (used.contains(t)) continue;
            ARow r = new ARow(); r.t = t; r.sel = t.sel; r.label = t.label; rows.add(r);
        }
        return rows;
    }

    /* ---- quick audio/subtitle presets + the full picker ---- */
    private static class Combo { int a, t; String label; boolean sel; }

    /** audio-description ("described video") tracks, such as Radio-Canada's audio0_frdv: kept out of the quick buttons */
    private static boolean isDescribed(String l) {
        if (l == null) return false;
        String x = l.toLowerCase(Locale.ROOT);
        return x.endsWith("dv") || x.contains("description") || x.contains("described") || x.contains("audiodesc");
    }
    private boolean avDefaulted = false;
    /** first time the tracks are known: if the stream has a described-video track, start on the regular one with subtitles on */
    private void defaultRegularAudio() {
        if (avDefaulted || player == null) return;
        List<TrackRef> aud = tracksOf(C.TRACK_TYPE_AUDIO), txt = tracksOf(C.TRACK_TYPE_TEXT);
        if (aud.size() < 2) return;
        int reg = -1; boolean hasDesc = false;
        for (int i = 0; i < aud.size(); i++) { if (isDescribed(aud.get(i).label)) hasDesc = true; else if (reg < 0) reg = i; }
        if (!hasDesc || reg < 0) return;
        avDefaulted = true;
        Combo c = new Combo(); c.a = reg; c.t = txt.isEmpty() || !subsWanted ? -1 : 0;     // the subtitles setting decides, not the audio track
        applyCombo(c);
    }

    private static String shortLabel(String l) { int i = l.indexOf(" \u00b7 "); return i > 0 ? l.substring(0, i) : l; }

    private void updateAvLabel() {
        if (presetBox == null || player == null) return;
        List<TrackRef> aud = tracksOf(C.TRACK_TYPE_AUDIO), txt = tracksOf(C.TRACK_TYPE_TEXT);
        int curA = -1, curT = -1;
        for (int i = 0; i < aud.size(); i++) if (aud.get(i).sel) curA = i;
        for (int j = 0; j < txt.size(); j++) if (txt.get(j).sel) curT = j;
        List<Combo> ps = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int nA = aud.size();
        for (int k = 0; k < nA && ps.size() < 2; k++) {
            int a = (Math.max(curA, 0) + k) % nA;
            String l = shortLabel(aud.get(a).label);
            if (isDescribed(aud.get(a).label) && a != curA) continue;
            if (!seen.add(l)) continue;
            Combo c = new Combo(); c.a = a; c.t = -1; c.label = l; c.sel = a == curA && curT < 0;
            ps.add(c);
        }
        if (!txt.isEmpty()) {
            int a = nA > 0 ? Math.max(curA, 0) : -1;
            if (a >= 0 && isDescribed(aud.get(a).label)) for (int i = 0; i < nA; i++) if (!isDescribed(aud.get(i).label)) { a = i; break; }
            int t = curT >= 0 ? curT : 0;
            if (curT < 0 && a >= 0) t = subsFor(aud.get(a), txt, t);
            Combo c = new Combo(); c.a = a; c.t = t;
            c.label = a >= 0 ? shortLabel(aud.get(a).label) + " with subs" : txt.get(t).label + " subs";
            c.sel = curT >= 0 && (a < 0 || a == curA);
            ps.add(c);
        }
        StringBuilder sig = new StringBuilder();
        for (Combo c : ps) sig.append(c.label).append(c.sel).append('|').append(c.a).append(',').append(c.t).append(';');
        if (sig.toString().equals(presetSig)) return;
        presetSig = sig.toString();
        int fi = -1;
        for (int i = 0; i < presetBox.getChildCount(); i++) if (presetBox.getChildAt(i).hasFocus()) fi = i;
        presets.clear(); presets.addAll(ps);
        presetBox.removeAllViews();
        for (int i = 0; i < ps.size(); i++) {
            final int idx = i;
            presetBox.addView(chip(ps.get(i).label, ps.get(i).sel, v -> { applyCombo(presets.get(idx)); handler.postDelayed(this::updateAvLabel, 350); }));
        }
        if (fi >= 0 && fi < presetBox.getChildCount()) presetBox.getChildAt(fi).requestFocus();
    }

    /** the subtitles that go with an audio track: same language, full ones before forced / SDH, else what was there */
    private static int subsFor(TrackRef a, List<TrackRef> txt, int dflt) {
        Format af = a.g.getTrackFormat(a.idx);
        String al = af.language == null ? "" : af.language.toLowerCase(Locale.ROOT), base = al.contains("-") ? al.substring(0, al.indexOf('-')) : al;
        String name = shortLabel(a.label).toLowerCase(Locale.ROOT);
        int best = -1, bestR = 9;
        for (int j = 0; j < txt.size(); j++) {
            TrackRef t = txt.get(j); Format tf = t.g.getTrackFormat(t.idx);
            String tl = tf.language == null ? "" : tf.language.toLowerCase(Locale.ROOT), tb = tl.contains("-") ? tl.substring(0, tl.indexOf('-')) : tl;
            boolean same = !base.isEmpty() && !"und".equals(base) && (tb.equals(base) || iso3(tb).equals(iso3(base)));
            if (!same && !t.label.toLowerCase(Locale.ROOT).startsWith(name)) continue;
            String lab = t.label.toLowerCase(Locale.ROOT);
            boolean forced = (tf.selectionFlags & C.SELECTION_FLAG_FORCED) != 0 || lab.contains("forced") || lab.contains("forc\u00e9");
            int r = forced ? 2 : lab.contains("sdh") || lab.contains("cc") ? 1 : 0;
            if (r < bestR) { bestR = r; best = j; }
        }
        return best >= 0 ? best : dflt;
    }
    private static final Map<String, String> ISO2 = new HashMap<>();
    /** fr, fre, fra, fr-CA → fr (MKV files mostly use the 3-letter codes, some the old bibliographic ones) */
    private static String norm2(String code) {
        String c = code == null ? "" : code.toLowerCase(Locale.ROOT).replace('_', '-');
        int d = c.indexOf('-'); if (d > 0) c = c.substring(0, d);
        if (c.length() != 3) return c;
        switch (c) { case "fre": return "fr"; case "ger": return "de"; case "chi": return "zh"; case "dut": return "nl"; case "cze": return "cs"; case "gre": return "el"; case "per": return "fa"; case "rum": return "ro"; case "slo": return "sk"; case "ice": return "is"; case "mac": return "mk"; case "may": return "ms"; case "alb": return "sq"; case "arm": return "hy"; case "baq": return "eu"; case "geo": return "ka"; case "wel": return "cy"; default: break; }
        synchronized (ISO2) {
            if (ISO2.isEmpty()) for (String two : Locale.getISOLanguages()) { try { ISO2.put(new Locale(two).getISO3Language(), two); } catch (Exception ignored) { } }
            String two = ISO2.get(c); return two == null ? c : two;
        }
    }
    private static String iso3(String l) { return norm2(l); }

    private void applyCombo(Combo c) {
        List<TrackRef> aud = tracksOf(C.TRACK_TYPE_AUDIO), txt = tracksOf(C.TRACK_TYPE_TEXT);
        TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
        if (c.a >= 0 && c.a < aud.size()) {
            b.setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false);
            b.setOverrideForType(new TrackSelectionOverride(aud.get(c.a).g.getMediaTrackGroup(), aud.get(c.a).idx));
        }
        if (c.t < 0 || c.t >= txt.size()) {
            b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true);
            b.clearOverridesOfType(C.TRACK_TYPE_TEXT);
        } else {
            b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
            b.setOverrideForType(new TrackSelectionOverride(txt.get(c.t).g.getMediaTrackGroup(), txt.get(c.t).idx));
        }
        player.setTrackSelectionParameters(b.build());
    }

    private void fillCol(final LinearLayout list, final List<String> labels, final int sel, final Pick pick) {
        list.removeAllViews();
        if (labels.isEmpty()) {
            TextView none = text("Nothing to choose here", 15, false);
            none.setAlpha(.5f); none.setPadding(dp(16), dp(12), dp(16), dp(12));
            list.addView(none);
            return;
        }
        for (int i = 0; i < labels.size(); i++) {
            final int idx = i;
            LinearLayout r = new LinearLayout(this);
            r.setOrientation(LinearLayout.HORIZONTAL);
            r.setGravity(Gravity.CENTER_VERTICAL);
            r.setPadding(dp(16), dp(13), dp(16), dp(13));
            r.setBackground(fillBg(i == sel ? 0x16FFFFFF : 0x00000000, 0x30FFFFFF, 12, false));
            r.setFocusable(true);
            r.setClickable(true);
            TextView l = text(labels.get(i), 16, i == sel);
            l.setEllipsize(TextUtils.TruncateAt.END);
            r.addView(l, new LinearLayout.LayoutParams(0, -2, 1f));
            if (i == sel) { TextView ck = text("\u2713", 18, true); ck.setTextColor(CYAN); r.addView(ck); }
            r.setOnClickListener(v -> { pick.on(idx); fillCol(list, labels, idx, pick); View n = list.getChildAt(idx); if (n != null) n.requestFocus(); });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
            lp.bottomMargin = dp(3);
            list.addView(r, lp);
        }
    }

    private LinearLayout avColumn(String title, final List<String> labels, int sel, Pick pick) {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        TextView h = text(title, 18, true);
        h.setPadding(dp(14), 0, 0, dp(10));
        col.addView(h);
        ScrollView sc = new ScrollView(this);
        sc.setVerticalScrollBarEnabled(false);
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        sc.addView(list);
        col.addView(sc, new LinearLayout.LayoutParams(-1, dp(280)));
        fillCol(list, labels, sel, pick);
        return col;
    }

    /** Other\u2026: audio and subtitles picked separately from the full lists */
    private void openOther(View opener) {
        menuOpener = opener;
        menuOn = true;
        handler.removeCallbacks(hideRun);
        controls.setVisibility(View.GONE);
        controlsOn = false;
        menuLayer.removeAllViews();
        menuLayer.setVisibility(View.VISIBLE);
        menuLayer.setBackgroundColor(0x99000000);
        menuLayer.setClickable(true);
        menuLayer.setOnClickListener(v -> closeMenu());

        final List<TrackRef> txt = tracksOf(C.TRACK_TYPE_TEXT);
        final List<ARow> arows = audioRows();
        final List<String> al = new ArrayList<>(), tl = new ArrayList<>();
        int asel = 0, tsel = 0;
        for (int i = 0; i < arows.size(); i++) { al.add(arows.get(i).label); if (arows.get(i).sel) asel = i; }
        tl.add("Off");
        for (int i = 0; i < txt.size(); i++) { tl.add(txt.get(i).label); if (txt.get(i).sel) tsel = i + 1; }

        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(26), dp(24), dp(26), dp(22));
        GradientDrawable pbg = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{0xF2161622, 0xF20B0B12});
        pbg.setCornerRadius(dp(28));
        panel.setBackground(pbg);
        panel.setClickable(true);
        LinearLayout cols = new LinearLayout(this);
        cols.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout c1 = avColumn("Audio", al, asel, idx -> {
            ARow r = arows.get(idx);
            if (r.lang != null) langPicked = r.lang;                               // remembered for this title (next episodes, next time)
            if (r.t != null) { selectTrack(r.t); return; }
            if (r.maybe) { cycleUnd(tracksOf(C.TRACK_TYPE_AUDIO)); return; }
            if (r.none) { flash("No " + langName(r.lang) + " audio found for this title", 2200); return; }
            closeMenu(); wantAudio(r.lang, false);
        });
        LinearLayout c2 = avColumn("Subtitles", tl, tsel, idx -> applyTrack(C.TRACK_TYPE_TEXT, txt, idx));
        LinearLayout.LayoutParams l1 = new LinearLayout.LayoutParams(0, -2, 1f); l1.rightMargin = dp(16);
        cols.addView(c1, l1); cols.addView(c2, new LinearLayout.LayoutParams(0, -2, 1f));
        panel.addView(cols);
        menuLayer.addView(panel, new FrameLayout.LayoutParams(dp(820), -2, Gravity.CENTER));
        final ScrollView sc1 = (ScrollView) c1.getChildAt(1), sc2 = (ScrollView) c2.getChildAt(1);
        final int fa = asel, ft = tsel;
        panel.post(() -> {
            LinearLayout la = (LinearLayout) sc1.getChildAt(0), lt = (LinearLayout) sc2.getChildAt(0);
            View f = la.getChildCount() > fa && !al.isEmpty() ? la.getChildAt(fa) : lt.getChildAt(ft);
            if (f != null) f.requestFocus();
        });
    }

    /* ---- option wheel: subtitle sync + style, speed ---- */
    private View chipRow(String title, final String[] names, int cur0, final Pick pick) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        TextView h = text(title, 15, true);
        h.setAlpha(.7f); h.setPadding(dp(6), dp(12), 0, dp(8));
        box.addView(h);
        final LinearLayout chips = new LinearLayout(this);
        chips.setOrientation(LinearLayout.HORIZONTAL);
        final int[] cur = {cur0};
        final Runnable[] paint = new Runnable[1];
        paint[0] = () -> {
            chips.removeAllViews();
            for (int i = 0; i < names.length; i++) {
                final int idx = i;
                chips.addView(chip(names[i], i == cur[0], v -> { cur[0] = idx; pick.on(idx); paint[0].run(); chips.getChildAt(idx).requestFocus(); }));
            }
        };
        paint[0].run();
        box.addView(chips);
        return box;
    }

    private String delayText() {
        return (subDelayMs > 0 ? "+" : "") + String.format(Locale.US, "%.1f", subDelayMs / 1000.0) + " s";
    }

    private View delayRow() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        TextView h = text("Subtitle sync", 15, true);
        h.setAlpha(.7f); h.setPadding(dp(6), dp(4), 0, dp(8));
        box.addView(h);
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        r.setGravity(Gravity.CENTER_VERTICAL);
        final TextView val = text(delayText(), 17, true);
        val.setGravity(Gravity.CENTER);
        final long[] steps = {-500, -100, 100, 500};
        String[] names = {"\u22120.5", "\u22120.1", "+0.1", "+0.5"};
        for (int i = 0; i < 4; i++) {
            if (i == 2) { LinearLayout.LayoutParams vp = new LinearLayout.LayoutParams(dp(90), -2); r.addView(val, vp); }
            final long st = steps[i];
            r.addView(chip(names[i], false, v -> { subDelayMs += st; syncUser = true; val.setText(delayText()); markDelay(); }));   // set by hand: auto-sync stays out of it
        }
        r.addView(chip("Reset", false, v -> { subDelayMs = 0; subRatio = 1.0; syncUser = true; val.setText(delayText()); markDelay(); }));
        box.addView(r);
        if (autoSync && !subCfgs.isEmpty()) {                               // what auto-sync is doing
            TextView n = text(syncLine(), 13, false);
            n.setAlpha(.6f); n.setPadding(dp(6), dp(8), 0, 0);
            box.addView(n);
        }
        if (subCfgs.isEmpty()) {
            TextView n = text("Sync works with downloaded subtitles, not ones built into the video", 13, false);
            n.setAlpha(.5f); n.setPadding(dp(6), dp(8), 0, 0);
            box.addView(n);
        }
        return box;
    }

    private void markDelay() {
        if (ownOn) { applyDelay(); return; }                                // drawn by the app: shows at once, nothing to wait for
        delayDirty = true;
        handler.removeCallbacks(delayRun);
        handler.postDelayed(delayRun, 1200);
    }

    private void openOptions(View opener) {
        menuOpener = opener;
        menuOn = true;
        handler.removeCallbacks(hideRun);
        controls.setVisibility(View.GONE);
        controlsOn = false;
        menuLayer.removeAllViews();
        menuLayer.setVisibility(View.VISIBLE);
        menuLayer.setBackgroundColor(0x99000000);
        menuLayer.setClickable(true);
        menuLayer.setOnClickListener(v -> closeMenu());
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(26), dp(22), dp(26), dp(18));
        GradientDrawable pbg = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{0xF2161622, 0xF20B0B12});
        pbg.setCornerRadius(dp(28));
        panel.setBackground(pbg);
        panel.setClickable(true);
        TextView ttl = text("Options", 20, true);
        ttl.setPadding(dp(6), 0, 0, dp(6));
        panel.addView(ttl);
        ScrollView sc = new ScrollView(this);
        sc.setVerticalScrollBarEnabled(false);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        sc.addView(col);
        col.addView(delayRow());
        col.addView(chipRow("Subtitle size", SUB_NAMES, prefs.getInt("subSize", 1), i -> { prefs.edit().putInt("subSize", i).apply(); styleSubtitles(); }));
        col.addView(chipRow("Subtitle color", SUB_COLOR_NAMES, prefs.getInt("subColor", 0), i -> { prefs.edit().putInt("subColor", i).apply(); styleSubtitles(); }));
        col.addView(chipRow("Background", SUB_BG_NAMES, prefs.getInt("subBg", 0), i -> { prefs.edit().putInt("subBg", i).apply(); styleSubtitles(); }));
        col.addView(chipRow("Edge", SUB_EDGE_NAMES, prefs.getInt("subEdge", 0), i -> { prefs.edit().putInt("subEdge", i).apply(); styleSubtitles(); }));
        String[] sp = new String[SPEEDS.length];
        int si = 2;
        for (int i = 0; i < SPEEDS.length; i++) { sp[i] = SPEEDS[i] == 1f ? "1\u00d7" : (SPEEDS[i] + "\u00d7"); if (SPEEDS[i] == speed) si = i; }
        col.addView(chipRow("Playback speed", sp, si, i -> { speed = SPEEDS[i]; player.setPlaybackSpeed(speed); }));
        panel.addView(sc, new LinearLayout.LayoutParams(-1, dp(360)));
        menuLayer.addView(panel, new FrameLayout.LayoutParams(dp(720), -2, Gravity.CENTER));
        panel.post(() -> { View f = ((LinearLayout) ((LinearLayout) col.getChildAt(0)).getChildAt(1)).getChildAt(3); if (f != null) f.requestFocus(); });
    }

    /* ---- subtitle delay: shift the downloaded subtitle files and reload them ---- */
    private static final Pattern TS = Pattern.compile("(?:(\\d{1,2}):)?(\\d{2}):(\\d{2})[.,](\\d{3})");

    private static String shiftSub(String text, long delta, double ratio, boolean vtt) {
        StringBuilder out = new StringBuilder(text.length() + 64);
        for (String line : text.split("\r?\n", -1)) {
            if (line.contains("-->")) {
                Matcher m = TS.matcher(line);
                StringBuffer sb = new StringBuffer();
                while (m.find()) {
                    long t = Math.round((((m.group(1) == null ? 0 : Long.parseLong(m.group(1))) * 3600 + Long.parseLong(m.group(2)) * 60 + Long.parseLong(m.group(3))) * 1000 + Long.parseLong(m.group(4))) * ratio) + delta;
                    if (t < 0) t = 0;
                    long hh = t / 3600000, mm = (t / 60000) % 60, ss = (t / 1000) % 60, ms = t % 1000;
                    m.appendReplacement(sb, String.format(Locale.US, "%02d:%02d:%02d%s%03d", hh, mm, ss, vtt ? "." : ",", ms));
                }
                m.appendTail(sb);
                out.append(sb);
            } else out.append(line);
            out.append('\n');
        }
        return out.toString();
    }

    private String download(String u) throws Exception {
        if (u.startsWith("file:")) {                                         // a downloaded subtitle (offline)
            try (InputStream in = new java.io.FileInputStream(new File(Uri.parse(u).getPath()))) { ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) bo.write(buf, 0, n); return bo.toString("UTF-8"); }
        }
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setRequestProperty("User-Agent", UA);
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(12000); c.setReadTimeout(20000);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            String t = bo.toString("UTF-8");
            if (t.startsWith("\uFEFF")) t = t.substring(1);
            return t;
        } finally { c.disconnect(); }
    }

    /* ---- subtitle auto-sync: every 5 s while playing; after 2.5 min of sound heard (then 7 and 15 min if it wasn't sure) ---- */
    private SubCfg selSubCfg() {
        if (player == null) return null;
        for (Tracks.Group g : player.getCurrentTracks().getGroups()) {
            if (g.getType() != C.TRACK_TYPE_TEXT) continue;
            for (int i = 0; i < g.length; i++) if (g.isTrackSelected(i)) {
                Format f = g.getTrackFormat(i);
                for (SubCfg c : subCfgs) if (c.label != null && c.label.equals(f.label)) return c;
                return null;                                                 // a subtitle inside the video file
            }
        }
        return null;
    }
    private String syncLine() {
        if (syncUser) return "Auto-sync is off for this video: you set it yourself";
        if (sync.passthrough) return "Auto-sync can't hear the dialogue while Dolby sound goes straight to your TV or receiver (Settings > Dolby passthrough)";
        if (syncState.isEmpty()) return "Auto-sync listens to the dialogue for a few minutes, then lines the subtitles up";
        return syncState;
    }
    /* first a look over everything heard (2.5 min in; again at 7 and 15 min if it wasn't sure). Once it's sure, it keeps following:
       every 20 s of sound, the last 75 s are checked; two looks in a row have to agree before anything moves. Subtitles that slowly
       slide (another speed) or jump at a scene change (another cut) are put right about a minute later (SubSync.Tracker) */
    private final SubSync.Tracker syncTrack = new SubSync.Tracker();
    private boolean syncLocked = false;
    private final java.util.Set<String> syncBad = new java.util.HashSet<>();   // subtitles heard needing different shifts in different parts
    private boolean syncTrying = false;
    private long syncSwitchAt = 0;
    private int syncUnsure = 0, syncEarlyAt = 0;
    private long syncEarlyPrev = Long.MIN_VALUE;
    private boolean syncApplied = false;                                   // auto-sync moved the subtitles (that isn't kept for the next episode)
    private int syncLookAt = 0;
    private List<long[]> syncCues = null;
    private String syncCuesFor = null;
    private List<long[]> syncCuesOf(SubCfg c) throws Exception {
        if (syncCues != null && c.url.equals(syncCuesFor)) return syncCues;
        String txt;
        synchronized (subText) { txt = subText.get(c.url); }
        if (txt == null) { txt = download(c.url); synchronized (subText) { subText.put(c.url, txt); } }
        syncCues = SubSync.cues(txt); syncCuesFor = c.url;
        return syncCues;
    }
    private void syncTick() {
        if (!autoSync || syncUser || syncBusy || player == null || subCfgs.isEmpty() || handing) return;
        if (!sync.usable()) {
            if (sync.passthrough && !syncNoted) { syncNoted = true; AppLog.add("SUBSYNC", "can't listen: " + sync.what); }
            return;
        }
        if (!syncNoted) { syncNoted = true; AppLog.add("SUBSYNC", "listening (" + sync.what + ")"); }
        final long pos = player.getCurrentPosition(), lag = sync.lastMediaUs / 1000 - pos;   // the sound it hears should be just ahead of the picture
        if (sync.lastMediaUs >= 0 && player.isPlaying() && Math.abs(lag) > 8000) { AppLog.add("SUBSYNC", "sound times don't match the video (" + lag + " ms): off"); syncUser = true; return; }
        final SubCfg c = selSubCfg();
        if (c == null || !c.shiftable) return;                               // subtitles off, or ones in the video / ASS
        if (!c.label.equals(syncLabel)) {
            if (System.currentTimeMillis() - syncSwitchAt < 5000) return;     // auto-sync is switching to another subtitle right now
            syncLabel = c.label; syncPass = 0; syncLocked = false; syncState = ""; syncEarlyAt = 0; syncEarlyPrev = Long.MIN_VALUE;   // another subtitle: again (the sound heard so far still counts)
        }
        final int heard = sync.seconds();
        if (!syncLocked && heard < 150 && syncPass == 0) {                  // early: from 30 s of sound, every 15 s, shifts within 8 s of the usual place; two looks in a row must agree
            if (heard < 30 || heard - syncEarlyAt < 15) { syncState = "Auto-sync is listening to the dialogue"; return; }
            syncEarlyAt = heard; syncBusy = true;
            final long from = Math.max(0, sync.heardFromMs()), saved = subDelayMs;
            new Thread(() -> {
                SubSync.Result r = null;
                try {
                    List<long[]> cues = syncCuesOf(c);
                    r = sync.alignWindow(cues, 1.0, 0, 8000, from, pos);
                    if (Math.abs(saved) > 6000) { SubSync.Result r2 = sync.alignWindow(cues, 1.0, saved, 8000, from, pos); if (r2.sure && (!r.sure || r2.conf > r.conf)) r = r2; }
                } catch (Throwable e) { AppLog.add("SUBSYNC", "failed: " + e.getClass().getSimpleName()); }
                final SubSync.Result res = r;
                runOnUiThread(() -> { syncBusy = false; syncEarly(res, c.label, (from + pos) / 2, heard); });
            }).start();
            return;
        }
        if (!syncLocked) {
            if (syncPass >= 3) return;
            int need = syncPass == 0 ? 150 : syncPass == 1 ? 420 : 900;
            if (heard < need) { if (syncState.isEmpty() || syncState.startsWith("Auto-sync is listening")) syncState = "Auto-sync is listening to the dialogue (" + heard / 60 + " of " + need / 60 + " min)"; return; }
            syncBusy = true;
            final int pass = syncPass;
            AppLog.add("SUBSYNC", "look " + (pass + 1) + ": " + heard + " s of sound heard, it runs " + lag + " ms ahead of the picture");
            new Thread(() -> {
                SubSync.Result r = null;
                try { r = sync.align(syncCuesOf(c), 60000); } catch (Throwable e) { AppLog.add("SUBSYNC", "failed: " + e.getClass().getSimpleName()); }
                final SubSync.Result res = r;
                runOnUiThread(() -> { syncBusy = false; syncPass = pass + 1; syncDone(res, c.label, pos - heard * 500L, heard); });
            }).start();
            return;
        }
        if (heard - syncLookAt < 20) return;                                // following: every 20 s of sound, the last 75 s
        syncLookAt = heard; syncBusy = true;
        final long from = Math.max(0, pos - 75000), ratio0 = Double.doubleToLongBits(subRatio), delay0 = subDelayMs;
        new Thread(() -> {
            SubSync.Result r = null;
            try { r = sync.alignWindow(syncCuesOf(c), Double.longBitsToDouble(ratio0), delay0, 10000, from, pos); } catch (Throwable e) { AppLog.add("SUBSYNC", "failed: " + e.getClass().getSimpleName()); }
            final SubSync.Result res = r;
            runOnUiThread(() -> { syncBusy = false; syncFollow(res, c.label, (from + pos) / 2, Double.longBitsToDouble(ratio0), delay0); });
        }).start();
    }
    /** an early look's answer: two in a row at the same place and it's locked on */
    private void syncEarly(SubSync.Result r, String label, long centerMs, int heard) {
        if (player == null || syncUser || !label.equals(syncLabel) || r == null || syncLocked) return;
        if (!r.sure) { syncEarlyPrev = Long.MIN_VALUE; return; }
        if (syncEarlyPrev == Long.MIN_VALUE || Math.abs(r.offsetMs - syncEarlyPrev) > 150) { syncEarlyPrev = r.offsetMs; return; }
        AppLog.add("SUBSYNC", "early look, " + heard + " s heard: " + r);
        r.ratio = 1.0;
        syncDone(r, label, centerMs, heard);
    }
    /** the first look's answer */
    private void syncDone(SubSync.Result r, String label, long centerMs, int heard) {
        if (player == null || syncUser || !label.equals(syncLabel) || r == null) return;
        AppLog.add("SUBSYNC", label + ": " + r + (r.sure ? "" : " - not sure, waiting for more"));
        if (!r.sure) { syncState = "Auto-sync isn't sure yet: still listening"; if (syncPass >= 2) syncTryOthers(label, "doesn't match the dialogue"); return; }
        syncLocked = true; syncLookAt = heard;
        boolean same = Math.abs(r.offsetMs - subDelayMs) < 200 && r.ratio == subRatio;
        if (!same) { subDelayMs = r.offsetMs; subRatio = r.ratio; syncApplied = true; }
        syncTrack.lock(centerMs, subRatio, subDelayMs);
        syncState = "Auto-sync is following the dialogue (" + delayText() + (subRatio == 1.0 ? "" : ", speed fixed") + ")";
        if (same) return;
        applyDelay();                                                       // quietly: the app draws the subtitles, nothing reloads
    }
    /** a look at the last 3 minutes while following */
    private void syncFollow(SubSync.Result r, String label, long centerMs, double ratio0, long delay0) {
        if (player == null || syncUser || !label.equals(syncLabel) || r == null || !syncLocked) return;
        if (subDelayMs != delay0 || subRatio != ratio0) return;             // changed meanwhile
        if (!r.sure) { if (++syncUnsure % 6 == 1) AppLog.add("SUBSYNC", "check at " + centerMs / 60000 + " min: not sure (" + r + ")"); return; }
        double[] m = syncTrack.look(centerMs, r.offsetMs, ratio0, delay0);
        if (m == null) { if ("seen once".equals(syncTrack.why)) AppLog.add("SUBSYNC", "check at " + centerMs / 60000 + " min: they look moved to " + String.format(Locale.US, "%+.2f s", r.offsetMs / 1000.0) + ", checking again [" + r + "]"); return; }
        subRatio = Math.round(m[0] * 100000) / 100000.0; subDelayMs = Math.round(m[1]); syncApplied = true;
        AppLog.add("SUBSYNC", "check at " + centerMs / 60000 + " min: they slid to " + String.format(Locale.US, "%+.2f s", r.offsetMs / 1000.0)
                + ("speed".equals(syncTrack.why) ? ": a speed difference, now speed " + String.format(Locale.US, "%.5f", subRatio) + ", shift " + delayText() : ": moved (a different cut)") + " [" + r + "]");
        syncState = "Auto-sync is following the dialogue (" + delayText() + (subRatio == 1.0 ? "" : ", speed fixed") + ")";
        applyDelay();
        if ("shift".equals(syncTrack.why)) syncTryOthers(label, "jumps (made for another cut)");   // a jump: is another subtitle made for this cut?
    }

    /* a subtitle that jumps was made for another cut of the episode: the other subtitles in the same language are checked against
       everything heard so far, and if one fits all of it with one shift (made for this cut), it's switched to quietly */
    private void syncTryOthers(String label, String why) {
        if (syncTrying || player == null) return;
        SubCfg cur = null;
        for (SubCfg c : subCfgs) if (label.equals(c.label)) cur = c;
        if (cur == null) return;
        syncBad.add(cur.url);
        final String lang = cur.lang == null ? "" : cur.lang.toLowerCase(Locale.US);
        final List<SubCfg> cands = new ArrayList<>();
        for (SubCfg c : subCfgs) {
            String l = c.lang == null ? "" : c.lang.toLowerCase(Locale.US);
            if (c != cur && c.shiftable && !syncBad.contains(c.url) && (l.equals(lang) || (l.length() >= 2 && lang.length() >= 2 && l.substring(0, 2).equals(lang.substring(0, 2))))) cands.add(c);
        }
        if (cands.isEmpty()) { AppLog.add("SUBSYNC", label + " " + why + "; no other subtitle in this language to try"); return; }
        syncTrying = true;
        final long pos = player.getCurrentPosition();
        final int heard = sync.seconds();
        AppLog.add("SUBSYNC", label + " " + why + ": trying the " + cands.size() + " other one(s)");
        new Thread(() -> {
            SubCfg best = null; SubSync.Fit bestF = null; double bestScore = 0;
            final List<String> bad = new ArrayList<>();
            for (SubCfg c : cands) {
                try {
                    String txt;
                    synchronized (subText) { txt = subText.get(c.url); }
                    if (txt == null) { txt = download(c.url); synchronized (subText) { subText.put(c.url, txt); } }
                    SubSync.Fit f = sync.fit(SubSync.cues(txt), pos);
                    AppLog.add("SUBSYNC", "  " + c.label + ": " + f);
                    if (f.jumps) bad.add(c.url);
                    double score = f.g.conf - (f.g.ratio == 1.0 ? 0 : 0.5);       // one that needs no speed fix, all else equal
                    if (f.fits && score > bestScore) { best = c; bestF = f; bestScore = score; }
                } catch (Throwable e) { AppLog.add("SUBSYNC", "  " + c.label + ": couldn't check (" + e.getClass().getSimpleName() + ")"); }
            }
            final SubCfg pick = best; final SubSync.Fit pf = bestF;
            runOnUiThread(() -> { syncTrying = false; syncBad.addAll(bad); if (pick != null) syncSwitch(pick, pf, pos, heard); });
        }).start();
    }
    private void syncSwitch(SubCfg c, SubSync.Fit f, long pos, int heard) {
        if (player == null || syncUser) return;
        TrackRef want = null;
        for (TrackRef t : tracksOf(C.TRACK_TYPE_TEXT)) { if (c.label.equals(t.g.getTrackFormat(t.idx).label)) want = t; }
        if (want == null) return;
        syncSwitchAt = System.currentTimeMillis();
        syncLabel = c.label; syncPass = 3; syncLocked = true; syncLookAt = heard;
        subDelayMs = f.g.offsetMs; subRatio = f.g.ratio; syncApplied = true;
        syncTrack.lock(pos - heard * 500L, subRatio, subDelayMs);
        TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
        b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
        b.setOverrideForType(new TrackSelectionOverride(want.g.getMediaTrackGroup(), want.idx));
        player.setTrackSelectionParameters(b.build());
        syncState = "Auto-sync switched to " + c.label + ", made for this version of the video (" + delayText() + ")";
        AppLog.add("SUBSYNC", "switched to " + c.label + " (it fits everything heard with one shift: " + delayText() + (subRatio == 1.0 ? "" : ", speed " + String.format(Locale.US, "%.4f", subRatio)) + ")");
    }

    /* the sound on its way to the speakers: a copy of what's heard goes to the auto-sync (read only, the sound isn't changed).
       Written for Media3 1.8 (configure with a Format; later versions take an AudioSinkConfig instead) */
    private static final class SyncTap extends ForwardingAudioSink {
        private final SubSync s;
        private java.nio.ByteBuffer lastB = null;
        private long lastT = Long.MIN_VALUE;
        SyncTap(AudioSink sink, SubSync s) { super(sink); this.s = s; }
        @Override public void configure(Format f, int specifiedBufferSize, int[] outputChannels) throws AudioSink.ConfigurationException {
            try { s.format(MimeTypes.AUDIO_RAW.equals(f.sampleMimeType), f.pcmEncoding == C.ENCODING_PCM_16BIT, f.pcmEncoding == C.ENCODING_PCM_FLOAT, f.sampleRate, f.channelCount); } catch (Throwable ignored) { }
            super.configure(f, specifiedBufferSize, outputChannels);
        }
        @Override public boolean handleBuffer(java.nio.ByteBuffer b, long presentationTimeUs, int encodedAccessUnitCount) throws AudioSink.InitializationException, AudioSink.WriteException {
            if (b != lastB || presentationTimeUs != lastT) { lastB = b; lastT = presentationTimeUs; try { s.feed(b, presentationTimeUs); } catch (Throwable ignored) { } }   // the same buffer handed again (not all written yet): heard once
            return super.handleBuffer(b, presentationTimeUs, encodedAccessUnitCount);
        }
        @Override public void flush() { try { s.flush(); } catch (Throwable ignored) { } lastB = null; lastT = Long.MIN_VALUE; super.flush(); }
    }

    /* ---- subtitles from the subtitle addons (SRT / WebVTT) drawn by the app itself: read with the player's own readers (same look),
       shown at the synced time (shift and speed). A change of sync, by hand or by auto-sync, shows at once: no reloading the video ---- */
    private List<CuesWithTiming> ownCues = null;
    private long[] ownStarts = new long[0];
    private String ownFor = null, ownLoading = null;
    private List<Cue> ownShown = new ArrayList<>();
    private List<CuesWithTiming> ownActive = new ArrayList<>();
    private boolean ownOn = false;
    private final Runnable ownTick = new Runnable() { @Override public void run() { if (player == null) return; ownDraw(false); handler.postDelayed(this, 50); } };
    private void ownLoad(final SubCfg c) {
        if (c.url.equals(ownLoading)) return;
        ownLoading = c.url;
        new Thread(() -> {
            List<CuesWithTiming> out = new ArrayList<>();
            try {
                String txt;
                synchronized (subText) { txt = subText.get(c.url); }
                if (txt == null) { txt = download(c.url); synchronized (subText) { subText.put(c.url, txt); } }
                SubtitleParser p = c.vtt ? new WebvttParser() : new SubripParser();
                p.parse(txt.getBytes("UTF-8"), SubtitleParser.OutputOptions.allCues(), out::add);
                java.util.Collections.sort(out, (a, b) -> Long.compare(a.startTimeUs, b.startTimeUs));
            } catch (Throwable e) { AppLog.add("SUBS", "couldn't read " + c.label + " for drawing (" + e.getClass().getSimpleName() + "): the player shows it"); out.clear(); }
            runOnUiThread(() -> {
                if (!c.url.equals(ownLoading)) return;
                ownCues = out; ownFor = c.url;
                long[] st = new long[out.size()]; for (int i = 0; i < st.length; i++) st[i] = out.get(i).startTimeUs; ownStarts = st;
                ownDraw(true);
            });
        }).start();
    }
    /** what should be on screen now: the subtitle's own time = (video time - shift) / speed */
    private void ownDraw(boolean force) {
        if (player == null || view == null || view.getSubtitleView() == null) return;
        SubCfg c = selSubCfg();
        if (c != null && syncLabel != null && !c.label.equals(syncLabel) && System.currentTimeMillis() - syncSwitchAt < 2000) return;   // auto-sync is switching subtitles: a moment
        boolean mine = c != null && c.shiftable;
        if (mine && !c.url.equals(ownFor)) { ownLoad(c); mine = false; }
        if (mine && (ownCues == null || ownCues.isEmpty())) mine = false;    // couldn't read it: the player draws it
        if (!mine) {
            if (ownOn) { ownOn = false; ownActive = new ArrayList<>(); view.getSubtitleView().setCues(player.getCurrentCues().cues); }   // back to the player's own
            return;
        }
        long sUs = Math.round((player.getCurrentPosition() - subDelayMs) / subRatio * 1000.0);
        List<CuesWithTiming> act = new ArrayList<>();
        int lo = 0, hi = ownStarts.length - 1, at = -1;
        while (lo <= hi) { int m = (lo + hi) >>> 1; if (ownStarts[m] <= sUs) { at = m; lo = m + 1; } else hi = m - 1; }
        for (int i = at; i >= 0 && ownStarts[i] > sUs - 60_000_000L; i--) {
            CuesWithTiming w = ownCues.get(i);
            if (w.endTimeUs == C.TIME_UNSET || w.endTimeUs > sUs) act.add(0, w);
        }
        if (!force && ownOn && act.equals(ownActive)) return;
        ownActive = act;
        List<Cue> out = new ArrayList<>();
        for (CuesWithTiming w : act) for (Cue q : w.cues) out.add(subFlat ? q.buildUpon().setLine(Cue.DIMEN_UNSET, Cue.TYPE_UNSET).setLineAnchor(Cue.TYPE_UNSET)
                .setPosition(Cue.DIMEN_UNSET).setPositionAnchor(Cue.TYPE_UNSET).setSize(Cue.DIMEN_UNSET)
                .setTextAlignment(android.text.Layout.Alignment.ALIGN_CENTER).setVerticalType(Cue.TYPE_UNSET).build() : q);
        ownShown = out; ownOn = true;
        view.getSubtitleView().setCues(out);
    }

    private void applyDelay() {
        if (player == null) return;
        SubCfg sel = selSubCfg();
        if (sel != null && sel.shiftable && sel.url.equals(ownFor) && ownCues != null && !ownCues.isEmpty()) { delayDirty = false; handler.removeCallbacks(delayRun); ownDraw(true); return; }   // drawn by the app: at once
        if (sel != null && sel.shiftable && !sel.url.equals(ownFor)) { delayDirty = false; handler.removeCallbacks(delayRun); ownLoad(sel); return; }   // being read: it'll show synced
        applyDelayReload();
    }
    /** the old way, for subtitles the app couldn't read itself: the files shifted and the video reloaded */
    private void applyDelayReload() {
        delayDirty = false;
        handler.removeCallbacks(delayRun);
        if (player == null || subCfgs.isEmpty()) return;
        final long d = subDelayMs, pos = player.getCurrentPosition();
        final double ratio = subRatio;
        final boolean playing = player.getPlayWhenReady();
        String sel = null;
        for (TrackRef t : tracksOf(C.TRACK_TYPE_TEXT)) if (t.sel) sel = t.label;
        final String keep = sel;
        flash("Syncing subtitles\u2026");
        new Thread(() -> {
            List<MediaItem.SubtitleConfiguration> out = new ArrayList<>();
            for (int i = 0; i < subCfgs.size(); i++) {
                SubCfg c = subCfgs.get(i);
                Uri u = Uri.parse(c.url);
                if (c.shiftable) {
                    try {
                        String txt;
                        synchronized (subText) { txt = subText.get(c.url); }
                        if (txt == null) { txt = download(c.url); synchronized (subText) { subText.put(c.url, txt); } }
                        if (txt.contains("[Script Info]") || txt.contains("[V4+ Styles]") || txt.contains("[V4 Styles]")) {
                            // an ASS/SSA script behind an address that did not say so: read it as a script, not as SRT
                            // (the raw drawing commands showed up as numbers). Vector drawings (signs, title cards) are dropped; the dialogue stays
                            c.mime = MimeTypes.TEXT_SSA; c.shiftable = false;
                            StringBuilder kept = new StringBuilder();
                            for (String line : txt.split("\r?\n", -1)) if (!(line.startsWith("Dialogue:") && line.contains("\\p1"))) kept.append(line).append('\n');
                            File fa = new File(getCacheDir(), "sub" + i + ".ass");
                            try (FileOutputStream fo = new FileOutputStream(fa)) { fo.write(kept.toString().getBytes("UTF-8")); }
                            u = Uri.fromFile(fa);
                        } else {
                            File f = new File(getCacheDir(), "sub" + i + (c.vtt ? ".vtt" : ".srt"));
                            try (FileOutputStream fo = new FileOutputStream(f)) { fo.write((d == 0 && ratio == 1.0 ? txt : shiftSub(txt, d, ratio, c.vtt)).getBytes("UTF-8")); }
                            u = Uri.fromFile(f);
                        }
                    } catch (Exception ignored) { u = Uri.parse(c.url); }
                }
                out.add(new MediaItem.SubtitleConfiguration.Builder(u).setMimeType(c.mime).setLanguage(c.lang).setLabel(c.label).build());
            }
            runOnUiThread(() -> {
                if (player == null) return;
                mediaItem = mediaItem.buildUpon().setSubtitleConfigurations(out).build();
                pendingSubLabel = keep;
                player.setMediaItem(mediaItem, pos);
                player.prepare();
                player.setPlayWhenReady(playing);
            });
        }).start();
    }

    private void snapshot() {
        if (player == null) return;
        lastPos = Math.max(0L, player.getCurrentPosition());
        long d = player.getDuration();
        lastDur = d == C.TIME_UNSET ? 0L : Math.max(0L, d);
    }

    private String friendly(PlaybackException e) {
        for (Throwable t = e; t != null; t = t.getCause()) if ("ARCHIVE".equals(t.getMessage())) return "This source is packed in a RAR archive, which Real-Debrid can't play. Try another source.";
        switch (e.errorCode) {
            case PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED:
            case PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED:
            case PlaybackException.ERROR_CODE_PARSING_MANIFEST_MALFORMED:
            case PlaybackException.ERROR_CODE_PARSING_MANIFEST_UNSUPPORTED:
                return "The file looks damaged, or it's in a format this player can't read.";
            case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED:
            case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT:
                return "Couldn't reach this source. It may be offline or slow.";
            case PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS:
                return "The source refused the request (it may have expired).";
            case PlaybackException.ERROR_CODE_DECODER_INIT_FAILED:
            case PlaybackException.ERROR_CODE_DECODING_FAILED:
            case PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES:
            case PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED:
                return "This TV can't decode this video. A 1080p source usually works.";
            default:
                return "Something went wrong while loading this source.";
        }
    }

    private void showError(String msg, String code) {
        if (errOn || reported) return;
        errOn = true;
        if (player != null) player.pause();
        hideControls();
        menuLayer.setVisibility(View.GONE); menuOn = false;
        spinner.setVisibility(View.GONE);
        errMsg.setText(msg);
        errCode.setText(code);
        errLayer.setVisibility(View.VISIBLE);
        countdown = 6;
        if (errNextLabel != null) errNextLabel.setText("Try next source (6)");
        if (errNextBtn != null) errNextBtn.requestFocus();
        handler.removeCallbacks(tick);
        handler.postDelayed(tick, 1000);
        final String base = code;
        new Thread(() -> {                                           // ask the server what it actually sends, so we can tell why the file won't parse
            final String info = probe(streamUrl);
            runOnUiThread(() -> { if (errCode != null) errCode.setText(base + "\n" + info); });
        }).start();
    }

    private void openElsewhere() {
        handler.removeCallbacks(tick);
        if (errNextLabel != null) errNextLabel.setText("Try next source");
        try {
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(Uri.parse(streamUrl), "video/*");
            i.putExtra("title", streamTitle);
            startActivity(Intent.createChooser(i, "Open with"));
        } catch (Exception e) {
            Toast.makeText(this, "No other video app found.", Toast.LENGTH_LONG).show();
        }
    }

    private String probe(String u) {
        try {
            String cur = u; HttpURLConnection c = null;
            for (int hop = 0; hop < 6; hop++) {
                c = (HttpURLConnection) new URL(cur).openConnection();
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(8000); c.setReadTimeout(8000);
                c.setRequestProperty("User-Agent", UA);
                c.setRequestProperty("Range", "bytes=0-31");
                int rc = c.getResponseCode();
                if (rc / 100 == 3) { String loc = c.getHeaderField("Location"); if (loc == null) break; cur = new URL(new URL(cur), loc).toString(); c.disconnect(); continue; }
                break;
            }
            int rc = c.getResponseCode();
            String ct = c.getContentType(), cr = c.getHeaderField("Content-Range");
            long total = -1;
            if (cr != null && cr.contains("/")) { try { total = Long.parseLong(cr.substring(cr.indexOf('/') + 1).trim()); } catch (Exception ignored) { } }
            if (total < 0) total = c.getContentLengthLong();
            byte[] b = new byte[24]; int n = 0;
            try (InputStream in = rc >= 400 ? c.getErrorStream() : c.getInputStream()) { if (in != null) n = Math.max(0, in.read(b)); } catch (Exception ignored) { }
            String kind = "unknown data";
            if (n >= 4 && (b[0] & 0xFF) == 0x1A && (b[1] & 0xFF) == 0x45 && (b[2] & 0xFF) == 0xDF && (b[3] & 0xFF) == 0xA3) kind = "MKV file";
            else if (n >= 8 && b[4] == 'f' && b[5] == 't' && b[6] == 'y' && b[7] == 'p') kind = "MP4 file";
            else if (n >= 1 && (b[0] == '<' || b[0] == '{')) kind = "text: " + new String(b, 0, n).replaceAll("[^\\x20-\\x7E]", "").trim();
            String size = total > 0 ? String.format(Locale.US, "%.1f GB", total / 1073741824.0) : "size ?";
            return "Server: HTTP " + rc + (rc == 206 ? " (ranges ok)" : rc == 200 ? " (no ranges)" : "") + " \u00b7 " + (ct == null ? "no type" : ct) + " \u00b7 " + kind + " \u00b7 " + size + " \u00b7 " + new URL(cur).getHost();
        } catch (Exception e) {
            return "Server check failed: " + e.getClass().getSimpleName();
        }
    }

    private void failAndLeave(boolean next) {
        if (reported) return;
        handler.removeCallbacks(tick);
        snapshot();
        reported = true;
        ExoPlayerPlugin.subDelay = syncApplied && !syncUser ? 0 : subDelayMs;   // auto-sync's shift was for this subtitle: the next episode starts clean
        ExoPlayerPlugin.altUsed = altAt; ExoPlayerPlugin.usedUrl = streamUrl; ExoPlayerPlugin.langPicked = langPicked;
        ExoPlayerPlugin.failed(lastPos, lastDur, next, errCode != null ? String.valueOf(errCode.getText()) : "");
        finish();
    }

    private void finishWith(boolean ended) {
        if (reported) return;
        snapshot();
        reported = true;
        wnSync(ended);
        ExoPlayerPlugin.subDelay = syncApplied && !syncUser ? 0 : subDelayMs;   // auto-sync's shift was for this subtitle: the next episode starts clean
        boolean pick = ExoPlayerPlugin.pickEpisode >= 0;
        ExoPlayerPlugin.touched = touched;
        boolean went = ExoPlayerPlugin.autoNext && !pick && startQueued();      // the next episode was prepared: it starts now, without the app
        if (ExoPlayerPlugin.autoNext && !pick && !went) AppLog.add("PLAYER", "next episode wasn't prepared in time: the app gets it now");
        ExoPlayerPlugin.altUsed = altAt; ExoPlayerPlugin.usedUrl = streamUrl; ExoPlayerPlugin.langPicked = langPicked; ExoPlayerPlugin.finished(ended && lastDur > 0 ? lastDur : lastPos, lastDur, ended);
        if (went) { handOff(nextTitle); return; }
        finish();
    }

    /** starts the next episode the app handed over while this one played (same settings, its own sources and subtitles) */
    private int chainN = 0; private boolean stillOn = false;
    private boolean startQueued() {
        com.getcapacitor.JSObject q = ExoPlayerPlugin.queued; ExoPlayerPlugin.queued = null;
        if (q == null) return false;
        try {
            Intent i = ExoPlayerPlugin.intentFor(this, q);
            int chain = ExoPlayerPlugin.byTimer && !touched ? chainN + 1 : 0;     // the same count the app keeps
            i.putExtra("chain", chain);
            ExoPlayerPlugin.curUrl = q.getString("url", null); ExoPlayerPlugin.late = null; ExoPlayerPlugin.attachWanted = true; ExoPlayerPlugin.queuedStarted = true;
            startActivity(i);
            overridePendingTransition(0, 0);
            AppLog.add("PLAYER", "next episode started right away (prepared during this one)");
            return true;
        } catch (Exception e) { AppLog.add("PLAYER", "couldn't start the prepared episode: " + e.getClass().getSimpleName()); ExoPlayerPlugin.queuedStarted = false; ExoPlayerPlugin.attachWanted = false; return false; }
    }

    /* ---- another episode is on its way: this player stays up (paused, dimmed, spinning) until the new one covers it,
       so the app never flashes in between. Back leaves; nothing coming within 30 s closes it ---- */
    boolean handing = false;
    static long handAt = 0;                  // when the last episode handed over: the next one logs how long it took to show
    private void handOff(String label) {
        handing = true; handAt = System.currentTimeMillis();
        handler.removeCallbacksAndMessages(null);
        /* everything let go now, not when Android gets round to destroying this screen: a paused player keeps downloading
           and keeps the video decoder (TVs often have only one), so the next episode was starved and took 20 s+ */
        probePool.shutdownNow(); thumbPool.shutdownNow(); thumbWant.clear(); thumbsBroken = true;
        if (fx != null) { try { fx.release(); } catch (Throwable ignored) { } fx = null; }
        sessionOff();
        if (player != null) { try { player.release(); } catch (Throwable ignored) { } player = null; }
        AppLog.add("PLAYER", "waiting for the next episode (this player let go of the video)");
        if (controlsOn) { controls.setVisibility(View.GONE); controlsOn = false; }
        if (menuOn && menuLayer != null) { menuLayer.removeAllViews(); menuLayer.setVisibility(View.GONE); menuOn = false; }
        if (segBtn != null) segBtn.setVisibility(View.GONE);
        if (nextLayer != null) { nextLayer.removeAllViews(); nextLayer.setVisibility(View.GONE); }
        FrameLayout w = new FrameLayout(this);
        w.setBackgroundColor(0xFF000000);
        w.setClickable(true);
        root.addView(w, new FrameLayout.LayoutParams(-1, -1));
        View sp = new Spin(this);
        w.addView(sp, new FrameLayout.LayoutParams(dp(96), dp(96), Gravity.CENTER));
        TextView t = text(label.isEmpty() ? "Loading…" : label, 18, true);
        t.setAlpha(.85f); t.setGravity(Gravity.CENTER); t.setEllipsize(TextUtils.TruncateAt.END);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER); lp.topMargin = dp(110);
        w.addView(t, lp);
        nextOn = false;
        handler.postDelayed(() -> { if (!isFinishing()) finish(); }, 30000);
    }
    /** the app couldn't start the next episode: the waiting player goes */
    static void closeWaiting() {
        final PlayerActivity a = live == null ? null : live.get();
        if (a != null && a.handing && !a.isFinishing()) a.runOnUiThread(a::finish);
    }

    /** the video ended: offer the next episode (starts by itself in a few seconds) or just leave */
    private void onEnded() {
        if (nextTitle.isEmpty() || nextLayer == null || nextRefused) { finishWith(true); return; }   // "Not now" during the credits: back to the show
        if (watchCredits && autoNextOn) { ExoPlayerPlugin.autoNext = true; finishWith(true); return; }   // "Watch credits": now the next episode
        if (nextOn) { nextInCredits = false; return; }                     // the card from the credits keeps counting
        showNext(false);
    }
    private boolean nextInCredits = false, nextRefused = false;
    private boolean watchCredits = false;                                  // "Watch credits": the credits play to the end, then the next episode
    /* someone still talking in the credits (a scene during or after them, read from the subtitle file, shown or not): the
       next-episode card and the credits skip wait until the last line is said */
    private long talkEndSub = -2;                                         // subtitle ms; -2 not read yet, -1 none
    private String talkFor = null;
    private boolean talkLoading = false;
    private void talkLoad() {
        if (talkLoading || talkEndSub != -2 || subCfgs.isEmpty() || !isEpisode) return;
        SubCfg pick = selSubCfg();
        if (pick == null || !pick.shiftable) for (SubCfg c : subCfgs) if (c.shiftable) { pick = c; break; }
        if (pick == null) { talkEndSub = -1; return; }
        talkLoading = true;
        final SubCfg c = pick;
        new Thread(() -> {
            long end = -1;
            try {
                String txt;
                synchronized (subText) { txt = subText.get(c.url); }
                if (txt == null) { txt = download(c.url); synchronized (subText) { subText.put(c.url, txt); } }
                end = SubSync.lastTalk(SubSync.lines(txt));
            } catch (Throwable ignored) { }
            final long e = end;
            runOnUiThread(() -> { talkLoading = false; talkEndSub = e; talkFor = c.url; });
        }).start();
    }
    /** video time when the last line is done (+1.5 s), or -1 */
    private long talkEnd() {
        if (talkEndSub < 0) return -1;
        SubCfg sel = selSubCfg();
        long v = sel != null && sel.url.equals(talkFor) ? Math.round(talkEndSub * subRatio) + subDelayMs : talkEndSub;   // at the synced time when it's the one shown
        return v + 1500;
    }
    /** the next-episode card: starts by itself after a countdown. In the credits the video keeps playing behind it */
    private void showNext(boolean inCredits) {
        if (nextOn) return;
        if (askStill && !touched) { showStill(inCredits); return; }
        nextOn = true; nextInCredits = inCredits;
        nextSecs = inCredits ? 10 : 8;
        if (inCredits) { if (controlsOn) hideControls(); } else { controls.setVisibility(View.GONE); controlsOn = false; }
        handler.removeCallbacks(hideRun);
        if (segBtn != null) { segBtn.setVisibility(View.GONE); segMode = 0; }
        nextLayer.removeAllViews();
        nextLayer.setVisibility(View.VISIBLE);
        nextLayer.setClipChildren(false); nextLayer.setClipToPadding(false);
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setClipChildren(false); card.setClipToPadding(false);
        card.setPadding(dp(18), dp(14), dp(18), dp(12));                          // small, a little see-through, out of the way in the corner
        GradientDrawable cb = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{0xCC161622, 0xCC0B0B12});
        cb.setCornerRadius(dp(18)); cb.setStroke(dp(1), 0x26FFFFFF);
        card.setBackground(cb);
        TextView h1 = text("NEXT EPISODE", 11, true); h1.setAlpha(.6f); h1.setLetterSpacing(.12f);
        TextView h2 = text(nextTitle, 16, true); h2.setMaxLines(2); h2.setMaxWidth(dp(330)); h2.setEllipsize(TextUtils.TruncateAt.END); h2.setPadding(0, dp(3), 0, 0);
        nextCount = text(autoNextOn ? "Starting in " + nextSecs + " s" : "Up next", 12, false); nextCount.setAlpha(.7f);
        nextCount.setPadding(0, dp(3), 0, dp(10));
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setClipChildren(false); row.setClipToPadding(false);                  // the focused pill grows: never cut
        row.setPadding(dp(2), dp(4), dp(2), dp(2));
        TextView go = chip("Play now", true, v -> { ExoPlayerPlugin.autoNext = true; finishWith(true); });
        TextView no = chip("Not now", false, v -> { if (nextInCredits) dismissNext(); else finishWith(true); });
        row.addView(go);
        if (inCredits) row.addView(chip("Watch credits", false, v -> watchCreditsNow()));   // a scene in the credits: watch it, the next episode comes after
        row.addView(no);
        card.addView(h1); card.addView(h2); card.addView(nextCount); card.addView(row);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(inCredits ? -2 : dp(290), -2, Gravity.BOTTOM | Gravity.END);   // three buttons in the credits: as wide as they need
        lp.rightMargin = dp(32); lp.bottomMargin = dp(34);
        nextLayer.setBackgroundColor(0);
        nextLayer.addView(card, lp);
        go.requestFocus();
        if (autoNextOn) handler.postDelayed(nextTick, 1000);
    }
    /** episodes have played in a row with no one touching the remote: nothing more starts until someone answers.
        The video pauses (no playing to an empty room) and the screen may sleep */
    private boolean askStill = false, touched = false;
    private void showStill(boolean inCredits) {
        nextOn = true; nextInCredits = false;
        if (player != null) player.pause();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (inCredits) { if (controlsOn) hideControls(); } else { controls.setVisibility(View.GONE); controlsOn = false; }
        handler.removeCallbacks(hideRun);
        if (segBtn != null) { segBtn.setVisibility(View.GONE); segMode = 0; }
        nextCount = null;
        nextLayer.removeAllViews();
        nextLayer.setVisibility(View.VISIBLE);
        nextLayer.setClipChildren(false); nextLayer.setClipToPadding(false);
        nextLayer.setBackgroundColor(0x99000000);
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setClipChildren(false); card.setClipToPadding(false);
        card.setPadding(dp(36), dp(30), dp(36), dp(28));
        GradientDrawable cb = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{0xF2161622, 0xF20B0B12});
        cb.setCornerRadius(dp(26));
        card.setBackground(cb);
        TextView h1 = text("Are you still watching?", 24, true);
        TextView h2 = text(nextTitle.isEmpty() ? "" : "Up next: " + nextTitle, 15, false); h2.setAlpha(.7f); h2.setEllipsize(TextUtils.TruncateAt.END);
        h2.setPadding(0, dp(8), 0, dp(20));
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setClipChildren(false); row.setClipToPadding(false);                  // the focused pill grows: never cut
        row.setPadding(dp(4), dp(4), dp(4), dp(4));
        TextView go = chip("Keep watching", true, v -> { touched = true; ExoPlayerPlugin.autoNext = true; finishWith(true); });
        TextView no = chip("Stop", false, v -> finishWith(true));
        row.addView(go); row.addView(no);
        card.addView(h1); card.addView(h2); card.addView(row);
        nextLayer.addView(card, new FrameLayout.LayoutParams(dp(520), -2, Gravity.CENTER));
        go.requestFocus();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getAction() == KeyEvent.ACTION_DOWN) touched = true;                  // someone is there: no "still watching?" this episode
        int k = e.getKeyCode();
        if ((k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN) && controlsOn && !menuOn && !nextOn && !errOn && !handing && !scrubbing && !phone) {
            if (e.getAction() == KeyEvent.ACTION_DOWN && rowStep(k == KeyEvent.KEYCODE_DPAD_UP)) { scheduleHide(); return true; }
            if (e.getAction() == KeyEvent.ACTION_UP && rowOf(getCurrentFocus()) >= 0) return true;
        }
        return super.dispatchKeyEvent(e);
    }

    /* ---- the controls are three rows: top (back, episodes, next), the seek row (play, the bar), the bottom (audio, subtitles…).
       Up / Down go to the row above / below and always land on its first item on the left (Skip intro, when shown, sits between) ---- */
    private LinearLayout rowTop, rowSeek, rowCtl;
    private View[] rowList() { return new View[]{rowTop, segBtn != null && segBtn.getVisibility() == View.VISIBLE && segBtn.isFocusable() ? segBtn : null, rowSeek, rowCtl}; }
    private int rowOf(View f) {
        if (f == null) return -1;
        View[] rs = rowList();
        for (int i = 0; i < rs.length; i++) { if (rs[i] == null) continue; for (View v = f; v != null; v = v.getParent() instanceof View ? (View) v.getParent() : null) if (v == rs[i]) return i; }
        return -1;
    }
    private View firstIn(View r) {
        if (r == null || r.getVisibility() != View.VISIBLE) return null;
        if (!(r instanceof ViewGroup)) return r.isFocusable() && r.isShown() ? r : null;
        ViewGroup g = (ViewGroup) r;
        if (g.isFocusable() && g.isShown()) return g;
        for (int i = 0; i < g.getChildCount(); i++) { View x = firstIn(g.getChildAt(i)); if (x != null) return x; }   // children in order: the leftmost first
        return null;
    }
    private boolean rowStep(boolean up) {
        int at = rowOf(getCurrentFocus()); if (at < 0) return false;
        View[] rs = rowList();
        for (int i = at + (up ? -1 : 1); i >= 0 && i < rs.length; i += up ? -1 : 1) {
            View t = firstIn(rs[i]); if (t != null) { t.requestFocus(); return true; }
        }
        return true;                                                         // the top or bottom row: nowhere further
    }

    /** "Watch credits": the card goes, the credits (and a scene in them) play to the end, then the next episode starts */
    private void watchCreditsNow() {
        nextOn = false; nextInCredits = false; creditsDismissed = true; watchCredits = true;
        handler.removeCallbacks(nextTick);
        nextLayer.removeAllViews(); nextLayer.setVisibility(View.GONE);
    }
    /** "Not now" during the credits: the card goes, the credits play on, and at the end it's back to the show */
    private void dismissNext() {
        nextOn = false; nextInCredits = false; nextRefused = true; creditsDismissed = true;
        handler.removeCallbacks(nextTick);
        nextLayer.removeAllViews(); nextLayer.setVisibility(View.GONE);
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        if (ev.getActionMasked() == MotionEvent.ACTION_DOWN) touched = true;
        if (handing) return true;
        if (controlsOn) scheduleHide();
        return super.dispatchTouchEvent(ev);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (handing) { if (keyCode == KeyEvent.KEYCODE_BACK) { ExoPlayerPlugin.cancelAt = System.currentTimeMillis(); finish(); } return true; }   // waiting for the next episode: Back cancels it
        if (errOn) {                                                 // failed-source dialog: Back leaves, everything else moves between its two buttons
            if (keyCode == KeyEvent.KEYCODE_BACK) { failAndLeave(false); return true; }
            handler.removeCallbacks(tick); if (errNextLabel != null) errNextLabel.setText("Try next source");
            return super.onKeyDown(keyCode, event);
        }
        if (nextOn) {                                                // next-episode card: Back leaves, other keys move between its buttons
            if (keyCode == KeyEvent.KEYCODE_BACK) { if (nextInCredits) dismissNext(); else finishWith(true); return true; }
            handler.removeCallbacks(nextTick); if (nextCount != null) nextCount.setText("Paused");
            return super.onKeyDown(keyCode, event);
        }
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            if (scrubbing) { scrubCancel(); return true; }
            if (menuOn) { closeMenu(); return true; }
            if (controlsOn) { hideControls(); return true; }
            finishWith(false);
            return true;
        }
        if (controlsOn) scheduleHide();
        switch (keyCode) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                togglePlay(); if (!controlsOn && !menuOn) showControls(null); return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY: if (player != null) player.play(); return true;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: if (player != null) player.pause(); return true;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: seekBy(30000); return true;
            case KeyEvent.KEYCODE_MEDIA_REWIND: seekBy(-30000); return true;
            default: break;
        }
        if (!controlsOn && !menuOn) {
            switch (keyCode) {
                case KeyEvent.KEYCODE_DPAD_CENTER:
                case KeyEvent.KEYCODE_ENTER:
                case KeyEvent.KEYCODE_SPACE:
                    if (segMode != 0) { doSegment(); return true; }              // Skip intro / Skip recap / Next episode takes the OK button while it is shown
                    togglePlay(); showControls(playBtn); return true;
                case KeyEvent.KEYCODE_DPAD_LEFT: seekBy(-skipMs); showControls(seek); return true;
                case KeyEvent.KEYCODE_DPAD_RIGHT: seekBy(skipMs); showControls(seek); return true;
                case KeyEvent.KEYCODE_DPAD_UP:
                case KeyEvent.KEYCODE_DPAD_DOWN: showControls(playBtn); return true;
                default: break;
            }
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public void onBackPressed() {
        if (handing) { ExoPlayerPlugin.cancelAt = System.currentTimeMillis(); finish(); return; }
        if (menuOn) { closeMenu(); return; }
        if (controlsOn) { hideControls(); return; }
        finishWith(false);
    }

    /* ---- media session: AirPods / headset / Bluetooth play-pause buttons control the video while it is on screen.
       Only while the player is in front: once you leave, the buttons go back to your music (the video stays paused). ---- */
    private MediaSession session;
    private static int sessionN = 0;
    private void sessionOn() {
        if (session != null || player == null || handing) return;
        try { session = new MediaSession.Builder(this, player).setId("streamlet-player-" + (++sessionN)).build(); }   // a unique id: the next episode's screen can open before this one closes
        catch (Throwable e) { session = null; AppLog.add("SESSION", "media buttons unavailable: " + e); }
    }
    private void sessionOff() {
        if (session == null) return;
        try { session.release(); } catch (Throwable ignored) { }
        session = null;
    }

    @Override
    protected void onStart() {
        super.onStart();
        sessionOn();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player != null) player.pause();
        sessionOff();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        probePool.shutdownNow();
        thumbWant.clear(); thumbsBroken = true;
        if (fx != null) { try { fx.release(); } catch (Throwable ignored) { } fx = null; }
        if (!reported) {
            snapshot();
            reported = true;
            wnSync(false);
            ExoPlayerPlugin.altUsed = altAt; ExoPlayerPlugin.usedUrl = streamUrl; ExoPlayerPlugin.langPicked = langPicked; ExoPlayerPlugin.finished(lastPos, lastDur, false);
        }
        sessionOff();
        if (player != null) {
            player.release();
            player = null;
        }
        super.onDestroy();
    }
}
