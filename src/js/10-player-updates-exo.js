/* ---------- player (subtitles + audio) ---------- */
let hls = null;
let pl = {id:0, ctx:null, subs:[], loading:false, nSrc:0, cur:null, offset:0, blob:null};
const OS_URL = 'https://opensubtitles-v3.strem.io/manifest.json';

async function getText(url){
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP '+r.status);
  const buf = await r.arrayBuffer();
  try { return new TextDecoder('utf-8', {fatal:true}).decode(buf); }
  catch { return new TextDecoder('windows-1252').decode(buf); }
}
function toVtt(txt, off){
  txt = txt.replace(/^﻿/, '').replace(/\r/g, '').replace(/\{\\an?\d\}/g, '');
  const fmt = ms => { ms = Math.max(0, Math.round(ms)); const p = (n,l=2) => String(n).padStart(l,'0');
    return `${p(Math.floor(ms/3600000))}:${p(Math.floor(ms/60000)%60)}:${p(Math.floor(ms/1000)%60)}.${p(ms%1000,3)}`; };
  const parse = t => { const m = t.match(/(\d+):(\d+):(\d+)[,.](\d{1,3})/); return ((+m[1]*60 + +m[2])*60 + +m[3])*1000 + +m[4].padEnd(3,'0'); };
  const body = txt.replace(/(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})/g,
    (_, x, y) => `${fmt(parse(x) + off*1000)} --> ${fmt(parse(y) + off*1000)}`);
  return /^WEBVTT/.test(body) ? body : 'WEBVTT\n\n' + body;
}

function setPanel(open){
  if (open) { if (!$('#ppanel').hidden) return; $('#ppanel').hidden = false; $('#pback').hidden = false; pushLayer('panel'); renderPanel(); }
  else popLayer('panel');
}
$('#pback').onclick = () => setPanel(false);
async function applySub(entry, keep){
  if (!keep) setPanel(false);
  const v = $('#vid'), myId = pl.id;
  v.querySelectorAll('track').forEach(t => t.remove());
  for (const t of v.textTracks) t.mode = 'disabled';
  if (pl.blob) { URL.revokeObjectURL(pl.blob); pl.blob = null; }
  pl.cur = entry; renderPanel();
  if (!entry) return;
  try {
    if (!entry.raw) entry.raw = await getText(entry.url);
    if (pl.id !== myId) return;
    pl.blob = URL.createObjectURL(new Blob([toVtt(entry.raw, pl.offset)], {type:'text/vtt'}));
    const tr = h('track', {kind:'subtitles', label:langName(entry.lang), src:pl.blob, default:''});
    v.append(tr); tr.track.mode = 'showing';
  } catch(e) { toast("Couldn't load that subtitle: " + e.message); pl.cur = null; renderPanel(); }
}

/* subtitles that fit the video first. OpenSubtitles says which release each one was timed on: the same release group fits best,
   then the same kind of source (a WEB subtitle on a WEB video; TV broadcasts are cut differently), then the right speed
   (one timed at 25 fps drifts further and further off on a 23.976 video). Ties keep OpenSubtitles' own order */
const SUB_SRC = [['WEB', /\bweb(?:[-. ]?(?:dl|rip|hd))?\b|\b(?:amzn|nf|dsnp|hulu|hmax|atvp|pcok|pmtp|crav)\b/i], ['BluRay', /blu-?ray|\bbd(?:rip|remux)?\b|\bbrrip\b|remux/i], ['TV', /\b(?:hdtv|pdtv|dsr|tvrip|satrip|dvb)\b/i], ['DVD', /dvd/i]];
const subSrc = t => { t = String(t || '').replace(/[._]/g, ' '); for (const [k, r] of SUB_SRC) if (r.test(t)) return k; return ''; };
const relGroup = t => { const m = /-([a-z0-9]{2,20})(?:\[[^\]]*\])?$/i.exec(String(t || '').replace(/\.(?:mkv|mp4|avi|m4v|srt|sub|ass|ssa|vtt)$/i, '').trim()); return m ? m[1].toLowerCase() : ''; };
const vidFile = s => { const bh = (s && s.behaviorHints) || {}; return String(bh.filename || String((s && (s.title || s.description)) || '').split('\n')[0] || ''); };
function subFit(x, file){
  if (x.own) return 60;                                                    // came with the video itself
  const sf = String(x.file || ''), ss = subSrc((x.releaseFormat || '') + ' ' + sf), sg = String(x.releaseGroup || '').toLowerCase().split('-').pop() || relGroup(sf);
  x._src = ss;
  if (!file) return 0;
  const vs = subSrc(file), vg = relGroup(file), fps = +x.fpsMilli || 0;
  let n = x.m === 'h' ? 100 : 0;                                           // matched to this exact file
  if (vg && sg && vg === sg) n += 40;
  if (vs && ss) n += vs === ss ? 25 : (vs === 'WEB' && ss === 'BluRay') || (vs === 'BluRay' && ss === 'WEB') ? 10 : vs === 'DVD' || ss === 'DVD' ? -10 : 0;
  if (fps && vs !== 'DVD') n += Math.abs(fps - 23976) < 30 || Math.abs(fps - 24000) < 30 ? 5 : Math.abs(fps - 25000) < 30 ? -30 : 0;
  if (/\b(?:hi|sdh)\b/i.test((x.releaseOther || '') + ' ' + sf.replace(/[._]/g, ' '))) n -= 1;   // without [door slams] first, all else equal
  return n;
}
function subRank(list, s){
  const file = vidFile(s);
  list.forEach((x, i) => { x._i = i; x._f = subFit(x, file); });
  return list.sort((a, b) => b._f - a._f || a._i - b._i);
}
async function loadSubs(){
  const ctx = pl.ctx, myId = pl.id; if (!ctx) return;
  const cands = ctx.sid ? [ctx.sid, ctx.id] : [ctx.id, ...(ctx.alt || [])];   // sid: the IMDb episode (TMDB numbering can differ)
  const srcs = addons.map(a => ({a, sid:cands.find(c => supports(a, 'subtitles', ctx.type, c))})).filter(x => x.sid);
  pl.nSrc = srcs.length; pl.loading = srcs.length > 0; renderPanel();
  await Promise.all(srcs.map(async ({a, sid}) => {
    try {
      const r = await getJSON(`${a.base}/subtitles/${ctx.type}/${enc(sid)}.json`);
      if (pl.id !== myId) return;
      for (const x of (r.subtitles || [])) if (x.url) pl.subs.push({...x, addon:an(a)});
    } catch {}
  }));
  if (pl.id !== myId) return;
  pl.loading = false; subRank(pl.subs, pl.stream);
  if (effSub() !== 'off') { const m = pl.subs.find(x => sameLang(x.lang, effSub())); if (m) { await applySub(m); return; } }
  renderPanel();
}

