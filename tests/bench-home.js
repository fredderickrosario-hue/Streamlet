// Home rows benchmark (TV or phone), with the processor slowed down to stand in for a weak TV.
//   W=tv CPU=6 node tests/bench-home.js        (needs tests images in /tmp/bench: see the note at the bottom)
// A space like a real "everything" one: a Cinemeta-like addon (4 catalogs x 100 titles) and the built-in TMDB, Netflix and
// Disney+ addons, every TMDB answer 150 ms late, every picture 60 ms late (real JPEGs, so decoding costs what it costs).
// Measures from the moment Home starts drawing: first row with cards, every row in, the requests made, the page size,
// freezes (long tasks) and memory; then six steps down the rows with how long each step kept the app busy.
// Numbers are from a desktop browser slowed down CPU times: compare runs with each other, not with a real TV.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), W = process.env.W || 'tv', CPU = +(process.env.CPU || 6), PORT = +(process.env.PORT || 8311);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webmanifest': 'application/json' };
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
});
const IMG = d => fs.readFileSync(path.join('/tmp/bench', d));
const pics = { w780: IMG('w780.jpg'), w1280: IMG('w1280.jpg'), orig: IMG('orig.jpg'), w342: IMG('w342.jpg'), w500: IMG('w500.jpg'), logo: IMG('logo.png') };
const later = (ms, fn) => new Promise(r => setTimeout(() => { fn(); r(); }, ms));
(async () => {
  await new Promise(r => server.listen(PORT, r));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: W === 'tv' ? { width: 960, height: 540 } : { width: 390, height: 844 }, deviceScaleFactor: W === 'tv' ? 2 : 3 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const net = { api: 0, ext: 0, images: 0, find: 0, lists: 0, pics: 0, picBytes: 0, cat: 0 }; let counting = false;
  await p.route('https://www.gstatic.com/**', r => r.abort());
  await p.route('https://v3-cinemeta.strem.io/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"meta":{"videos":[]}}' }));
  await p.route('https://www.youtube-nocookie.com/**', r => r.abort());
  const pic = (r, k) => { if (counting) { net.pics++; net.picBytes += pics[k].length; } return later(60, () => r.fulfill({ status: 200, contentType: k === 'logo' ? 'image/png' : 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: pics[k] })); };
  await p.route('https://image.tmdb.org/**', r => { const u = r.request().url(); return pic(r, /\.png/.test(u) ? 'logo' : /\/original\//.test(u) ? 'orig' : /\/w1280\//.test(u) ? 'w1280' : /\/w780\//.test(u) ? 'w780' : /\/w500\//.test(u) ? 'w500' : 'w342'); });
  await p.route('https://img.test/**', r => pic(r, /\/b\//.test(r.request().url()) ? 'w1280' : 'w342'));
  let seq = 0; const hash = s => { let n = 0; for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 9000; return n; };
  await p.route('https://api.themoviedb.org/**', r => {
    const u = r.request().url(), J = o => later(150, () => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) }));
    if (counting) net.api++;
    if (/external_ids/.test(u)) { if (counting) net.ext++; const id = (u.match(/\/(\d+)\/external_ids/) || [])[1]; return J({ imdb_id: 'tt9' + id }); }
    if (/\/images/.test(u)) { if (counting) net.images++; const id = (u.match(/\/(\d+)\/images/) || [])[1]; return J({ backdrops: [{ file_path: '/t' + id + '.jpg', iso_639_1: 'en', vote_average: 5 }, { file_path: '/c' + id + '.jpg', iso_639_1: null, vote_average: 5 }], logos: [{ file_path: '/l' + id + '.png', iso_639_1: 'en', vote_average: 5 }], posters: [] }); }
    if (/\/find\//.test(u)) { if (counting) net.find++; return J({ movie_results: [{ id: 100000 + hash(u) }], tv_results: [] }); }
    if (/\/(movie|tv)\/\d+(\?|$)/.test(u)) return J({ id: 1, name: 'X', title: 'X', seasons: [], genres: [], credits: { cast: [] } });
    if (counting) { net.lists++; const k = u.replace(/^https:\/\/api\.themoviedb\.org\/3/, '').replace(/[?&](api_key|language|page|region)=[^&]*/g, '').slice(0, 70); (net.L = net.L || {})[k] = (net.L[k] || 0) + 1; }
    const base = hash(u.replace(/[?&]page=\d+/, '')) * 40, kind = /\/tv|tv\//.test(u) ? 'tv' : 'movie';   // a list: 20 titles, different per list
    return J({ page: 1, total_pages: 5, results: Array.from({ length: 20 }, (_, i) => ({ id: base + i + 1, media_type: kind, title: 'Movie ' + (base + i), name: 'Show ' + (base + i), poster_path: '/p' + (base + i) + '.jpg', backdrop_path: '/b' + (base + i) + '.jpg', release_date: '2024-03-01', first_air_date: '2023-01-01', vote_average: 7.1, vote_count: 900, genre_ids: [18], overview: 'A story.' })) });
  });
  const mv = (i, t) => ({ id: 'tt2' + String(i).padStart(5, '0') + (t === 'series' ? '5' : '0'), type: t, name: 'Title ' + i, releaseInfo: '2021', poster: `https://img.test/p/${i}.jpg`, background: `https://img.test/b/${i}.jpg`, genres: ['Drama'], imdbRating: '7.2', description: 'Something happens.' });
  const MAN = { id: 'mock.cinemeta', name: 'Cinemeta', version: '1.0.0', resources: ['catalog', 'meta', 'stream'], types: ['movie', 'series'], idPrefixes: ['tt'],
    catalogs: [{ type: 'movie', id: 'top', name: 'Popular' }, { type: 'series', id: 'top', name: 'Popular' }, { type: 'movie', id: 'imdbRating', name: 'Featured' }, { type: 'series', id: 'imdbRating', name: 'Featured' }] };
  await p.route('https://mock.test/**', r => {
    const u = decodeURIComponent(r.request().url()), J = o => later(120, () => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) }));
    if (counting) net.cat++;
    if (u.endsWith('manifest.json')) return J(MAN);
    const m = u.match(/\/catalog\/(movie|series)\/([^/.]+)/); const off = m ? (m[1] === 'series' ? 1000 : 0) + (m[2] === 'top' ? 0 : 500) : 0;
    return J({ metas: Array.from({ length: 100 }, (_, i) => mv(off + i, m ? m[1] : 'movie')) });
  });
  await p.goto(`http://localhost:${PORT}/${W}/index.html`); await p.waitForTimeout(1500);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  await ev(async () => {
    document.querySelector('#intro')?.remove();
    addons = [{ url: 'https://mock.test/manifest.json', base: 'https://mock.test', manifest: await (await fetch('https://mock.test/manifest.json')).json() }];
    lsSet('streamlet.tmdb', 'benchkey');
    for (const fl of ['all', 'netflix', 'disney']) addons.push({ url: `tmdb://${fl}/manifest.json`, base: `tmdb://${fl}`, manifest: tmManifest(fl) });
    ensureUids(); save();
    remoteMode = true; document.body.classList.add('remote');
  });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const results = {};
  for (const phase of ['cold', 'warm']) {                                  // cold: nothing cached for these titles; warm: the app opened again (cached)
    if (phase === 'warm') {
      await p.reload(); await p.waitForTimeout(2500);
      await ev(() => { document.querySelector('#intro')?.remove(); remoteMode = true; document.body.classList.add('remote'); });
    }
    for (const k of Object.keys(net)) net[k] = typeof net[k] === 'number' ? 0 : undefined;
    await ev(() => {
      window.__b = { lt: [], t0: performance.now(), first: 0 };
      new PerformanceObserver(l => { for (const e of l.getEntries()) window.__b.lt.push(e.duration); }).observe({ type: 'longtask' });
      const mo = new MutationObserver(() => {
        if (!window.__b.first && document.querySelector('#rows .row .card')) window.__b.first = performance.now() - window.__b.t0;
        for (const r of document.querySelectorAll('#rows .row')) if (!r._t && r.querySelector('.card')) r._t = Math.round(performance.now() - window.__b.t0);
      });
      mo.observe(document.querySelector('#rows'), { childList: true, subtree: true });
    });
    counting = true;
    const t0 = Date.now();
    await ev(() => { window.__b.t0 = performance.now(); lsSet('streamlet.welcomed', 1); selectProfile(profiles[0]); });
    let allIn = 0;
    for (let i = 0; i < 160; i++) { await p.waitForTimeout(250); const done = await ev(() => !!document.querySelector('#rows .row .card') && ![...document.querySelectorAll('#rows .row > .spin')].some(x => /Loading/.test(x.textContent))); if (done && !allIn) { allIn = Date.now() - t0; } if (allIn && Date.now() - t0 > allIn + 8000) break; if (Date.now() - t0 > 30000) break; }
    await p.waitForTimeout(1000);
    await ev(() => { document.querySelector('#welcome')?.remove(); layersOpen.length = 0; focusStack.length = 0; document.body.classList.remove('inlayer'); });
    const load = await ev(() => { const b = window.__b, lt = b.lt; return { firstRowMs: Math.round(b.first), rows: document.querySelectorAll('#rows .row').length, cards: document.querySelectorAll('#rows .card').length, nodes: document.getElementsByTagName('*').length, imgs: document.querySelectorAll('#rows img').length, longTasks: lt.length, longMsTotal: Math.round(lt.reduce((a, x) => a + x, 0)), longMax: Math.round(Math.max(0, ...lt)), heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, order: [...document.querySelectorAll('#rows .row')].filter(r => r._t).sort((x, y) => x._t - y._t).slice(0, 6).map(r => r._t + ' ' + (r.querySelector('h2') || {}).textContent) }; });
    const netLoad = { api: net.api, ext: net.ext, find: net.find, images: net.images, lists: net.lists, pics: net.pics, picMB: +(net.picBytes / 1048576).toFixed(1) };
    const steps = [];
    if (W === 'tv') {
      await ev(() => { const b = document.querySelector('#rows .tvhero .hb'); if (b) b.focus(); });
      for (let i = 0; i < 6; i++) { await ev(() => { window.__b.lt = []; }); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(1200); const lt = await ev(() => window.__b.lt); steps.push(Math.round(lt.reduce((a, x) => a + x, 0))); }
    } else {
      for (let i = 0; i < 6; i++) { await ev(() => { window.__b.lt = []; }); await ev(() => scrollBy(0, 600)); await p.waitForTimeout(1200); const lt = await ev(() => window.__b.lt); steps.push(Math.round(lt.reduce((a, x) => a + x, 0))); }
    }
    const picsAfterSteps = net.pics;
    /* rapid moves (TV): back up to the top, then 14 presses down 70 ms apart, like holding the button; frames and freezes meanwhile */
    let rapid = null;
    if (W === 'tv') {
      await ev(() => { const b = document.querySelector('#rows .tvhero .hb'); tvRows(null); if (b) b.focus(); });
      await p.waitForTimeout(1500);
      await ev(() => { window.__b.lt = []; window.__f = []; let last = performance.now(); const tick = t => { window.__f.push(t - last); last = t; if (window.__f.length < 400) window.__fr = requestAnimationFrame(tick); }; window.__fr = requestAnimationFrame(tick); });
      await cdp.send('Performance.enable').catch(() => {});
      const pm = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      const m0 = await pm();
      await ev(() => { window.__lat = []; if (!window.__latOn) { window.__latOn = 1; addEventListener('keydown', e => { const t = e.timeStamp; requestAnimationFrame(() => requestAnimationFrame(() => window.__lat.push(performance.now() - t))); }, true); } });
      const r0 = Date.now(), p0 = net.pics, a0 = net.api;
      for (let i = 0; i < 14; i++) { await p.keyboard.press('ArrowDown'); await p.waitForTimeout(70); }
      const pressMs = Date.now() - r0;
      await p.waitForTimeout(2500);
      rapid = await ev(() => { cancelAnimationFrame(window.__fr); const f = window.__f.slice(1), lt = window.__b.lt; return { frames: f.length, slowFrames: f.filter(x => x > 50).length, worstFrameMs: Math.round(Math.max(0, ...f)), jankMs: Math.round(f.filter(x => x > 50).reduce((a, x) => a + x - 16.7, 0)), longMsTotal: Math.round(lt.reduce((a, x) => a + x, 0)), row: (document.activeElement.closest('.row') || {}).querySelector ? document.activeElement.closest('.row').querySelector('h2').textContent.slice(0, 30) : '' }; });
      rapid.pressMs = pressMs; rapid.pics = net.pics - p0; rapid.api = net.api - a0;
      const m1 = await pm(), d = k => Math.round(((m1[k] || 0) - (m0[k] || 0)) * 1000);
      rapid.styleMs = d('RecalcStyleDuration'); rapid.layoutMs = d('LayoutDuration'); rapid.scriptMs = d('ScriptDuration'); rapid.taskMs = d('TaskDuration');
      const lat = await ev(() => window.__lat); rapid.pressToPaintMs = { avg: Math.round(lat.reduce((a, x) => a + x, 0) / (lat.length || 1)), max: Math.round(Math.max(0, ...lat)) };
    }
    results[phase] = { allRowsMs: allIn, ...load, net: netLoad, stepsBusyMs: steps, picsAfterSteps, rapid };
    counting = false;
  }
  console.log(JSON.stringify({ W, CPU, ...results, errors: errs.slice(0, 3) }));
  await b.close(); server.close();
})();
// Test pictures: python3 with Pillow makes them (see the commit that added this file): /tmp/bench/{w780,w1280,orig,w342,w500}.jpg and logo.png
