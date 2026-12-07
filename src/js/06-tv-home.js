/* ---------- TV home: full-bleed hero that follows the focused title ---------- */
let tvHeroCtx = null, tvHeroT = 0;
function buildTvHero(){
  homeBuiltAt = Date.now();
  return h('div', {class:'tvhero'}, h('div', {class:'tbleed', 'aria-hidden':'true'}, h('canvas', {width:'48', height:'30'})), h('div', {class:'tbg'}), h('div', {class:'tin'}), h('div', {class:'tdots', 'aria-hidden':'true'}));
}
/* the blurred bleed under the hero: the picture's lower part drawn tiny (48 x 30) and stretched, which blurs it for free.
   A CSS blur over that much of the screen cost the TV every frame */
function bleedPaint(box, img){
  const c = box && box.querySelector('.tbleed canvas'); if (!c || !img || !img.naturalWidth) return;
  try {
    const x = c.getContext('2d'), w = img.naturalWidth, hh = img.naturalHeight;
    x.filter = 'blur(1.5px)'; x.clearRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, hh * .35, w, hh * .65, -3, -3, c.width + 6, c.height + 6);
    x.filter = 'none'; x.fillStyle = 'rgba(0,0,0,.42)'; x.fillRect(0, 0, c.width, c.height);
  } catch {}
}
function setTvHero(ctx, instant){
  const box = $('#rows .tvhero'); if (!box || !ctx) return;
  tvHeroCtx = ctx;
  if (prevFor && prevFor.ctx !== ctx) heroPrevStop();                     // another title: its preview stops
  const m = ctx.m, tbg = box.querySelector('.tbg'), tin = box.querySelector('.tin');
  const src = tmSized(m.background, 'w1280') || m.poster;                 // TMDB's 1280 picture, not the original (up to 4K, several MB, for a 1920 screen)
  if (src && !(tbg.lastChild && tbg.lastChild.dataset.src === src)) {
    box.style.setProperty('--bgi', `url("${String(src).replace(/"/g, '%22')}")`);   // also the blurred bleed under the hero
    const img = h('img', {alt:'', 'data-src':src}); img.onerror = () => img.remove();
    img.onload = () => {                                                  // cross-fade: the new picture fades in while the old one fades out, then the old one goes
      if (tbg.lastChild !== img) { img.remove(); return; }                 // a newer title was picked meanwhile
      requestAnimationFrame(() => { img.classList.add('on', 'z'); for (const o of [...tbg.children]) if (o !== img) o.classList.remove('on'); bleedPaint(box, img); });
      setTimeout(() => { for (const o of [...tbg.children]) if (o !== img && !o.classList.contains('on')) o.remove(); }, 1000);
    };
    img.src = src; tbg.append(img);
    if (instant) img.classList.add('on', 'z');
  }
  const gen = (Array.isArray(m.genres) ? m.genres : Array.isArray(m.genre) ? m.genre : []).slice(0, 3);
  const bits = [m.releaseInfo || m.year, fmtRun(m.runtime), ...gen].filter(Boolean);
  /* the title's logo, not its name: the addon's, else TMDB's (looked up and kept); the name only while it comes or if there's none */
  const title = h('div', {class:'ttitle'}, m.name), known = typeof artKnown === 'function' ? artKnown(m) : null, lg = m.logo || (known && known.lg);
  const logoEl = src => h('img', {class:'tlogo', src, alt:m.name, onerror:e => e.target.replaceWith(h('div', {class:'ttitle'}, m.name))});
  const logo = lg ? logoEl(lg) : title;
  if (!lg && typeof artFor === 'function') artFor(m).then(x => { if (x && x.lg && tin._m === m && title.isConnected) { const l = logoEl(x.lg); l.classList.add('fin'); title.replaceWith(l); } }).catch(() => {});
  const fk = tin.contains(document.activeElement) ? document.activeElement.dataset.k : null;   // the button you were on stays focused when the slide changes
  tin._m = m;
  if (metaLang() && !m._loc && typeof locMeta === 'function') locMeta(m, ctx.type, true).then(x => {   // the profile's language: TMDB's name, logo and description
    if (!x || x === m || tin._m !== m || !tin.isConnected) return;
    const t0 = tin.querySelector('.tlogo, .ttitle'); if (t0 && (x.logo || x.name)) t0.replaceWith(x.logo ? h('img', {class:'tlogo', src:x.logo, alt:x.name || m.name, onerror:e => e.target.replaceWith(h('div', {class:'ttitle'}, x.name || m.name))}) : h('div', {class:'ttitle'}, x.name));
    const d0 = tin.querySelector('.tdesc'); if (d0 && x.description) d0.textContent = x.description;
  }).catch(() => {});
  tin.replaceChildren(
    ctx.tag ? h('div', {class:'ttag'}, ctx.tag) : ctx.kick ? h('div', {class:'tkick'}, ctx.kick) : null,
    logo,
    h('div', {class:'tmeta'}, m.imdbRating ? h('span', {class:'timdb'}, '★ ' + m.imdbRating) : null, ...bits.map(x => h('span', null, String(x)))),
    m.description ? h('p', {class:'tdesc'}, m.description) : null,
    h('div', {class:'tbtns'}, deskOn ? h('button', {class:'hb p tplay', type:'button', 'data-k':'play', onclick:() => { heroPrevStop(); quickPlay(ctx.a, ctx.type, m); }}, ctx.play || '▶  Play') : null, infoBtn(ctx)));   // desk: Play too (the TV keeps one button)
  /* where you are in the slideshow: dots at the bottom middle (only while the slideshow is what's shown) */
  const dots = box.querySelector('.tdots'), at = heroSlides.indexOf(ctx);
  if (dots) dots.replaceChildren(...(heroSlides.length > 1 && at >= 0 ? heroSlides.map((x, i) => h('i', {class:i === at ? 'on' : '', onclick:() => { heroPause(15000); heroGo(i); }}, h('b'))) : []));
  if (fk) { const b2 = tin.querySelector(`[data-k="${fk}"]`); if (b2) b2.focus({preventScroll:true}); }
  if (deskOn && !remoteMode && box.matches(':hover') && !(prevFor && prevFor.ctx === ctx)) heroPrevArm(ctx);   // desk: the mouse is resting on the picture: this one's trailer
}
/* the hero's one button. On the TV, Left / Right on it move through the slideshow, and resting on it 3 s plays the trailer */
const INFO_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 10.8v6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="7.6" r="1.4" fill="currentColor"/></svg>';
function infoBtn(ctx){
  const b = h('button', {class:'hb tinfo' + (deskOn ? '' : ' p'), type:'button', 'data-k':'info', onclick:() => { heroPrevStop(); openDetail(ctx.a, ctx.type, ctx.m); }});
  b.innerHTML = INFO_SVG; b.append(h('span', null, 'More info'));
  b.addEventListener('focus', () => {
    if (heroSlides.length && !heroSlides.includes(tvHeroCtx)) { heroGo(heroIdx); return; }   // back up from the rows: the slideshow again
    heroPrevArm(ctx);
  });
  b.addEventListener('blur', () => setTimeout(() => { const a = document.activeElement; if (!(a && a.closest && a.closest('#rows .tvhero .tbtns'))) heroPrevStop(); }, 0));
  return b;
}
window.addEventListener('keydown', e => {
  if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || !document.body.classList.contains('tv') || deskOn) return;   // desk: Left / Right go between Play and More info
  const b = document.activeElement;
  if (!b || !b.closest || !b.closest('#rows .tvhero .tbtns') || heroSlides.length < 2 || !heroSlides.includes(tvHeroCtx)) return;
  if (e.key === 'ArrowLeft' && heroIdx === 0) return;                    // on the first one, Left opens the menu as anywhere else
  e.preventDefault(); e.stopImmediatePropagation();
  heroPause(15000); heroGo(heroIdx + (e.key === 'ArrowRight' ? 1 : -1));
  try { sfx.tick(e.repeat); } catch {}
}, true);
/* ---- the trailer, in the hero's picture: muted until it really plays, then with sound; it ends, or you move: the picture again ---- */
let prevFor = null, prevT = 0;
const trailerMem = new Map();
function heroTrailer(ctx){
  const m = ctx.m, k = String(m.id || '');
  if (!trailerMem.has(k)) trailerMem.set(k, (async () => {
    const own = (m.trailerStreams || []).map(x => x && x.ytId).find(Boolean) || (m.trailers || []).map(x => x && x.source).find(Boolean);
    try {                                                                  // always the English trailer (an addon's can be in another language)
      if (tmKey() && typeof tmRef === 'function') {
        const r = await tmRef(m, ctx.type);
        if (r && r.id) {
          const vs = ((await tmdbGet(`/${r.k}/${r.id}/videos?language=en-US`, tmKey())).results || []).filter(x => x.site === 'YouTube' && (!x.iso_639_1 || x.iso_639_1 === 'en'));
          const v = vs.find(x => x.type === 'Trailer' && x.official) || vs.find(x => x.type === 'Trailer') || vs.find(x => x.type === 'Teaser') || vs[0];
          if (v) return v.key;
        }
      }
    } catch {}
    return own || null;
  })().catch(() => null));
  return trailerMem.get(k);
}
const ytCmd = (f, func, args = []) => { try { f.contentWindow.postMessage(JSON.stringify({event:'command', func, args}), '*'); } catch {} };
/* YouTube's player runs on the app's own thread while it starts (a second or two of work on a TV): it only loads once you rest
   on the button (1.2 s), never while the Home page is still being built, and goes as soon as you move */