function audioTracks(){
  const v = $('#vid');
  if (hls && hls.audioTracks && hls.audioTracks.length > 1)
    return hls.audioTracks.map((t,i) => ({label:t.name || langName(t.lang), lang:t.lang, on:hls.audioTrack === i, pick:() => { hls.audioTrack = i; }}));
  if (v.audioTracks && v.audioTracks.length > 1)
    return [...v.audioTracks].map((t,i) => ({label:t.label || langName(t.language), lang:t.language, on:t.enabled, pick:() => { [...v.audioTracks].forEach((x,j) => x.enabled = j === i); }}));
  return [];
}
function autoAudio(){
  if (effAudio() === 'any') return;
  const t = audioTracks(), i = t.findIndex(x => x.lang && sameLang(x.lang, effAudio()));
  if (i >= 0 && !t[i].on) { t[i].pick(); renderPanel(); }
}

function renderPanel(){
  const pn = $('#ppanel'); if (pn.hidden) return;
  const byLang = {};
  for (const x of pl.subs) (byLang[langName(x.lang)] ||= []).push(x);
  const pref = effSub() !== 'off' ? langName(effSub()) : null;
  const names = Object.keys(byLang).sort((a,b) => (b===pref) - (a===pref) || a.localeCompare(b));
  const subUI = [];
  if (!pl.nSrc) subUI.push(h('p', {class:'spin', style:'padding:0'}, 'No subtitle addon supports this title.'),
    h('button', {class:'btn sm', onclick:async () => { try { await installAddon(OS_URL); toast('OpenSubtitles installed'); loadSubs(); } catch(e) { toast(e.message); } }}, '+ Install OpenSubtitles'));
  else {
    subUI.push(h('button', {class:'opt'+(pl.cur ? '' : ' on'), onclick:() => applySub(null)}, 'Off'));
    if (pl.loading) subUI.push(h('p', {class:'spin', style:'padding:4px 0'}, 'Searching subtitles…'));
    else if (!pl.subs.length) subUI.push(h('p', {class:'spin', style:'padding:4px 0'}, 'No subtitles found for this title.'));
    for (const n of names) subUI.push(h('details', {open: n===pref ? '' : null},
      h('summary', null, `${n} `, h('small', {style:'color:var(--mut)'}, `(${byLang[n].length})`)),
      byLang[n].slice(0, 15).map((x,i) => h('button', {class:'opt'+(pl.cur === x ? ' on' : ''), onclick:() => applySub(x)}, `${n} ${i+1}` + (x._src ? ' · ' + x._src : ''), h('small', null, x.addon)))));
    if (pl.cur) subUI.push(h('div', {class:'sync'}, h('span', {style:'color:var(--mut)'}, 'Sync'),
      h('button', {class:'btn ghost sm', onclick:() => { pl.offset -= .5; applySub(pl.cur, true); }}, '−0.5s'),
      h('b', null, (pl.offset > 0 ? '+' : '') + pl.offset.toFixed(1) + 's'),
      h('button', {class:'btn ghost sm', onclick:() => { pl.offset += .5; applySub(pl.cur, true); }}, '+0.5s')));
  }
  const at = audioTracks();
  const audUI = at.length
    ? at.map((t,i) => h('button', {class:'opt'+(t.on ? ' on' : ''), onclick:() => { t.pick(); setPanel(false); }}, t.label || 'Track '+(i+1), h('small', null, t.lang || '')))
    : [h('p', {class:'spin', style:'padding:0'}, "This stream has a single audio track the browser can see. For another language, go back and pick a stream tagged with it (MULTI, FR, ES…), they're sorted first if you set a preferred audio language.")];
  pn.replaceChildren(h('button', {class:'btn ghost sm', style:'float:right', onclick:() => setPanel(false)}, '✕ Close'), h('h3', null, 'Subtitles'), ...subUI, h('h3', null, 'Audio'), ...audUI);
}

let barT;
function setBar(on){
  for (const el of [$('#pbar'), $('#pctl')]) el.classList.toggle('off', !on);
  if (!on) { const a = document.activeElement; if (a && a.closest && a.closest('#pbar, #pctl')) a.blur(); }
}
function showBar(){
  setBar(true); clearTimeout(barT);
  barT = setTimeout(() => { if ($('#ppanel').hidden && !$('#vid').paused) setBar(false); }, document.body.classList.contains('tv') ? 4500 : 3200);
}
['touchstart','mousemove','click'].forEach(e => $('#player').addEventListener(e, showBar, {passive:true}));
$('#ccBtn').onclick = () => setPanel($('#ppanel').hidden);
$('#fsBtn').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else { await $('#player').requestFullscreen(); try { await screen.orientation.lock('landscape'); } catch {} }
  } catch { toast('Fullscreen not available here.'); }
};

