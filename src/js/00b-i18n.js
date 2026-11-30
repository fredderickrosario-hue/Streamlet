/* ---------- the app in your language (English, French, Spanish) ----------
   The app is written in English. With another language on, every piece of English text that appears on screen (and the
   placeholder / title / aria-label of fields and buttons) is swapped for its translation from i18n/<lang>.json:
   exact sentences, "prefix + something" lines ("Removed Torrentio"), and a few patterns with numbers ("8 episodes").
   Titles and descriptions of movies and shows come in the profile's language from TMDB instead (see metaLang). */
const I18N_NAMES = {en:'English', fr:'Français', es:'Español'};
const I18N_LOC = {en:'en-CA', fr:'fr-CA', es:'es-MX'};
const I18N = {lang:'en', d:null, x:new Map(), p:[], memo:new Map(), obs:null};
const I18N_ATTRS = ['placeholder', 'title', 'aria-label'];
const i18nLoc = () => I18N_LOC[I18N.lang] || undefined;               // dates and numbers in the app's language
function i18nStored(lang){ try { const s = localStorage.getItem('streamlet.i18n.' + lang); return s ? JSON.parse(s) : null; } catch { return null; } }
async function i18nFetch(lang){                                           // always asked fresh; the saved copy makes the next start instant
  try {
    const base = typeof FLAVOR !== 'undefined' && FLAVOR !== 'auto' ? '../' : '';
    const r = await fetch(base + 'i18n/' + lang + '.json', {cache:'no-cache'}); if (!r.ok) return null;
    const txt = await r.text(); try { localStorage.setItem('streamlet.i18n.' + lang, txt); } catch {}
    return JSON.parse(txt);
  } catch { return null; }
}
function i18nUse(d){
  I18N.d = d; I18N.memo.clear(); I18N.x = new Map(); I18N.p = [];
  if (!d) return;
  for (const [pre, tr] of d.x || []) { const k = pre.split(' ')[0]; if (!I18N.x.has(k)) I18N.x.set(k, []); I18N.x.get(k).push([pre, tr]); }   // by first word: a quick look-up
  for (const [re, rep] of d.p || []) { try { I18N.p.push([new RegExp(re), rep]); } catch {} }
}
/* one piece of text -> its translation (or null): spaces around it are kept */
function i18nCore(t, depth){
  const D = I18N.d;
  let r = D.t[t];
  if (r !== undefined) return r;
  const tt = t + ' ', list = I18N.x.get(t.split(' ')[0]);
  if (list) for (const [pre, tr] of list) if (tt.startsWith(pre)) { const rest = tt.slice(pre.length).trim(); return (tr + (rest ? ((depth < 2 && i18nCore(rest, depth + 1)) || rest) : '')).trim(); }
  if (t.length < 240) for (const [re, rep] of I18N.p) { const m = re.exec(t); if (m) return rep.replace(/\$(\d)/g, (_, i) => { const g = m[+i] || ''; return (depth < 2 && i18nCore(g, depth + 1)) || g; }); }
  for (const sep of [' · ', ', ']) if (t.includes(sep)) {                // lists: "Drama, Thriller", "Mock Cinema · Movies"
    let any = false; const out = t.split(sep).map(x => { const y = D.t[x.trim()]; if (y !== undefined) { any = true; return y; } return x; });
    if (any) return out.join(sep);
  }
  return undefined;
}
function i18nT(s){
  if (!I18N.d || !s) return null;
  const t = s.trim(); if (!t || t.length > 600 || !/[A-Za-z]/.test(t)) return null;
  let r = I18N.memo.get(t);
  if (r === undefined) {
    r = i18nCore(t, 0);
    if (r === undefined || r === t) r = null;
    if (I18N.memo.size > 8000) I18N.memo.clear();
    I18N.memo.set(t, r);
  }
  if (r == null) return null;
  return s.slice(0, s.length - s.trimStart().length) + r + s.slice(s.trimEnd().length);
}
const i18nSkip = el => !el || /^(SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/.test(el.tagName) || (el.closest && el.closest('[data-ni],.ni'));
function i18nText(n){
  const v = n.nodeValue;
  if (n.__tr !== undefined && v === n.__tr) return;                    // our own translation
  const en = v, r = I18N.lang === 'en' ? null : i18nT(en);
  if (r != null) { n.__en = en; n.__tr = r; n.nodeValue = r; } else { n.__en = undefined; n.__tr = undefined; }
}
function i18nAttrs(el){
  for (const a of I18N_ATTRS) {
    const v = el.getAttribute(a); if (v == null) continue;
    const m = el.__ia || (el.__ia = {});
    if (m[a] && v === m[a][1]) continue;
    const r = I18N.lang === 'en' ? null : i18nT(v);
    if (r != null) { m[a] = [v, r]; el.setAttribute(a, r); } else delete m[a];
  }
}
function i18nWalk(root){
  if (!root) return;
  if (root.nodeType === 3) { if (!i18nSkip(root.parentElement)) i18nText(root); return; }
  if (root.nodeType !== 1 || i18nSkip(root)) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {acceptNode:n => i18nSkip(n.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
  for (let n = w.nextNode(); n; n = w.nextNode()) i18nText(n);
  if (root.hasAttribute && I18N_ATTRS.some(a => root.hasAttribute(a))) i18nAttrs(root);
  for (const el of root.querySelectorAll('[placeholder],[title],[aria-label]')) i18nAttrs(el);
}
function i18nRestore(){                                                  // back to English: put the original text back
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.__en !== undefined) { const en = n.__en; n.__en = n.__tr = undefined; n.nodeValue = en; }
  for (const el of document.querySelectorAll('[placeholder],[title],[aria-label]')) if (el.__ia) { for (const [a, [en]] of Object.entries(el.__ia)) el.setAttribute(a, en); el.__ia = null; }
}
function i18nWatch(on){
  if (!on) { if (I18N.obs) I18N.obs.disconnect(); I18N.obs = null; return; }
  if (I18N.obs) return;
  I18N.obs = new MutationObserver(recs => {
    for (const r of recs) {
      if (r.type === 'childList') { for (const n of r.addedNodes) i18nWalk(n); }
      else if (r.type === 'characterData') { if (!i18nSkip(r.target.parentElement)) i18nText(r.target); }
      else if (r.type === 'attributes' && !i18nSkip(r.target)) i18nAttrs(r.target);
    }
  });
  I18N.obs.observe(document.body, {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:I18N_ATTRS});
}
/* switch the whole app to a language (from the profile / device setting) */
function i18nSet(lang){
  lang = I18N_NAMES[lang] ? lang : 'en';
  document.documentElement.lang = lang;
  if (lang === I18N.lang && (lang === 'en' || I18N.d)) return;
  const was = I18N.lang; I18N.lang = lang;
  if (lang === 'en') { i18nWatch(false); i18nUse(null); if (was !== 'en') i18nRestore(); return; }
  const d = i18nStored(lang);
  const apply = dd => { if (I18N.lang !== lang || !dd) return; i18nUse(dd); i18nWatch(false); if (was !== 'en') i18nRestore(); i18nWalk(document.body); i18nWatch(true); };
  if (d) apply(d);
  i18nFetch(lang).then(fresh => { if (fresh && (!d || JSON.stringify(fresh) !== JSON.stringify(d))) apply(fresh); });
}
/* the language to start in, before a profile is chosen: the last profile's, else this device's */
function i18nBoot(){
  try {
    const dev = JSON.parse(localStorage.getItem('streamlet.ui') || '{}') || {};
    const last = JSON.parse(localStorage.getItem('streamlet.profile.last') || 'null');
    const ps = last ? JSON.parse(localStorage.getItem('streamlet.p.' + last + '.settings') || 'null') : null;
    return (ps && ps.ui && ps.ui.lang) || dev.appLang || 'en';
  } catch { return 'en'; }
}
i18nSet(i18nBoot());