let homeBuiltAt = 0;
function heroPrevArm(ctx){
  heroPrevStop();
  if (!document.body.classList.contains('tv') || uiGet().previews === false) return;
  const my = prevFor = {ctx, at:Date.now() + 3000};
  heroTrailer(ctx);
  const wait = Math.max(1200, homeBuiltAt + 4000 - Date.now());           // Home just opened: its rows first
  my.at = Math.max(my.at, Date.now() + wait + 1500);
  prevT = setTimeout(async () => {
    const id = await heroTrailer(ctx), box = $('#rows .tvhero');
    if (prevFor !== my || !id || !box || tvHeroCtx !== ctx || layersOpen.length) return;
    const f = h('iframe', {class:'tprev', tabindex:'-1', title:'', allow:'autoplay; encrypted-media',
      src:`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1&playsinline=1&rel=0&cc_load_policy=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`});
    /* the player answers only once it's ready to listen: asked again every 250 ms until it does (it sometimes never did: no trailer) */
    const hello = () => { try { f.contentWindow.postMessage(JSON.stringify({event:'listening', id:'hero'}), '*'); } catch {} };
    f.addEventListener('load', () => { hello(); my.hi = setInterval(() => { if (my.heard || prevFor !== my) clearInterval(my.hi); else hello(); }, 250); });
    my.f = f; box.querySelector('.tbg').append(f);
    my.giveUp = setTimeout(() => { if (prevFor === my && !my.on) heroPrevStop(); }, 15000);   // never started (blocked, no connection): the picture stays
  }, wait);
}
/* the trailer comes into view once it has really been playing for a while (YouTube's own icons at the start are over),
   and not before 3 s on the button; then its sound comes up */
