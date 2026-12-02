/* ---------- diagnostics: remembers app errors so a problem on the TV can be read later (Settings > Diagnostics) ---------- */
(() => {
  const add = (kind, msg) => {
    try {
      const a = JSON.parse(localStorage.getItem('streamlet.syslog') || '[]');
      if (a[0] && a[0].m === msg) { a[0].n = (a[0].n || 1) + 1; a[0].t = Date.now(); }
      else a.unshift({t:Date.now(), k:kind, m:String(msg).slice(0, 300)});
      localStorage.setItem('streamlet.syslog', JSON.stringify(a.slice(0, 60)));
    } catch {}
  };
  addEventListener('error', e => { if (e.message) add('JS', `${e.message} @ ${String(e.filename || '').split('/').pop()}:${e.lineno}`); });
  addEventListener('unhandledrejection', e => add('PROMISE', (e.reason && (e.reason.stack || e.reason.message)) || e.reason));
  window.sysLog = add;
  /* the app freezing (a remote press not answered for a second or more): written down with where you were, so it can be traced */
  const where = () => { try { return window.slowWhere ? window.slowWhere() : ''; } catch { return ''; } };
  try {
    const types = PerformanceObserver.supportedEntryTypes || [];
    if (types.includes('long-animation-frame')) {                           // newer WebView: also says what was running (whose script, which kind of call)
      new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.duration >= 1000) {
        const sc = [...(e.scripts || [])].sort((a, b) => b.duration - a.duration)[0], w = where();
        let who = '';
        if (sc) { let src = 'app'; try { const u = new URL(sc.sourceURL); if (u.origin !== location.origin) src = u.host; } catch {} who = ` · ${src} ${sc.invoker || sc.invokerType || ''} ${Math.round(sc.duration)} ms` + (sc.sourceFunctionName ? ' ' + sc.sourceFunctionName : '') + (sc.sourceCharPosition >= 0 ? ' @' + sc.sourceCharPosition : ''); }
        const lay = e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0;
        add('SLOW', `the app froze ${(e.duration / 1000).toFixed(1)} s` + (w ? ' on ' + w : '') + who + (lay > 250 ? ` · drawing ${lay} ms` : ''));
      } }).observe({type:'long-animation-frame', buffered:true});
    } else new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.duration >= 1000) { const w = where(); add('SLOW', `the app froze ${(e.duration / 1000).toFixed(1)} s` + (w ? ' on ' + w : '')); } })
      .observe({type:'longtask', buffered:true});
  } catch {}
})();
