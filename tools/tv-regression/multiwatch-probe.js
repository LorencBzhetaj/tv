(async () => {
  // Multi-Watch feasibility (roadmap "second <video> device test first"): AVPlay plays the test clip, then a
  // muted HTML5 <video> tile plays the tracks clip at the same time. Inspector-only; nothing in the app changes.
  const sleep = ms => new Promise(r => setTimeout(r, ms)), a = webapis.avplay, out = {};
  const key = async (k, c) => { for (const t of ['keydown', 'keyup']) { const e = new KeyboardEvent(t, { key: k, bubbles: true, cancelable: true }); Object.defineProperty(e, 'keyCode', { get: () => c }); (document.activeElement || document.body).dispatchEvent(e); } await sleep(300); };
  document.getElementById('frame-nav-movies').click(); await sleep(900);
  [...document.querySelectorAll('[id^="grid-movies-"]')].find(n => /LORI Test Clip/.test(n.textContent)).click(); await sleep(1200);
  document.getElementById('details-primary').click();
  for (let i = 0; i < 80 && !(a.getState() === 'PLAYING' && a.getCurrentTime() > 500); i++) await sleep(100);
  out.avplayBefore = [a.getState(), a.getCurrentTime()];
  const v = document.createElement('video'); v.muted = true; v.src = 'media/lori-tracks-test.mp4';
  Object.assign(v.style, { position: 'fixed', right: '64px', bottom: '48px', width: '480px', height: '270px', zIndex: 99999, background: '#000' });
  document.body.append(v); const errs = []; v.onerror = () => errs.push(v.error && v.error.code);
  const t0 = performance.now(); try { await v.play(); out.play = 'ok'; } catch (e) { out.play = e && e.name; }
  await sleep(5000);
  out.html5 = { t: Math.round(v.currentTime * 1000), paused: v.paused, readyState: v.readyState, w: v.videoWidth, h: v.videoHeight, errs, firstMs: Math.round(performance.now() - t0) };
  out.avplayDuring = [a.getState(), a.getCurrentTime()];
  v.pause(); v.removeAttribute('src'); v.load(); v.remove(); await sleep(1500);
  out.avplayAfter = [a.getState(), a.getCurrentTime()];
  await key('XF86Back', 10009); await sleep(1500); out.native = a.getState();
  return out;
})()
