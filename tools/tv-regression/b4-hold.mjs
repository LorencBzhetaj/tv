// Evaluate the expression manually on the verified Dev inspector during an approved 70s play.
// Observe only. Never record URLs, titles, device identifiers, profile data or native error strings.
(async () => {
  if (window.tizen.application.getCurrentApplication().appInfo.id !== 'LoriDv0001.LORITVDev') throw Error('Wrong app');
  const a = window.webapis.avplay;
  if (a.getState() !== 'PLAYING') throw Error('Start during active playback');
  const start = performance.now(), samples = [];
  let previous = start, last = a.getCurrentTime();
  for (let i = 0; i < 70; i++) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    const now = performance.now(), state = a.getState();
    if (!['PLAYING', 'PAUSED', 'READY'].includes(state)) return { ended: state, samples };
    const time = a.getCurrentTime();
    samples.push({ elapsedMs: Math.round(now - start), wallMs: Math.round(now - previous), mediaMs: time - last,
      state, hidden: document.hidden, onlineHint: navigator.onLine });
    previous = now;
    last = time;
    if (now - start >= 70000) break;
  }
  return { samples };
})()
