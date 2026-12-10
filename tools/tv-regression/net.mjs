// node net.mjs <port> <test>...  Package 2 online scenarios (real files on download.blender.org, networked LORI TV Dev).
// Every result is ONLINE playback except `fallback`, which rewrites the first open to a missing file on the same real
// server (a real HTTP 404 inside AVPlay); the second source then plays online. Opens are recorded by wrapping AVPlay.open.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [port, ...tests] = process.argv.slice(2);
const src = fs.readFileSync(new URL('./p2.mjs', import.meta.url), 'utf8');
const prelude = src.slice(src.indexOf('const prelude = `') + 17, src.indexOf('`;\nconst T'));
const extra = `
const A = webapis.avplay;
const N = window.__net || (window.__net = { opens: [], rewrite: null, open0: A.open });
if (!N.hooked) { N.hooked = true; A.open = function (u) { const v = N.rewrite ? N.rewrite(u) : u; N.opens.push({ t: Math.round(performance.now()), u: String(v).split('/').pop(), host: String(v).split('/')[2] }); return N.open0.call(A, v); }; }
const ED = 'Elephants Dream', TOS = 'Tears of Steel', NASA = 'Apollo 11 Restored Moonwalk', SPRITE = 'Sprite Fright', ALL = [ED, TOS, 'Big Buck Bunny', 'Sintel', SPRITE, NASA];
const size = () => { const m = /"?Width"?\\s*:\\s*"?(\\d+)[^]*?"?Height"?\\s*:\\s*"?(\\d+)/i.exec(String(info())); return m ? m[1] + 'x' + m[2] : String(info()).slice(0, 200); };
const setQuality = async v => { await H.go('settings'); H.$('frame-quality').focus(); await H.press('ok', 1, 400); const b = H.$('frame-dialog-quality-' + v); if (!b) throw new Error('no option ' + v); b.focus(); await H.press('ok', 1, 700); return H.$('frame-quality').value; };
const playing = (ms = 40000, at = 500) => H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > at, ms, 50);
const start = async title => { await H.openDetails(title); N.opens.length = 0; const b = H.$('details-primary'); b.focus(); const label = b.textContent; await H.press('ok', 1, 0); const r = await playing(); return { label, ...r, opens: N.opens.map(o => o.u), hosts: N.opens.map(o => o.host), status: H.pstatus() }; };
const stop = async () => { await H.press('back', 1, 0); const r = await H.waitFor(() => !H.playerOpen(), 15000, 20); return { ...r, native: H.nat().state }; };
const info = () => { try { return A.getCurrentStreamInfo().map(s => s.type + ' ' + s.extra_info); } catch (e) { return 'ERR ' + e.name; } };
const ready = () => H.waitFor(() => H.$('player-forward10') && !H.$('player-forward10').disabled, 20000, 50);
const btn = async (id, wait = 300) => { H.$(id).focus(); await H.press('ok', 1, wait); };
`;
const T = {
  play: `const r = { start: await start(ED), info: info() }; r.ready = await ready(); const t = H.nat().t; await H.sleep(5000); r.advanced = H.nat().t - t; r.stop = await stop(); r.details = H.$('frame-screen').innerText.slice(0, 500);
    r.pass = r.start.ok && r.advanced > 4000 && r.stop.native === 'NONE' && /Blender Foundation/.test(r.details); return r;`,
  controls: `const r = { start: await start(ED) }; await ready(); const step = async id => { const a = H.nat().t, t0 = performance.now(); await btn(id, 0); const w = await H.waitFor(() => Math.abs(H.nat().t - a) > 5000, 20000, 50); return { from: a, to: H.nat().t, ms: w.ms, ok: w.ok }; };
    r.fwd = [await step('player-forward10'), await step('player-forward10')]; await H.sleep(1500); r.back = await step('player-back10'); await H.sleep(1500);
    await btn('player-toggle'); const p = H.nat(); await H.sleep(2500); const q = H.nat(); r.pause = { p, q }; await btn('player-toggle'); await H.sleep(2500); r.resumed = H.nat();
    r.audioDisabled = H.$('player-audio').disabled; r.at = H.nat().t; r.stop = await stop();
    r.pass = r.fwd.every(x => x.ok && x.to > x.from) && r.back.to < r.back.from && p.state === 'PAUSED' && p.t === q.t && r.resumed.state === 'PLAYING' && r.stop.native === 'NONE'; return r;`,
  resume: `const r = { start: await start(ED) }; await ready(); for (let i = 0; i < 5; i++) { await btn('player-forward10', 1500); } await H.sleep(3000); r.left = H.nat().t; r.stop = await stop(); await H.sleep(700);
    await H.go('home'); await H.sleep(700); r.continueRail = H.cards('rail-continue').slice(0, 4); r.again = await start(ED); r.at = H.nat().t; r.stop2 = await stop();
    r.pass = Math.abs(r.at - r.left) < 15000 && r.left > 40000 && r.stop2.native === 'NONE'; return r;`,
  subtitles: `const r = { start: await start(TOS), info: info() }; await ready(); r.enabled = !H.$('player-subtitles').disabled; r.off = H.$('player-subtitles').textContent; await btn('player-subtitles'); r.on = H.$('player-subtitles').textContent;
    await H.waitFor(() => H.nat().t > 0, 1000); const seen = []; const t0 = performance.now(); while (performance.now() - t0 < 45000 && seen.length < 4) { const c = H.$('player-caption').textContent; if (c && (seen.at(-1) || {}).c !== c) seen.push({ t: H.nat().t, c }); await H.sleep(100); }
    r.seen = seen; await btn('player-subtitles'); r.offAgain = [H.$('player-subtitles').textContent, H.$('player-caption').textContent]; r.stop = await stop(); r.pass = seen.length >= 3 && r.offAgain[1] === '' && r.stop.native === 'NONE'; return r;`,
  cancel: `const r = { runs: [] }; for (const d of [0, 100, 400, 900, 1500, 3000]) { await H.openDetails(ED); H.$('details-primary').focus(); await H.press('ok', 1, 0); await H.sleep(d); const s = H.nat().state, c = await stop(); await H.sleep(2500); r.runs.push({ d, s, closed: c.ok, ms: c.ms, after: H.nat().state, open: H.playerOpen() }); }
    r.pass = r.runs.every(x => x.closed && x.after === 'NONE' && !x.open); return r;`,
  fallback: `const r = {}; let first = null; N.rewrite = u => { first = first || u; return u === first ? u.replace(/[^/]+$/, 'lori-missing-file.mov') : u; };
    try { await H.openDetails(ED); N.opens.length = 0; H.$('details-primary').focus(); await H.press('ok', 1, 0); const st = []; const w = setInterval(() => { const s = H.pstatus(); if (s && st.at(-1) !== s) st.push(s); }, 50); r.start = await playing(60000); clearInterval(w); r.statuses = st; r.opens = N.opens.map(o => o.u); r.hosts = N.opens.map(o => o.host); await H.sleep(5000); r.at = H.nat(); r.info = info(); r.stop = await stop(); } finally { N.rewrite = null; }
    r.pass = r.start.ok && /missing/.test(r.opens[0]) && r.opens.length === 2 && r.hosts[0] !== r.hosts[1] && r.at.state === 'PLAYING'; return r;`,
  // The picker opens a dialog on OK, so the choice is made the way a viewer makes it. Width and height come from AVPlay.
  // Run it twice: the second time every file has already played. The last step returns to Automatic.
  quality: `const r = { runs: [] }; for (const title of [TOS, SPRITE, 'Sintel', 'Big Buck Bunny']) for (const v of ['720', '1080', '720', 'auto']) { const value = await setQuality(v); const s = await start(title); await ready(); r.runs.push({ title, v, value, ok: s.ok, ms: s.ms, opens: s.opens, size: size() }); await stop(); await H.sleep(500); }
    r.pass = r.runs.every(x => x.ok && x.value === x.v && x.opens.length === 1 && (x.v === '720' ? !/^1920x/.test(x.size) : /^1920x/.test(x.size))); return r;`,
  // Files are changed to missing ones on the same real server, so AVPlay gets a real 404. Fallback must stay inside the setting.
  limit: `const r = { runs: [] }; const go1 = async (title, v, miss) => { await setQuality(v); const real = []; N.rewrite = u => { real.push(u.split('/').pop()); return miss(u) ? u.replace(/[^/]+$/, 'lori-missing-file.mp4') : u; };
      try { await H.openDetails(title); H.$('details-primary').focus(); await H.press('ok', 1, 0); await H.waitFor(() => (H.nat().state === 'PLAYING' && H.nat().t > 500) || /No source/.test(H.pstatus() || ''), 90000, 50); if (H.nat().state === 'PLAYING') await ready(); /* a start counts only once playback is verified */ const x = { title, v, real, state: H.nat().state, size: H.nat().state === 'PLAYING' ? size() : null, status: H.pstatus() }; r.runs.push(x); await stop(); await H.sleep(800); } finally { N.rewrite = null; } };
    await go1('Big Buck Bunny', '720', u => u.endsWith('-720.mp4')); await go1(TOS, '720', u => u.includes('//download.blender.org/')); await go1(SPRITE, '720', u => u.endsWith('-720.mp4'));
    await go1('Sintel', '1080', u => u.endsWith('-818.mp4')); await go1('Sintel', '1080', () => false); await setQuality('auto');
    const [b, t, sp, s1, s2] = r.runs, high = x => x.real.some(f => ['1080', '804', '818', '800'].some(h => f.endsWith('-' + h + '.mp4'))), full = x => /^1920x/.test(x.size || '');
    r.checks = { bbb480: /x480$/.test(b.size || '') && !high(b), tos720: t.state === 'PLAYING' && !full(t) && !high(t), spriteRefuses: sp.state === 'NONE' && /No source/.test(sp.status || '') && !high(sp), sintelFallsBack: s1.real.length === 2 && s1.state === 'PLAYING' && !full(s1), sintelStays: s2.state === 'PLAYING' && !high(s2) };
    r.pass = Object.values(r.checks).every(Boolean); return r;`,
  // More than an hour after the limit scenario (after the soak): the 1080p file of Sintel is healthy again, but 720p stays 720p.
  recovered: `const r = { runs: [] }; for (const v of ['720', '1080', 'auto']) { await setQuality(v); const s = await start('Sintel'); await ready(); r.runs.push({ v, ok: s.ok, opens: s.opens, size: size() }); await stop(); await H.sleep(500); }
    r.pass = r.runs.every(x => x.ok && (x.v === '720' ? !/^1920x/.test(x.size) : /^1920x/.test(x.size))); return r;`,
  // Every approved film once: it starts, moves at normal speed for 20 s, and seeks.
  films: `const r = { runs: [] }; for (const title of ALL) { const s = await start(title), x = { title, ok: s.ok, ms: s.ms, opens: s.opens, hosts: s.hosts }; if (s.ok) { await ready(); x.size = size(); const t = H.nat().t, p = performance.now(); await H.sleep(20000); x.rate = Math.round((H.nat().t - t) / (performance.now() - p) * 100) / 100; const a = H.nat().t; await btn('player-forward10', 0); x.seek = (await H.waitFor(() => H.nat().t - a > 5000, 20000, 50)).ok; x.audioTracks = A.getTotalTrackInfo().filter(t => t.type === 'AUDIO').length; } else x.status = s.status; if (H.playerOpen()) await stop(); r.runs.push(x); await H.sleep(500); }
    r.pass = r.runs.every(x => x.ok && x.rate > 0.93 && x.rate < 1.07 && x.seek); return r;`,
  // SIMULATED outage of one real server: the app's check for that host is refused; the film then really plays from the other server.
  serverDown: `const r = { runs: [] }, real = window.fetch; window.fetch = (u, i) => (String(u).includes('//video.blender.org/') ? Promise.reject(new TypeError('simulated outage')) : real(u, i));
    try { for (const title of [ED, TOS]) { const s = await start(title); await ready(); r.runs.push({ title, ok: s.ok, ms: s.ms, opens: s.opens, hosts: s.hosts }); await stop(); await H.sleep(500); } } finally { window.fetch = real; }
    r.pass = r.runs.every(x => x.ok && x.hosts.every(h => h === 'download.blender.org')); return r;`,
  // Subtitle languages of Sprite Fright (WebVTT) and Tears of Steel (SRT): each language shows text, Off clears it.
  languages: `const r = { runs: [] }; for (const title of [SPRITE, TOS]) { const s = await start(title); await ready(); if (title === SPRITE) { await btn('player-forward10', 1500); } else { await btn('player-forward10', 1500); await btn('player-forward10', 1500); }
      const b = H.$('player-subtitles'), seen = {}; for (let i = 0; i < 4; i++) { await btn('player-subtitles', 300); const label = b.textContent; const w = await H.waitFor(() => H.$('player-caption').textContent, 25000, 100); seen[label] = { text: H.$('player-caption').textContent, at: H.nat().t, ok: w.ok }; }
      await btn('player-subtitles', 500); r.runs.push({ title, ok: s.ok, seen, off: b.textContent, caption: H.$('player-caption').textContent }); await stop(); await H.sleep(500); }
    r.pass = r.runs.every(x => x.ok && Object.keys(x.seen).length === 4 && Object.values(x.seen).every(y => y.ok) && /Off/.test(x.off) && x.caption === ''); return r;`,
  nasa: `const r = { start: await start(NASA), info: info() }; r.ready = await ready(); const t = H.nat().t; await H.sleep(5000); r.advanced = H.nat().t - t; const a = H.nat().t; await btn('player-forward10', 0); r.seek = await H.waitFor(() => H.nat().t - a > 5000, 20000, 50); r.stop = await stop();
    r.pass = r.start.ok && r.advanced > 4000 && r.seek.ok && r.stop.native === 'NONE'; return r;`,
  // TMDB terms on screen (notice, logo) and packaged posters.
  tmdb: `await H.go('settings'); await H.sleep(500); const a = document.querySelector('section.attribution'), l = a && a.querySelector('img.tmdb-logo'); const r = { text: a && a.innerText, logo: l && [l.complete, l.naturalWidth, Math.round(l.getBoundingClientRect().width)] }; await H.go('movies'); await H.sleep(2500); /* posters are on Movies and Series; Home shows only playable titles */
    const posters = [...document.querySelectorAll('#frame-screen img')]; r.posters = posters.length; r.loaded = posters.filter(i => i.complete && i.naturalWidth > 0).length; r.footer = document.querySelector('footer')?.innerText; r.pass = !!l && l.naturalWidth > 0 && /not endorsed, certified, or otherwise approved by TMDB/.test(r.text) && r.loaded > 0; return r;`,
  // Arms a background recorder for the physical Wi-Fi test: samples state every 500 ms, read later with `wifiRead`.
  wifiArm: `const r = { start: await start(ED) }; await ready(); await H.sleep(8000); if (window.__wifi) { clearInterval(window.__wifi.timer); clearInterval(window.__wifi.again); } const W = window.__wifi = { t0: Date.now(), iso: new Date().toISOString(), log: [], opens0: N.opens.length, last: '' };
    W.timer = setInterval(() => { const n = H.nat(), k = [navigator.onLine, n.state, H.pstatus(), H.playerOpen(), N.opens.length].join('|'); const adv = n.t !== W.t; W.t = n.t; const key = k + '|' + adv; if (key !== W.last) { W.last = key; W.log.push([Date.now() - W.t0, navigator.onLine ? 'online' : 'OFFLINE', n.state, n.t, adv ? 'moving' : 'still', H.pstatus(), 'opens ' + N.opens.length]); } }, 500);
    /* Until the first outage the film starts again when it ends, so the owner can disconnect at any time. */
    W.again = setInterval(() => { if (W.log.some(x => x[1] === 'OFFLINE')) clearInterval(W.again); else if (!H.playerOpen() && !W.busy) { W.busy = true; start(ED).finally(() => { W.busy = false; }); } }, 5000);
    r.pass = r.start.ok; return r;`,
  wifiRead: `const W = window.__wifi; if (!W) return 'not armed'; const r = { since: W.iso, now: H.nat(), online: navigator.onLine, log: W.log }; r.pass = W.log.some(x => x[1] === 'OFFLINE') && r.now.state === 'PLAYING'; return r;`,
  finish: `const r = { start: await start(ED) }; await ready(); for (let i = 0; i < 75 && H.playerOpen() && H.nat().t < 640000; i++) { const a = H.nat().t; await btn('player-forward10', 0); await H.waitFor(() => !H.playerOpen() || H.nat().t - a > 5000, 8000, 50); }
    r.near = H.nat(); r.ended = await H.waitFor(() => !H.playerOpen(), 40000, 50); await H.sleep(900); await H.openDetails(ED); r.after = H.$('details-primary').textContent; r.again = await start(ED); r.at = H.nat().t; r.stop = await stop(); r.pass = r.ended.ok && r.again.ok && r.at < 15000; return r;`,
};
for (const name of tests) {
  const body = T[name]; if (!body) { console.log(`--- ${name}: unknown`); continue; }
  const expr = `(async () => { ${prelude} ${extra} try { ${body} } catch (e) { return 'THROW ' + (e && (e.stack || e.message || e)); } })()`;
  console.log(`--- ${name} ${new Date().toISOString()}\n${execFileSync('node', ['cdp.mjs', port, expr], { encoding: 'utf8', maxBuffer: 1 << 24 }).trim()}`);
}