/* iPhone / iPad (Safari and the installed web app): Safari can't play MKV files, which most torrent sources are.
   Prefer MP4 sources there, and when a file can't play, say so and offer VLC or Infuse instead of loading forever. */
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const iosKind = s => { const t = `${s.title || ''} ${s.description || ''} ${s.name || ''} ${s.url || ''}`; return /\.mp4\b|\bmp4\b/i.test(t) ? 'mp4' : /\.m3u8|\bhls\b/i.test(t) ? 'hls' : /\.mkv\b|\bmkv\b/i.test(t) ? 'mkv' : /\.avi\b/i.test(t) ? 'avi' : '?'; };
function iosHelp(s, why){
  const v = $('#vid'); try { v.pause(); } catch {}
  const old = $('#iosHelp'); if (old) old.remove();
  const url = s.url, e = encodeURIComponent(url);
  const go = href => { location.href = href; };
  const box = h('div', {id:'iosHelp', class:'ioshelp'},
    h('h3', null, "This file can't play on iPhone"),
    h('p', null, why || 'Safari only plays MP4 and HLS videos; most torrent sources are MKV files. Open it in a video app instead, or pick an MP4 source.'),
    h('div', {class:'iosbtns'},
      h('button', {class:'btn', type:'button', onclick:() => go('vlc-x-callback://x-callback-url/stream?url=' + e)}, 'Open in VLC'),
      h('button', {class:'btn ghost', type:'button', onclick:() => go('infuse://x-callback-url/play?url=' + e)}, 'Open in Infuse'),
      h('button', {class:'btn ghost', type:'button', onclick:async () => { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast(url); } }}, 'Copy link'),
      h('button', {class:'btn ghost', type:'button', onclick:() => popLayer('player')}, 'Choose another source')),
    h('p', {class:'iosnote'}, 'VLC and Infuse are free on the App Store. Progress in those apps isn’t saved in Streamlet.'));
  $('#player').append(box);
}
async function playStream(s, title, ctx){
  if (s.touApp) { const N = nativePlayer(); try { const r = await N.openTou({path:s.touApp}); if (!r.ok) toast(r.why || "Couldn't open ICI TOU.TV"); else if (r.how === 'home') toast('ICI TOU.TV opened on its home: its app has no link to episodes'); } catch { toast("Couldn't open ICI TOU.TV"); } return; }
  if (s.touWeb) { const N = nativePlayer(); if (N && N.openTouLogin) { try { await N.openTouLogin({url:s.touWeb, player:true}); } catch { toast("Couldn't open TOU.TV's player"); } } else toast('Needs the Android app'); return; }
  if (s.externalUrl) { if (/^https?:/i.test(s.externalUrl)) window.open(s.externalUrl,'_blank','noopener'); else { try { location.href = s.externalUrl; } catch { toast('Could not open the app.'); } } return; }
  if (s.ytId) { window.open('https://www.youtube.com/watch?v='+enc(s.ytId),'_blank','noopener'); return; }
  if (!s.url) { toast(s.infoHash ? "This is a torrent. Turn on Real-Debrid in Settings > TMDB & addons > Torrentio to play it." : 'This stream type is not supported.'); return; }
  if (!(await rdGate(s))) return;                                         // Real-Debrid busy in another home: asks first
  if (nativePlayer()) { return playNative(s, title, ctx); }
  const v = $('#vid'); $('#player').hidden = false; $('#ptitle').textContent = title || ''; pushLayer('player');
  { const o = $('#iosHelp'); if (o) o.remove(); }
  const tvp = document.body.classList.contains('tv') && !deskOn; v.controls = !tvp; $('#pctl').hidden = !tvp; showBar();
  setPanel(false);
  pl = {id:pl.id + 1, ctx, subs:[], loading:false, nSrc:0, cur:null, offset:0, blob:null, stream:{url:s.url, name:s.name, title:s.title}};
  lastSave = 0;
  const saved = ctx && histGet().find(x => x.k === `${ctx.type}|${ctx.id}`);
  if (saved && !saved.upnext && saved.pos > 20 && uiGet().resume !== false) v.addEventListener('loadedmetadata', () => { if (!v.duration || saved.pos < v.duration - 30) { v.currentTime = saved.pos; toast('Resumed at ' + fmtTime(saved.pos)); } }, {once:true});
  v.querySelectorAll('track').forEach(t => t.remove());
  for (const sub of (s.subtitles || [])) pl.subs.push({id:'embedded', url:sub.url, lang:sub.lang || 'eng', addon:'Stream', own:true});
  if (/\.m3u8(\?|$)/i.test(s.url) && !v.canPlayType('application/vnd.apple.mpegurl')) {
    try {
      if (!window.Hls) await new Promise((res,rej) => document.head.append(h('script', {src:'https://cdn.jsdelivr.net/npm/hls.js@1', onload:res, onerror:rej})));
      hls = new Hls(); hls.loadSource(s.url); hls.attachMedia(v);
      hls.on(Hls.Events.MANIFEST_PARSED, autoAudio);
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => { autoAudio(); renderPanel(); });
    } catch { toast("Couldn't load the HLS player."); }
  } else { v.src = s.url; v.addEventListener('loadedmetadata', autoAudio, {once:true}); }
  v.play().catch(() => {});
  if (ctx) loadSubs(); else renderPanel();
  if (isIOS()) {
    const id = pl.id, k = iosKind(s);
    if (k === 'mkv' || k === 'avi') { iosHelp(s, `This source is a${k === 'avi' ? 'n AVI' : 'n MKV'} file: Safari can't play it. Open it in a video app, or go back and pick a source marked MP4.`); return; }
    const ok = () => { clearTimeout(t); const o = $('#iosHelp'); if (o) o.remove(); };
    const t = setTimeout(() => { if (pl.id === id && !$('#player').hidden && v.readyState < 2) iosHelp(s); }, 15000);   // nothing after 15 s: say why instead of spinning
    v.addEventListener('playing', ok, {once:true}); v.addEventListener('loadeddata', ok, {once:true});
  }
}
$('#vid').addEventListener('error', () => { if (isIOS() && pl.stream && pl.stream.url) iosHelp(pl.stream); else toast("Couldn't play that stream."); });
let lastSave = 0;

