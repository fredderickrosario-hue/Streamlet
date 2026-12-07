/*@phone*/
/* ---------- desk: the web app on a computer (body.desk, 12-tv-search-remote.js) - mouse helpers for the TV's wide layout ---------- */
const DESK_CHEV = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d === 'l' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;

/* rows: arrows at both ends while the mouse is over one (CSS shows them); a click slides it by most of a screen.
   Trackpads and Shift + wheel scroll rows by themselves */
function sarrSync(s){
  const w = s._sarr; if (!w) return;
  const max = s.scrollWidth - s.clientWidth - 4;
  w[0].classList.toggle('no', s.scrollLeft <= 4); w[1].classList.toggle('no', s.scrollLeft >= max);
}
function sarrFor(s){
  if (s._sarr && s._sarr[0].isConnected) return s._sarr;
  const host = s.parentElement; if (!host) return null;
  const mk = d => { const b = h('button', {class:'sarr ' + d, type:'button', tabindex:'-1', 'aria-label':d === 'l' ? 'Previous' : 'Next',
    onclick:() => { s.scrollBy({left:(d === 'l' ? -1 : 1) * Math.max(200, s.clientWidth * .82), behavior:'smooth'}); }}); b.innerHTML = DESK_CHEV(d); return b; };
  const a = mk('l'), b = mk('r'); host.classList.add('sarrhost'); host.append(a, b); s._sarr = [a, b];
  if (!s._sarrL) { s._sarrL = 1; s.addEventListener('scroll', () => sarrSync(s), {passive:true}); }
  return s._sarr;
}
function sarrPlace(s){
  const w = sarrFor(s); if (!w) return;
  for (const x of w) { x.style.top = s.offsetTop + 'px'; x.style.height = s.offsetHeight + 'px'; }
  sarrSync(s);
}
/* the hero: arrows at its edges, and its trailer (with sound) once the mouse rests on it */
function heroDesk(box){
  if (box._desk) return; box._desk = 1;
  const mk = d => { const b = h('button', {class:'hnav ' + d, type:'button', tabindex:'-1', 'aria-label':d === 'l' ? 'Previous' : 'Next',
    onclick:() => { if (heroSlides.length < 2) return; heroPause(15000); heroGo(heroIdx + (d === 'l' ? -1 : 1)); }}); b.innerHTML = DESK_CHEV(d); return b; };
  box.append(mk('l'), mk('r'));
  box.addEventListener('mouseenter', () => { if (deskOn && !remoteMode && tvHeroCtx && !(prevFor && prevFor.ctx === tvHeroCtx)) heroPrevArm(tvHeroCtx); });
  box.addEventListener('mouseleave', () => { if (deskOn && !remoteMode) heroPrevStop(); });
}
document.addEventListener('mouseover', e => {
  if (!deskOn || remoteMode || !e.target.closest) return;
  const hero = e.target.closest('#rows .tvhero');
  if (hero) { if (!hero._desk) { heroDesk(hero); if (tvHeroCtx) heroPrevArm(tvHeroCtx); } return; }   // first time over it (its mouseenter came before it was set up)
  const host = e.target.closest('.row, .sarrhost'), s = host && host.querySelector(':scope > .strip');
  if (s && s.scrollWidth > s.clientWidth + 8) sarrPlace(s);
}, {passive:true});
/* search: a real search field (the computer's keyboard) in place of the TV's on-screen one */
function deskSearchBox(){
  let q = $('#dq');
  if (!q) {
    q = h('input', {id:'dq', type:'search', autocomplete:'off', spellcheck:'false', enterkeyhint:'search', 'aria-label':'Search'});
    q.addEventListener('input', () => { sQuery = q.value; sPaint(); sRun(); sSuggest(); });
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(sT); sRun(); recentAdd(sQuery); } });
    $('#search .sbox').prepend(q);
  }
  q.placeholder = 'Search ' + (cur ? cur.name : '') + '…'; q.value = sQuery;
  return q;
}
/* title pages: the TV's two halves (title and buttons; then episodes, details, more like this). The wheel or a trackpad moves
   between them, and so does the arrow at the bottom; scrolling up at the top of the lower half goes back up */
function deskHalf(lock, p2){
  if (!lock || lock.classList.contains('p2') === p2) return;
  lock.classList.toggle('p2', p2); const tp = lock.querySelector('.dtop'); if (tp) tp.classList.toggle('scrolled', p2);
  lock._halfAt = Date.now();
}
document.addEventListener('wheel', e => {
  if (!deskOn || !e.target.closest) return;
  const lock = e.target.closest('#detail, #episode'); if (!lock || !lock.querySelector('.dp2') || Date.now() - (lock._halfAt || 0) < 700) return;
  const dy = e.deltaY; if (Math.abs(dy) < 3 || Math.abs(dy) < Math.abs(e.deltaX)) return;
  if (!lock.classList.contains('p2')) { if (dy > 0) deskHalf(lock, true); return; }
  if (dy > 0) return;
  for (let el = e.target; el && el !== lock; el = el.parentElement) if (el.scrollTop > 0) return;   // something in it can still scroll up
  deskHalf(lock, false);
}, {passive:true});
document.addEventListener('click', e => { const hn = deskOn && e.target.closest && e.target.closest('.dhint'); if (hn) deskHalf(hn.closest('#detail, #episode'), true); });
/* the bar is over title pages too: going somewhere from it closes what's open first (the same as pressing Back until it's gone) */
$('#nav').addEventListener('click', e => {
  if (!deskOn || !layersOpen.length || layersOpen.includes('player')) return;
  const b = e.target.closest && e.target.closest('button'); if (!b) return;
  e.stopImmediatePropagation(); e.preventDefault();
  addEventListener('popstate', () => setTimeout(() => b.click(), 60), {once:true});
  history.go(-layersOpen.length);
}, true);
/* the logo in the bar goes Home */
$('.navbrand') && $('.navbrand').addEventListener('click', () => { if (deskOn) $('#tabHome').click(); });
/*@end*/
