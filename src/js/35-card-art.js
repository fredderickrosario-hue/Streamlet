/* ---------- TV card art: the wide picture with the title written in it (TMDB's language-tagged backdrops), or the title logo laid
   over a clean wide picture. Fetched when a card comes on screen, remembered on this device for a month ---------- */
const ART_LS = 'streamlet.art';
let artMap = null, artSaveT = 0;
const artMem = () => artMap || (artMap = lsGet(ART_LS, {}) || {});
const artSave = () => { clearTimeout(artSaveT); artSaveT = setTimeout(() => {
  const m = artMem(), ks = Object.keys(m); if (ks.length > 2500) ks.sort((a, b) => (m[a].t || 0) - (m[b].t || 0)).slice(0, ks.length - 2000).forEach(k => delete m[k]);
  lsSet(ART_LS, m); }, 2000); };
const artBusy = new Map();
function artFor(meta){
  const id0 = String(meta.itemId || meta.id || ''); if (!id0 || typeof tmKey !== 'function' || !tmKey()) return Promise.resolve(null);
  const l2 = String(metaLang() || 'en').slice(0, 2).toLowerCase(), id = artKey(id0);   // remembered per language: the title is written in the picture
  const hit = artMem()[id]; if (hit && hit.v === 3 && Date.now() - hit.t < 30 * 864e5) return Promise.resolve(hit);   // v3: looked up in the profile's language (older ones used the TV's own language)
  if (artBusy.has(id)) return artBusy.get(id);
  const p = (async () => {
    let ref = null;
    if (/^tt\d+$/.test(id0)) ref = await tmIdOf(id0, true);
    else { const m = /^tmdb:(?:(movie|tv|series):)?(\d+)/.exec(id0); if (m) ref = {k:(m[1] ? m[1] : meta.type) === 'movie' ? 'movie' : 'tv', id:m[2]}; }
    if (!ref) { artMem()[id] = {t:Date.now(), v:3}; artSave(); return artMem()[id]; }
    let r; try { r = await tmLimit(() => tmdbGet(`/${ref.k}/${ref.id}/images?include_image_language=${l2},en,null`, tmKey()), true); } catch { return null; }
    const rank = x => (x.iso_639_1 === l2 ? 2 : 1) * 100 + (x.vote_average || 0);
    const titled = (r.backdrops || []).filter(b => b.iso_639_1 === l2 || b.iso_639_1 === 'en').sort((a, b) => rank(b) - rank(a))[0];
    const logo = (r.logos || []).filter(b => b.iso_639_1 === l2 || b.iso_639_1 === 'en').sort((a, b) => rank(b) - rank(a))[0];
    const clean = (r.backdrops || []).filter(b => !b.iso_639_1).sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))[0];
    const out = {t:Date.now(), v:3};
    const pst = l2 !== 'en' && (r.posters || []).filter(b => b.iso_639_1 === l2).sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))[0];
    if (pst) out.ps = TM_IMG + 'w342' + pst.file_path;                    // the poster in this language (phone cards)
    if (logo) out.lg = TM_IMG + 'w500' + logo.file_path;                // the title logo on its own (profile picker slideshow)
    if (titled) out.u = TM_IMG + 'w780' + titled.file_path;
    else if (logo) { out.l = TM_IMG + 'w300' + logo.file_path; if (clean) out.u = TM_IMG + 'w780' + clean.file_path; }
    artMem()[id] = out; artSave(); return out;
  })().finally(() => artBusy.delete(id));
  artBusy.set(id, p); return p;
}
const artKey = id => { const l = String(metaLang() || 'en').slice(0, 2).toLowerCase(); return l === 'en' ? id : id + '|' + l; };
const artKnown = meta => { const id = artKey(String(meta.itemId || meta.id || '')), x = id && artMem()[id]; return x && x.v === 3 && Date.now() - x.t < 30 * 864e5 ? x : null; };
/* no titled art: the wide picture (or the poster over a blurred copy) with the title written on it */
function wideFallback(p, meta){
  p.classList.remove('pend', 'art', 'bare'); p.querySelectorAll('img,.wname').forEach(x => x.remove());
  const bg = meta.background && meta.background !== meta.poster ? tmSized(meta.background, 'w780') : null;   // a card: TMDB's 780 picture is plenty
  if (bg) p.prepend(h('img', {src:bg, decoding:'async', alt:'', onerror:e => { e.target.remove(); if (meta.poster) { p.classList.add('fit'); p.prepend(h('img', {class:'wfill', src:meta.poster, alt:''}), h('img', {class:'wfit', src:meta.poster, alt:''})); } }}));
  else if (meta.poster) { p.classList.add('fit'); p.prepend(h('img', {class:'wfill', src:meta.poster, decoding:'async', alt:''}), h('img', {class:'wfit', src:meta.poster, decoding:'async', alt:''})); }
  if (bg) p.append(h('span', {class:'wname'}, meta.name || ''));
  else if (!meta.poster) { for (const n of [...p.childNodes]) if (n.nodeType === 3) n.remove(); p.classList.add('bare'); p.append(h('span', {class:'wname'}, meta.name || '')); }   // no picture at all: its name, no big letter
}
function artShow(p, a){
  p.classList.remove('pend', 'fit', 'bare'); p.querySelectorAll('img,.wname').forEach(x => x.remove());
  if (a.u) p.prepend(h('img', {src:a.u, decoding:'async', alt:'', onerror:() => wideFallback(p, p._artMeta || {})}));
  if (a.l) p.append(h('img', {class:'wlogo', src:a.l, alt:'', decoding:'async'}));
  p.classList.add('art');
}
let artIO = null;
function artWatch(p, meta){
  if (!('IntersectionObserver' in window)) return;
  p._artMeta = meta;
  /* a card on screen for a moment gets its art: one only flashing past (racing through the rows) doesn't start a lookup and a download */
  if (!artIO) artIO = new IntersectionObserver(es => { for (const e of es) { const p = e.target; clearTimeout(p._artT); if (e.isIntersecting) p._artT = setTimeout(() => { if (p.isConnected && p.offsetParent !== null) artGo(p); }, 160); } }, {rootMargin:'300px 600px'});
  artIO.observe(p);
}
async function artApply(p){
  const meta = p._artMeta || {};
  const slow = setTimeout(() => { if (p.classList.contains('pend')) wideFallback(p, meta); }, 3000);   // TMDB slow: don't leave it empty
  const a = await artFor(meta).catch(() => null); clearTimeout(slow);
  if (!p.isConnected) return;
  if (a && (a.u || a.l)) {                                            // load the picture first, then swap: no half-drawn card
    if (!a.u) return artShow(p, a);
    return new Promise(res => { const img = new Image(); img.decoding = 'async';
      img.onload = () => { artShow(p, a); res(); }; img.onerror = () => { wideFallback(p, meta); res(); }; img.src = a.u; });
  } else if (p.classList.contains('pend') || !p.classList.contains('art')) wideFallback(p, meta);
}

