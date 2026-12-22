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
