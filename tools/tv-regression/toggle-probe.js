// M1 targeted probe, no playback. window.__mode:
//  'overlay' (default): show/hide #player (holds the <object type="application/avplayer">);
//  'object': #player stays shown, only the <object> toggles display;
//  'overlay-no-object': show/hide #player while the <object> is display:none throughout.
(async () => {
  const p = document.getElementById('player'), o = p.querySelector('object'), n = window.__toggles || 600, mode = window.__mode || 'overlay', t0 = performance.now();
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  if (mode === 'object') { p.hidden = false; for (let i = 0; i < n; i++) { o.style.display = 'none'; await frame(); o.style.display = ''; await frame(); } p.hidden = true; }
  else if (mode === 'overlay-no-object') { o.style.display = 'none'; for (let i = 0; i < n; i++) { p.hidden = false; await frame(); p.hidden = true; await frame(); } o.style.display = ''; }
  else for (let i = 0; i < n; i++) { p.hidden = false; await frame(); p.hidden = true; await frame(); }
  return mode + ' ' + Math.round(performance.now() - t0);
})()
