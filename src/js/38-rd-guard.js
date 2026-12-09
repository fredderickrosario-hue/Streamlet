/* ---------- Real-Debrid: one place at a time ----------
   Real-Debrid lets an account stream from one internet connection at a time; two homes at once gets the account a strike.
   While a Real-Debrid source plays, this device says so in the account (users/{uid}/sync/live_<device>: who, what, the home's
   internet address, refreshed every minute). Before a Real-Debrid source starts, a device playing from another address
   in the last 3 minutes stops it with a popup. Devices in the same home (same address) never stop each other. */
const RD_FRESH = 180000, RD_BEAT = 60000;
const rdStream = s => !!s && typeof s.url === 'string' && (/\/realdebrid[/=]|real-debrid\.com|rdeb\.io/i.test(s.url) || /\[RD\+?\]/.test(s.name || ''));
const liveId = () => { let id = lsGet('streamlet.devid', ''); if (!id) { id = Math.random().toString(36).slice(2, 10); lsSet('streamlet.devid', id); } return 'live_' + id; };
const liveKind = () => deskOn ? 'Computer' : document.body.classList.contains('tv') ? 'TV' : 'Phone';
let myIp = {v:'', at:0};
async function liveIp(){
  if (myIp.v && Date.now() - myIp.at < 300000) return myIp.v;
  try { const r = await withTimeout(fetch('https://api.ipify.org?format=json', {cache:'no-store'}), 4000); const j = await r.json(); if (j && j.ip) myIp = {v:String(j.ip), at:Date.now()}; } catch {}
  return myIp.v;
}
/* this device is playing from Real-Debrid: said at most once a minute */
let liveLast = 0, liveEndT = null, liveOn = false;
async function liveBeat(title){
  clearTimeout(liveEndT); liveEndT = null;
  if (!user || !db || Date.now() - liveLast < RD_BEAT) return;
  liveLast = Date.now(); liveOn = true;
  try { await FB.fs.setDoc(FB.fs.doc(db, 'users', user.uid, 'sync', liveId()), {who:(profile && profile.name) || '', title:String(title || '').slice(0, 120), kind:liveKind(), ip:await liveIp(), t:Date.now()}); } catch {}
}
/* stopped: cleared a moment later (the next episode starting right away keeps it) */
function liveEnd(){
  if (!liveOn) return;
  clearTimeout(liveEndT);
  liveEndT = setTimeout(() => { liveEndT = null; liveOn = false; liveLast = 0; if (user && db) FB.fs.deleteDoc(FB.fs.doc(db, 'users', user.uid, 'sync', liveId())).catch(() => {}); }, 6000);
}
/* before a Real-Debrid source starts: anyone on it from somewhere else? */
async function rdGate(s){
  if (!rdStream(s) || !user || !db) return true;
  const me = liveId(), now = Date.now();
  const busy = Object.entries(liveMap).filter(([id, d]) => id !== me && d && now - (d.t || 0) < RD_FRESH);
  if (!busy.length) return true;
  const ip = await liveIp(), away = busy.filter(([, d]) => !(ip && d.ip && d.ip === ip)).map(([, d]) => d);   // same address: same home, fine
  if (!away.length) return true;
  return rdAsk(away.sort((a, b) => b.t - a.t)[0]);
}
let rdAnswer = null;
function rdAsk(d){
  let dlg = $('#rdDlg');
  if (!dlg) {
    dlg = h('div', {id:'rdDlg', class:'dlg', hidden:''},
      h('div', {class:'box rdbox'},
        h('h3', null, 'Real-Debrid is in use somewhere else'),
        h('p', {class:'rdwho'}, h('b', {class:'rdname'}), h('span', {class:'rdtitle'}), h('span', {class:'rdkind'})),
        h('p', null, 'Real-Debrid allows one place at a time. Playing here too can get your account a strike.'),
        h('div', {class:'dbtns'},
          h('button', {class:'btn ghost', id:'rdAnyway', type:'button'}, 'Play anyway'),
          h('button', {class:'btn', id:'rdOk', type:'button'}, "Don't play"))));
    document.body.append(dlg);
    dlg.onclick = e => { if (e.target === dlg) popLayer('rd'); };
    $('#rdOk').onclick = () => popLayer('rd');
    $('#rdAnyway').onclick = () => {                                       // goes on once the popup's own Back has happened (else it would close the player)
      const f = rdAnswer; rdAnswer = null; if (!f) return;
      if (!layersOpen.includes('rd')) { $('#rdDlg').hidden = true; f(true); return; }
      addEventListener('popstate', () => setTimeout(() => f(true), 30), {once:true}); popLayer('rd');
    };
  }
  dlg.querySelector('.rdname').textContent = d.who || '';
  dlg.querySelector('.rdtitle').textContent = d.title || '';
  dlg.querySelector('.rdkind').textContent = d.kind || '';
  dlg.querySelector('.rdname').hidden = !d.who; dlg.querySelector('.rdtitle').hidden = !d.title;
  return new Promise(res => {
    if (rdAnswer) rdAnswer(false);
    rdAnswer = res; dlg.hidden = false; pushLayer('rd');
    requestAnimationFrame(() => $('#rdOk').focus({preventScroll:true}));
  });
}
LAYER_CLOSERS.rd = () => { $('#rdDlg').hidden = true; const f = rdAnswer; rdAnswer = null; if (f) f(false); };
{ const close = LAYER_CLOSERS.player; LAYER_CLOSERS.player = (...a) => { liveEnd(); return close(...a); }; }
/* the web player: playing keeps it said, stopping clears it */
$('#vid').addEventListener('timeupdate', () => { if (!$('#player').hidden && pl && pl.stream && rdStream(pl.stream) && !$('#vid').paused) liveBeat($('#ptitle').textContent); });
addEventListener('pagehide', () => { if (liveOn && user && db) { liveEndT = null; liveOn = false; FB.fs.deleteDoc(FB.fs.doc(db, 'users', user.uid, 'sync', liveId())).catch(() => {}); } });