/* look a card's art up now (once); the promise settles when its picture is on the card */
function artGo(p){
  if (!p._artP) { p._artGo = true; if (artIO) artIO.unobserve(p); p._artP = artApply(p).catch(() => {}); }
  return p._artP;
}
/* TV carousels: get a hidden row (or episode) ready before it shows - its card art looked up and its pictures downloaded -
   so it appears complete instead of filling in */
function prepRow(root, max = 99){
  if (!root) return;
  let n = 0;
  for (const c of root.querySelectorAll('.card, .ep')) {
    if (n++ >= max) break;
    const p = c.querySelector('.poster.wide.pend'); if (p) artGo(p);
    for (const img of c.querySelectorAll('img[loading="lazy"]')) img.loading = 'eager';
  }
}
/* TV home: every row of the page gets ready (art + pictures). Waits (up to cap) for what shows first in each row
   - the first 8 cards - and reports progress for the loading screen; the rest carry on in the background. */
async function homePrep(onProg, cap = 6000){
  const t0 = Date.now();
  await Promise.race([homeLoad, sleep(cap * .6)]);
  await nextFrames(2);
  const rows = $('#rows'), prog = f => { try { onProg && onProg(f); } catch {} };
  if (!rows || !document.body.classList.contains('tv')) { prog(1); return; }
  const wait = [];
  /* only the first three rows: what you see when Home opens. The others get ready as you move towards them (tvRows → prepRow).
     Getting every card of every row ready meant hundreds of lookups and pictures (100+ MB) while you were trying to move */
  for (const r of [...rows.querySelectorAll('.row, .gstrip')].filter(x => x.querySelector('.card')).slice(0, 3)) [...r.querySelectorAll('.card')].slice(0, 10).forEach((c, k) => {
    let pr = null;
    const p = c.querySelector('.poster.wide');
    if (p && p.classList.contains('pend')) pr = artGo(p);
    else if (p && p._artP) pr = p._artP;
    else { const img = c.querySelector('img'); if (img) { if (img.loading === 'lazy') img.loading = 'eager'; if (!img.complete) pr = new Promise(res => { img.addEventListener('load', res, {once:true}); img.addEventListener('error', res, {once:true}); }); } }
    if (pr && k < 8) wait.push(pr);
  });
  if (!wait.length) { prog(1); return; }
  let n = 0; wait.forEach(w => w.then(() => prog(++n / wait.length)));
  await Promise.race([Promise.allSettled(wait), sleep(Math.max(300, cap - (Date.now() - t0)))]);
}

/* phone, another language than English: a card's poster is swapped for TMDB's poster in that language once it comes on screen */
let psIO = null;
function posterLoc(p, meta){
  if (!metaLang() || !('IntersectionObserver' in window)) return;
  const known = artKnown(meta);
  const put = a => { const img = p.querySelector('img'); if (a && a.ps && img && img.src !== a.ps) img.src = a.ps; };
  if (known) { put(known); return; }
  p._locMeta = meta;
  if (!psIO) psIO = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { psIO.unobserve(e.target); const m = e.target._locMeta; artFor(m).then(a => put2(e.target, a)).catch(() => {}); } }, {rootMargin:'400px 400px'});
  const put2 = (el, a) => { const img = el.querySelector('img'); if (a && a.ps && img) img.src = a.ps; };
  psIO.observe(p);
}
