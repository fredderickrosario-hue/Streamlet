/* ---------- warm a space before it is shown: its rows are fetched first, so Home is full the moment it appears ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function warmSpace(sp, cap = 8000, onProg){
  if (!sp || !addons.length) return;
  const oc = cur, jobs = [], bg = [];                                        // jobs: what the loading screen waits for; bg: carries on behind Home
  cur = sp;
  try {
    let n = 0;
    for (const a of spaceAddons()) for (const cat of (a.manifest.catalogs || [])) {
      if (n >= 18 || catInfo(cat).req.length || cat.streamletTab === 'tabs') continue; n++;
      const url = `${a.base}/catalog/${cat.type}/${enc(cat.id)}.json`;
      (n <= 6 ? jobs : bg).push(getJSON(url).then(j => { warmC.set(url, {j, t:Date.now()}); (j.metas || []).filter(m => m.background).slice(0, 2).forEach(m => { const i = new Image(); i.src = m.background; }); }).catch(() => {}));
    }
    const tmMade = spaceAddons().some(a => a.url === 'tmdb://all/manifest.json');
    if (profile && !tmMade) { try { for (const s of personalSeeds().seeds.slice(0, 6)) bg.push(personalRecs(s).catch(() => {})); } catch {} }   // the "Because you watched / liked" rows
    if (profile) bg.push(heroFind(sp).catch(() => {}));                           // the hero's own slides: new episodes and returning seasons (they join the slideshow when found)
  } finally { cur = oc; }
  if (onProg && jobs.length) { let k = 0; jobs.forEach(j => j.finally(() => { try { onProg(++k / jobs.length); } catch {} })); }
  /* the loading screen waits for the first rows only (what you see first), 5 s at most: the rest fill in behind Home.
     It waited for every row, the slideshow's new episodes (every show you follow) and the personal rows: 7 s or more */
  await Promise.race([Promise.allSettled(jobs), sleep(Math.min(cap, 5000))]);
}
let loadProg = null;                                                       // the profile animation's own progress bar, while it holds in the middle
/* a small loading screen, only if it takes more than a blink */
function warmCover(label, emoji, theme){
  const t = THEMES[theme] || THEMES.ember;
  const el = h('div', {class:'spload', style:`--c1:${t.acc};--c2:${t.acc2 || t.acc}`},
    h('div', {class:'splglow'}),
    h('div', {class:'splbox'},
      emoji ? h('div', {class:'splem'}, typeof emoji === 'string' ? emoji : spIcon(emoji)) : null,
      h('div', {class:'splnm'}, label || ''),
      h('div', {class:'splsub'}, 'Getting your rows ready'),
      h('div', {class:'splbar'}, h('i'))));
  const tm = setTimeout(() => document.body.append(el), 160);
  const done = () => { clearTimeout(tm); if (el.isConnected) { el.classList.add('out'); setTimeout(() => el.remove(), 260); } };
  const bar = el.querySelector('.splbar');
  done.set = f => { bar.classList.add('det'); bar.firstChild.style.width = Math.round(Math.max(.03, Math.min(1, f)) * 100) + '%'; };   // real progress once it's known
  return done;
}
let opening = false;
async function openSpace(id){
  const sp = spaces.find(s => s.id === id); if (!sp || opening) return;
  opening = true; const done = warmCover(sp.name, sp.icon ? sp : sp.emoji, sp.theme);
  try { await warmSpace(sp, 6000, f => done.set(f * .5)); } catch {}      // first half: the rows' lists
  enterSpace(id);
  try { await homePrep(f => done.set(.5 + f * .5), 6000); } catch {}       // second half: their pictures
  done(); opening = false;
}
