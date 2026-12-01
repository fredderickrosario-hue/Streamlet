/* ---------- pages in the title sheet: a person (everything they're in, or made) and a movie series in release order.
   Both come from TMDB (needs the key in Settings). A title opened from them stacks on top: Back comes back to the page ---------- */
const XP_DEPT = {Acting:'Actor', Directing:'Director', Writing:'Writer', Production:'Producer', Sound:'Composer', Camera:'Cinematographer', Editing:'Editor', Creator:'Creator'};
/* a new page in the sheet; fill(put) puts its content under the Back bar */
function sheetPage(cls, fill){
  const d = $('#detail'), view = detOpen(true);
  d.classList.add('xpg', cls);
  const top = h('div', {class:'dtop'}, iconBtn(IC.back, 'Back', () => popLayer('detail')));
  const put = (...nodes) => detPut(view, [top, h('div', {class:'xwrap'}, ...nodes)], null, top);
  put(h('div', {class:'xload'}, h('span', {class:'spin'}, 'Loading…')));
  Promise.resolve(fill(put, view)).catch(() => put(h('div', {class:'empty xempty'}, "Couldn't load this page right now.")));
}
/* a TMDB title as a card: opens its page (the IMDb id your addons know), hold for the menu */
function xCard(x, sub, o = {}){
  const mt = (x.media_type || o.mt) === 'tv' ? 'tv' : 'movie';
  const it = {mt, id:x.id, name:x.title || x.name || '', poster:x.poster_path, backdrop:x.backdrop_path, date:x.release_date || x.first_air_date || ''};
  const po = posterEl({name:it.name, poster:nhImg(it.poster), background:nhImg(it.backdrop, 'w780'), id:o.tt || `tmdb:${mt}:${x.id}`, type:mt === 'movie' ? 'movie' : 'series', released:mt === 'movie' && !o.num ? it.date : undefined});   // a series' numbered cards: the date is written under them instead
  if (o.num) po.append(h('span', {class:'xnum'}, String(o.num)));
  const b = h('button', {class:'card', type:'button', onclick:() => nhOpen(it)}, po, h('div', {class:'t'}, it.name), h('div', {class:'s'}, sub || ''));
  attachLong(b, () => nhHold(it));
  return b;
}
const xDots = parts => parts.filter(Boolean).flatMap((t, i) => i ? [h('span', {class:'dot'}, ' · '), h('span', null, t)] : [h('span', null, t)]);   // each part on its own (translated on its own)
const xYear = x => String(x.release_date || x.first_air_date || '').slice(0, 4);
const xToday = () => new Date().toISOString().slice(0, 10);
/* the watched mark, found once the card is up (the IMDb id is looked up and kept) */
function xMarks(cards){
  cards.forEach(([b, x]) => {
    if ((x.media_type || 'movie') !== 'movie') return;
    tmImdb('movie', x.id).then(tt => { const p = b.querySelector('.poster'); if (!tt || !p || p.querySelector('.rib')) return; p.dataset.iid = tt; const r = ribEl(tt); if (r) p.append(r); }).catch(() => {});
  });
}

