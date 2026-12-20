/* ---------- profile + settings pages ---------- */
function renderMe(){
  const box = $('#me'); if (!profile) return;
  const hs = histGet().length, ws = wlGet().length;
  box.replaceChildren(
    h('div', {class:'pagehead'}, h('h1', null, 'Profile')),
    h('div', {class:'pad'},
      h('div', {class:'addon mecard'}, h('div', {class:'mepav'}, avatarEl(profile, 88)),
        h('div', null, h('h2', {style:'margin:0;font-size:24px'}, profile.name), h('p', {style:'margin:4px 0 0;color:var(--mut)'}, user ? (user.email || 'Signed in') : 'This device only'))),
      h('div', {class:'mestats'}, h('div', {class:'addon'}, h('b', null, String(hs)), h('span', null, 'In progress')), h('div', {class:'addon'}, h('b', null, String(ws)), h('span', null, 'In watchlist'))),
      h('div', {class:'mebtns'},
        h('button', {class:'btn', type:'button', onclick:() => showProfiles()}, 'Switch profile'),
        h('button', {class:'btn ghost', type:'button', onclick:() => editProfile(profile.id)}, 'Edit profile'),
        h('button', {class:'btn ghost', type:'button', onclick:() => { manageProfiles = true; showProfiles(); manageProfiles = true; renderProfiles(); }}, 'Manage profiles')),
      profiles.length > 1 ? h('div', null, h('div', {class:'lbl'}, 'Switch quickly'),
        h('div', {class:'pchips'}, profiles.filter(x => x.id !== profile.id).map(x => h('button', {class:'chip', type:'button', onclick:async e => { const b = e.currentTarget; if (await kidGate(x)) pickProfileFx(x, b); }}, avatarEl(x, 22), ' ' + x.name)))) : null,
      ));
}
const APP_BUILD = '2.0';
/* the Profile page opens with just its card and list; the settings sections are prepared the first time one opens (quicker on a TV) */
let setFilled = false, setRowWant = null;
function renderSettings(){
  setFilled = false;
  if (setCatWant) { setFilled = true; settingsFillAll(); return; }
  $('#setBack').onclick = closeSetSub; dropSetSub(); showSetHome();
}
function settingsFilled(){ if (!setFilled) { setFilled = true; settingsFillAll(); } }
function settingsFillAll(){
  fillAccountUI(); fillSettingsUI();
  const u = lsGet('streamlet.ui', {}), tv = document.body.classList.contains('tv');
  const up = $('#setUpc'); up.checked = uiGet().showUpcoming !== false; up.onchange = () => uiSet({showUpcoming:up.checked});
  const au = $('#setAuto'), mq = $('#setMaxQ'), sk = $('#setSkip');
  au.checked = u.autoPick !== false; au.onchange = () => lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), autoPick:au.checked});
  $('#rowMaxQ').hidden = !au.checked; au.addEventListener('change', () => { $('#rowMaxQ').hidden = !au.checked; });
  if (tv) { $('#skLbl').firstChild.textContent = 'Skip interval'; $('#skHint').textContent = 'Seconds to jump with the remote\'s left and right buttons'; }
  mq.value = u.maxQ || 'best'; mq.onchange = () => lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), maxQ:mq.value});
  sk.value = String(u.skip || 10); sk.onchange = () => lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), skip:Number(sk.value)});
  const sa = $('#setSrchAll'); sa.checked = u.srchAll !== false; sa.onchange = () => lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), srchAll:sa.checked});
  const anim = $('#setAnim'), glass = $('#setGlass');
  anim.checked = u.anim !== false; glass.checked = u.glass === undefined ? !tv : u.glass !== false;
  anim.onchange = () => { lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), anim:anim.checked}); applyUI(); };
  glass.onchange = () => { lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), glass:glass.checked}); applyUI(); };
  const snd = $('#setSnd'); snd.checked = u.sound !== false;
  snd.onchange = () => { lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), sound:snd.checked}); if (snd.checked) sfx.select(); };
  $('#setPlay').hidden = !nativePlayer();
  { const tvUi = isTVui(), sv = $('#setSaver'), mn = $('#setSaverMin'); $('#rowSaver').hidden = !tvUi; $('#rowSaverMin').hidden = !tvUi || u.saver === false;
    sv.checked = u.saver !== false;
    mn.replaceChildren(...[1, 2, 3, 5, 10, 15, 30, 60].map(m => h('option', {value:String(m)}, m === 60 ? '1 hour' : m + (m === 1 ? ' minute' : ' minutes')))); mn.value = String(u.saverMin || 5); if (mn.value !== String(u.saverMin || 5)) mn.value = '5';
    mn.disabled = !sv.checked;
    sv.onchange = () => { $('#rowSaverMin').hidden = !sv.checked; lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), saver:sv.checked}); mn.disabled = !sv.checked; try { if (window.saverArm) { if (sv.checked) saverArm(); else { saverStop(); saverArm(); } } } catch {} };
    mn.onchange = () => { lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), saverMin:+mn.value}); try { if (window.saverArm) saverArm(); } catch {} }; }
  for (const [id, k, d] of [['#setAutoNext', 'autonext', true], ['#setStill', 'still', true], ['#setPrev', 'previews', true], ['#setAutoSkip', 'autoskip', false], ['#setHw', 'hw', true], ['#setFps', 'fps', true], ['#setTun', 'tunnel', false], ['#setPass', 'pass', true], ['#setSubSync', 'subsync', true]]) {
    const el = $(id); el.checked = u[k] === undefined ? d : u[k] !== false && !!u[k];
    el.onchange = () => { lsSet('streamlet.ui', {...lsGet('streamlet.ui', {}), [k]:el.checked}); };
  }
  $('#verLine').textContent = 'Streamlet · web version';
  { const N = nativePlayer(); if (N && N.appVersion) N.appVersion().then(r => { $('#verLine').textContent = `Streamlet · ${vName(r.code)} · Android app`; }).catch(() => {}); }
  settingsPlus();                                                         // categories and the newer settings (27-settings-plus.js)
}
function applyUI(){
  const u = lsGet('streamlet.ui', {}), tv = document.body.classList.contains('tv');
  document.body.classList.toggle('noanim', u.anim === false);
  document.body.classList.toggle('noglass', u.glass === undefined ? tv : u.glass === false);
}
async function logText(nativeN = 40){
  const when = t => new Date(t).toLocaleString([], {month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'});
  const play = lsGet('streamlet.errlog', []), sys = lsGet('streamlet.syslog', []), N = nativePlayer();
  let native = ''; try { if (N && N.getLog) native = ((await N.getLog()) || {}).log || ''; } catch {}
  const lines = [`Streamlet ${APP_BUILD} · ${document.body.classList.contains('tv') ? 'TV' : 'phone/web'} · ${innerWidth}x${innerHeight} · ${navigator.onLine ? 'online' : 'offline'}`, ''];
  lines.push('PLAYBACK ERRORS' + (play.length ? '' : ': none'));
  for (const e of play.slice(0, 15)) lines.push(`${when(e.t)} · ${e.title || 'Unknown'} · ${e.src || 'source'}${e.code ? ' · ' + e.code : ''}`);
  lines.push('', 'APP ERRORS' + (sys.length ? '' : ': none'));
  for (const e of sys.slice(0, 20)) lines.push(`${when(e.t)} · ${e.k} · ${e.m}${e.n > 1 ? ' (x' + e.n + ')' : ''}`);
  if (profile) { const sh = pget('shows', {}), rem = pget('epRemoved', {}), eps = epAll();
    lines.push('', 'CONTINUE WATCHING (this profile)', `space: ${cur ? cur.id : '-'} · shows remembered: ${Object.keys(sh).map(i => i.slice(0, 28) + '@' + sh[i].sp).join(', ') || 'none'}`,
      `episode records: ${eps.length} · shows in them: ${[...new Set(eps.map(r => r.itemId.slice(0, 28)))].join(', ') || 'none'} · taken off: ${Object.keys(rem).slice(0, 6).map(k => k.slice(-34)).join(', ') || 'none'}`, ...cwDiag.map(x => '  ' + x)); }
  const ls = lsGet('streamlet.lastsearch', null);
  if (ls && ls.rows) { lines.push('', `LAST SEARCH: "${ls.q}" at ${when(ls.t)}`); for (const r of ls.rows.slice(0, 40)) lines.push(r); }
  if (N) lines.push('', 'ANDROID LOG' + (native.trim() ? '' : ': empty'), ...native.trim().split('\n').slice(-nativeN));
  return lines.join('\n');
}
/* the TV's log, sent to your account so the phone can read and copy it (Settings > Diagnostics on the phone) */
const logDev = () => document.body.classList.contains('tv') ? 'tv' : 'phone';
async function sendLog(quiet){
  if (!user || !db || !FB) { if (!quiet) toast('Sign in on both devices to send the log'); return false; }
  try {
    const text = (await logText(200)).slice(-60000);
    await FB.fs.setDoc(FB.fs.doc(db, 'users', user.uid, 'sync', 'diag_' + logDev()), {text, t:Date.now(), dev:logDev()});
    if (!quiet) toast(logDev() === 'tv' ? 'Sent: open Settings > Diagnostics on your phone' : 'Sent: open Settings > Diagnostics on your TV');
    return true;
  } catch (e) { if (!quiet) toast("Couldn't send the log: " + (e.message || e)); return false; }
}
let logAutoT = 0;
function sendLogSoon(){ if (logDev() !== 'tv') return; clearTimeout(logAutoT); logAutoT = setTimeout(() => sendLog(true), 4000); }   // a playback problem on the TV: the log goes to the phone by itself
async function renderLog(){
  const box = $('#logBody'), N = nativePlayer(), when = t => new Date(t).toLocaleString([], {month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'});
  const text = await logText(), ta = h('textarea', {readonly:'', rows:'10', class:'f', style:'width:100%;font:12px/1.4 monospace;white-space:pre'}); ta.value = text;
  const copy = h('button', {class:'btn ghost sm', type:'button', onclick:async () => {
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { ta.focus(); ta.select(); try { document.execCommand('copy'); toast('Copied'); } catch { toast('Select the text and copy it'); } }
  }}, 'Copy');
  const share = navigator.share ? h('button', {class:'btn ghost sm', type:'button', onclick:() => navigator.share({title:'Streamlet log', text}).catch(() => {})}, 'Share') : null;
  const clear = h('button', {class:'btn ghost sm', type:'button', onclick:async () => { lsSet('streamlet.errlog', []); lsSet('streamlet.syslog', []); try { if (N && N.clearLog) await N.clearLog(); } catch {} renderLog(); }}, 'Clear');
  const send = h('button', {class:'btn ghost sm', type:'button', onclick:() => sendLog(false)}, logDev() === 'tv' ? 'Send to my phone' : 'Send to my TV');
  box.replaceChildren(ta, h('div', {style:'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap'}, copy, share, send, clear));
  if (user && db && FB) try {                                           // the other device's last log, ready to copy here
    const other = logDev() === 'tv' ? 'phone' : 'tv', d = await FB.fs.getDoc(FB.fs.doc(db, 'users', user.uid, 'sync', 'diag_' + other));
    if (d.exists()) {
      const r = d.data(), ta2 = h('textarea', {readonly:'', rows:'10', class:'f', style:'width:100%;font:12px/1.4 monospace;white-space:pre'}); ta2.value = r.text || '';
      const cp2 = h('button', {class:'btn ghost sm', type:'button', onclick:async () => { try { await navigator.clipboard.writeText(r.text || ''); toast('Copied'); } catch { ta2.focus(); ta2.select(); try { document.execCommand('copy'); toast('Copied'); } catch { toast('Select the text and copy it'); } } }}, 'Copy');
      const sh2 = navigator.share ? h('button', {class:'btn ghost sm', type:'button', onclick:() => navigator.share({title:'Streamlet ' + other + ' log', text:r.text || ''}).catch(() => {})}, 'Share') : null;
      box.append(h('h4', {style:'margin:18px 0 8px'}, `Log from your ${other === 'tv' ? 'TV' : 'phone'} · sent ${when(r.t)}`), ta2, h('div', {style:'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap'}, cp2, sh2));
    }
  } catch {}
}
$('#logBox').addEventListener('toggle', () => { if ($('#logBox').open) renderLog(); });
{ const sync = () => { $('#offline').hidden = navigator.onLine; }; addEventListener('online', sync); addEventListener('offline', sync); sync(); }
/*@tv*/
document.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('scroll', () => { if (scrollX) scrollTo(0, scrollY); }, {passive:true});   // the TV page never scrolls sideways
document.addEventListener('dragstart', e => e.preventDefault());
/*@end*/
$('#closeBtn').onclick = async () => {
  try { const A = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App; if (A && A.exitApp) { await A.exitApp(); return; } } catch {}
  window.close(); toast('You can close this tab.');
};
$('#restartBtn').onclick = () => $('#updBtn').onclick();             // About > Restart: same as Restart in the Close Streamlet dialog
$('#updBtn').onclick = async () => {                                  // clears everything the app has cached (never your data), then starts again with a fresh copy
  toast('Clearing the cache…');
  try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch {}
  try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
  try { const N = nativePlayer(); if (N && N.clearWebCache) await N.clearWebCache(); } catch {}
  setTimeout(() => { location.href = location.pathname + '?r=' + Date.now(); }, 300);   // a new address, so even a stuck copy of the page is skipped
};

/* ---------- profile picker ---------- */
let manageProfiles = false, keepManage = false;
function showProfiles(){
  cur = null; applyTheme('ember');
  document.body.classList.add('launch'); document.body.style.overflow = '';
  $('#launcher').hidden = true; $('#login').hidden = true; $('#detail').hidden = true; $('#player').hidden = true; $('#spaceEd').hidden = true; $('#profEd').hidden = true;
  manageProfiles = keepManage; keepManage = false; renderProfiles();      // back from editing a profile: still managing
  window.scrollTo(0,0); pushPage();
}
let pfx = false;
const nextFrames = n => new Promise(r => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const animDone = a => new Promise(r => { a.onfinish = r; a.oncancel = r; });
async function pickProfileFx(pr, tile){
  const av = tile && tile.querySelector('.av');
  if (pfx) return;
  if (!av || !av.animate || document.body.classList.contains('noanim')) { selectProfile(pr); return; }
  pfx = true;
  const r0 = av.getBoundingClientRect();
  const f = h('div', {class:'pflight'}, avatarEl(pr, 100));
  const cover = h('div', {class:'pcover'});
  const P = $('#profiles');
  let hideEl = null;
  try {
    document.body.append(cover, f);
    // calibrate: how many screen px does 1 CSS px / 1 px of translate cover here?
    f.style.cssText = 'left:0;top:0;width:100px;height:100px;transform:none';
    const a0 = f.getBoundingClientRect(), kw = a0.width / 100 || 1;
    const BIG = 140;                                                   // the picture in the middle, whatever size it was picked at (a big tile, a small switch button)
    f.style.width = f.style.height = BIG + 'px';
    f.firstChild.style.width = f.firstChild.style.height = '100%';
    const b0 = f.getBoundingClientRect(); f.style.transform = 'translate(100px,100px)';
    const b1 = f.getBoundingClientRect(); f.style.transform = 'none';
    const kt = (b1.left - b0.left) / 100 || kw;
    const T = (x, y, sc) => `translate(${(x - b0.left) / kt}px,${(y - b0.top) / kt}px) scale(${sc})`;
    const vp = cover.getBoundingClientRect(), W = vp.width, H = vp.height;
    const bw = BIG * kw, start = T(r0.left, r0.top, r0.width / bw), mid = T(W / 2 - bw / 2, H / 2 - bw / 2, 1);
    f.style.transform = start; av.style.visibility = 'hidden';
    P.style.transition = 'opacity .35s'; P.style.opacity = '0';
    cover.animate([{opacity:0}, {opacity:1}], {duration:380, fill:'forwards', easing:'ease'});
    await animDone(f.animate([{transform:start}, {transform:mid}], {duration:480, easing:'cubic-bezier(.25,.8,.25,1)', fill:'forwards'}));
    await new Promise(r => setTimeout(r, 320));                      // hold in the middle
    const bar = h('div', {class:'pcbar'}, h('i')); cover.append(bar);  // ... with a progress bar under it while the space gets ready
    loadProg = f => { bar.classList.add('on'); bar.firstChild.style.width = Math.round(Math.max(.03, Math.min(1, f)) * 100) + '%'; };
    try { await selectProfile(pr); } finally { loadProg = null; }
    bar.style.opacity = '0'; P.style.opacity = ''; P.style.transition = '';
    await nextFrames(3);
    let tgt = null, tr = null, prevR = null;
    for (let i = 0; i < 45 && !tgt; i++) {                            // up to ~2.5 s for the destination to exist and sit still
      await new Promise(r => setTimeout(r, 55));
      const t = document.querySelector('#tabMe .navav .av') || document.querySelector('.lhead .spaceBtn .av');
      const r = t && t.getBoundingClientRect();
      if (r && r.width > 2) { if (prevR && Math.abs(r.left - prevR.left) < .5 && Math.abs(r.top - prevR.top) < .5) { tgt = t; tr = r; } prevR = r; }
    }
    if (!tgt) {
      cover.animate([{opacity:1}, {opacity:0}], {duration:350, fill:'forwards'}); await animDone(f.animate([{opacity:1}, {opacity:0}], {duration:350, fill:'forwards'}));
    } else {
      hideEl = tgt.closest('.navav') || tgt; hideEl.style.visibility = 'hidden';
      const end = T(tr.left, tr.top, tr.width / bw);
      cover.animate([{opacity:1}, {opacity:0}], {duration:700, fill:'forwards', easing:'ease'});
      await animDone(f.animate([{transform:mid}, {transform:end}], {duration:700, easing:'cubic-bezier(.45,0,.2,1)', fill:'forwards'}));
    }
  } catch { try { selectProfile(pr); } catch {} }
  finally { if (hideEl) hideEl.style.visibility = ''; f.remove(); cover.remove(); P.style.opacity = ''; P.style.transition = ''; pfx = false; }
}
function renderProfiles(){
  const P = $('#profiles'); P.hidden = false;
  const ask = h('input', {type:'checkbox'}); ask.checked = localStorage.getItem('streamlet.profile.ask') !== '0';
  ask.onchange = () => { try { localStorage.setItem('streamlet.profile.ask', ask.checked ? '1' : '0'); } catch {} };
  const showOn = !manageProfiles && profiles.length > 0;
  P.classList.toggle('pwshow', showOn);
  P.replaceChildren(
    showOn ? pshowEl() : null,
    h('h1', null, manageProfiles ? 'Manage profiles' : "Who's watching?"),
    h('div', {class:'pgrid'},
      ...profiles.map(pr => h('button', {class:'ptile', type:'button', onfocus:() => { if (showOn) pshowFor(pr); }, onmouseenter:() => { if (showOn) pshowFor(pr); }, onclick:ev => manageProfiles ? editProfile(pr.id) : pickProfileFx(pr, ev.currentTarget)},
        h('div', {class:'pav'}, avatarEl(pr, 88), manageProfiles ? h('span', {class:'pbadge', 'aria-hidden':'true'}, PENCIL_SVG()) : null, pr.kids ? h('span', {class:'kidtag'}, 'KIDS') : null), h('div', null, pr.name))),
      manageProfiles && profiles.length < 8 ? h('button', {class:'ptile', type:'button', onclick:() => editProfile(null)}, h('div', {class:'pav add'}, '+'), h('div', null, 'Add profile')) : null),
    h('div', {class:'lnks', style:'justify-content:center;margin-top:22px'},
      h('button', {class:'btn ghost sm', type:'button', onclick:async () => { if (!manageProfiles && !(await kidGate(null))) return; manageProfiles = !manageProfiles; renderProfiles(); }}, manageProfiles ? 'Done' : 'Manage profiles')),
    manageProfiles && profiles.length > 1 ? h('label', {class:'chk', style:'justify-content:center'}, ask, h('span', null, "Ask who's watching when the app opens")) : null);
  if (showOn) pshowFor(profiles.find(x => x.id === lsGet('streamlet.profile.last', null)) || profiles[0]);
}
/* "Who's watching?": a slideshow across the top made from the profile you're on (what it's watching, its list),
   or what's trending when it has nothing yet. Moving to another profile switches the pictures. */
let psT = 0, psFor = null, psList = [], psI = 0, psTrend = null;
function pshowEl(){ return h('div', {class:'pshow', 'aria-hidden':'true'}, h('div', {class:'psbg'}), h('div', {class:'psin'})); }
function psPics(pr){
  const tall = !document.body.classList.contains('tv'), out = [], seen = new Set(), add = (e, tag) => { const id = e.itemId || e.id, bg = tall ? (e.poster || e.background) : e.background; if (!bg || !id || seen.has(id)) return; seen.add(id); out.push({name:e.name || '', bg, tag, tall:tall && !!e.poster, id, type:e.type}); };   // phone (portrait): the poster
  for (const e of (plsGet(pr.id, 'history', []) || []).filter(x => !x.upnext)) add(e, 'Continue watching');
  for (const e of plsGet(pr.id, 'watchlist', []) || []) add(e, 'On your list');
  return out.slice(0, 10);
}
async function psTrending(){
  if (psTrend) return psTrend; const key = lsGet('streamlet.tmdb', ''); if (!key) return [];
  try { const r = await tmdbGet('/trending/all/week', key); const tall = !document.body.classList.contains('tv'); psTrend = (r.results || []).filter(x => tall ? x.poster_path : x.backdrop_path).slice(0, 10).map(x => ({name:x.title || x.name || '', bg:tall ? 'https://image.tmdb.org/t/p/w780' + x.poster_path : 'https://image.tmdb.org/t/p/w1280' + x.backdrop_path, tag:'Trending this week', tall, id:'tmdb:' + x.id, type:x.media_type === 'movie' ? 'movie' : 'series'})); } catch { psTrend = []; }
  return psTrend;
}
function pshowFor(pr){
  if (!pr || psFor === pr.id) return; psFor = pr.id;
  clearTimeout(psT);
  psT = setTimeout(async () => {
    let list = psPics(pr);
    if (list.length < 3 && !pr.kids) list = [...list, ...(await psTrending())].slice(0, 10);
    if (psFor !== pr.id) return;
    psList = list; psI = 0; psShow();
    if (typeof artFor === 'function') list.forEach(it => artFor({id:it.id, type:it.type}).catch(() => {}));   // their title logos, ready for their turn
  }, 160);
}
function psShow(){
  clearTimeout(psT);
  const P = $('#profiles'), bg = P && P.querySelector('.psbg'), tin = P && P.querySelector('.psin');
  if (!bg || P.hidden) return;
  if (!psList.length) { bg.querySelectorAll('img').forEach(o => o.classList.remove('on')); tin.replaceChildren(); return; }   // nothing for this profile (a kid with no history): just the dark backdrop
  const it = psList[psI % psList.length];
  const img = h('img', {alt:''});
  img.onload = () => {
    if (bg.lastChild !== img) { img.remove(); return; }
    requestAnimationFrame(() => { img.classList.add('on'); for (const o of [...bg.children]) if (o !== img) o.classList.remove('on'); });
    setTimeout(() => { for (const o of [...bg.children]) if (o !== img && !o.classList.contains('on')) o.remove(); }, 1200);
    const name = () => h('div', {class:'psname'}, it.name), a = typeof artKnown === 'function' ? artKnown({id:it.id}) : null;
    tin.replaceChildren(h('div', {class:'pstag'}, it.tag), it.tall ? null : a && a.lg   // the title logo when TMDB has one, the name otherwise (a poster already shows its title)
      ? h('img', {class:'pslogo', src:a.lg, alt:it.name, onerror:e => e.target.replaceWith(name())}) : name());
    if (!it.tall && (!a) && typeof artFor === 'function') artFor({id:it.id, type:it.type}).then(x => {   // not looked up yet: swap the name for the logo when it arrives
      if (x && x.lg && psList[psI % psList.length] === it && tin.isConnected) { const n = tin.querySelector('.psname'); if (n) n.replaceWith(h('img', {class:'pslogo', src:x.lg, alt:it.name, onerror:e => e.target.replaceWith(name())})); }
    }).catch(() => {});
  };
  img.onerror = () => img.remove();
  img.src = it.bg; bg.append(img);
  if (it.tall) P.querySelector('.pshow').style.setProperty('--psb', `url("${String(it.bg).replace(/"/g, '%22')}")`);   // phone: a blurred copy of the poster fills the screen behind it
  if (psList.length > 1) psT = setTimeout(() => { psI++; psShow(); }, 7000);
}
function editProfile(id, openCat){
  const isNew = !id;
  const pr = isNew ? {id:'p'+Date.now().toString(36), name:'', emoji:PROFILE_EMOJIS[profiles.length % PROFILE_EMOJIS.length], color:PROFILE_COLORS[profiles.length % PROFILE_COLORS.length], avatar:'a:' + ((profiles.length * 7 + 3) % AV_COUNT)}
                   : JSON.parse(JSON.stringify(profiles.find(x => x.id === id)));
  const ed = $('#profEd'); ed.hidden = false; ed.scrollTop = 0; pushLayer('pedit');
  if (!ed._focScroll) { ed._focScroll = 1; ed.addEventListener('focusin', e => {                 // the settings column scrolls to whatever the remote lands on
    const col = e.target.closest && e.target.closest('.pe2-r'); if (!col || col.scrollHeight <= col.clientHeight) return;
    const r = e.target.getBoundingClientRect(), c = col.getBoundingClientRect(), pad = 40;
    if (r.bottom > c.bottom - pad) col.scrollTop += r.bottom - c.bottom + pad; else if (r.top < c.top + pad) col.scrollTop -= c.top + pad - r.top;
  }); }
  if (!ed._noScroll) { ed._noScroll = 1; ed.addEventListener('scroll', () => { if (isTVui() && ed.scrollTop) ed.scrollTop = 0; }); }   // one screen on the TV: focus never shifts it
  const close = () => { try { avClose(); } catch {} try { peSubClose(true); } catch {} keepManage = manageProfiles && !$('#profiles').hidden; popLayer('pedit'); setTimeout(() => { keepManage = false; }, 1500); };
  const name = h('input', {class:'f pe-input', placeholder:'Name', maxlength:'16'}); name.value = pr.name;
  const prev = h('button', {type:'button', class:'avprev pe-avbtn', 'aria-label':'Change picture', title:'Change picture'});
  const paint = () => prev.replaceChildren(avatarEl(pr, 132), h('span', {class:'pbadge', 'aria-hidden':'true'}, PENCIL_SVG()));   // the same pencil as Manage profiles
  prev.onclick = () => avPicker(pr, paint);                            // the picture pop-up (31-avatars.js)
  paint();
  const del = h('button', {class:'btn ghost', type:'button'}, 'Delete'); let armed = false;
  del.onclick = () => {
    if (profiles.length < 2) { toast('Keep at least one profile.'); return; }
    if (!armed) { armed = true; del.textContent = 'Again to delete'; return; }
    profiles = profiles.filter(x => x.id !== pr.id); saveProfiles(); cloudDeleteProfile(pr.id);
    try { Object.keys(localStorage).filter(k => k.startsWith(`streamlet.p.${pr.id}.`)).forEach(k => { localStorage.removeItem(k); lsMem.delete(k); }); } catch {}
    if (profile && profile.id === pr.id) profile = null;
    launcherDirty = true; close();
  };
  const save = h('button', {class:'btn', type:'button', onclick:() => {
    if (!name.value.trim()) { toast('Give it a name.'); name.focus(); return; }
    pr.name = name.value.trim();
    const i = profiles.findIndex(x => x.id === pr.id); if (i >= 0) profiles[i] = pr; else { profiles.push(pr); tasteMark(pr.id); }   // new: asked what it likes the first time it opens
    if (profile && profile.id === pr.id) profile = pr;
    saveProfiles(); launcherDirty = true; close();
  }}, isNew ? 'Create profile' : 'Save');
  const kidCb = h('input', {type:'checkbox'}); kidCb.checked = !!pr.kids; kidCb.onchange = () => { pr.kids = kidCb.checked; };
  const kidRow = h('label', {class:'tgl', style:'margin-top:14px'}, h('span', null, h('b', null, 'Kids profile'), h('small', null, 'Only kids spaces and catalogs. No settings, addons or New & Hot')), kidCb);
  kidCb.tabIndex = -1; kidRow.tabIndex = 0;                               // the whole row is one stop for the remote, full width like the fields around it
  kidRow.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ' || e.keyCode === 13) && e.target === kidRow) { e.preventDefault(); kidCb.click(); } };
  /* kids PIN (33-profile-hub.js): asked before anyone leaves this profile */
  const pinCb = h('input', {type:'checkbox'}); pinCb.checked = !!pr.pin; pinCb.tabIndex = -1;
  const pinRow = h('label', {class:'tgl', style:'margin-top:10px'}, h('span', null, h('b', null, 'PIN to leave'), h('small', null, 'Asked before switching to another profile')), pinCb);
  pinRow.tabIndex = 0; pinRow.hidden = !pr.kids;
  pinRow.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ' || e.keyCode === 13) && e.target === pinRow) { e.preventDefault(); pinCb.click(); } };
  pinCb.onchange = async () => {
    if (!pinCb.checked) { delete pr.pin; return; }
    pinCb.checked = false;
    const a = await pinPad('Choose a 4-digit PIN'); if (!a) return;
    const b2 = await pinPad('Enter it again'); if (!b2) return;
    if (a !== b2) { toast("The PINs didn't match. Try again."); return; }
    pr.pin = await pinHash(pr.id, a); pinCb.checked = true; toast('PIN set. Save to keep it');
  };
  kidCb.addEventListener('change', () => { pinRow.hidden = !kidCb.checked; if (!kidCb.checked) { pinCb.checked = false; delete pr.pin; } });
  const liveName = h('div', {class:'pe-name'}, pr.name || 'New profile');
  name.oninput = () => { liveName.textContent = name.value.trim() || 'New profile'; };
  /* this profile's own settings, opened right here. They follow the profile in use, so they show when you edit your own profile */
  const mine = !isNew && profile && pr.id === profile.id;
  if (mine) { try { settingsFilled(); } catch (e) { console.warn(e); } }
  const right = h('div', {class:'pe2-r'});
  const paintRight = () => right.replaceChildren(
    h('h2', {class:'sedh'}, isNew ? 'New profile' : 'Edit profile'),
    mine ? h('div', {class:'pe-sets'}, h('h3', {class:'sgh'}, `${pr.name}'s settings`),
      h('div', {class:'setcard'}, ...PROFILE_CATS.map(c => setItem(c, setName(c), setSummary(c), () => peSubOpen(c, right, paintRight)))),
      h('p', {class:'gnote'}, 'These apply right away, only to this profile, and sync with it.'))
    : isNew ? null : h('p', {class:'gnote pe-note'}, `Switch to ${pr.name} to change ${pr.name}'s own settings.`));
  paintRight();
  ed.replaceChildren(
    h('div', {class:'pe pe2'},                                          // TV: who it is on the left, its settings on the right
      h('div', {class:'pe2-l'}, h('div', {class:'pe-prev'}, prev, liveName, h('small', {class:'pe-hint'}, 'Select the picture to change it')),
        h('div', {class:'lbl'}, 'Name'), name, kidRow, pinRow,
        h('div', {class:'pe-act'}, save, h('button', {class:'btn ghost', type:'button', onclick:close}, 'Cancel'), isNew ? null : del)),
      right));
  if (mine && openCat && PROFILE_CATS.includes(openCat)) peSubOpen(openCat, right, paintRight);
}
/* a profile settings section inside the editor: the section's own controls are moved in (they keep their handlers) and put back after */
let peSub = null;
function peSubOpen(c, right, repaint){
  peSubClose(true);
  const node = document.querySelector(`.setcat[data-cat="${c}"]`); if (!node) return;
  peSub = {node, parent:node.parentNode, next:node.nextSibling, repaint};
  const back = backBtn(() => peSubClose());
  right.replaceChildren(h('div', {class:'pe-subhead'}, back, h('h2', {class:'sedh'}, setName(c))), h('div', {class:'pe-subbody'}, node));
  node.hidden = false; $('#profEd').classList.add('insub');
  if (c === 'pspaces') pSpacesList();
  try { pushLayer('pesub'); } catch {}
  const f = node.querySelector('button:not([disabled]),input,select,textarea'); (f || back).focus({preventScroll:true});
  right.scrollTop = 0;
}
function peSubClose(silent){
  if (!peSub) return;
  const p = peSub; peSub = null;
  p.node.hidden = true; p.parent.insertBefore(p.node, p.next);
  $('#profEd').classList.remove('insub');
  if (!silent) { try { if (layersOpen[layersOpen.length - 1] === 'pesub') popLayer('pesub'); } catch {} }
  else { try { const i = layersOpen.lastIndexOf('pesub'); if (i >= 0) { layersOpen.splice(i, 1); focusStack.splice(i, 1); history.replaceState({page:pageNow(), layers:[...layersOpen]}, ''); } } catch {} }
  p.repaint();
  const it = document.querySelector('#profEd .pe-sets .setitem'); if (it && !silent) it.focus({preventScroll:true});
}
LAYER_CLOSERS.pesub = () => { if (peSub) { const p = peSub; peSub = null; p.node.hidden = true; p.parent.insertBefore(p.node, p.next); $('#profEd').classList.remove('insub'); p.repaint(); const it = document.querySelector('#profEd .pe-sets .setitem'); if (it) it.focus({preventScroll:true}); } };

/* corner mark on a poster: a number = episodes you have not watched yet (new or missed), an eye = watched */
const cntMem = new Map();
const unwatchedOf = id => cntMem.get(id) || 0;
function ribEl(iid){                                                     // shows and episodes never get a whole-title eye: only watched movies
  const w = profile && wdGet().find(x => x.itemId === iid);
  return w && w.type !== 'series' ? h('span', {class:'rib'}) : null;
}
function posterEl(meta){
  const p = h('div', {class:'poster'}, (meta.name||'?').trim().charAt(0).toUpperCase());
  if (document.body.classList.contains('tv') && (meta.background || meta.poster || /^(tt\d|tmdb:)/.test(String(meta.itemId || meta.id || '')))) {   // TV: landscape cards (35-card-art.js picks the picture; a title saved without one still gets it)
    p.classList.add('wide'); p._artMeta = meta;
    const known = artKnown(meta);
    if (known && (known.u || known.l)) artShow(p, known);              // already looked up: the titled art straight away
    else if (known) wideFallback(p, meta);                             // TMDB has none: the plain picture with the name written on it
    else { p.classList.add('pend'); artWatch(p, meta); }               // not looked up yet: an empty card until the answer, so no picture swaps in
  } else if (meta.poster) { p.append(h('img', {src:meta.poster, loading:'lazy', decoding:'async', alt:'', onerror:e=>e.target.remove()})); posterLoc(p, meta); }
  const iid = meta.itemId || meta.id;
  if (iid) { p.dataset.iid = iid; const rb = ribEl(iid); if (rb) p.append(rb); }
  const rs = relState(meta, meta.type); if (rs) p.append(h('span', {class:'rtag ' + rs}, relLabel(rs)));
  try { nsWatch(p, iid, meta.type); } catch {}
  return p;
}

function cwCard(e){
  const pct = e.dur ? Math.min(100, Math.round(e.pos / e.dur * 100)) : 0;
  const label = (e.ep ? `S${e.ep.season ?? 1}:E${e.ep.episode ?? '?'}` : '') + (e.upnext ? ' · Next episode' : (e.dur ? (e.ep ? ' · ' : '') + Math.max(1, Math.round((e.dur - e.pos) / 60)) + 'm left' : ''));
  const po = posterEl({name:e.name, poster:e.poster, background:e.background, itemId:e.itemId, type:e.itemType || e.type});
  if (e.upnext) {                                                        // one label at most: a new season (its first episode), or a new episode of a show that airs week by week
    const age = e.rel ? Date.now() - Date.parse(e.rel) : Infinity, sOpen = e.ep && e.ep.episode === 1 && (e.ep.season ?? 1) >= 2;
    po.querySelectorAll('.rtag.season, .upn').forEach(x => x.remove());
    if (sOpen && age < 60 * 864e5) po.append(h('span', {class:'rtag season'}, 'New season'));
    else if (!sOpen && e.drip !== false && age < 21 * 864e5) po.append(h('span', {class:'upn'}, 'NEW EPISODE'));
  } else po.append(h('div', {class:'pg'}, h('i', {style:`width:${pct}%`})));
  return h('div', {class:'card cwc'},
    (() => { const b = h('button', {class:'cwb', type:'button', onclick:() => openResume(e)}, po, h('div', {class:'t'}, e.name), h('div', {class:'s'}, label)); attachHold(b, {itemId:e.itemId, type:e.itemType, name:e.name, poster:e.poster, background:e.background, addonId:e.addonId}, {cw:e}); return b; })());
}
/* shows being watched whose next episode is out (and not started) join the row as "Next episode", found from the shows remembered on this device */
const nuMem = new Map();
/* remember a series you are watching, and in which space, so Continue watching and the poster numbers can follow it */
function showNote(id, name, poster, background, addonId){
  if (!profile || !cur) return;
  const sh = pget('shows', {}), keep = allHist() && sh[id] && spaces.some(s => s.id === sh[id].sp) ? sh[id].sp : cur.id;   // watched from an all-spaces view: it stays in its own space
  sh[id] = {n:name, p:poster, b:background, a:addonId, ty:'series', sp:keep, t:Date.now()};
  pset('shows', Object.fromEntries(Object.entries(sh).sort((x, y) => y[1].t - x[1].t).slice(0, 60))); scheduleSync();
}
async function showMeta(id, s0){
  const now = Date.now(), hit = nuMem.get(id);
  if (hit && now - hit.t < 30 * 60e3) return hit.m;
  const ma = addons.find(x => x.uid === s0.a && supports(x, 'meta', 'series', id)) || spaceAddons().find(x => supports(x, 'meta', 'series', id)) || addons.find(x => supports(x, 'meta', 'series', id)); if (!ma) return null;      // the space may only have a stream addon: any installed addon can describe the show
  const meta = (await getJSON(`${ma.base}/meta/series/${enc(id)}.json`)).meta; meta._a = ma.uid; nuMem.set(id, {t:now, m:meta}); if (nuMem.size > 60) nuMem.delete(nuMem.keys().next().value); return meta;
}
const airedVids = meta => (meta.videos || []).filter(v => v && v.id && (v.season ?? 1) >= 1).sort((x, y) => ((x.season ?? 1) - (y.season ?? 1)) || ((x.episode ?? 0) - (y.episode ?? 0)));
/* an episode you took off the watched list counts as the place you were at, so the show still offers it again */
function removedAnchor(id, vids){
  const rem = pget('epRemoved', {}); let best = null, bt = 0;
  for (const [k, t] of Object.entries(rem)) {
    if (!k.startsWith(id + '|') || t < bt || Date.now() - t > 60 * 864e5) continue;
    const [, se, ep] = k.split('|'), i = vids.findIndex(v => (v.season ?? 1) === +se && +v.episode === +ep);
    if (i >= 0) { best = i; bt = t; }
  }
  return best;
}
/* episodes you have not watched that are out, from the first one you watched onward (new ones and ones you skipped) */
function countUnwatched(id, vids){
  const now = Date.now(), aired = vids.filter(v => !v.released || new Date(v.released).getTime() <= now);
  let first = aired.findIndex(v => epDone(id, v.season ?? 1, v.episode) || (epGet(id, v.season ?? 1, v.episode) || {}).pos > 20);
  if (first < 0) { const a = removedAnchor(id, aired); if (a !== null) first = a; }
  return first < 0 ? 0 : aired.slice(first).filter(v => !epDone(id, v.season ?? 1, v.episode)).length;
}
let cntBusy = false;
async function refreshCounts(){
  if (cntBusy || !profile || !cur) return false; cntBusy = true;
  let changed = false;
  try {
    const sh = pget('shows', {}), now = Date.now();
    const ids = Object.keys(sh).filter(id => sh[id].ty === 'series' && now - (sh[id].t || 0) < 150 * 864e5 && (allHist() || sh[id].sp === cur.id)).slice(0, 12);
    await Promise.all(ids.map(async id => { try { const meta = await showMeta(id, sh[id]); if (!meta) return; const n = countUnwatched(id, airedVids(meta)); if (cntMem.get(id) !== n) { cntMem.set(id, n); changed = true; } } catch {} }));
    if (changed) syncRibbons();
  } finally { cntBusy = false; }
  return changed;
}
let cwDiag = [];
async function nextEpisodeCards(have){
  const sh = pget('shows', {}), now = Date.now(), out = []; cwDiag = [];
  const ids = Object.keys(sh).filter(id => sh[id].ty === 'series' && !have.has(id) && now - (sh[id].t || 0) < 150 * 864e5 && (allHist() || sh[id].sp === (cur && cur.id)));
  await Promise.all(ids.slice(0, 12).map(async id => {
    try {
      const s0 = sh[id], meta = await showMeta(id, s0); if (!meta) { cwDiag.push(`${id}: no addon can describe it`); return; }
      const vids = airedVids(meta);
      let last = -1; vids.forEach((v, i) => { if (epDone(id, v.season ?? 1, v.episode)) last = i; });
      let from = last + 1;
      if (last < 0) { const a = removedAnchor(id, vids); if (a === null) { cwDiag.push(`${id}: no watched episode and none removed`); return; } from = a; }
      const nx = vids.slice(from).find(v => !epDone(id, v.season ?? 1, v.episode) && (!v.released || new Date(v.released).getTime() <= now));
      if (!nx || (epGet(id, nx.season ?? 1, nx.episode) || {}).pos > 20) { cwDiag.push(`${id}: nothing new to offer (${vids.length} episodes, last watched #${last})`); return; }
      cwDiag.push(`${id}: offering S${nx.season ?? 1}E${nx.episode}`);
      out.push({k:`next|${nx.id}`, type:'series', id:nx.id, itemId:id, itemType:'series', name:meta.name || s0.n, poster:meta.poster || s0.p, background:meta.background || s0.b, addonId:meta._a || s0.a,
        ep:{season:nx.season ?? 1, episode:nx.episode, title:nx.title || nx.name}, pos:0, dur:0, t:now, upnext:true, fromShow:true, rel:nx.released || '', drip:new Set(vids.filter(v => (v.season ?? 1) === (nx.season ?? 1) && v.released).map(v => String(v.released).slice(0, 10))).size > 1});
    } catch {}
  }));
  return out;
}
let cwTok = 0;
function renderCW(){
  const box = $('#cwBox'); if (!box) return;
  box.replaceChildren();
  const query = $('#q').value.trim();
  if (query || !cur || (spaceTabs() && (view.tab !== 'home' || view.genre))) return;
  const hist = histForSpace(), tok = ++cwTok, strip = h('div', {class:'strip'});
  const row = h('div', {class:'row'}, h('h2', null, 'Continue watching'), strip);
  for (const e of hist) strip.append(cwCard(e));
  const saved = (pget('nextcards', []) || []).filter(e => !hist.some(h2 => h2.itemId === e.itemId) && (allHist() || e.sp === cur.id));
  for (const e of saved) { const c = cwCard(e); c._next = true; strip.append(c); }      // watched titles first (most recent on the left), up-next cards after them
  if (hist.length || saved.length) box.append(row);
  refreshCounts();
  nextEpisodeCards(new Set(hist.map(e => e.itemId))).then(extra => {
    if (tok !== cwTok) return;
    const shs = pget('shows', {}); pset('nextcards', extra.map(e => ({...e, sp:(shs[e.itemId] || {}).sp || cur.id})));   // each card keeps its show's space                       // next time the row shows these at once
    strip.querySelectorAll('.cwc').forEach(c => { if (c._next) c.remove(); });
    for (const e of extra) { const c = cwCard(e); c._next = true; strip.append(c); }
    if (extra.length && !row.isConnected) box.append(row); else if (!strip.children.length && row.isConnected) row.remove();
  }).catch(() => {});
}



$('#bkOut').onclick = () => { if (profile) backupExport(); };
$('#bkIn').onclick = () => $('#bkFile').click();
$('#bkFile').onchange = e => { backupImport(e.target.files[0]); e.target.value = ''; };

$('#setTmdb').onchange = e => { lsSet('streamlet.tmdb', e.target.value.trim()); stamp('tmdbT'); toast(e.target.value.trim() ? 'TMDB key saved' : 'TMDB key removed'); try { wzUpgrade(); } catch {} };

$('#tmdbChk').onclick = async () => { const k = $('#setTmdb').value.trim(); if (!k) { toast('Paste your TMDB key first'); return; } lsSet('streamlet.tmdb', k); stamp('tmdbT'); const b = $('#tmdbChk'); b.disabled = true; try { await tmdbGet('/configuration', k); toast('TMDB key works'); } catch (e) { toast(String(e.message) === 'invalid key' ? 'TMDB rejected that key' : 'Could not reach TMDB'); } b.disabled = false; };
