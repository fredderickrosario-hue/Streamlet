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
  try {
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.duration >= 1000) { let w = ''; try { w = window.slowWhere ? window.slowWhere() : ''; } catch {} add('SLOW', `the app froze ${(e.duration / 1000).toFixed(1)} s` + (w ? ' on ' + w : '')); } })
      .observe({type:'longtask', buffered:true});
  } catch {}
})();
