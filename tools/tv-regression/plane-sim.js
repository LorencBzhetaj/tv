// M1 fix simulation (runtime only): move the AVPlay <object> once into a persistent, always-rendered
// full-screen layer behind the app (z-index -1), so it is never removed from layout by the overlay's [hidden].
(() => {
  const o = document.querySelector('#player object'), frame = document.querySelector('.app-frame');
  if (!o || !frame) return 'missing';
  const plane = document.createElement('div'); plane.className = 'player-plane-sim';
  plane.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none';
  frame.parentElement.insertBefore(plane, frame); plane.append(o);
  return 'moved; object rendered: ' + (o.getBoundingClientRect().width > 0);
})()