const vName = n => 'v1.0.' + n;                                           // build number shown as a version
/* ---------- in-app updates (Android app only): compares the installed build with the "apk-latest" release ---------- */
const UPD_REPO = 'fredderickrosario-hue/Streamlet';
const UPD_APK = FLAVOR === 'phone' ? `https://github.com/${UPD_REPO}/releases/download/apk-latest-phone/Streamlet-phone.apk` : `https://github.com/${UPD_REPO}/releases/download/apk-latest/Streamlet.apk`;
let updInfo = null;
async function checkUpdate(){
  const N = nativePlayer(); if (!N || !N.appVersion) return null;
  const cur = (await N.appVersion()).code;
  const r = await fetch(`https://api.github.com/repos/${UPD_REPO}/releases/tags/${FLAVOR === 'phone' ? 'apk-latest-phone' : 'apk-latest'}`, {headers:{Accept:'application/vnd.github+json'}});
  if (!r.ok) throw new Error('Could not reach GitHub.');
  const j = await r.json(), m = /Build #(\d+)/.exec(j.body || '');
  const latest = m ? +m[1] : 0;
  return (updInfo = {cur, latest, newer: latest > cur});
}
/* one button: "Download v1.0.N" -> progress inside the button -> "Install" */
async function runUpdate(btn = $('#apkInstall'), msg = $('#apkMsg')){
  const N = nativePlayer();
  if (btn.dataset.busy) return;                                           // not 'disabled': that would take the remote's focus away
  const permMsg = 'Allow Streamlet to install apps in the settings screen that just opened, come back and press Install again.';
  if (btn.dataset.ready) {
    try { await N.installDownloaded(); msg.textContent = 'Confirm Install in the window that opened.'; }
    catch (e) { msg.textContent = String(e.message || e) === 'permission' ? permMsg : "Couldn't start the install (" + (e.message || e) + ').'; }
    return;
  }
  btn.dataset.busy = '1'; btn.classList.add('dl'); const setP = p => { btn.style.setProperty('--p', p + '%'); btn.textContent = 'Downloading ' + p + '%'; }; setP(0);
  const hd = await N.addListener('updateProgress', e => { if (e.percent >= 0) setP(e.percent); });
  try { await N.installApk({url:UPD_APK, install:false}); btn.dataset.ready = '1'; btn.classList.remove('dl'); btn.textContent = 'Install'; msg.textContent = 'Downloaded. Press Install.'; }
  catch (e) { btn.classList.remove('dl'); btn.textContent = `Download ${vName(updInfo ? updInfo.latest : '')}`; msg.textContent = "Couldn't download the update (" + (e.message || e) + ').'; }
  try { hd.remove(); } catch {}
  delete btn.dataset.busy;
}
function showUpdState(){
  const msg = $('#apkMsg'), inst = $('#apkInstall');
  if (!updInfo) return;
  $('#tabSettings').classList.toggle('upd', !!updInfo.newer); $('#tabMe').classList.toggle('upd', !!updInfo.newer);
  try { aboutHint(); } catch {}
  inst.hidden = !updInfo.newer;
  if (updInfo.newer) { if (!inst.dataset.ready && !inst.dataset.busy) inst.textContent = `Download ${vName(updInfo.latest)}`; inst.onclick = () => runUpdate(); msg.textContent = `Installed: ${vName(updInfo.cur)}. ${vName(updInfo.latest)} is available.`; }
  else msg.textContent = `You're up to date (${vName(updInfo.cur)}).`;
}
async function manualCheck(){
  const msg = $('#apkMsg'); msg.textContent = 'Checking…';
  try { await checkUpdate(); showUpdState(); } catch (e) { msg.textContent = e.message || "Couldn't check."; }
}
function initUpdates(){
  const N = nativePlayer(); if (!N || !N.appVersion) return;
  $('#apkRow').hidden = false; $('#apkBtn').onclick = manualCheck;
  checkUpdate().then(i => { if (!i) return; showUpdState(); if (i.newer) updPopup(); }).catch(() => {});
}
/* at boot: a new version gets its own card, once the intro is gone; Skip leaves it for Settings */
function updPopup(){
  const d = $('#updDlg');
  if ($('#intro') && !$('#intro').hidden && $('#intro').isConnected && getComputedStyle($('#intro')).display !== 'none') { setTimeout(updPopup, 800); return; }
  if (!$('#menu').hidden || !$('#player').hidden || !$('#exitDlg').hidden) { setTimeout(updPopup, 1500); return; }
  $('#updVer').textContent = `${vName(updInfo.cur)}  →  ${vName(updInfo.latest)}`;
  const go = $('#updGo'), msg = $('#updMsg');
  go.onclick = () => runUpdate(go, msg);
  $('#updSkip').onclick = () => popLayer('upd');
  d.onclick = ev => { if (ev.target === d) popLayer('upd'); };
  d.hidden = false; pushLayer('upd');
  requestAnimationFrame(() => go.focus({preventScroll:true}));
}
setTimeout(initUpdates, 1500);

/* ---------- native ExoPlayer (Android / Android TV app only) ---------- */
const nativePlayer = () => {
  try {
    const C = window.Capacitor;
    return (C && C.isNativePlatform && C.isNativePlatform() && ((C.Plugins && C.Plugins.ExoPlayer) || (C.registerPlugin && C.registerPlugin('ExoPlayer')))) || null;
  } catch { return null; }
};
async function collectSubs(ctx){
  const cands = ctx.sid ? [ctx.sid, ctx.id] : [ctx.id, ...(ctx.alt || [])];   // sid: the IMDb episode (TMDB numbering can differ)
  const srcs = addons.map(a => ({a, sid:cands.find(c => supports(a, 'subtitles', ctx.type, c))})).filter(x => x.sid), out = [];
  await Promise.all(srcs.map(async ({a, sid}) => {
    try { const r = await getJSON(`${a.base}/subtitles/${ctx.type}/${enc(sid)}.json`); for (const x of (r.subtitles || [])) if (x.url) out.push({...x, addon:an(a)}); } catch {}
  }));
  return out;
}
const uiPlay = (k, d) => { const v = lsGet('streamlet.ui', {})[k]; return v === undefined ? d : !!v; };
/* intro, recap and credits times from the community database IntroDB (by IMDb id, season and episode); nothing is guessed */
const segCache = new Map();
async function fetchSegments(ctx){
  try {
    if (!ctx || !ctx.ep) return null;
    const first = x => String(x || '').split(':')[0];
    const imdb = [ctx.alt && ctx.alt[0], ctx.info && ctx.info.item && ctx.info.item.id].map(first).find(x => /^tt\d+$/.test(x));
    if (!imdb) return null;
    const sn = /:(\d+):(\d+)$/.exec(String(ctx.sid || '')), S = sn ? +sn[1] : ctx.ep.season ?? 1, E = sn ? +sn[2] : ctx.ep.episode;   // the IMDb episode numbers
    const key = `${imdb}:${S}:${E}`;
    if (segCache.has(key)) return segCache.get(key);
    const url = `https://api.introdb.app/segments?imdb_id=${imdb}&season=${S}&episode=${E}`, N = nativePlayer();
    const j = N && N.httpGet ? JSON.parse((await N.httpGet({url})).body) : await (await fetch(url)).json();
    const seg = x => x && x.start_ms != null && x.end_ms > x.start_ms ? [Math.round(x.start_ms), Math.round(x.end_ms)] : null;
    const out = {intro:seg(j.intro), recap:seg(j.recap), outro:seg(j.outro)};
    segCache.set(key, out); return out;
  } catch { return null; }
}
/* more sources for French and Latino Spanish: Torrentio asked once more with its French and Mexican sites, those languages first
   (most setups leave those sites off, so a title often has few or no French / Latino sources in the normal list) */