/* ---- a person: from a cast card (TMDB id known), or by name (matched in the title's credits first, so the right "Chris Evans") ---- */
async function personId(p, key){
  if (p.meta) {
    try {
      const r = await tmRef(p.meta, p.type);
      if (r && r.id) {
        const c = await nhGet(`/${r.k}/${r.id}/${r.k === 'tv' ? 'aggregate_credits' : 'credits'}`, key), k = castKey(p.name);
        const hit = [...(c.cast || []), ...(c.crew || [])].find(x => castKey(x.name) === k); if (hit) return hit.id;
      }
    } catch {}
  }
  const s = await nhGet(`/search/person?query=${encodeURIComponent(p.name)}`, key);
  return ((s.results || [])[0] || {}).id || null;
}
function openPerson(p){
  const key = tmKey(); if (!key) { searchFor(p.name); return; }                 // no TMDB key: a search for the name, like before
  sheetPage('xper', async put => {
    const id = p.id || await personId(p, key); if (!id) throw new Error('none');
    const [pd, cr] = await Promise.all([nhGet(`/person/${id}`, key), nhGet(`/person/${id}/combined_credits`, key)]);
    let bio = pd.biography || '';
    if (!bio && metaLang() && !/^en/.test(metaLang())) { try { bio = (await nhGet(`/person/${id}?language=en-US`, key)).biography || ''; } catch {} }   // no bio in your language: the English one
    const dept = pd.known_for_department || 'Acting', acting = dept === 'Acting';
    const kid = isKid(), seen = new Set(), all = [];
    for (const x of acting ? (cr.cast || []) : (cr.crew || []).filter(c => c.department === dept)) {
      const mt = x.media_type; if (mt !== 'movie' && mt !== 'tv') continue;
      if (!x.poster_path || seen.has(mt + x.id)) continue;
      if ((x.genre_ids || []).some(g => g === 10767 || g === 10763)) continue;                                 // talk shows and the news
      if (acting && /\b(himself|herself|themselves|self)\b/i.test(x.character || '')) continue;               // appearances as themselves
      if (kid && !tmKidOk(x, mt)) continue;
      seen.add(mt + x.id); all.push(x);
    }
    const rank = (a, b) => (b.vote_count || 0) - (a.vote_count || 0);
    const role = x => acting ? (x.character || '').split('/')[0].trim() : (x.job || '');
    const sub = x => [xYear(x), role(x)].filter(Boolean).join(' · ');
    const movies = all.filter(x => x.media_type === 'movie').sort(rank).slice(0, 40), shows = all.filter(x => x.media_type === 'tv').sort(rank).slice(0, 40);
    const grid = h('div', {class:'rgrid xgrid'}), cards = [];
    for (const [label, list] of [['Movies', movies], ['Shows', shows]]) {
      if (!list.length) continue;
      grid.append(h('div', {class:'rsep'}, label));
      for (const x of list) { const b = xCard(x, sub(x)); cards.push([b, x]); grid.append(b); }
    }
    const top = [...all].sort(rank)[0], bg = top && top.backdrop_path ? nhImg(top.backdrop_path, 'w1280') : '';
    const facts = [XP_DEPT[dept] || dept, pd.birthday ? 'Born ' + fmtDate(pd.birthday) : '', pd.deathday ? 'Died ' + fmtDate(pd.deathday) : '', pd.place_of_birth || ''];
    const bioEl = bio ? h('p', {class:'xbio', onclick:e => e.currentTarget.classList.toggle('open')}, bio) : null;
    put(h('div', {class:'xhero'}, bg ? h('div', {class:'xbg', style:`background-image:url("${bg}")`}) : null,
          h('div', {class:'xhead'},
            pd.profile_path ? h('img', {class:'xpic', src:nhImg(pd.profile_path, 'h632'), alt:'', decoding:'async', onerror:e => e.target.replaceWith(h('span', {class:'xpic xini'}, initials(pd.name)))}) : h('span', {class:'xpic xini'}, initials(pd.name)),
            h('div', {class:'xtx'}, h('h1', {class:'xname'}, pd.name || p.name), h('p', {class:'xsub'}, ...xDots(facts)), bioEl))),
        all.length ? grid : h('div', {class:'empty xempty'}, 'Nothing to show for ' + (pd.name || p.name) + '.'));
    xMarks(cards.slice(0, 60));
  });
}