function heroPrevShow(my){
  if (prevFor !== my || my.on || !my.f) return;
  my.on = true; heroPause(600000);                                         // no slide change while it plays
  my.f.classList.add('on'); const box = $('#rows .tvhero'); if (box) box.classList.add('vid');
  ytCmd(my.f, 'setVolume', [70]); ytCmd(my.f, 'unMute');
}
function heroPrevStop(){
  clearTimeout(prevT); const my = prevFor; prevFor = null; if (!my) return;
  clearTimeout(my.giveUp); clearInterval(my.hi);
  const box = $('#rows .tvhero'); if (box) box.classList.remove('vid');
  if (my.f) { const f = my.f; f.classList.add('off'); f.classList.remove('on'); setTimeout(() => f.remove(), 350); heroPause(8000); }
}
window.addEventListener('message', e => {
  const my = prevFor; if (!my || !my.f || e.source !== my.f.contentWindow) return;
  let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
  my.heard = true;
  const inf = (d && d.info) || {}, st = inf.playerState;
  if (typeof inf.duration === 'number' && inf.duration > 0) my.dur = inf.duration;
  if (st === 1 && !my.playing) { my.playing = true; my.t1 = Date.now(); }
  const t = typeof inf.currentTime === 'number' ? inf.currentTime : null;
  if (my.playing && !my.on && ((t != null && t >= 1.5) || Date.now() - my.t1 >= 2000)) {   // well under way: nothing of YouTube's left on screen
    clearTimeout(my.showT); my.showT = setTimeout(() => heroPrevShow(my), Math.max(0, my.at - Date.now()));
  }
  if (st === 0 || (my.dur && t != null && t > my.dur - 1.6)) heroPrevStop();   // the end: gone before YouTube's end screen shows
});
document.addEventListener('visibilitychange', () => { if (document.hidden) heroPrevStop(); });
/* where you are, for the freeze log (00-diagnostics.js) */
window.slowWhere = () => { try { const top = layersOpen[layersOpen.length - 1]; if (top) return top; const t = view && view.tab; return !$('#home').hidden ? (t === 'new' ? 'New & Hot' : t && t !== 'home' ? t + ' tab' : 'Home') : (document.querySelector('main > section:not([hidden])') || {}).id || ''; } catch { return ''; } };
/* ---------- hero slideshow: new episodes of what you watch, confirmed new seasons, then recommendations ---------- */
let heroSlides = [], heroIdx = 0, heroTimer = 0, heroHold = 0, heroTok = 0;
const heroPause = (ms = 12000) => {
  heroHold = Date.now() + ms;
  const hb = $('#rows .tvhero'); if (hb) { hb.classList.add('hold'); clearTimeout(heroPause.t); heroPause.t = setTimeout(() => { const x = $('#rows .tvhero'); if (x) x.classList.remove('hold'); }, ms); }
};
function heroGo(i){
  if (!heroSlides.length || !$('#rows .tvhero')) return;
  heroIdx = (i + heroSlides.length) % heroSlides.length; setTvHero(heroSlides[heroIdx]);
}
function heroTick(){
  if (!$('#rows .tvhero') || !$('#rows .tvhero').isConnected) { clearInterval(heroTimer); heroTimer = 0; return; }
  if (document.hidden || layersOpen.length || Date.now() < heroHold || scrollY > 200 || heroSlides.length < 2) return;
  heroGo(heroIdx + 1);
}
/* TMDB accepts the short v3 key (as a parameter) or the long v4 read token (as a bearer header) */
/* a TMDB picture address at another size (only ever smaller: 'original' or w1280 down to the size asked) */
const tmSized = (u, size) => { const s = String(u || ''); return /image\.tmdb\.org\/t\/p\/(original|w1280)\//.test(s) && !(size === 'w1280' && /\/w1280\//.test(s)) ? s.replace(/\/t\/p\/(original|w1280)\//, '/t/p/' + size + '/') : s; };
/* the same question asked again within a minute (several rows looking up the same title at once) is asked once */
const tmAsked = new Map();
async function tmdbGet(path, key){
  const ml = metaLang(); if (ml && !/[?&]language=/.test(path)) path += (path.includes('?') ? '&' : '?') + 'language=' + ml;   // Settings > General > Language
  const long = key.length > 60, url = 'https://api.themoviedb.org/3' + path + (long ? '' : (path.includes('?') ? '&' : '?') + 'api_key=' + encodeURIComponent(key));
  const hit = tmAsked.get(url);
  if (hit && Date.now() - hit.t < 60000) return JSON.parse(await hit.p);    // each caller gets its own copy
  const p = fetch(url, long ? {headers:{Authorization:'Bearer ' + key}} : undefined).then(r => { if (!r.ok) throw new Error(r.status === 401 ? 'invalid key' : 'HTTP ' + r.status); return r.text(); });
  tmAsked.set(url, {t:Date.now(), p}); p.catch(() => tmAsked.delete(url));
  if (tmAsked.size > 400) for (const [k, v] of tmAsked) { if (Date.now() - v.t > 60000 || tmAsked.size > 300) tmAsked.delete(k); else break; }
  return JSON.parse(await p);
}
const dayOf = d => { const t = new Date(d); return isNaN(t) ? 0 : t.getTime(); };
let heroPool = [];
const heroFoundMem = new Map();
/* new episodes of shows you follow and confirmed returning seasons, for a space (also run behind the loading screen) */
async function heroFind(sp){
  const sid = (sp && sp.id) || (cur && cur.id) || '', hit = heroFoundMem.get(sid);
  if (hit && Date.now() - hit.t < 300000) return hit.list;
  const now = Date.now(), DAY = 864e5;
  const shows = [], ids = new Set();
  const mine = x => allHist() || x.space === (cur && cur.id), wlIds = new Set(wlHere().map(x => x.itemId));
  for (const e of [...histForSpace(), ...wlHere().map(x => ({itemId:x.itemId, itemType:x.type, name:x.name})), ...wdGet().filter(mine).map(x => ({itemId:x.itemId, itemType:x.type, name:x.name}))]) {
    const ty = e.itemType || e.type; if (ty !== 'series' || ids.has(e.itemId) || ids.size >= 8) continue; ids.add(e.itemId); shows.push(e);
  }
  const pool = spaceAddons(), addonFor = e => pool.find(x => x.uid === e.addonId && supports(x, 'meta', 'series', e.itemId)) || pool.find(x => supports(x, 'meta', 'series', e.itemId));
  const found = (await Promise.all(shows.map(e => Promise.race([(async () => {
    try {
      const ma = addonFor(e); if (!ma) return null;
      const r = await getJSON(`${ma.base}/meta/series/${enc(e.itemId)}.json`), m = {...r.meta, type:'series'};
      const vids = (m.videos || []).filter(v => v && v.id && v.released && (v.season ?? 1) >= 1);
      const sorted = vids.sort((x, y) => ((x.season ?? 1) - (y.season ?? 1)) || ((x.episode ?? 0) - (y.episode ?? 0)));
      const code = v => `S${v.season ?? 1}E${v.episode}`;
      const fresh = sorted.filter(v => dayOf(v.released) <= now && now - dayOf(v.released) < 30 * DAY && !epDone(m.id, v.season ?? 1, v.episode));
      const started = sorted.some(v => epDone(m.id, v.season ?? 1, v.episode)) || histGet().some(x => x.itemId === m.id);
      if (started && fresh.length) { const v = fresh[0]; return {a:ma, m, type:'series', tag:'New episode · ' + code(v), play:'▶  Play ' + code(v), rank:0}; }
      let future = sorted.filter(v => dayOf(v.released) > now);
      const tk = lsGet('streamlet.tmdb', '');
      if (!future.length && tk && (m.imdb_id || /^tt\d+$/.test(m.id))) {          // TMDB knows the confirmed next air date
        try {
          const f = await tmdbGet(`/find/${m.imdb_id || m.id}?external_source=imdb_id`, tk), t = f.tv_results && f.tv_results[0];
          const d = t && await tmdbGet(`/tv/${t.id}`, tk), ne = d && d.next_episode_to_air;
          if (ne && ne.air_date) future = [{season:ne.season_number, episode:ne.episode_number, released:ne.air_date}];
        } catch {}
      }
      const nx = future[0], last = sorted.filter(v => dayOf(v.released) <= now).pop();
      if (nx && (nx.episode ?? 1) === 1 && (nx.season ?? 1) > ((last && last.season) || 0))
        return {a:ma, m, type:'series', tag:`Season ${nx.season} returns ${new Date(nx.released).toLocaleDateString(i18nLoc(), {month:'short', day:'numeric', timeZone:'UTC'})}`, rank:1};
    } catch {}
    return null;
  })(), new Promise(r => setTimeout(() => r(null), 5000))])))).filter(Boolean);
  heroFoundMem.set(sid, {t:Date.now(), list:found});
  return found;
}
async function heroBuild(first, tok){
  const found = await heroFind(cur);
  if (tok !== heroTok) return;
  const out = [], seen = new Set();
  const add = (x, kick) => { if (!x || !x.m || seen.has(x.m.id) || !(x.m.background || x.m.poster)) return; seen.add(x.m.id); out.push(kick && !x.tag ? {...x, kick} : x); };
  found.slice().sort((p, q) => p.rank - q.rank).forEach(f => add(f));                       // 1. yours: new episodes, then returning seasons
  const yr = new Date().getFullYear(), year = m => parseInt(String(m.releaseInfo || m.year || '').slice(0, 4), 10) || 0;
  const pool = heroPool.filter(x => x.m.background), mix = arr => arr.map(v => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map(v => v[1]);
  for (const x of mix(pool.filter(x => year(x.m) >= yr - 1)).slice(0, 4)) add(x, 'New' + (cur && cur.name ? ' in ' + cur.name : ''));   // 2. what's new in this space
  if (!seen.has(first.m.id)) add(first, 'Pick for you');
  for (const x of mix(pool)) { if (out.length >= 8) break; add(x, 'Pick for you'); }          // 3. the rest
  if (tok !== heroTok || !out.length) return;
  heroSlides = out.slice(0, 8); heroIdx = 0; homeBuiltAt = Date.now();
  if (typeof artFor === 'function') heroSlides.forEach(x => { if (!x.m.logo) artFor(x.m).catch(() => {}); });   // their logos, ready before they show
  setTvHero(heroSlides[0], false);
  if (heroSlides.length > 1 && !heroTimer) heroTimer = setInterval(heroTick, 9000);
}
for (const ev of ['keydown', 'touchstart', 'pointerdown']) document.addEventListener(ev, () => heroPause(10000), {passive:true});
document.addEventListener('focusin', e => {
  if (!document.body.classList.contains('tv')) return;
  const c = e.target.closest && e.target.closest('button.card');
  if (!c || !c._hero || !c._hero.m || c._hero.m === (tvHeroCtx || {}).m) return;
  heroPause(12000); clearTimeout(tvHeroT); tvHeroT = setTimeout(() => setTvHero(c._hero), 260);   // the title you stop on (not each one you pass: each change loads a big picture)
});
addEventListener('scroll', () => document.body.classList.toggle('scr', scrollY > 30), {passive:true});
/*@phone*/
{ let ly = 0, busy = false;                                           // hide the top bar when scrolling down, show it when scrolling up
  addEventListener('scroll', () => {
    if (busy) return; busy = true;
    requestAnimationFrame(() => {
      busy = false;
      const b = document.body, y = scrollY, d = y - ly;
      if (b.classList.contains('tv') || document.activeElement === $('#q')) { ly = y; return; }
      if (y < 60) { b.classList.remove('tbhide'); ly = y; }
      else if (d > 8) { b.classList.add('tbhide'); ly = y; }
      else if (d < -8) { b.classList.remove('tbhide'); ly = y; }
    });
  }, {passive:true});
}
/*@end*/

let homeTok = 0;
let view = {tab:'home', genre:''};
const NEW_RE = /\b(new|latest|recent|release|releases|airing|year)\b/i;
const TYPE_LABEL = {movie:'Movies', series:'Shows', anime:'Anime', tv:'TV', channel:'Channels'};
const spaceTabs = () => !!(cur && (cur.tabs ?? (THEMES[cur.theme] || {}).tabs));
/* an addon row marked for Home only (mixed) or for the Movies / Shows tabs only (one kind) */
const tabFit = (cat, tabs, tab) => !cat.streamletTab || (cat.streamletTab === 'home' ? !tabs || tab === 'home' || tab === 'new' : tabs && (tab === 'movie' || tab === 'series'));
const typeOK = (tab, t) => tab==='home' || tab==='new' || (tab==='movie' ? t==='movie' : ['series','anime','tv'].includes(t));
function genreExtra(cat){
  const e = (cat.extra || []).find(x => x.name === 'genre');
  if (e) return {options:e.options || [], required:!!e.isRequired};
  if ((cat.extraSupported || []).includes('genre')) return {options:[], required:(cat.extraRequired || []).includes('genre')};
  return null;
}
const sortedOptions = o => (o.length && o.every(x => /^\d{4}$/.test(x))) ? [...o].sort((x,y) => y - x) : o;

let srchOn = false;
const SRCH_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>';
const X_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
function closeSearch(){ srchOn = false; const had = $('#q').value; $('#q').value = ''; $('#q').blur(); if (had.trim()) renderHome(''); else renderTabs(); }
function spaceGenres(){
  const genres = [];
  for (const ad of spaceAddons()) for (const cat of (ad.manifest.catalogs || [])) {
    const ge = genreExtra(cat);
    if (!ge || !typeOK(view.tab, cat.type) || NEW_RE.test(cat.id)) continue;
    for (const o of ge.options) if (!/^\d{4}$/.test(o) && !genres.includes(o)) genres.push(o);
  }
  return genres.sort((x,y) => x.localeCompare(y));
}
const gHue = g => { let n = 0; for (const c of g) n = (n * 31 + c.charCodeAt(0)) % 360; return n; };
let gFocus = null;
function genreStrip(){
  const gs = spaceGenres(), el = h('div', {class:'gstrip'});
  if (!gs.length) { el.hidden = true; return el; }
  for (const g of gs) el.append(h('button', {class:'gtile' + (view.genre === g ? ' on' : ''), type:'button', style:`--gh:${gHue(g)}`,
    onclick:() => { gFocus = g; view = {tab:view.tab, genre:view.genre === g ? '' : g}; pushPage(); renderHome(); }}, g));
  if (gFocus) { const t = [...el.children].find(x => x.textContent === gFocus); gFocus = null; if (t) requestAnimationFrame(() => t.focus({preventScroll:true})); }
  return el;
}
function renderTabs(){
  const bar = $('#tabsBar'), q = $('#q'), tv = isTVui();
  syncNav();
  const searching = srchOn || !!q.value.trim();
  if (searching && bar.dataset.mode === 's' && bar.contains(q)) return;       // keep focus while typing
  const had = document.activeElement && bar.contains(document.activeElement) && document.activeElement !== q ? (document.activeElement.id || document.activeElement.textContent) : null;
  bar.dataset.mode = searching ? 's' : 't';
  if (!searching && bar.contains(q)) $('header').append(q);
  if (tv) { if (bar.contains(q)) $('header').append(q); bar.replaceChildren(); bar.hidden = true; return; }
  document.body.classList.toggle('srch', searching);
  const ps = $('#phSearch'), pp = $('#phSpace');
  if (ps) {                                                              // phone: search and spaces live in the sticky top bar
    ps.innerHTML = searching ? X_SVG : SRCH_SVG;
    ps.onclick = () => { if (searching) closeSearch(); else { srchOn = true; renderTabs(); $('#q').focus(); } };
    pp.onclick = () => spaceSwitch();
  }
  if (searching) { bar.hidden = false; bar.replaceChildren(q); q.hidden = false; return; }
  if (!spaceTabs() || !addons.length) { bar.hidden = true; bar.replaceChildren(); return; }
  bar.hidden = false;
  const chip = (id, label) => h('button', {class:'chip'+(view.tab===id ? ' on' : ''), onclick:() => { view = {tab:id, genre:''}; pushPage(); renderHome(); }}, label);
  bar.replaceChildren(...[chip('home','Home'), chip('movie','Movies'), chip('series','Shows'), isKid() ? null : chip('new','New & Hot')].filter(Boolean));
  if (had) { const t = [...bar.children].find(c => c.id === had || c.textContent === had); if (t) t.focus({preventScroll:true}); }
}



/* phone: swipe the hero sideways for the previous / next slide */
{ let sx = 0, sy = 0, on = false;
  document.addEventListener('touchstart', e => { const t = e.target.closest && e.target.closest('.tvhero'); on = !!t; if (t) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, {passive:true});
  document.addEventListener('touchend', e => {
    if (!on) return; on = false;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dy) < 45 && heroSlides.length > 1) { heroPause(15000); heroGo(heroIdx + (dx < 0 ? 1 : -1)); }
  }, {passive:true});
}