async function langMore(ctx){
  const a = typeof tioAddon === 'function' && tioAddon(); if (!a || !ctx || !rdKey()) return [];
  const id = streamIds(ctx.id, ctx).find(x => /^tt\d+/.test(String(x || ''))); if (!id) return [];
  const c = tioCfg(), base = TIO_PROV.filter(p => p[2] !== 'f').map(p => p[0]);
  const prov = [...new Set([...((c.providers || []).length ? c.providers : base), 'torrent9', 'cinecalidad'])];
  const url = tioUrl({...c, providers:prov, language:['french', 'latino']}).replace(/\/manifest\.json$/, '');
  const r = await getJSON(`${url}/stream/${ctx.type === 'movie' ? 'movie' : 'series'}/${enc(id)}.json`);
  const list = ((r && r.streams) || []).filter(x => x && x.url && !/\.m3u8/i.test(x.url));
  return ctx.ep ? epClean(list, ctx.sid || id, ctx.ep.parts) : list;
}
/* the sources the player can move to for each language, best first, and what each source says it has */
function langTable(s, pool){
  const out = {tags:{[s.url]:srcAudio(s)}};
  const cap = Number(lsGet('streamlet.ui', {}).maxQ) || 99999, r0 = Math.min(resOf(s) || 1080, cap), cached = x => /\[[A-Z]{2}\+\]|cached|\u26A1/i.test(String(x.name || '') + ' ' + String(x.title || '')) ? 0 : 1;
  for (const L of ['en', 'fr', 'es']) {
    out[L] = pool.filter(x => x.url !== s.url && !isBadStream(x)).map(x => [x, audioFit(x, L)]).filter(([, f]) => f < 9)
      .sort((a, b) => a[1] - b[1] || cached(a[0]) - cached(b[0]) || Math.abs(Math.min(resOf(a[0]) || 1080, cap) - r0) - Math.abs(Math.min(resOf(b[0]) || 1080, cap) - r0))
      .slice(0, 6).map(([x, f]) => { out.tags[x.url] = srcAudio(x); return {url:x.url, v:L === 'es' && f > 0 ? 0 : 1, c:cached(x) === 0 ? 1 : 0}; });   // c: ready on Real-Debrid (the player may read its tracks)
  }
  return out;
}
/* everything the player needs for one video: subtitles, audio languages (and other sources that have them), backups, intro times.
   Also built ahead of time for the next episode: the player then starts it by itself, the app isn't needed in between */