/* ---- a movie series ("collection" on TMDB): every movie in release order, which ones you've seen, and the next one to watch ---- */
const collMem = new Map();
function collOf(meta){
  const key = tmKey(), k = String((meta && meta.id) || ''); if (!key || !k) return Promise.resolve(null);
  if (!collMem.has(k)) collMem.set(k, tmRef(meta, 'movie').then(r => r && r.id ? nhGet(`/movie/${r.id}`, key) : null)
    .then(m => m && m.belongs_to_collection ? {id:m.belongs_to_collection.id, name:m.belongs_to_collection.name} : null)
    .catch(() => { collMem.delete(k); return null; }));
  return collMem.get(k);
}
/* the button on a movie's page: "The Matrix Collection · 4 movies" */
function collBtn(meta, type){
  const box = h('div', {class:'dcollw'});
  if (type !== 'movie') return box;
  collOf(meta).then(c => {
    if (!c) return;
    const b = h('button', {class:'dcoll', type:'button', onclick:() => openCollection(c.id, meta.id)});
    b.innerHTML = '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="13" height="13" rx="2.4"/><path d="M7 4h11.2A2.8 2.8 0 0 1 21 6.8V17"/></svg>';
    b.append(h('span', {class:'dcolt'}, h('small', null, 'Part of a series'), h('b', null, c.name)), h('span', {class:'dcolgo', 'aria-hidden':'true'}, '›'));
    box.replaceChildren(b);
  });
  return box;
}
function openCollection(cid, fromId){
  const key = tmKey(); if (!key) return;
  sheetPage('xcol', async put => {
    const c = await nhGet(`/collection/${cid}`, key), today = xToday();
    const parts = (c.parts || []).filter(x => x.poster_path || x.release_date).sort((a, b) => (a.release_date || '9999').localeCompare(b.release_date || '9999'));
    const tts = await Promise.all(parts.map(x => tmImdb('movie', x.id).catch(() => '')));
    const out = parts.map(x => !!x.release_date && x.release_date <= today), seen = tts.map(t => !!t && watchedHas(t));
    const n = out.filter(Boolean).length, w = seen.filter((v, i) => v && out[i]).length;
    const ni = parts.findIndex((x, i) => out[i] && !seen[i]), nx = ni >= 0 ? parts[ni] : null;
    const name = String(c.name || '').replace(/\s*[-–]?\s*Collection$/i, '').replace(/\s+Saga$/i, ' Saga') || c.name;
    const grid = h('div', {class:'rgrid xgrid'});
    parts.forEach((x, i) => {
      const b = xCard(x, out[i] ? xYear(x) : x.release_date ? 'Coming ' + new Date(x.release_date + 'T12:00:00Z').toLocaleDateString(i18nLoc(), {month:'short', year:'numeric', timeZone:'UTC'}) : 'Coming soon', {tt:tts[i], num:i + 1, mt:'movie'});
      if (tts[i] && tts[i] === fromId) { b.classList.add('xhere'); b.querySelector('.poster').append(h('span', {class:'xbar'})); }   // the one you came from
      grid.append(b);
    });
    const it = x => ({mt:'movie', id:x.id, name:x.title || x.name || '', poster:x.poster_path, backdrop:x.backdrop_path, date:x.release_date || ''});
    const go = nx ? h('button', {class:'hb p xgo', type:'button', onclick:() => nhOpen(it(nx))}, (w ? '▶  Up next: ' : '▶  Start with ') + (nx.title || nx.name)) : null;
    const bg = c.backdrop_path ? nhImg(c.backdrop_path, 'w1280') : parts[0] && parts[0].backdrop_path ? nhImg(parts[0].backdrop_path, 'w1280') : '';
    put(h('div', {class:'xhero xcolh'}, bg ? h('div', {class:'xbg', style:`background-image:url("${bg}")`}) : null,
          h('div', {class:'xhead'},
            h('div', {class:'xtx'}, h('p', {class:'xkick'}, 'In release order'), h('h1', {class:'xname'}, name),
              h('p', {class:'xsub'}, ...xDots([parts.length + (parts.length === 1 ? ' movie' : ' movies'), n ? w + ' of ' + n + ' watched' : ''])),
              n ? h('div', {class:'xprog'}, h('i', {style:`width:${Math.round(w / n * 100)}%`})) : null,
              c.overview ? h('p', {class:'xbio', onclick:e => e.currentTarget.classList.toggle('open')}, c.overview) : null,
              go ? h('div', {class:'xacts'}, go) : null))),
        grid);
  });
}

/* ---- taste picker: a new profile picks a few titles it likes, so its recommendations work from day one.
   Picks become likes in every space of the profile (they can be unliked from the title's page like any other) ---- */
