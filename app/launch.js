// Непойманные ошибки окна — в анонимную статистику ошибок (выключается в «О программе»)
(function(){var n=0,say=function(m,s){if(n++<10&&window.ff&&window.ff.reportError)window.ff.reportError(m,s);};
window.addEventListener('error',function(e){if(e.message&&!/ResizeObserver loop/.test(e.message))say(e.message,e.error&&e.error.stack);});
window.addEventListener('unhandledrejection',function(e){var r=e.reason;if(r)say(r.message||String(r),r.stack);});})();
(() => {
  const panel = document.getElementById('launch');
  if (!window.ff?.launchMotion || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    panel.remove();
    return;
  }
  const done = () => panel.remove();
  panel.addEventListener('animationend', e => {
    if (e.target === panel) done();
  });
  setTimeout(done, 2200);
})();