async function playBuild(s, title, ctx){
  const N = nativePlayer();
  let subs = [];
  const pr = ctx && ctx._prep;                                                     // the next episode, made ready while the last one ended
  const segP = ctx && ctx.offline ? Promise.resolve(null) : pr ? Promise.resolve(pr.segs) : withTimeout(fetchSegments(ctx), 2500).catch(() => null);
  const qc = /^(TVA\+|Radio-Canada|ICI TOU\.TV|Noovo|Télé-Québec)/.test(String(s.name || '')) || /^qc:/.test(String(ctx && ctx.id || ''));   // Québec sources: only their own FR-CA captions
  let moreDone = false; const moreP = (qc || (ctx && ctx.offline) ? Promise.resolve([]) : pr ? Promise.resolve(pr.more || []) : withTimeout(langMore(ctx), 9000).catch(() => [])).then(x => { moreDone = true; return x; });
  if (ctx && !ctx.offline && !qc) { if (pr) subs = (pr.subs || []).slice(); else try { subs = await withTimeout(collectSubs(ctx), 5000); } catch {} }   // a downloaded file brings its own subtitles
  const segs = await segP;
  await Promise.race([moreP, sleep(1500)]);                                 // the extra sources: waited for a moment at most, the rest reaches the player while it plays
  for (const sub of (s.subtitles || [])) subs.push({url:sub.url, lang:sub.lang || 'eng', label:sub.label, flat:sub.flat, own:true});
  const pref = qc ? 'fr' : effSub() !== 'off' ? effSub() : null;          // Québec: FR-CA on by default
  subRank(subs, s).forEach((x, i) => { x._r = i; });                   // the ones made for this release first: the player turns on the first
  subs.sort((a, b) => (pref && sameLang(b.lang, pref) ? 1 : 0) - (pref && sameLang(a.lang, pref) ? 1 : 0) || a._r - b._r);
  const seen = {}, picked = [];
  for (const x of subs) {                      // preferred language: up to 6 options, others: up to 2 each
    const n = langName(x.lang), cap = pref && sameLang(x.lang, pref) ? 6 : 2;
    seen[n] = seen[n] || 0;
    if (seen[n] < cap && picked.length < 24) { seen[n]++; picked.push({url:x.url, lang:code2(x.lang) || String(x.lang), flat:x.flat || undefined, label:x.label ? x.label : qc ? 'FR-CA' + (seen[n] > 1 ? ' ' + seen[n] : '') : n + (seen[n] > 1 ? ' ' + seen[n] : '') + (x._src ? ' · ' + x._src : '')}); }   // English 2 · WEB
  }
  const saved = ctx && histGet().find(x => x.k === `${ctx.type}|${ctx.id}`);
  const startMs = ctx && ctx.fresh || uiGet().resume === false ? 0 : saved && !saved.upnext && saved.pos > 20 ? Math.round(saved.pos * 1000) : 0;   // Settings > Playback > Resume
  const epLine = ctx && ctx.ep ? `S${ctx.ep.season ?? 1}:E${ctx.ep.episode ?? ''}` + (ctx.ep.title ? ' · ' + ctx.ep.title : '') : '';
  const itemId = ctx && ctx.info && ctx.info.item.id, nextTitle = ctx && ctx.next ? `S${ctx.next.season ?? 1}:E${ctx.next.episode ?? ''}` + (ctx.next.title ? ' · ' + ctx.next.title : '') : '';
  const alts = autoPickOn() ? ((ctx && ctx._list) || []).filter(x => x && x !== s && x.url && !isBadStream(x) && !/\.m3u8/i.test(x.url)).slice(0, 4) : [];   // automatic pick: the player moves to these by itself if this one keeps failing
  const expectMs = ctx && ctx.ep && !qc ? (parseInt(ctx.ep.runtime, 10) || 0) * 60000 : 0;
  /* audio language: for English, French and Spanish (Latino) the player can move to a source that has it, at the same spot */
  const pool = ((ctx && ctx._list) || []).filter(x => x && x.url && !/\.m3u8/i.test(x.url));
  const addMore = list => { let n = 0; for (const x of list) if (!pool.some(y => y.url === x.url)) { pool.push(x); n++; } return n; };
  if (moreDone) addMore(await moreP);
  const langAlts = qc || (ctx && ctx.offline) ? {tags:{[s.url]:srcAudio(s)}} : langTable(s, pool);
  const want = titleLang(itemId) || (effAudio() === 'any' ? null : code2(effAudio())), audioWant = !qc && ['en', 'fr', 'es'].includes(want) ? want : '';   // the episode's length: the player moves on from a file far longer or shorter (another / a double episode)
  const bgArt = (ctx && ctx.info && ctx.info.item && ctx.info.item.background) || (ctx && ctx.meta && ctx.meta.background) || '';   // the show's picture (never an episode still) behind the player while it loads
  const opts = {bgArt, fromNext:!!(ctx && ctx.fromNext), chain:(ctx && ctx.chain) || 0, stillOn:!!(ctx && ctx.next && uiPlay('still', true)), langAlts:JSON.stringify(langAlts), audioWant, audioAuto:autoPickOn() && !qc, expectMs, nextTitle, autoPick:autoPickOn(), alts:JSON.stringify(alts.map(x => ({url:x.url}))), episode:!!(ctx && ctx.ep), subDelay:(mapGet('streamlet.subdelay')[itemId] || 0), autoSync:uiPlay('subsync', true), url:s.url, title:title || '', autoNext:uiPlay('autonext', true), autoSkip:uiPlay('autoskip', false), hw:uiPlay('hw', true), fps:uiPlay('fps', true), tunnel:uiPlay('tunnel', false), pass:uiPlay('pass', true), skip:Number(lsGet('streamlet.ui', {}).skip) || 10, segs:segs ? JSON.stringify(segs) : '', eps:(ctx && ctx.eps && ctx.ep ? JSON.stringify(ctx.eps.map(x => ({s:x.season, e:x.episode, t:x.title || '', th:x.thumb || ''}))) : ''), curSeason:(ctx && ctx.ep ? ctx.ep.season ?? 1 : 1), curEpisode:(ctx && ctx.ep ? ctx.ep.episode ?? 0 : 0), subtitle:epLine, wnProfile:(profile ? profile.id : ''), wnItem:(itemId || ''), wnKind:(ctx && ctx.ep ? 'episode' : 'movie'), wnTitle:((ctx && ctx.info && ctx.info.item && ctx.info.item.name) || title || ''), wnPoster:((ctx && ctx.info && ctx.info.item && (ctx.info.item.poster || ctx.info.item.background)) || ''), accent:(getComputedStyle(document.documentElement).getPropertyValue('--acc') || '').trim(), accent2:(getComputedStyle(document.documentElement).getPropertyValue('--acc2') || '').trim(), startMs, subtitles:picked, audioLang:code2(effAudio()) || null, subLang:pref ? (code2(pref) || pref) : null};
  return {s, title, ctx, opts, pool, alts, itemId, addMore, moreP, moreDone, startMs};
}
/* plays one video in the player and deals with how it ended. built: the player was already started by itself (the next episode, prepared) */
async function playNative(s, title, ctx, built){
  const N = nativePlayer();
  const b = built || await playBuild(s, title, ctx), {pool, alts, itemId, addMore, moreP} = b;
  const stream = {url:s.url, name:s.name, title:s.title};
  let prepAsked = false;
  const handle = await N.addListener('progress', e => {
    recordProgress(ctx, stream, e.position / 1000, e.duration / 1000);
    if (rdStream(stream)) liveBeat(title);                                  // tells the account's other homes Real-Debrid is in use
    if (!prepAsked && ctx && ctx.next && e.duration > 0 && (e.duration - e.position < 300000 || e.position / e.duration > .85)) { prepAsked = true; prepNext(ctx, s); }   // the last minutes: the next episode gets ready
  });
  try {
    if (!b.moreDone && N.langMore) moreP.then(list => { if (addMore(list)) N.langMore({json:JSON.stringify(langTable(s, pool))}).catch(() => {}); });   // arrived after the start: handed to the player
    const r = built ? await N.attach() : await N.play(b.opts);
    const byUrl = r && r.url && r.url !== s.url ? pool.find(x => x.url === r.url) : null;                 // a language change moved to another source
    const used = byUrl || (r && r.alt >= 0 && alts[r.alt] ? alts[r.alt] : s);      // the player may have moved to a backup source by itself
    if (r && r.lang && itemId) titleLangSet(itemId, r.lang);                  // picked in the player: this title plays in it from now on
    if (r && r.alt >= 0) { badStreams.add(s); badSet(s); for (let k = 0; k < r.alt; k++) { badStreams.add(alts[k]); badSet(alts[k]); } }
    if (r && r.failed) {
      if (r.alt >= 0) { badStreams.add(used); badSet(used); }
      badStreams.add(s); badSet(s); logErr(title, s, r.error); const el = streamEls.get(s); if (el) el.classList.add('bad');
      const list = (ctx && ctx._list) || [], i = list.indexOf(s);
      const nx = r.next && i >= 0 ? list.slice(i + 1).find(x => x && x.url && !badStreams.has(x)) : null;
      if (nx) { toast('Trying the next source…'); return playNative(nx, title, ctx); }
      toast(r.next ? 'No other sources to try.' : 'That source failed. Pick another one.');
    } else {
      if (r && r.duration) recordProgress(ctx, stream, r.position / 1000, r.duration / 1000, true);
      if (r && itemId && r.position > 20000) prefSet(itemId, used);
      if (r && itemId && typeof r.subDelay === 'number') { const m = mapGet('streamlet.subdelay'); if (r.subDelay) m[itemId] = r.subDelay; else delete m[itemId]; lsSet('streamlet.subdelay', m); }
      if (r && r.autoNext && ctx && ctx.next) {                              // episodes in a row with no one touching the remote: after the 3rd, the player asks first
        const chain = r.byTimer && !r.touched ? (ctx.chain || 0) + 1 : 0, q = nextQueue;
        if (r.queued && q && q.forUrl === s.url) {                          // the player already started it: the app just follows it
          nextQueue = null; nextPrep = null; q.b.ctx.chain = chain;
          queueMicrotask(() => playNative(q.b.s, q.b.title, q.b.ctx, q.b));
        } else queueMicrotask(() => autoPlayNext({...ctx, chain}, used));
      }
      else if (r && r.pick && ctx && ctx.eps) queueMicrotask(() => playEpisodeOf(ctx, r.pick.season, r.pick.episode, used));
    }
  } catch (e) { toast("Couldn't start the native player: " + ((e && e.message) || e)); if (ctx && ctx.fromNext && N.closePlayer) N.closePlayer().catch(() => {}); }
  finally { try { handle.remove(); } catch {} liveEnd(); if (!$('#home').hidden) renderCW(); }
}
/* plays the next episode by itself: same kind of source as before when one exists */
async function autoPlayNext(ctx, prev){
  const nx = ctx.next; if (!nx || !ctx.info) return;
  const [next, rest] = epAfter(ctx, nx);
  return playEpisode(ctx, nx, prev, rest, next);
}
/* the viewer picked another episode inside the player */
function playEpisodeOf(ctx, season, episode, prev){
  const eps = ctx.eps || [], i = eps.findIndex(x => x.season === season && x.episode === episode); if (i < 0) return;
  return playEpisode({...ctx, chain:0}, eps[i], prev, eps.slice(i + 2, i + 6), eps[i + 1] || null);
}
/* plays an episode from the same kind of source as the previous one when one exists */
/* the sources of an episode, ranked: your kind of source first (the same release, or the same group, quality, addon) */
async function epFetch(ctx, nx){
  const imdb = ctx.alt && ctx.alt[0] ? String(ctx.alt[0]).split(':')[0] : null;
  const alt = nx.sid ? [] : imdb ? [`${imdb}:${nx.season}:${nx.episode}`] : [], cands = nx.sid ? [nx.sid] : [nx.id, ...alt];
  const srcs = streamPool().map(a => ({a, sid:cands.find(c => supports(a, 'stream', ctx.type, c))})).filter(x => x.sid);
  let all = [];
  await Promise.all(srcs.map(async ({a, sid}) => { try { const r = await withTimeout(getJSON(`${a.base}/stream/${ctx.type}/${enc(sid)}.json`), 12000); all.push(...(r.streams || []).filter(x => x && x.url)); } catch {} }));
  return {all:epClean(all, nx.sid || cands[0], nx.parts), alt};
}
const epPick = (all, ctx, prev) => {
  const list = rankStreams(sortByLang(all.slice()), ctx.info.item.id), sig = sigOf(prev);
  return {all:list, st:list.find(x => !isBadStream(x) && sigOf(x) === sig) || list.find(x => !isBadStream(x))};
};
const epCtx = (ctx, nx, alt, next, rest) => ({type:ctx.type, id:nx.id, info:ctx.info, alt, eps:ctx.eps, sid:nx.sid, ep:{season:nx.season, episode:nx.episode, title:nx.title, runtime:nx.runtime, parts:nx.parts, sid:nx.sid}, next:next || null, rest:rest || []});
/* what comes after an episode: [next, the ones after it] */
const epAfter = (ctx, nx) => { const eps = ctx.eps, i = eps ? eps.findIndex(x => x.id === nx.id) : -1; return i >= 0 ? [eps[i + 1] || null, eps.slice(i + 2, i + 6)] : [(ctx.rest || [])[0] || null, (ctx.rest || []).slice(1)]; };
/* the next episode made ready near the end of this one (sources, the real file link, subtitles, intro times), so it starts at once */
let nextPrep = null;
async function prepNext(ctx, prev){
  const N = nativePlayer(), nx = ctx && ctx.next;
  if (!nx || !ctx.info || ctx.offline) return;
  if (nextPrep && nextPrep.id === nx.id && Date.now() - nextPrep.at < 3 * 3600e3) { if (nextPrep.ready) queueNext(ctx, prev, nextPrep, nextPrep); return; }   // already prepared (watched again): handed to this player too
  const p = nextPrep = {id:nx.id, show:ctx.info.item.id, at:Date.now()};
  p.done = (async () => {                                                      // in two steps: the sources (and the real file link), then subtitles, intro times, more languages
    const {all, alt} = await epFetch(ctx, nx);
    let st = epPick(all, ctx, prev).st;
    for (let k = 0; st && N && k < 3; k++) {                                // Real-Debrid gets the file ready now; a packed (RAR) release is set aside for another
      try { await withTimeout(N.resolveLink({url:st.url}), 30000); break; }
      catch (e) { if (!/archive/.test(String((e && e.message) || e))) break; badStreams.add(st); badSet(st); st = epPick(all, ctx, prev).st; }
    }
    if (nextPrep !== p || !all.length) return;
    Object.assign(p, {all, alt});
    if (effSub() === 'off') queueNext(ctx, prev, p, {subs:[], segs:null, more:[]});   // no subtitles wanted: the player can have it already
    const [next, rest] = epAfter(ctx, nx), nctx = epCtx(ctx, nx, alt, next, rest);
    const [subs, segs, more] = await Promise.all([withTimeout(collectSubs(nctx), 15000).catch(() => []), withTimeout(fetchSegments(nctx), 8000).catch(() => null), withTimeout(langMore(nctx), 20000).catch(() => [])]);
    Object.assign(p, {subs, segs, more, ready:true});
    queueNext(ctx, prev, p, p);
  })().catch(() => {});
  await p.done;
  if (nextPrep === p && !p.all) nextPrep = null;
}
/* the next episode handed to the player, complete: when this one ends it starts it by itself, at once */
let nextQueue = null;
async function queueNext(ctx, prev, p, extra){
  const N = nativePlayer(); if (!N || !N.queueNext || nextPrep !== p || !prev || !prev.url) return;
  try {
    const nx = ctx.next, {all, st} = epPick(p.all, ctx, prev); if (!st) return;
    const [next, rest] = epAfter(ctx, nx);
    const b = await playBuild(st, ctx.info.item.name, {...epCtx(ctx, nx, p.alt, next, rest), _list:all, _prep:{...p, ...extra}, chain:0, fromNext:true});
    if (nextPrep !== p) return;
    await N.queueNext({...b.opts, forUrl:prev.url});
    nextQueue = {forUrl:prev.url, b};
  } catch {}
}
async function playEpisode(ctx, nx, prev, rest, next){
  let pr = nextPrep && nextPrep.id === nx.id && nextPrep.show === ctx.info.item.id && Date.now() - nextPrep.at < 3 * 3600e3 ? nextPrep : null;
  if (pr && !pr.ready) await Promise.race([pr.done, sleep(pr.all ? 2500 : 10000)]);   // still getting ready ("Play now" pressed early): its work is waited for, not done twice
  if (pr && !pr.all) pr = null;
  if (pr) nextPrep = null;
  const N = nativePlayer();
  if (!pr) toast('Loading ' + (nx.title ? nx.title : 'episode ' + nx.episode) + '…');
  const {all:found, alt} = pr || await epFetch(ctx, nx);
  const {all, st} = epPick(found, ctx, prev);
  if (!st) { toast('No sources found for that episode.'); if (N && N.closePlayer) N.closePlayer().catch(() => {}); return; }   // the player waiting for it closes
  return playNative(st, ctx.info.item.name, {...epCtx(ctx, nx, alt, next, rest), _list:all, _prep:pr && pr.ready ? pr : null, chain:ctx.chain || 0, fromNext:true});
}
function saveProgress(force){ const v = $('#vid'); recordProgress(pl.ctx, pl.stream, v.currentTime, v.duration, force); }
let lastRec = {k:'', t:0};
function recordProgress(c, stream, pos, dur, force){
  if (!c || !c.info || !profile) return;
  if (!isFinite(dur) || dur < 60 || pos < 15) return;
  const it = c.info.item, key = `${c.type}|${c.id}`;
  const es = c.ep ? (c.ep.season ?? 1) : 0, ee = c.ep ? (c.ep.episode ?? 0) : 0, fin = pos / dur >= 0.92;
  if (!fin && !force && lastRec.k === key && Date.now() - lastRec.t < 15000) return;      // while playing: the position is saved every 15 s, not on every tick
  lastRec = {k:key, t:Date.now()};
  syncSoft = !fin;                                                                          // progress alone can wait for the next quiet moment to go to the cloud
  try { recordProgressNow(c, stream, pos, dur, it, key, es, ee, fin); } finally { syncSoft = false; }
}
/* which space's Continue watching a title goes to: the space it was played in. A space showing "History from all spaces" only shows
   the others' titles: playing one from there leaves it in the space it already belongs to */