function likeAddIn(e, sps){
  if (!profile || !sps.length) return;
  const old = likeGet().find(x => x.itemId === e.itemId), rt = pget('likeRemoved', {})[e.itemId] || 0;
  pset('likes', [{itemId:e.itemId, type:e.type, name:e.name, poster:e.poster, addonId:e.addonId, spaces:[...new Set([...(old ? likeSpaces(old) : []), ...sps])], t:Math.max(Date.now(), rt + 1)}, ...likeGet().filter(x => x.itemId !== e.itemId)].slice(0, 1000));
}
const tasteKey = () => 'streamlet.tastenew';
/* a profile just made on this device: asked once, the first time it opens (nothing watched or liked yet) */
function tasteMark(id){ const a = lsGet(tasteKey(), []); if (!a.includes(id)) lsSet(tasteKey(), [...a, id].slice(-20)); }
function tasteDue(p){
  const a = lsGet(tasteKey(), []); if (!p || !a.includes(p.id)) return false;
  lsSet(tasteKey(), a.filter(x => x !== p.id));
  return !!tmKey() && !histGet().length && !wdGet().length && !likeGet().length && !wlGet().length;
}
async function tasteList(key){
  const kid = isKid(), get = p => nhGet(p, key).then(r => r.results || []).catch(() => []);
  const tag = (l, mt) => l.map(x => ({...x, media_type:x.media_type || mt}));
  let lists;
  if (kid) lists = [tag(await get('/discover/movie?with_genres=10751&certification_country=US&certification.lte=PG&sort_by=vote_count.desc&include_adult=false'), 'movie'),
    tag(await get('/discover/tv?with_genres=10762&sort_by=popularity.desc'), 'tv'), tag(await get('/discover/tv?with_genres=16|10751&sort_by=vote_count.desc'), 'tv')];
  else lists = await Promise.all([get('/trending/all/week'), get('/movie/popular').then(l => tag(l, 'movie')), get('/tv/popular').then(l => tag(l, 'tv')), get('/movie/top_rated').then(l => tag(l, 'movie')), get('/tv/top_rated').then(l => tag(l, 'tv'))]);
  const seen = new Set(), out = [];
  for (let i = 0; out.length < 60 && lists.some(l => l[i]); i++) for (const l of lists) {        // woven: a bit of each list
    const x = l[i]; if (!x || !x.poster_path || (x.media_type !== 'movie' && x.media_type !== 'tv') || seen.has(x.media_type + x.id)) continue;
    if (kid && !tmKidOk(x, x.media_type)) continue;
    if ((x.genre_ids || []).some(g => g === 10767 || g === 10763 || g === 10764)) continue;        // talk, news and reality shows
    seen.add(x.media_type + x.id); out.push(x);
  }
  return out;
}
function openTaste(auto){
  const key = tmKey(); if (!key || !profile) { toast('Add a TMDB key in Settings first'); return; }
  const picked = new Map();
  sheetPage('xtaste', async put => {
    const list = await tasteList(key);
    const done = h('button', {class:'hb p xgo', type:'button'}, auto ? 'Skip' : 'Done');
    const count = () => { done.textContent = picked.size ? 'Done · ' + picked.size : auto ? 'Skip' : 'Done'; };
    const grid = h('div', {class:'rgrid xgrid'});
    for (const x of list) {
      const mt = x.media_type, po = posterEl({name:x.title || x.name, poster:nhImg(x.poster_path), background:nhImg(x.backdrop_path, 'w780'), id:`tmdb:${mt}:${x.id}`, type:mt === 'movie' ? 'movie' : 'series'});
      const chk = h('span', {class:'xchk', 'aria-hidden':'true'}); chk.innerHTML = '<i><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>'; po.append(chk);
      const b = h('button', {class:'card xpick', type:'button', 'aria-pressed':'false', onclick:() => {
        const on = !picked.has(mt + x.id); if (on) picked.set(mt + x.id, x); else picked.delete(mt + x.id);
        b.classList.toggle('picked', on); b.setAttribute('aria-pressed', String(on)); count();
      }}, po, h('div', {class:'t'}, x.title || x.name), h('div', {class:'s'}, [mt === 'movie' ? 'Movie' : 'Series', xYear(x)].filter(Boolean).join(' · ')));
      grid.append(b);
    }
    done.onclick = async () => {
      if (!picked.size) { popLayer('detail'); return; }
      done.disabled = true; done.textContent = 'Saving…';
      const sps = spacesFor().map(s => s.id), items = [...picked.values()];
      const found = await Promise.all(items.map(async x => { const tt = await tmImdb(x.media_type, x.id).catch(() => ''); return tt ? [x, tt] : null; }));
      for (const f of found.filter(Boolean)) {
        const [x, tt] = f, type = x.media_type === 'movie' ? 'movie' : 'series';
        const a = spaceAddons().find(y => supports(y, 'meta', type, tt)) || addons.find(y => supports(y, 'meta', type, tt));
        likeAddIn({itemId:tt, type, name:x.title || x.name, poster:nhImg(x.poster_path), addonId:a ? a.uid : ''}, sps);
      }
      scheduleSync();
      try { tmMineMem.clear(); warmC.clear(); } catch {}
      popLayer('detail');
      toast('Got it. Home now starts from what you picked');
      if (cur) setTimeout(() => openSpace(cur.id), 350);
    };
    put(h('div', {class:'xhero xtasteh'},
          h('div', {class:'xhead'}, h('div', {class:'xtx'}, h('p', {class:'xkick'}, auto ? 'Welcome, ' + profile.name : 'Your recommendations'), h('h1', {class:'xname'}, 'What do you like?'),
            h('p', {class:'xsub'}, 'Pick a few movies and shows you enjoy. Home recommends from them right away.'), h('div', {class:'xacts'}, done)))),
        list.length ? grid : h('div', {class:'empty xempty'}, "Couldn't load titles right now."));
  });
}
