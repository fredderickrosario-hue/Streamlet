/* ---------- detail + streams ---------- */
/* a "Continue watching" card: plays on from where it stopped (same source), no page in between */
async function openResume(e){
  const a = addons.find(x => x.uid === e.addonId || x.manifest.id === e.addonId) || spaceAddons()[0] || addons[0];
  if (!a) return;
  const item = {id:e.itemId, type:e.itemType, name:e.name, poster:e.poster, background:e.background};
  if (!profile || (!autoPickOn() && !(e.stream && e.stream.url && !/^(TVA\+|Radio-Canada|ICI TOU\.TV)/.test(String(e.stream.name || ''))))) return openDetail(a, e.itemType, item, {resume:e});
  showLoading();
  let meta = {...item};
  try { const ma = supports(a, 'meta', e.itemType, e.itemId) ? a : addons.find(x => supports(x, 'meta', e.itemType, e.itemId)); if (ma) { const r = await getJSON(`${ma.base}/meta/${e.itemType}/${enc(e.itemId)}.json`); meta = {...item, ...r.meta}; } } catch {}
  if (loadCancelled) return;
  let base = {info:{item:{id:e.itemId, type:e.itemType, name:e.name, poster:e.poster, background:e.background, released:meta.released, releaseInfo:meta.releaseInfo}, addonId:a.uid},
    alt:[meta.behaviorHints && meta.behaviorHints.defaultVideoId, meta.imdb_id].filter(x => x && x !== e.itemId), ep:e.ep || undefined, next:e.next || undefined};
  if (e.itemType === 'series' && Array.isArray(meta.videos)) {
    const sorted = meta.videos.filter(v => v && v.id).sort((x, y) => ((x.season ?? 1) - (y.season ?? 1)) || ((x.episode ?? 0) - (y.episode ?? 0))), v = sorted.find(x => x.id === e.id);
    if (v) base = episodeBase(a, e.itemType, meta, v, sorted);
  }
  const qcSaved = e.stream && (/^(TVA\+|Radio-Canada|ICI TOU\.TV)/.test(String(e.stream.name || '')) || /^qc:/.test(String(e.id || '')));   // Québec: fetch again, the saved link has no subtitles and expires
  const sm = /:(\d+):(\d+)$/.exec(String(base.sid || '')), wrongSaved = sm && e.stream && epFileOk(e.stream, +sm[1], +sm[2], +sm[2]) === false;   // the saved file is another episode (the old numbering): find the right one
  if (e.stream && e.stream.url && !e.upnext && !qcSaved && !wrongSaved) { await hideLoading(); await playStream(e.stream, e.name, {type:e.type, id:e.id, ...base}); backToEntry(a, e.itemType, item); return; }
  if (!(await autoPlay(e.type, e.id, e.name, base))) openDetail(a, e.itemType, item, {resume:e}); else backToEntry(a, e.itemType, item);
}
const IC = {
  back:'<path d="M15 5l-7 7 7 7"/>',
  share:'<circle cx="18" cy="5.5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="18.5" r="2.6"/><path d="M8.3 10.8l7.4-4.1M8.3 13.2l7.4 4.1"/>',
  clap:'<rect x="3.5" y="9.5" width="17" height="10.5" rx="1.6"/><path d="M3.5 9.5l1.6-4.4 14.6 3-.5 1.4M8.4 6.1l1.6 3.4M13.6 7.2l1.6 3.4"/>',
  mark:'<path d="M6.5 3.5h11v17l-5.5-4.2-5.5 4.2z"/>',
  heart:'<path d="M12 20.5s-7.5-4.6-7.5-10.2C4.5 7.2 6.6 5.5 8.8 5.5c1.5 0 2.7.8 3.2 2 .5-1.2 1.7-2 3.2-2 2.2 0 4.3 1.7 4.3 4.8 0 5.6-7.5 10.2-7.5 10.2z"/>',
  seen:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  restart:'<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v4.6h4.6"/>'
};
function iconBtn(path, label, onclick, cls = ''){
  const b = h('button', {class:'ibtn ' + cls, type:'button', 'aria-label':label, title:label, onclick});
  b.innerHTML = `<svg viewBox="0 0 24 24">${path}</svg>`;
  return b;
}
const fmtDate = d => { try { return new Date(d).toLocaleDateString(i18nLoc(), {month:'short', day:'numeric', year:'numeric', timeZone:'UTC'}); } catch { return ''; } };
function heroBlock(meta, bg){
  const hero = h('div', {class:'dhero'}, h('div', {class:'dgrad'}));
  const u = bg || meta.background || meta.poster;
  if (u) hero.style.backgroundImage = `url("${String(u).replace(/"/g, '%22')}")`;
  if (meta.logo) hero.append(h('img', {class:'dlogo', src:meta.logo, alt:meta.name || '', onerror:e => e.target.replaceWith(h('h1', {class:'dtitle'}, meta.name))}));
  else hero.append(h('h1', {class:'dtitle'}, meta.name));
  return hero;
}
/* landscape/TV entry page: title block, info panel and action pills (the phone layout hides these) */
function titleBlock(meta){
  return h('div', {class:'dbt'}, meta.logo
    ? h('img', {class:'dbt-logo', src:meta.logo, alt:meta.name || '', onerror:e => e.target.replaceWith(h('h1', {class:'dbt-title'}, meta.name))})
    : h('h1', {class:'dbt-title'}, meta.name));
}
function infoPanel(meta, genres){
  const rows = [['Genres', genres], ['Director', listOf(meta, 'director', 'director')], ['Stars', listOf(meta, 'cast', 'cast').slice(0, 5)]].filter(r => r[1].length);
  if (!rows.length) return null;
  return h('div', {class:'dinfo'}, rows.map(([k, v]) => h('div', {class:'di'}, h('span', {class:'dil'}, k), h('span', null, v.join(', ')))));
}
/* TV: toggle icons (Watchlist / Watched) with no background; the icon itself grows when focused and fills with the accent color when on */
function plainIconBtn(src, path, label){
  if (!src) return null;
  const b = h('button', {class:'pib', type:'button', 'aria-label':label}); b.innerHTML = `<svg viewBox="0 0 24 24">${path}</svg>`;
  const sync = () => { b.classList.toggle('on', src.classList.contains('on')); b.title = src.title || label; };
  b.onclick = () => { src.click(); sync(); }; sync(); return b;
}
function metaRow(parts, rating, right){
  const row = h('div', {class:'dmeta'});
  parts.filter(Boolean).forEach((t, i) => { if (i) row.append(h('span', {class:'dot'}, '·')); row.append(h('span', null, t)); });
  if (rating) row.append(h('span', {class:'imdb'}, '★'), h('span', null, String(rating)));
  row.append(h('span', {class:'sp'}), ...(right || []).filter(Boolean));
  return row;
}
const listOf = (meta, key, cat) => {
  const v = meta[key]; if (Array.isArray(v) && v.length) return v;
  if (typeof v === 'string' && v) return v.split(/\s*,\s*/);
  return (meta.links || []).filter(l => (l.category || '').toLowerCase() === cat).map(l => l.name);
};
function chipsSection(title, names, meta, type){
  if (!names.length) return null;
  const box = h('div', {class:'cchips'}, names.map(n => h('button', {class:'pillx', type:'button', onclick:() => openPerson({name:n, meta, type})}, n)));   // their page: everything they're in
  if (meta) castPics(box, meta, type).catch(() => {});
  return h('div', {class:'dsec'}, h('h4', null, title), box);
}
/* cast: a small photo of each actor from TMDB, matched by name (needs the TMDB key) */
const castMem = new Map();
const castKey = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function castPics(box, meta, type){
  const key = lsGet('streamlet.tmdb', ''), id = String(meta.id || ''); if (!key || !id) return;
  let ref = null;
  if (/^tt\d/.test(id)) ref = await tmIdOf(id.split(':')[0]);
  else { const m = id.match(/^tmdb:(\d+)/); if (m) ref = {k:type === 'series' ? 'tv' : 'movie', id:+m[1]}; }
  if (!ref) return;
  const ck = ref.k + ref.id;
  if (!castMem.has(ck)) castMem.set(ck, tmdbGet(`/${ref.k}/${ref.id}/${ref.k === 'tv' ? 'aggregate_credits' : 'credits'}`, key).then(r => {
    const map = new Map(); for (const c of r.cast || []) if (c.profile_path && !map.has(castKey(c.name))) map.set(castKey(c.name), 'https://image.tmdb.org/t/p/w92' + c.profile_path);
    return map;
  }).catch(() => { castMem.delete(ck); return new Map(); }));
  const map = await castMem.get(ck);
  for (const b of box.querySelectorAll('.pillx')) {
    const u = map.get(castKey(b.textContent)); if (!u || b.querySelector('img')) continue;
    b.classList.add('pic'); b.prepend(h('img', {class:'cpic', src:u, alt:'', loading:'lazy', decoding:'async', onerror:e => { e.target.remove(); b.classList.remove('pic'); }}));
  }
}
function toggleIcons(addon, type, meta){
  if (!profile) return {wl:null, seen:null, like:null};
  const e = entryOf(addon, type, meta);
  const wl = iconBtn(IC.mark, 'Watchlist', null, 'fill'), seen = iconBtn(IC.seen, 'Watched', null), like = iconBtn(IC.heart, 'Like', null, 'fill');
  const isSer = type === 'series';
  const paint = () => { const w = wlHas(e.itemId), v = isSer ? serStatus(meta).done : watchedHas(e.itemId); wl.classList.toggle('on', w); wl.title = w ? 'Remove from watchlist' : 'Add to watchlist'; like.classList.toggle('on', likeHas(e.itemId)); like.title = likeHas(e.itemId) ? 'Unlike' : 'Like'; seen.classList.toggle('on', v); seen.title = isSer ? serLabel(meta) : (v ? 'Mark as unwatched' : 'Mark as watched'); };
  wl.onclick = () => { if (wlHas(e.itemId)) { wlRemove(e.itemId); toast('Removed from watchlist'); } else { wlAdd({...e}); toast('Added to watchlist'); } paint(); };
  like.onclick = () => { if (likeHas(e.itemId)) { likeRemove(e.itemId); toast('Removed your like'); } else { likeAdd({...e}); toast('Liked. You will get more like this on Home'); } paint(); };
  seen.onclick = () => { if (isSer) serToggle(meta); else if (watchedHas(e.itemId)) { watchedRemove(e.itemId); toast('Marked as unwatched'); } else { watchedAdd(e); toast('Marked as watched'); } paint(); };
  paint();
  if (isSer) serMeta(e.itemId, 'series', addon.uid).then(() => paint()).catch(() => {});   // TMDB status, once it is in
  return {wl, seen, like};
}
function titleMini(meta){
  return h('div', {class:'dtlogo'}, meta.logo
    ? h('img', {src:meta.logo, alt:'', onerror:e => e.target.replaceWith(h('b', null, meta.name))})
    : h('b', null, meta.name));
}
function bindScroll(sheet, top){
  const hero = sheet.querySelector('.dhero');
  const on = () => top.classList.toggle('scrolled', sheet.scrollTop > (hero ? Math.min(hero.offsetHeight - 100, innerHeight * .5) : 300));
  sheet.onscroll = on; on();
}
function trailerOf(meta){
  const t = (meta.trailerStreams && meta.trailerStreams[0] && meta.trailerStreams[0].ytId) || (meta.trailers && meta.trailers[0] && meta.trailers[0].source);
  return t || null;
}
/* ---------- more like this: same-franchise titles first, then the ones sharing the most genres ---------- */
async function findSimilar(a, type, meta){
  const out = new Map(), self = meta.id;
  const base = String(meta.name || '').replace(/[:\-–(].*$/, '').trim(), words = normQ(base).split(' ').filter(Boolean).slice(0, 2).join(' ');
  const add = (m, ad, ty, score) => { if (!m || !m.id || m.id === self || !m.name) return; const k = (m.type || ty) + '|' + m.id, p = out.get(k); if (!p) out.set(k, {m, a:ad, type:m.type || ty, score}); else if (score > p.score) p.score = score; };
  const jobs = [];
  const tk = lsGet('streamlet.tmdb', ''), imdb = meta.imdb_id || (/^tt\d+$/.test(meta.id) ? meta.id : '');
  if (tk && imdb) jobs.push((async () => {                                  // TMDB's own "viewers also liked" list: the Netflix-style answer
    const f = await tmdbGet(`/find/${imdb}?external_source=imdb_id`, tk), kind = type === 'movie' ? 'movie' : 'tv', t = (kind === 'tv' ? f.tv_results : f.movie_results)[0];
    if (!t) return;
    const rec = await tmdbGet(`/${kind}/${t.id}/recommendations`, tk), list = (rec.results || []).slice(0, 14);
    const pa = spaceAddons().find(x => supports(x, 'meta', type, imdb)) || a;
    await Promise.all(list.map(async (r, i) => {
      try {
        const ex = await tmdbGet(`/${kind}/${r.id}/external_ids`, tk); if (!ex.imdb_id) return;
        const yr = (r.first_air_date || r.release_date || '').slice(0, 4);
        add({id:ex.imdb_id, type, name:r.name || r.title, poster:r.poster_path ? 'https://image.tmdb.org/t/p/w342' + r.poster_path : '', background:r.backdrop_path ? 'https://image.tmdb.org/t/p/w780' + r.backdrop_path : '',
          releaseInfo:yr, year:yr, description:r.overview, imdbRating:r.vote_average ? r.vote_average.toFixed(1) : ''}, pa, type, 5 - i * .05);
      } catch {}
    }));
  })().catch(() => {}));
  if (words.length >= 3) jobs.push(searchAll(words).then(res => { for (const r of res) { const sc = simScore(words, r.m.name); if (sc >= .7 && normTitle(r.m.name) !== normTitle(meta.name) && (normTitle(r.m.name) + ' ').startsWith(normTitle(base) + ' ')) add(r.m, r.a, r.type, 1.2 + sc * .2); } }).catch(() => {}));
  const gl = listOf(meta, 'genres', 'genres').length ? listOf(meta, 'genres', 'genres') : listOf(meta, 'genre', 'genres');
  const genres = gl.slice(0, 3), mine = new Set(genres.map(g => String(g).toLowerCase()));
  let used = 0;
  for (const g of genres.slice(0, 2)) for (const ad of spaceAddons()) for (const cat of (ad.manifest.catalogs || [])) {
    if (cat.type !== type || used >= 5) continue;
    const info = catInfo(cat), ge = genreExtra(cat);
    if (!ge || (ge.options.length && !ge.options.some(o => o.toLowerCase() === String(g).toLowerCase())) || info.req.some(n => n !== 'genre') || NEW_RE.test(cat.id)) continue;
    used++;
    jobs.push(getJSON(`${ad.base}/catalog/${cat.type}/${enc(cat.id)}/genre=${enc(ge.options.find(o => o.toLowerCase() === String(g).toLowerCase()) || g)}.json`).then(r => {
      (r.metas || []).forEach((m, i) => {
        const mg = (m.genres || m.genre || []).map(x => String(x).toLowerCase()), shared = mg.filter(x => mine.has(x)).length;
        const rating = parseFloat(m.imdbRating) || 0, yr = parseInt(m.releaseInfo || m.year) || 0, myYr = parseInt(meta.releaseInfo || meta.year) || 0;
        const near = yr && myYr ? Math.max(0, 1 - Math.abs(yr - myYr) / 30) : 0;
        if (normTitle(m.name) === normTitle(meta.name)) return;
        add(m, ad, cat.type, (shared / Math.max(1, mine.size)) * .6 + rating / 10 * .5 + near * .15 - i * .002);
      });
    }).catch(() => {}));
  }
  if (!used) {                                                              // no genre catalogs: rank what the plain catalogs list by genres in common
    let plain = 0;
    for (const ad of spaceAddons()) for (const cat of (ad.manifest.catalogs || [])) {
      if (cat.type !== type || plain >= 3 || catInfo(cat).req.length || NEW_RE.test(cat.id)) continue;
      plain++;
      jobs.push(getJSON(`${ad.base}/catalog/${cat.type}/${enc(cat.id)}.json`).then(r => {
        (r.metas || []).forEach((m, i) => {
          if (normTitle(m.name) === normTitle(meta.name)) return;
          const mg = (m.genres || m.genre || []).map(x => String(x).toLowerCase()), shared = mg.filter(x => mine.has(x)).length, rating = parseFloat(m.imdbRating) || 0;
          if (shared) add(m, ad, cat.type, (shared / Math.max(1, mine.size)) * .6 + rating / 10 * .5 - i * .002);
        });
      }).catch(() => {}));
    }
  }
  await Promise.all(jobs);
  const me = normTitle(meta.name) + '|' + yearOf(meta);
  return dedupeList([...out.values()].filter(x => x.score >= .5 && visibleMeta(x.m, x.type)).sort((x, y) => y.score - x.score), x => x.m, x => x.type).filter(x => normTitle(x.m.name) !== normTitle(meta.name) && normTitle(x.m.name) + '|' + yearOf(x.m) !== me).slice(0, 30);
}
function similarPane(pane, a, type, meta){
  pane.replaceChildren(h('p', {class:'spin', style:'padding:10px 0'}, 'Finding similar titles…'));
  findSimilar(a, type, meta).then(list => {
    if (!list.length) { pane.replaceChildren(h('p', {class:'spin', style:'padding:10px 0'}, 'Nothing similar found.')); return; }
    const grid = h('div', {class:'dsim'});
    for (const it of list) {
      const {m, a:ad, type:ty} = it;
      grid.append(h('button', {class:'card', type:'button', onclick:() => openDetail(ad, ty, m, {noPush:true})}, posterEl(m), h('div', {class:'t'}, m.name), h('div', {class:'s'}, m.releaseInfo || m.year || '')));
    }
    pane.replaceChildren(grid);
  });
}
function episodeBase(addon, type, meta, v, sorted){
  const i = sorted.indexOf(v), nx = sorted[i + 1];
  return {info:{item:{id:meta.id, type, name:meta.name, poster:meta.poster, background:meta.background}, addonId:addon.uid},
    alt: v.sid ? [] : meta.imdb_id ? [`${meta.imdb_id}:${v.season ?? 1}:${v.episode}`] : [], sid:v.sid,
    ep:{season:v.season ?? 1, episode:v.episode, title:v.title || v.name, runtime:v.runtime, parts:v.parts, sid:v.sid},
    next: nx ? {id:nx.id, season:nx.season ?? 1, episode:nx.episode, title:nx.title || nx.name, runtime:nx.runtime, parts:nx.parts, sid:nx.sid} : null,
    rest: sorted.slice(i + 2, i + 6).map(x => ({id:x.id, season:x.season ?? 1, episode:x.episode, title:x.title || x.name, runtime:x.runtime, parts:x.parts, sid:x.sid})),
    eps: sorted.map(x => ({id:x.id, season:x.season ?? 1, episode:x.episode, title:x.title || x.name, thumb:x.thumbnail || '', runtime:x.runtime, parts:x.parts, sid:x.sid}))};
}
let playSync = null;
function hintEl(){ const e = h('div', {class:'dhint', 'aria-hidden':'true'}); e.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>'; return e; }
const EYE_SVG = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
/* the episode a row lands on when you move into it: the first one not watched yet (from a given episode on, when there is one) */
function epPref(list, id, from = -Infinity){
  const cards = [...list.querySelectorAll('.ep')]; cards.forEach(c => c.removeAttribute('data-pref'));
  const open = c => !c.classList.contains('soon') && !epDone(id, +c.dataset.s, +c.dataset.e);
  const t = cards.find(c => open(c) && +c.dataset.e >= from) || cards.find(open);
  if (t && t !== cards[0]) t.dataset.pref = '1';
}
/* durations: "1h 52m" / "45m"; filled from TMDB when the addon didn't give one (needs the TMDB key) */
function fmtRun(r){
  if (!r) return ''; const t = String(r), hh = t.match(/(\d+)\s*h/i), mm = t.match(/(\d+)\s*m/i);
  const n = hh ? +hh[1] * 60 + (mm ? +mm[1] : 0) : parseInt(t, 10); if (!n) return ''; return n >= 60 ? Math.floor(n / 60) + 'h' + (n % 60 ? ' ' + (n % 60) + 'm' : '') : n + 'm';
}
async function tmRef(meta, type){
  const id = String(meta.id || ''), k = type === 'series' ? 'tv' : 'movie';
  if (/^tt\d/.test(id)) { const r = await tmIdOf(id.split(':')[0]); return r && r.k === k ? r : r ? {k, id:null} : null; }
  const m = id.match(/^tmdb:(?:[a-z]+:)?(\d+)/); return m ? {k, id:+m[1]} : null;
}
function runFill(row, meta, type){
  if (meta.runtime || type !== 'movie' || !lsGet('streamlet.tmdb', '')) return row;
  tmRef(meta, type).then(r => r && r.id ? tmdbGet(`/movie/${r.id}`, lsGet('streamlet.tmdb', '')) : null).then(d => {
    if (!d || !d.runtime) return; meta.runtime = d.runtime + ' min';
    row.prepend(h('span', null, fmtRun(meta.runtime)), h('span', {class:'dot'}, '·'));
  }).catch(() => {});
  return row;
}
const epRunMem = new Map();
function epRuns(meta, type, sn){
  const ck = meta.id + '|' + sn;
  if (!epRunMem.has(ck)) epRunMem.set(ck, tmRef(meta, type).then(r => r && r.id ? tmdbGet(`/tv/${r.id}/season/${sn}`, lsGet('streamlet.tmdb', '')) : null)
    .then(d => { const m = new Map(); for (const e of (d && d.episodes) || []) if (e.runtime) m.set(e.episode_number, e.runtime); return m; })
    .catch(() => { epRunMem.delete(ck); return new Map(); }));
  return epRunMem.get(ck);
}
function epDateEl(meta, type, v, soon){
  const when = soon ? 'Soon' : (v.released ? fmtDate(v.released) : ''), run = h('span', {class:'erx'}), el = h('span', {class:'edate'}, when, run);
  const put = () => { const t = fmtRun(v.runtime); run.textContent = t ? (when ? ' · ' : '') + t : '';
    const b = el.closest('.ep') && el.closest('.ep').querySelector('.ebadge'); if (b && !b._left && t) { b.textContent = t; b.hidden = false; } };
  put();
  if (!v.runtime && !soon && type === 'series' && lsGet('streamlet.tmdb', '')) epRuns(meta, type, v.season ?? 1).then(m => { const n = m.get(v.episode); if (n) { v.runtime = n + ' min'; put(); } });
  return el;
}
/* a sheet from the bottom with a short list of choices (seasons, sort order) */
let ssPop = null;
function pickSheet(title, opts, cur, pick){
  if (ssPop) return;
  const close = fromBack => { if (!ssPop) return; const W = ssPop; ssPop = null; W.remove(); if (!fromBack && layersOpen[layersOpen.length - 1] === 'sspop') popLayer('sspop'); };
  const W = h('div', {class:'avpop sspop', role:'dialog', 'aria-modal':'true', 'aria-label':title, onclick:e => { if (e.target === W) close(); }},
    h('div', {class:'sscard'}, h('div', {class:'sshandle'}), h('h3', null, title),
      h('div', {class:'sslist'}, opts.map(o => { const on = o.k === cur;
        const b = h('button', {class:'ssrow' + (on ? ' on' : ''), type:'button', onclick:() => { close(); if (!on) pick(o.k); }},
          h('span', {class:'ssn'}, o.label), o.sub ? h('span', {class:'ssc'}, o.sub) : h('span', {class:'ssc'}));
        if (on) b.insertAdjacentHTML('beforeend', '<svg class="sschk" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>');
        return b; }))));
  document.body.append(W); ssPop = W; LAYER_CLOSERS.sspop = () => close(true);
  try { pushLayer('sspop'); } catch {}
  requestAnimationFrame(() => W.classList.add('open'));
  const f = W.querySelector('.ssrow.on') || W.querySelector('.ssrow'); if (f) f.focus({preventScroll:true});
}
const seasonPick = (seasons, cur, count, pick) => pickSheet('Seasons', seasons.map(sn => { const n = count(sn); return {k:sn, label:sn === 0 ? 'Specials' : 'Season ' + sn, sub:n + (n === 1 ? ' episode' : ' episodes')}; }), cur, pick);
/* hold OK (long press) on an episode: what you'd do with that one episode */
function epMenu(addon, type, meta, v, sorted){
  const m = $('#menu'); if (!m.hidden) return;
  const sn = v.season ?? 1, ep = v.episode, rec = epGet(meta.id, sn, ep), seen = !!(rec && rec.done), going = !!(rec && !rec.done && rec.pos > 20);
  const now = Date.now(), aired = x => !x.released || new Date(x.released).getTime() <= now, out = !aired(v);
  const real = (sorted || []).filter(x => (x.season ?? 1) >= 1 && aired(x)), at = real.indexOf(v);
  const before = at > 0 ? real.slice(0, at).filter(x => !epDone(meta.id, x.season ?? 1, x.episode)) : [];
  const season = real.filter(x => (x.season ?? 1) === sn), seasonDone = season.length > 0 && season.every(x => epDone(meta.id, x.season ?? 1, x.episode));
  const base = () => episodeBase(addon, type, meta, v, sorted), name = meta.name;
  const play = async fresh => { if (!(await autoPlay(type, v.id, name, {...base(), ...(fresh ? {fresh:true} : {})}))) openEpisode(addon, type, meta, v, sorted); };
  const choose = (label, fn) => h('button', {class:'opt', type:'button', onclick:() => { popLayer('menu'); afterLayerClosed('menu', fn); }}, label);
  const left = going && rec.dur ? Math.max(1, Math.round((rec.dur - rec.pos) / 60)) : 0;
  m.replaceChildren(h('div', {class:'box'},
    h('h3', null, `S${sn}:E${ep ?? ''}` + (v.title || v.name ? ' · ' + (v.title || v.name) : '')),
    out ? null : choose(going ? `Continue (${left}m left)` : 'Play', () => play(false)),
    out || !going ? null : choose('Play from the beginning', () => play(true)),
    out ? null : choose('Choose a source', () => openEpisode(addon, type, meta, v, sorted)),
    profile && !out ? choose(seen ? 'Mark as unwatched' : 'Mark as watched', () => { epMark(meta.id, [v], !seen); toast(seen ? 'Marked as unwatched' : 'Marked as watched'); refreshLists(); }) : null,
    profile && !out && before.length ? choose('Watched up to here', () => {
      epMark(meta.id, [...before, ...(seen ? [] : [v])], true);
      toast(`${before.length + (seen ? 0 : 1)} episode${before.length + (seen ? 0 : 1) === 1 ? '' : 's'} marked as watched`); refreshLists();
    }) : null,
    profile && season.length > 1 ? choose(seasonDone ? `Mark season ${sn} as unwatched` : `Mark season ${sn} as watched`, () => {
      epMark(meta.id, seasonDone ? season : season.filter(x => !epDone(meta.id, x.season ?? 1, x.episode)), !seasonDone);
      toast(seasonDone ? `Season ${sn} marked as unwatched` : `Season ${sn} marked as watched`); refreshLists();
    }) : null,
    !out && typeof dlOn === 'function' && dlOn() ? choose('Download', () => dlEpisode(addon, type, meta, v, sorted)) : null,
    choose('Cancel', () => {})));
  m.hidden = false; pushLayer('menu');
  m.onclick = ev => { if (ev.target === m) popLayer('menu'); };
}
function epCard(addon, type, meta, v, sorted, soon, th, hist, again){
  const rec = epGet(meta.id, v.season ?? 1, v.episode), seen = !!(rec && rec.done), pct = rec && !rec.done && rec.dur && rec.pos > 20 ? Math.min(100, Math.round(rec.pos / rec.dur * 100)) : 0;
  const card = h('button', {class:'ep' + (soon ? ' soon' : '') + (seen ? ' seen' : ''), type:'button', 'data-sid':meta.id, 'data-s':String(v.season ?? 1), 'data-e':String(v.episode ?? 0), onclick:() => openEpisode(addon, type, meta, v, sorted, again)},
    h('div', {class:'ethumb'}, th ? h('img', {src:th, loading:'lazy', alt:'', onerror:e => e.target.remove()}) : null,
      h('span', {class:'enum'}, String(v.episode ?? '')),
      (() => { const left = pct && rec.dur ? Math.max(1, Math.round((rec.dur - rec.pos) / 60)) + 'm left' : '', b = h('span', {class:'ebadge'}, left || fmtRun(v.runtime)); if (!b.textContent) b.hidden = true; b._left = !!left; return b; })(),
      seen ? (() => { const b = h('span', {class:'eseen', 'aria-label':'Watched'}); b.innerHTML = EYE_SVG; return b; })() : null,
      pct ? h('div', {class:'epg'}, h('i', {style:`width:${pct}%`})) : null),
    h('div', {class:'einfo'}, h('div', {class:'etop'}, h('b', {class:'etitle'}, h('span', {class:'enx'}, v.episode != null ? v.episode + '. ' : ''), v.title || v.name || `Episode ${v.episode ?? ''}`), epDateEl(meta, type, v, soon)),
      (v.overview || v.description) ? h('p', {class:'eover'}, v.overview || v.description) : null));
  attachLong(card, () => epMenu(addon, type, meta, v, sorted));            // hold: play, mark watched, up to here, the season, download
  return card;
}
/* TV: the lower half of an entry page: rows of episodes / sources, cast and crew, similar titles */
function tvRowsFor(addon, type, meta, title, els, opts = {}){
  const people = [castSection(meta, type), chipsSection('Director', listOf(meta, 'director', 'director'), meta, type), chipsSection('Writer', listOf(meta, 'writer', 'writer'), meta, type)].filter(Boolean);
  let simRow = null;
  if (opts.sim !== false) { const sim = h('div', {class:'dpane'}); similarPane(sim, addon, type, meta); simRow = h('section', {class:'drow dsimr'}, h('h3', {class:'drt'}, 'More like this'), sim); }
  return h('div', {class:'dp2'}, h('div', {class:'dp2in'},
    h('section', {class:'drow dmain'}, h('h3', {class:'drt'}, title), ...els.filter(Boolean)),
    ...(opts.rows || []),
    people.length ? h('section', {class:'drow dpeople'}, h('h3', {class:'drt'}, 'Cast & crew'), h('div', {class:'dpl'}, ...people)) : null,
    ...(opts.after || []),
    simRow));
}

/* TV Details tab: the story and the facts on the left, the cast as photo cards on the right, crew under them */
const castFull = new Map();
function castList(meta, type){
  const key = lsGet('streamlet.tmdb', ''); if (!key) return Promise.resolve(null);
  const ck = String(meta.id) + type;
  if (!castFull.has(ck)) castFull.set(ck, tmRef(meta, type).then(r => r && r.id ? tmdbGet(`/${r.k}/${r.id}/${r.k === 'tv' ? 'aggregate_credits' : 'credits'}`, key) : null)
    .then(c => c ? (c.cast || []).slice(0, 16).map(x => ({pid:x.id, name:x.name, role:x.character || ((x.roles || [])[0] || {}).character || '', pic:x.profile_path ? 'https://image.tmdb.org/t/p/w185' + x.profile_path : ''})) : null)
    .catch(() => { castFull.delete(ck); return null; }));
  return castFull.get(ck);
}
function tvDetails(meta, type, sorted){
  const genres = listOf(meta, 'genres', 'genres').length ? listOf(meta, 'genres', 'genres') : listOf(meta, 'genre', 'genres');
  const seas = sorted ? [...new Set(sorted.map(v => v.season ?? 1))].filter(x => x > 0) : [];
  const facts = [
    ['Genres', genres.slice(0, 4).join(', ')],
    [type === 'series' ? 'Aired' : 'Released', meta.releaseInfo || meta.year],
    ['Status', meta.status && type === 'series' ? ({'Returning Series':'Still airing', 'Ended':'Ended', 'Canceled':'Cancelled', 'In Production':'In production'}[meta.status] || meta.status) : ''],
    ['Seasons', seas.length ? String(seas.length) : ''],
    ['Episodes', sorted && sorted.length ? String(sorted.filter(v => (v.season ?? 1) > 0).length) : ''],
    ['Length', fmtRun(meta.runtime) + (type === 'series' && meta.runtime ? ' an episode' : '')],
    ['Rating', meta.imdbRating ? '★ ' + meta.imdbRating : ''],
    ['Director', listOf(meta, 'director', 'director').slice(0, 3).join(', ')],
    ['Writer', listOf(meta, 'writer', 'writer').slice(0, 3).join(', ')]].filter(f => f[1]);
  const cast = h('div', {class:'ddcast'});
  const names = listOf(meta, 'cast', 'cast').slice(0, 16);
  fillCast(cast, names, meta, type);
  return h('section', {class:'drow ddet'},
    h('div', {class:'ddl'},
      h('h3', {class:'ddh'}, 'About'),
      meta.description ? h('p', {class:'dddesc'}, meta.description) : null,
      h('dl', {class:'ddfacts'}, facts.map(([k, v]) => [h('dt', null, k), h('dd', null, v)]).flat())),
    h('div', {class:'ddr'}, h('h3', {class:'ddh'}, 'Cast'), cast));
}
/* a cast member as a card: the photo in a poster frame (initials when there's none), the name, the part they play */
function castCard(c, meta, type){
  const ph = h('div', {class:'poster ccp'}, h('span', {class:'cini'}, initials(c.name)));
  if (c.pic) ph.prepend(h('img', {src:c.pic, alt:'', loading:'lazy', decoding:'async', onerror:e => e.target.remove()}));
  return h('button', {class:'card ccard', type:'button', onclick:() => openPerson({name:c.name, id:c.pid, meta, type})},
    ph, h('span', {class:'t'}, c.name), c.role ? h('span', {class:'s'}, 'as ' + c.role) : null);
}
/* the names the addon gave first, then TMDB's cast with photos and parts once it's in (focus stays on the same card) */
function fillCast(box, names, meta, type){
  box.append(...names.map(n => castCard({name:n}, meta, type)));
  castList(meta, type).then(l => {
    if (!l || !l.length) return;
    const at = [...box.children].indexOf(document.activeElement);
    box.replaceChildren(...l.map(c => castCard(c, meta, type)));
    if (at >= 0) (box.children[Math.min(at, box.children.length - 1)] || box.firstElementChild).focus({preventScroll:true});
  }).catch(() => {});
}
/* Cast & crew row: the cast as a row of cards */
function castSection(meta, type){
  const names = listOf(meta, 'cast', 'cast').slice(0, 16);
  if (!names.length) return null;
  const box = h('div', {class:'cchips ccast'});
  fillCast(box, names, meta, type);
  return h('div', {class:'dsec dcast'}, h('h4', null, 'Cast'), box);
}
const initials = n => String(n || '?').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
/* TV: the lower half of a show's page as tabs (Episodes / Details / More like this); moving onto a tab shows it */
function tvTabs(rows, d, meta, type, sorted){
  const inn = rows.querySelector('.dp2in'); if (!inn) return;
  const old = inn.querySelector(':scope > .dpeople'); if (old) old.remove();          // Details replaces the old Cast & crew row
  inn.querySelector('.dmain').after(tvDetails(meta, type, sorted));
  const det = [...inn.children].filter(x => x.matches('.drow') && !x.matches('.dmain,.dsimr')), sim = inn.querySelector('.dsimr');
  det.forEach(x => x.classList.add('dtdet'));
  const set = k => { d.dataset.tvtab = k; inn.dataset.tab = k; tabs.querySelectorAll('.dtab').forEach(b => b.classList.toggle('on', b.dataset.k === k)); };
  const tb = (k, t) => h('button', {class:'dtab', type:'button', 'data-k':k, onfocus:() => set(k), onclick:() => set(k)}, t);
  const tabs = h('div', {class:'dtabs dptabs'}, tb('eps', 'Episodes'), det.length ? tb('det', 'Details') : null, sim ? tb('sim', 'More like this') : null);
  inn.classList.add('dtabtv'); inn.prepend(tabs);
  const k0 = d.dataset.tvtab && tabs.querySelector(`[data-k="${d.dataset.tvtab}"]`) ? d.dataset.tvtab : 'eps'; set(k0);
}
/* phone, on an episode's page: the next episode, and a way back to the full list */
function nextEpSection(addon, type, meta, v, sorted){
  const nx = sorted[sorted.indexOf(v) + 1];
  const all = h('button', {class:'allep', type:'button', onclick:() => {
    popLayer('episode');
    if (isTVui()) { setTimeout(() => { const d = $('#detail'), t = d && d.querySelector('.dtab[data-k="eps"]'); if (t && !t.classList.contains('on')) t.click(); }, 120); return; }   // TV: back on the list, where you were
    setTimeout(() => { const d = $('#detail'), t = d && d.querySelector('.dtab[data-k="eps"]'); if (t) t.click(); const tb = d && d.querySelector('.dtabs'); if (tb) d.scrollTo({top:Math.max(0, tb.getBoundingClientRect().top + d.scrollTop - 70), behavior:'smooth'}); }, 120);
  }}, 'All episodes');
  return h('section', {class:'drow dnext'},
    nx ? h('h3', {class:'drt'}, 'Next episode') : null,
    nx ? h('div', {class:isTVui() ? 'enext' : 'eplist eplv'}, epCard(addon, type, meta, nx, sorted, nx.released && new Date(nx.released) > new Date(), nx.thumbnail || meta.background, null, true)) : null,
    all);
}
/* the page of a single episode: its own backdrop, overview and the streams */
function openEpisode(addon, type, meta, v, sorted, again){
  if (profile && type === 'series' && (epAll().some(r => r.itemId === meta.id) || Object.keys(pget('epRemoved', {})).some(k => k.startsWith(meta.id + '|')))) showNote(meta.id, meta.name, meta.poster, meta.background, addon.uid);
  const ed = $('#episode'); ed.hidden = false; ed.scrollTop = 0; ed.classList.remove('p2'); if (!again) pushLayer('episode');
  const base = episodeBase(addon, type, meta, v, sorted);
  const sn = v.season ?? 1;
  const title = v.title || v.name || `Episode ${v.episode ?? ''}`;
  const when = v.released ? fmtDate(v.released) : '';
  const streamsBox = h('div', {class:'dbox'});
  const etop = h('div', {class:'dtop'}, iconBtn(IC.back, 'Back', () => popLayer('episode')), titleMini(meta), h('span', {class:'dtep'}, `S${sn} E${v.episode ?? ''} · ${title}`));
  {                                                                // same two-half page as a movie, for this episode
    const rec = epGet(meta.id, sn, v.episode), hist = rec && !rec.done && rec.pos > 20;
    const play = h('button', {class:'hb p', type:'button', onclick:async () => {
      if (autoPickOn()) { if (!(await autoPlay(type, v.id, meta.name, base))) { const b = ed.querySelector('.manualbtn'); if (b) b.click(); } return; }
      const t = ed.querySelector('.scard:not(.dis)'); if (t) t.focus(); else { const b = ed.querySelector('.manualbtn'); if (b) b.click(); }
    }}, hist ? '▶  Continue' : '▶  Play');
    ed.replaceChildren(etop, h('div', {class:'dwrap'}, heroBlock(meta, v.thumbnail || meta.background || meta.poster),
      h('div', {class:'dbody'},
        h('div', {class:'dleft'},
          h('div', {class:'dep'}, `${meta.name} · Season ${sn}, episode ${v.episode ?? ''}`),
          h('div', {class:'dbt'}, h('h1', {class:'dbt-title'}, title)),
          metaRow([fmtRun(v.runtime || meta.runtime), when || meta.year || meta.releaseInfo], meta.imdbRating),
          (v.overview || v.description) ? h('p', {class:'ddesc'}, v.overview || v.description) : null,
          h('div', {class:'dacts2'}, play, dlEpBtn(addon, type, meta, v, sorted), (() => { const b = h('button', {class:'pib', type:'button', 'aria-label':'Watched'}); b.innerHTML = `<svg viewBox="0 0 24 24">${IC.seen}</svg>`; const paint = () => { const on = epDone(meta.id, sn, v.episode); b.classList.toggle('on', on); b.title = on ? 'Mark episode as unwatched' : 'Mark episode as watched'; }; b.onclick = () => { epMark(meta.id, [v], !epDone(meta.id, sn, v.episode)); paint(); toast(epDone(meta.id, sn, v.episode) ? 'Marked as watched' : 'Marked as unwatched'); }; paint(); return b; })()),
          hintEl()),
        tvRowsFor(addon, type, meta, 'Sources', [streamsBox], {sim:false, rows:[nextEpSection(addon, type, meta, v, sorted)]}))));
    const at = sorted.indexOf(v);
    ed._step = d => { const t = sorted[at + d]; if (t) openEpisode(addon, type, meta, t, sorted, true); };       // Left / Right on the top half
    if (!isTVui()) {                                                       // phone: swipe the top half sideways for the previous / next episode
      let sx = 0, sy = 0;
      ed.ontouchstart = e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; };
      ed.ontouchend = e => { if (ed.scrollTop > innerHeight * .5 || e.target.closest('.dp2')) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; if (Math.abs(dx) > 80 && Math.abs(dy) < 50) ed._step(dx < 0 ? 1 : -1); };
    }
    for (const [cls, ok, label] of [['l', at > 0, '‹'], ['r', at >= 0 && at < sorted.length - 1, '›']]) if (ok) ed.append(h('div', {class:'dnav ' + cls, 'aria-hidden':'true'}, label));
    manualSources(streamsBox, () => loadStreams(type, v.id, streamsBox, meta.name, base), base.sid ? (m => m ? `Sources are asked for IMDb's S${m[1]} E${m[2]}${v.parts > 1 ? '–' + (+m[2] + v.parts - 1) : ''} (it numbers this show differently).` : '')(/:(\d+):(\d+)$/.exec(base.sid)) : '');
  }
}

/* the title sheet keeps a stack of views: a title opened from an actor's page or a movie series (or the other way) goes on top,
   and Back brings the one under it back exactly as it was (same scroll, same card focused) */
let detView = null;
const detHist = [];
function detStash(){
  const d = $('#detail'), v = detView; if (!v) return;
  v.nodes = [...d.childNodes]; v.scroll = d.scrollTop; v.cls = d.className; v.data = {...d.dataset}; v.play = v.play || playSync;
  detHist.push(v);
}
function detRestore(){
  const d = $('#detail'), v = detHist.pop(); detView = v;
  d.className = v.cls; for (const k of Object.keys(d.dataset)) delete d.dataset[k]; Object.assign(d.dataset, v.data);
  d.replaceChildren(...(v.nodes || [])); d.scrollTop = v.scroll || 0; if (v.top) bindScroll(d, v.top); if (v.play) playSync = v.play;
  v.nodes = null;
}
/* puts a view's content in the sheet; a view that isn't on top (still loading when another one opened) keeps it for later */
function detPut(view, nodes, keep, top){
  view.top = top;
  if (detView !== view) { view.nodes = nodes; return; }
  const d = $('#detail'); d.replaceChildren(...nodes); if (keep != null) d.scrollTop = keep; if (top) bindScroll(d, top);
}
/* opens the sheet for a new view: on top of the one showing (stacked), or fresh */
function detOpen(push){
  const d = $('#detail'), stack = push && layersOpen.includes('detail') && !d.hidden && !!detView;
  if (stack) { detStash(); d.className = 'sheet'; } else if (push) detHist.length = 0;
  d.classList.remove('p2', 'xpg', 'xper', 'xcol');
  const view = {}; detView = view;
  d.hidden = false; d.scrollTop = 0; document.body.style.overflow = 'hidden'; if (push) pushLayer('detail');
  return view;
}
async function openDetail(addon, type, item, opts = {}){
  const d = $('#detail'), view = detOpen(!opts.noPush);
  let meta = {...item}, curSeason = null;
  const close = () => popLayer('detail');
  const build = withStreams => {
    const keep = detView === view ? d.scrollTop : view.scroll || 0;
    if (profile && type === 'series' && (epAll().some(r => r.itemId === meta.id) || Object.keys(pget('epRemoved', {})).some(k => k.startsWith(meta.id + '|')))) showNote(meta.id, meta.name, meta.poster, meta.background, addon.uid);      // a show you have watched from: remember it in this space
    const vids = type === 'series' && Array.isArray(meta.videos) ? meta.videos.filter(v => v && v.id) : [];
    const sorted = [...vids].sort((x, y) => ((x.season ?? 1) - (y.season ?? 1)) || ((x.episode ?? 0) - (y.episode ?? 0)));
    const base = {info:{item:{id:meta.id, type, name:meta.name, poster:meta.poster, background:meta.background, released:meta.released, releaseInfo:meta.releaseInfo}, addonId:addon.uid},
      alt:[meta.behaviorHints && meta.behaviorHints.defaultVideoId, meta.imdb_id].filter(x => x && x !== meta.id)};
    const ico = toggleIcons(addon, type, meta), yt = trailerOf(meta);
    const top = h('div', {class:'dtop'}, iconBtn(IC.back, 'Back', close), titleMini(meta), ico.wl);
    const genres = listOf(meta, 'genres', 'genres').length ? listOf(meta, 'genres', 'genres') : listOf(meta, 'genre', 'genres');
    const ph = el => { if (el) el.classList.add('dphone'); return el; };
    const acts = h('div', {class:'dacts2'});
    const body = h('div', {class:'dbody'}, h('div', {class:'dleft'},
      titleBlock(meta), relBadgeEl(meta, type),
      runFill(metaRow([fmtRun(meta.runtime), genres.slice(0, 3).join(', '), meta.year || meta.releaseInfo], meta.imdbRating, [ico.seen]), meta, type),
      meta.description ? h('p', {class:'ddesc'}, meta.description) : null,
      h('button', {class:'dmorebtn', type:'button', onclick:e => { const on = d.classList.toggle('dmore'); e.currentTarget.textContent = on ? 'Less details' : 'More details'; }}, d.classList.contains('dmore') ? 'Less details' : 'More details'),
      ph(genres.length ? h('div', {class:'dgen'}, genres.map(g => h('button', {class:'pillx', type:'button', onclick:() => searchFor(g)}, g))) : null),   // phone: shown by More details, right under the description
      ph(castSection(meta, type)), ph(chipsSection('Director', listOf(meta, 'director', 'director'), meta, type)), ph(chipsSection('Writer', listOf(meta, 'writer', 'writer'), meta, type)),   // phone: the cast (cards: photo, name, part) and crew under More details
      acts, collBtn(meta, type), infoPanel(meta, genres), hintEl()));
    const tvRows = (title, els) => tvRowsFor(addon, type, meta, title, els, type === 'series' && withStreams ? {after:[eoSection(meta, reloadMeta)]} : {});
    if (withStreams && sorted.length) {                                    // ---- series: seasons + episodes
      const seasons = [...new Set(sorted.map(v => v.season ?? 1))];
      if (curSeason === null || !seasons.includes(curSeason)) { const nx = profile ? epNext(meta.id, sorted).v : null; curSeason = nx && seasons.includes(nx.season ?? 1) ? (nx.season ?? 1) : (seasons.find(x => x >= 1) ?? seasons[0]); }
      const srow = h('div', {class:'srow'}), list = h('div', {class:'eplist'}), hdActs = h('span', {class:'drtacts'});   // season actions sit in the Episodes heading
      let sbtn = null;
      const draw = () => {
        const inSeason = sorted.filter(v => (v.season ?? 1) === curSeason), allSeen = inSeason.length && inSeason.every(v => epDone(meta.id, v.season ?? 1, v.episode));
        srow.replaceChildren(...seasons.map(sn => h('button', {class:'chip' + (sn === curSeason ? ' on' : ''), type:'button', onclick:() => { curSeason = sn; draw(); if (srow.className === 'scol') { const f = list._cur || srow.querySelector('.on'); if (f) f.focus({preventScroll:true}); } }}, sn === 0 ? 'Specials' : 'Season ' + sn)),
          );
        const mk = profile ? h('button', {class:'btn ghost sm smark', type:'button', title:allSeen ? 'Mark this season as unwatched' : 'Mark this season as watched', onclick:() => { epMark(meta.id, inSeason, !allSeen); toast(allSeen ? 'Season marked as unwatched' : 'Season marked as watched'); draw(); }}) : null;
        if (mk) { mk.innerHTML = EYE_SVG + `<span>${allSeen ? 'Mark unwatched' : 'Mark watched'}</span>`; mk.classList.toggle('on', !!allSeen); mk.setAttribute('aria-label', mk.title); }
        const dlb = dlOn() ? h('button', {class:'btn ghost sm smark', type:'button', title:'Download this season', 'aria-label':'Download this season', onclick:() => dlSeason(addon, type, meta, inSeason, sorted)}) : null;
        if (dlb) dlb.innerHTML = `<svg viewBox="0 0 24 24" class="dls">${DL_SVG}</svg><span>Download</span>`;
        hdActs.replaceChildren(...[mk, dlb].filter(Boolean));
        if (sbtn) sbtn.replaceChildren(h('span', {class:'sbl'}, curSeason === 0 ? 'Specials' : 'Season ' + curSeason), h('span', {class:'sbn'}, inSeason.length + (inSeason.length === 1 ? ' episode' : ' episodes')), ...(seasons.length > 1 ? [(() => { const c = h('span', {class:'sbc'}); c.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>'; return c; })()] : []));
        list.replaceChildren(...sorted.filter(v => (v.season ?? 1) === curSeason).map(v => {
          const hist = null, soon = v.released && new Date(v.released) > new Date();
          const th = v.thumbnail || meta.background;
          return epCard(addon, type, meta, v, sorted, soon, th, hist);
        }));
        epPref(list, meta.id);
        if (list.className === 'evlist') { list._cur = null; epCar(list, list.querySelector('.ep[data-pref]') || list.querySelector('.ep')); }   // TV: the list opens on the next episode to watch
      };
      const phone = !document.body.classList.contains('tv');
      if (phone) {                                                        // phone: a list of episodes under Episodes / More like this tabs, seasons in a drop-down
        list.classList.add('eplv');
        sbtn = h('button', {class:'sbtn', type:'button', 'aria-label':'Choose a season', onclick:() => { if (seasons.length > 1) seasonPick(seasons, curSeason, sn => sorted.filter(v => (v.season ?? 1) === sn).length, sn => { curSeason = sn; draw(); }); }});
        draw();
        const rows = tvRows('Episodes', [h('div', {class:'sbar'}, sbtn, hdActs), list]);
        const inn = rows.querySelector('.dp2in'), tab = d.dataset.tab === 'sim' ? 'sim' : 'eps';
        const tb = (k, t) => h('button', {class:'dtab' + (tab === k ? ' on' : ''), type:'button', 'data-k':k, onclick:() => { d.dataset.tab = k; inn.dataset.tab = k; tabs.querySelectorAll('.dtab').forEach(b => b.classList.toggle('on', b.dataset.k === k)); }}, t);
        const tabs = h('div', {class:'dtabs'}, tb('eps', 'Episodes'), rows.querySelector('.dsimr') ? tb('sim', 'More like this') : null);   // (the cast is under More details)
        inn.dataset.tab = tab; inn.classList.add('dtabbed'); inn.prepend(tabs);
        body.append(rows);
      } else {                                                            // TV: seasons in a column on the left, the episodes in a list beside them, under Episodes / Details / More like this tabs
        srow.className = 'scol'; list.className = 'evlist';
        draw();
        const rows = tvRows('Episodes', [h('div', {class:'etv'}, h('div', {class:'scolw'}, srow, hdActs), list)]);
        tvTabs(rows, d, meta, type, sorted); body.append(rows);
      }
    } else if (withStreams) {                                              // ---- movie / single title: streams right here
      const box = h('div', {class:'dbox'});
      body.append(tvRows('Sources', [box]));
      manualSources(box, () => loadStreams(type, meta.id, box, meta.name, base));
      if (autoPickOn() && type === 'movie' && recentRelease(meta)) collectStreams(type, meta.id, base, 2500).then(o => { if (o) noteTheaters(base.info.item, o); }).catch(() => {});
    }
    const rs0 = histGet().find(x => x.itemId === meta.id && !x.upnext);
    const soon = () => { const st = relState(meta, type); return st === 'upcoming' || st === 'theaters'; };       // not out yet: Play becomes Trailer
    const playLabel = () => { if (soon()) return '▶  Trailer'; if (sorted.length) { const n = epNext(meta.id, sorted); return n.resume ? `▶  Continue S${n.v.season ?? 1}:E${n.v.episode}` : (epMap().size && epAll().some(r => r.itemId === meta.id) ? `▶  Play S${n.v.season ?? 1}:E${n.v.episode}` : '▶  Play'); } return rs0 ? '▶  Continue' : '▶  Play'; };
    const playEl = h('button', {class:'hb p', type:'button', onclick:async () => {
      if (soon()) { const yt = trailerOf(meta); if (yt) playStream({ytId:yt}, meta.name); else toast('No trailer yet.'); return; }
      if (sorted.length) {
        const rv = epNext(meta.id, sorted).v;
        if (autoPickOn()) { if (!(await autoPlay(type, rv.id, meta.name, episodeBase(addon, type, meta, rv, sorted)))) openEpisode(addon, type, meta, rv, sorted); return; }
        openEpisode(addon, type, meta, rv, sorted);
      }
      else if (autoPickOn()) { if (!(await autoPlay(type, meta.id, meta.name, base))) { const b = d.querySelector('.manualbtn'); if (b) b.click(); } }
      else { const t = d.querySelector('.dp2 .scard:not(.dis)'); if (t) t.focus({preventScroll:true}); else toast('Loading sources…'); }
    }}, playLabel());
    view.play = () => { playEl.textContent = playLabel(); }; if (detView === view) playSync = view.play;
    const restart = type === 'movie' ? (() => { const b = h('button', {class:'pib', type:'button', 'aria-label':'Start from the beginning', title:'Start from the beginning'}); b.innerHTML = `<svg viewBox="0 0 24 24">${IC.restart}</svg>`; b.onclick = () => { if (soon()) { toast('Not out yet.'); return; } autoPlay(type, meta.id, meta.name, {...base, fresh:true}); }; return b; })() : null;
    const dlBtn = type === 'movie' && withStreams && dlOn() ? (() => { const b = h('button', {class:'pib', type:'button', 'aria-label':'Download', title:'Download'}); b.innerHTML = `<svg viewBox="0 0 24 24">${DL_SVG}</svg>`; const x = dlGet('movie', meta.id); if (x && x.status !== 'failed') b.classList.add('on'); b.onclick = () => dlTitle(addon, meta, base); return b; })() : null;
    acts.append(playEl, ...[plainIconBtn(ico.wl, IC.mark, 'Watchlist'), plainIconBtn(ico.like, IC.heart, 'Like'), plainIconBtn(ico.seen, IC.seen, 'Watched'), restart, dlBtn].filter(Boolean));
    detPut(view, [top, h('div', {class:'dwrap'}, heroBlock(meta), body)], keep, top);
    return {sorted};
  };
  build(false);
  const ma = supports(addon, 'meta', type, item.id) ? addon : addons.find(x => supports(x, 'meta', type, item.id));
  const loc = async m => { try { return ma && !String(ma.base).startsWith('tmdb://') ? await withTimeout(locMeta(m, type), 6000) : m; } catch { return m; } };   // another addon's (English) page: in the profile's language from TMDB
  if (ma) { try { const r = await getJSON(`${ma.base}/meta/${type}/${enc(item.id)}.json`); meta = await loc({...item, ...r.meta}); } catch {} }
  async function reloadMeta(){ if (ma) { try { const r = await getJSON(`${ma.base}/meta/${type}/${enc(item.id)}.json`); meta = await loc({...item, ...r.meta}); if (!r.meta._rawVideos) delete meta._rawVideos; } catch {} } curSeason = null; build(true); }
  const {sorted} = build(true);
  const rs = opts.resume;
  if (rs && type === 'series') { const rv = sorted.find(v => v.id === rs.id); if (rv) openEpisode(addon, type, meta, rv, sorted); }
}

function noStreamsMsg(type, cands){
  const isStream = r => (typeof r === 'string' ? r : r.name) === 'stream';
  const withStream = streamPool().filter(a => (a.manifest.resources || []).some(isStream));
  const pend = addons.filter(a => a.pending).map(a => an(a));
  const pendTxt = pend.length ? " Couldn't load: " + pend.join(', ') + ' (try Sync now, or reinstall it).' : '';
  if (!withStream.length) return 'None of your installed addons provide streams.' + (pendTxt || ' Install one on the Addons tab.');
  const parts = withStream.map(a => {
    const mf = (a.url && a.url.startsWith('qc://') && typeof QC_MANIFEST !== 'undefined') ? QC_MANIFEST : a.manifest, r = (mf.resources || []).find(isStream), pre = (r && r.idPrefixes) || mf.idPrefixes, ty = (r && r.types) || mf.types;
    return `${an(a)} (${(ty || []).join('/') || 'any type'}; ids: ${pre ? pre.join(', ') : 'any'})`;
  });
  return `No stream addon accepts this title (${type}, id ${cands.map(c => '"' + c + '"').join(' / ')}). Stream addons: ${parts.join('; ')}.` + pendTxt;
}
function streamSummary(st){
  const t = String(st.title || st.description || '');
  const size = (/💾\s*([\d.,]+\s*[KMGT]i?B)/i.exec(t) || [])[1], seeds = (/👤\s*(\d+)/.exec(t) || [])[1], src = (/⚙️?\s*([^\n]+)/.exec(t) || [])[1];
  const parts = [size, seeds ? seeds + ' seeds' : null, src && src.trim()].filter(Boolean);
  return parts.length ? parts.join('  ·  ') : t.split('\n')[0].slice(0, 90);
}
const badStreams = new WeakSet(), streamEls = new WeakMap();
/* what worked and what failed is remembered on this device */
const sigOf = st => {                                                  // the release itself, not just its label ("Torrentio 1080p" fits dozens): the addon's binge group, or the label + file name
  if (!st) return '';
  const bg = st.behaviorHints && st.behaviorHints.bingeGroup; if (bg) return 'bg:' + String(bg).toLowerCase();
  return (String(st.name || '') + ' | ' + String(st.title || st.description || '').split('\n')[0]).replace(/\s+/g, ' ').trim().toLowerCase();
};
const urlKey = u => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return String(u || ''); } };
const mapGet = k => { const v = lsGet(k, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
/* the kind of source, not one file: addon, quality, release group, rip type, HDR, codec, cache, languages.
   The next episode's file has another name, but the same group / quality / addon is "the same source". */
function srcLike(st){
  if (!st) return null;
  const name = String(st.name || ''), title = String(st.title || st.description || ''), t = name + ' ' + title, file = title.split('\n')[0];
  const low = t.toLowerCase();
  const grp = ((/^\s*\[([^\]]{2,30})\]/.exec(file) || [])[1] || (/-([A-Za-z0-9]{2,20})(?:\.(?:mkv|mp4|avi|webm))?\s*$/.exec(file) || [])[1] || '').toLowerCase();
  const kind = /remux/.test(low) ? 'remux' : /blu-?ray|bdrip|brrip/.test(low) ? 'bluray' : /web-?dl/.test(low) ? 'webdl' : /webrip/.test(low) ? 'webrip' : /hdtv/.test(low) ? 'hdtv' : '';
  const hdr = /\b(dv|dovi|dolby.?vision)\b/.test(low) ? 'dv' : /hdr/.test(low) ? 'hdr' : '';
  const codec = /x265|hevc|h\.?265/.test(low) ? 'hevc' : /x264|h\.?264|avc/.test(low) ? 'avc' : /\bav1\b/.test(low) ? 'av1' : '';
  return {ad:name.split('\n')[0].replace(/\[[^\]]*\]/g, '').replace(/\b(2160p|4k|1080p|720p|480p|uhd|hdr|dv)\b/gi, '').trim().toLowerCase(),
    res:resOf(st), grp, kind, hdr, codec, rd:/\[[A-Z]{2}\+\]|cached|\u26A1/i.test(t) ? 1 : 0, lang:streamLangs(st).slice().sort().join(',')};
}
function likeScore(p, st){                                              // how close a source is to the one you chose (12 = same kind of release)
  if (!p || !st) return 0;
  const q = srcLike(st); if (!q) return 0;
  let n = 0;
  if (p.grp && q.grp === p.grp) n += 4;
  if (p.ad && q.ad === p.ad) n += 2;
  if (p.res && q.res === p.res) n += 2;
  if (p.kind && q.kind === p.kind) n += 1;
  if (q.hdr === p.hdr) n += 1;
  if (p.codec && q.codec === p.codec) n += 1;
  if (q.rd === p.rd) n += 1;
  if (p.lang && q.lang === p.lang) n += 2;
  return n;
}
const LIKE_MIN = 8;                                                     // close enough to count as "your source"
const prefRaw = id => { const v = mapGet('streamlet.srcpref')[id]; return !v ? null : typeof v === 'string' ? {sig:v} : v; };
function prefSet(id, st, manual){                                       // you picked it, or it played for a while: next time (and the next episodes) start from the same kind of source
  if (!id || !st) return;
  const m = mapGet('streamlet.srcpref'), old = prefRaw(id), like = srcLike(st);
  if (!manual && old && old.manual && old.like && likeScore(old.like, st) < LIKE_MIN && old.sig !== sigOf(st)) return;   // an automatic fallback never replaces a source you chose yourself
  m[id] = {sig:sigOf(st), like, manual:!!(manual || (old && old.manual && old.like && likeScore(old.like, st) >= LIKE_MIN))};
  const ks = Object.keys(m); if (ks.length > 150) delete m[ks[0]]; lsSet('streamlet.srcpref', m);
}
const prefTier = (id, st) => { const p = uiGet().remSrc === false ? null : prefRaw(id); if (!p) return 2; if (p.sig && sigOf(st) === p.sig) return 0; if (!p.like || likeScore(p.like, st) < LIKE_MIN) return 2; return p.like.rd && !srcLike(st).rd ? 2 : 1; };   // your kind of source, but never one that isn't ready on the debrid service when yours was
const badSet = st => { const m = mapGet('streamlet.badsrc'), now = Date.now(); for (const k of Object.keys(m)) if (now - m[k] > 7 * 864e5) delete m[k]; m[urlKey(st.url)] = now; const ks = Object.keys(m); if (ks.length > 200) delete m[ks[0]]; lsSet('streamlet.badsrc', m); };
const isBadStream = st => badStreams.has(st) || (st.url && Date.now() - (mapGet('streamlet.badsrc')[urlKey(st.url)] || 0) < 7 * 864e5);
const logErr = (title, st, code) => { const a = lsGet('streamlet.errlog', []); a.unshift({t:Date.now(), title:title || '', src:String((st && st.name) || '').replace(/\n+/g, ' '), code:code || ''}); lsSet('streamlet.errlog', a.slice(0, 30)); try { sendLogSoon(); } catch {} };
function orderStreams(ss, itemId){                                    // the source that worked last time first, ones that failed recently last
  if (isIOS() && !nativePlayer()) { const k = x => { const t = iosKind(x); return t === 'mp4' || t === 'hls' ? 0 : t === '?' ? 1 : 2; }; ss = ss.map((x, i) => [x, i]).sort((a, b) => k(a[0]) - k(b[0]) || a[1] - b[1]).map(x => x[0]); }   // iPhone: MP4 / HLS sources first
  const p = prefRaw(itemId), rank = x => isBadStream(x) ? 9 : prefTier(itemId, x), near = x => p && p.like ? -likeScore(p.like, x) : 0;
  return ss.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || (rank(a[0]) === 1 ? near(a[0]) - near(b[0]) : 0) || a[1] - b[1]).map(x => x[0]);
}
/* ---------- best source: picked from your preferences ---------- */
const autoPickOn = () => lsGet('streamlet.ui', {}).autoPick !== false;
const resOf = st => { const t = String((st.name || '') + ' ' + (st.title || '') + ' ' + (st.description || '')); return /\b(2160p|4k|uhd)\b/i.test(t) ? 2160 : /\b1440p\b/i.test(t) ? 1440 : /\b1080p\b/i.test(t) ? 1080 : /\b720p\b/i.test(t) ? 720 : /\b(480p|576p|sd)\b/i.test(t) ? 480 : 0; };
function rankStreams(all, itemId){                                    // best first: what worked before, your audio language, quality up to your limit, ready-to-stream links, seeds
  const cap = Number(lsGet('streamlet.ui', {}).maxQ) || 99999, pp = prefRaw(itemId), pc = titleLang(itemId) || (effAudio() === 'any' ? null : code2(effAudio()));
  const lang = x => {                                                   // English / French / Spanish (Latino first): what the source says it has; other languages: its flags
    if (!pc) return 0;
    if (pc === 'en' || pc === 'fr' || pc === 'es') { const f = audioFit(x, pc); return f === 9 ? 5 : f; }
    const l = streamLangs(x); return l.includes(pc) ? 0 : l.includes('multi') ? 1 : 2;
  };
  const sl = effSub(), sc = sl && sl !== 'off' ? code2(sl) : null, want = new Set([pc, sc, 'en', 'multi'].filter(Boolean));
  const extra = x => (pc || sc) && streamLangs(x).some(l => !want.has(l)) ? 1 : 0;      // a release that also carries other dubs (Japanese + Brazilian) comes after a clean one
  const key = x => {
    const r = resOf(x), t = String(x.name || '') + ' ' + String(x.title || ''), seeds = Number((/\u{1F464}\s*(\d+)/u.exec(t) || [])[1]) || 0;
    const tier = prefTier(itemId, x);
    const ios = isIOS() && !nativePlayer() ? (k => k === 'mp4' || k === 'hls' ? 0 : k === '?' ? 1 : 2)(iosKind(x)) : 0;   // iPhone web: files Safari can play first
    return [ios, tier, tier === 1 ? -likeScore(pp.like, x) : 0, lang(x), extra(x), r > cap ? 1 : 0, r === 0 ? 1 : 0, -Math.min(r, cap), /\[[A-Z]{2}\+\]|cached|\u26A1/i.test(t) ? 0 : 1, -seeds];
  };
  const ok = all.filter(x => x && x.url), good = ok.filter(x => !isBadStream(x));          // a source flagged bad earlier is only skipped when something else is available
  return (good.length ? good : ok).map((x, i) => [x, key(x), i]).sort((a, b) => { for (let k = 0; k < a[1].length; k++) if (a[1][k] !== b[1][k]) return a[1][k] - b[1][k]; return a[2] - b[2]; }).map(x => x[0]);
}
/* asks every stream addon; waits up to 4 s for the slow ones once something has arrived */
/* episodes: drop sources that are plainly another episode (S06E07 when you asked for E08) or a double file when the
   episode is a single one (S06E04-E05). Numbers are the ones the stream addons use (IMDb, sid). Nothing left: keep them all. */
function epFileOk(st, S, E, E2){                                          // false: the file's name says it's another episode (or a double); null: can't tell
  const bh = (st && st.behaviorHints) || {}, t = [bh.filename, st && st.title, st && st.description, st && st.name].filter(Boolean).join('\n');
  const r = /\bS(\d{1,2})[ ._]?E(\d{1,3})((?:[ ._]?-[ ._]?E?|E)(\d{1,3})(?![\dp]))?/i.exec(t);
  if (!r) return null;
  const s1 = +r[1], e1 = +r[2], e2 = r[4] ? +r[4] : e1;
  if (s1 !== S || E < e1 || E > e2) return false;
  if (e2 > e1 && (e1 !== E || e2 !== E2)) return false;
  return true;
}
function epClean(list, sid, parts){
  const m = /:(\d+):(\d+)$/.exec(String(sid || '')); if (!m || !list || !list.length || parts > 1) return list;   // a merged episode: file names can't tell, the player's length check does
  const S = +m[1], E = +m[2], ok = list.filter(st => epFileOk(st, S, E, E) !== false);
  return ok.length ? ok : list;
}
const streamIds = (id, base) => base && base.sid ? [base.sid] : [id, ...((base && base.alt) || [])];
async function collectStreams(type, id, base, soft = 4000){
  const cands = streamIds(id, base);
  const srcs = streamPool().map(a => ({a, sid:cands.find(c => supports(a, 'stream', type, c))})).filter(x => x.sid);
  if (!srcs.length) return null;
  const out = [];
  const jobs = Promise.all(srcs.map(async ({a, sid}) => { try { const r = await getJSON(`${a.base}/stream/${type}/${enc(sid)}.json`); out.push(...(r.streams || [])); } catch {} }));
  await Promise.race([jobs, new Promise(r => setTimeout(r, soft))]);
  if (!out.length) await jobs;
  return base && base.ep ? epClean(out, base.sid || cands[0], base.ep.parts) : out;
}
async function autoPlay(type, id, title, base){
  showLoading(title);
  const out = await collectStreams(type, id, base);
  if (out && type === 'movie' && base.info) noteTheaters(base.info.item, out);
  if (loadCancelled) { return true; }                                   // backed out while waiting
  if (!out) { await hideLoading(); toast('No stream addon for this title.'); return false; }
  const ranked = rankStreams(sortByLang(out), base.info && base.info.item.id);
  await hideLoading();
  if (!ranked.length) { toast('No playable source found.'); return false; }
  await playStream(ranked[0], title, {type, id, ...base, _list:ranked});
  return true;
}
/* after a video started from the home page or a Continue card, Back lands on that title's page */
function backToEntry(addon, type, item){ if (nativePlayer() && !layersOpen.includes('detail')) openDetail(addon, type, item); }
/* the hero's Play button: with auto-pick on it starts the best source straight away (More info opens the page) */
async function quickPlay(addon, type, item){
  if (!autoPickOn() || !profile) return openDetail(addon, type, item);
  showLoading(item.name);
  let meta = {...item};
  try { const ma = supports(addon, 'meta', type, item.id) ? addon : addons.find(x => supports(x, 'meta', type, item.id)); if (ma) { const r = await getJSON(`${ma.base}/meta/${type}/${enc(item.id)}.json`); meta = {...item, ...r.meta}; } } catch {}
  if (loadCancelled) return;
  let id = meta.id, base = {info:{item:{id:meta.id, type, name:meta.name, poster:meta.poster, background:meta.background, released:meta.released, releaseInfo:meta.releaseInfo}, addonId:addon.uid},
    alt:[meta.behaviorHints && meta.behaviorHints.defaultVideoId, meta.imdb_id].filter(x => x && x !== meta.id)};
  if (type === 'series') {
    const sorted = (Array.isArray(meta.videos) ? meta.videos.filter(v => v && v.id) : []).sort((x, y) => ((x.season ?? 1) - (y.season ?? 1)) || ((x.episode ?? 0) - (y.episode ?? 0)));
    if (!sorted.length) { await hideLoading(); return openDetail(addon, type, item); }
    const rs0 = histGet().find(x => x.itemId === meta.id && !x.upnext);
    const ep = epNext(meta.id, sorted).v;
    base = episodeBase(addon, type, meta, ep, sorted); id = ep.id;
  }
  if (!(await autoPlay(type, id, meta.name, base))) openDetail(addon, type, item); else backToEntry(addon, type, item);
}
function sortByLang(ss){
  if (effAudio() === 'any') return ss;
  const pc = code2(effAudio()), score = x => { const l = streamLangs(x); return l.includes(pc) ? 0 : l.includes('multi') ? 1 : 2; };
  return ss.map((x, i) => [x, i]).sort((a, b) => score(a[0]) - score(b[0]) || a[1] - b[1]).map(x => x[0]);
}
function streamCard(st, title, ctx){
  const playable = !!(st.url || st.externalUrl || st.ytId || st.touWeb || st.touApp), langs = streamLangs(st);
  const card = h('button', {class:'scard' + (playable ? '' : ' dis') + (isBadStream(st) ? ' bad' : ''), type:'button', onclick:() => { if (ctx && ctx.info && st.url) prefSet(ctx.info.item.id, st, true); playStream(st, title, ctx); }},
    h('span', {class:'splay'}, playable ? '▶' : '✕'),
    h('div', {class:'sbody'}, h('b', {class:'sname'}, String(st.name || 'Stream').replace(/\n+/g, ' · '), ctx && ctx.info && prefTier(ctx.info.item.id, st) < 2 ? h('span', {class:'lastu'}, (prefRaw(ctx.info.item.id) || {}).manual ? 'Your pick' : 'Last used') : null), h('div', {class:'sinfo'}, streamSummary(st)), h('div', {class:'stxt'}, st.title || st.description || ''),
      langs.length ? h('div', {class:'slall', style:'margin-top:6px'}, langs.map(l => h('span', {class:'lc'}, l.toUpperCase()))) : null,
      langs.length ? h('div', {class:'slangs'}, langs.slice(0, 6).map(l => h('span', {class:'lc'}, l.toUpperCase())), langs.length > 6 ? h('span', {class:'lc more'}, '+' + (langs.length - 6)) : null) : null));
  streamEls.set(st, card);
  return card;
}
/* with auto-pick on the list stays hidden until asked for; otherwise it loads right away */
function manualSources(box, load, note){
  const nt = note ? h('p', {class:'hint', style:'margin:6px 0 4px'}, note) : null;
  if (!autoPickOn()) { load(); if (nt) box.prepend(nt); return; }
  box.replaceChildren(...(nt ? [nt] : []), h('p', {class:'hint', style:'margin:6px 0 10px'}, 'Play picks the best source for you.'),
    h('button', {class:'btn ghost manualbtn', type:'button', onclick:() => load()}, 'Choose a source myself'));
}
async function loadStreams(type, id, box, title, base = {}){
  const chipsEl = h('div', {class:'sfilter'}), listEl = h('div', {class:'slist'});
  box.replaceChildren(h('div', {class:'dsec', style:'margin-top:8px'}, h('h4', null, 'Streams')), chipsEl, listEl);
  const cands = streamIds(id, base);
  const srcs = streamPool().map(a => ({a, sid:cands.find(c => supports(a, 'stream', type, c))})).filter(x => x.sid);
  if (!srcs.length) { listEl.append(h('p', {class:'spin'}, noStreamsMsg(type, cands))); return; }
  const groups = srcs.map(x => ({...x, ss:null, err:''}));
  let filter = 'all';
  const draw = () => {
    const total = groups.reduce((n, g) => n + (g.ss ? g.ss.length : 0), 0), loading = groups.some(g => !g.ss && !g.err);
    const chip = (key, label, count) => h('button', {class:'chip' + (filter === key ? ' on' : ''), type:'button', onclick:() => { filter = key; draw(); }}, label, h('b', null, count));
    chipsEl.replaceChildren(chip('all', 'All', loading ? '…' : String(total)),
      ...groups.map((g, i) => chip(String(i), an(g.a), g.ss ? String(g.ss.length) : (g.err ? '!' : '…'))));
    listEl.replaceChildren();
    const flat = []; groups.forEach((g, i) => { if ((filter === 'all' || filter === String(i)) && !g.err && g.ss) flat.push(...g.ss); });
    groups.forEach((g, i) => {
      if (filter !== 'all' && filter !== String(i)) return;
      if (g.err) listEl.append(h('p', {class:'msg err'}, an(g.a) + ': ' + g.err));
      else if (g.ss) for (const st of g.ss) listEl.append(streamCard(st, title, {type, id, ...base, _list:flat}));
    });
    if (loading && !listEl.children.length) listEl.append(h('p', {class:'spin'}, 'Searching…'));
    else if (!loading && !total && !listEl.querySelector('.msg')) listEl.append(h('p', {class:'spin'}, 'No streams found.'));
  };
  draw();
  const doneAll = () => { if (type === 'movie' && base.info) noteTheaters(base.info.item, groups.flatMap(g => g.ss || [])); };
  await Promise.all(groups.map(async g => {
    try {
      const r = await getJSON(`${g.a.base}/stream/${type}/${enc(g.sid)}.json`);
      g.ss = orderStreams(sortByLang(base.ep ? epClean(r.streams || [], base.sid || g.sid, base.ep.parts) : (r.streams || [])), base.info && base.info.item.id);
    } catch (e) { g.err = e.message || 'failed'; }
    draw();
  }));
  doneAll();
}