const spaceKnown = id => !!id && spaces.some(s => s.id === id);
function histSpaceOf(it){
  const here = cur && cur.id;
  if (allHist()) {
    const old = histGet().find(x => x.itemId === it.id); if (old && spaceKnown(old.space)) return old.space;
    const sh = pget('shows', {})[it.id]; if (sh && spaceKnown(sh.sp)) return sh.sp;
  }
  return here;
}
function recordProgressNow(c, stream, pos, dur, it, key, es, ee, fin){
  epPut(it.id, es, ee, fin ? {pos:0, dur, done:true} : {pos, dur, done:false});
  if (it.type === 'series' || c.ep) showNote(it.id, it.name, it.poster, it.background, c.info.addonId);
  if (fin) {                       // finished: drop it, queue the next episode
    histRemove(key);
    if (it.type === 'movie') watchedAdd({itemId:it.id, type:it.type, name:it.name});     // a series is never marked watched just because its newest episode ended
    if (c.next) histPut({k:`${c.type}|${c.next.id}`, type:c.type, id:c.next.id, itemId:it.id, itemType:it.type, name:it.name, poster:it.poster, background:it.background,
      addonId:c.info.addonId, ep:{season:c.next.season, episode:c.next.episode, title:c.next.title}, pos:0, dur:0, t:Date.now(), space:histSpaceOf(it), upnext:true, rel:c.next.released || ''});
    return;
  }
  histPut({k:key, type:c.type, id:c.id, itemId:it.id, itemType:it.type, name:it.name, poster:it.poster, background:it.background, addonId:c.info.addonId,
    ep:c.ep || null, next:c.next || null, pos, dur, t:Date.now(), space:histSpaceOf(it), stream});
}
$('#vid').addEventListener('timeupdate', () => { if (Date.now() - lastSave > 10000) { lastSave = Date.now(); saveProgress(); } });
$('#vid').addEventListener('pause', () => saveProgress(true));
$('#vid').addEventListener('ended', () => saveProgress(true));
document.addEventListener('visibilitychange', () => { if (document.hidden && !$('#player').hidden) saveProgress(true); });
async function stopPlayer(){
  saveProgress(true);
  const v = $('#vid'); v.pause(); if (hls) { hls.destroy(); hls = null; }
  v.querySelectorAll('track').forEach(t => t.remove()); if (pl.blob) URL.revokeObjectURL(pl.blob);
  pl = {id:pl.id + 1, ctx:null, subs:[], loading:false, nSrc:0, cur:null, offset:0, blob:null};
  { const o = $('#iosHelp'); if (o) o.remove(); }
  v.removeAttribute('src'); v.load(); $('#player').hidden = true; $('#ppanel').hidden = true; $('#pback').hidden = true;
  if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch {} }
}
$('#closePlayer').onclick = () => popLayer('player');

