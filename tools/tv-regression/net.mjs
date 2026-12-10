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
if (!N.hooked) { N.hooked = true; A.open = function (u) { const v = N.rewrite ? N.rewrite(u) : u; N.opens.push({ t: Math.round(performance.now()), u: String(v).split('/').pop() }); return N.open0.call(A, v); }; }
const ED = 'Elephants Dream', TOS = 'Tears of Steel';
const playing = (ms = 40000, at = 500) => H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > at, ms, 50);
const start = async title => { await H.openDetails(title); N.opens.length = 0; const b = H.$('details-primary'); b.focus(); const label = b.textContent; await H.press('ok', 1, 0); const r = await playing(); return { label, ...r, opens: N.opens.map(o => o.u), status: H.pstatus() }; };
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
    try { await H.openDetails(ED); N.opens.length = 0; H.$('details-primary').focus(); await H.press('ok', 1, 0); const st = []; const w = setInterval(() => { const s = H.pstatus(); if (s && st.at(-1) !== s) st.push(s); }, 50); r.start = await playing(60000); clearInterval(w); r.statuses = st; r.opens = N.opens.map(o => o.u); await H.sleep(5000); r.at = H.nat(); r.info = info(); r.stop = await stop(); } finally { N.rewrite = null; }
    r.pass = r.start.ok && /missing/.test(r.opens[0]) && r.opens.length === 2 && r.at.state === 'PLAYING'; return r;`,
  quality: `await H.go('settings'); const sels = [...document.querySelectorAll('#frame-screen select')]; const q = sels.find(s => [...s.options].some(o => /720|1080/.test(o.value + o.textContent))); if (!q) return { pass: false, selects: sels.map(s => s.id + ':' + [...s.options].map(o => o.value)) };
    const was = q.value, r = { id: q.id, was, options: [...q.options].map(o => o.value) }; const set = async v => { await H.go('settings'); const s = H.$(q.id); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); await H.sleep(600); };
    r.runs = []; for (const v of r.options) { await set(v); const s = await start(ED); r.runs.push({ v, ok: s.ok, opens: s.opens }); await stop(); await H.sleep(500); } await set(was); r.pass = r.runs.every(x => x.ok); return r;`,
  finish: `const r = { start: await start(ED) }; await ready(); for (let i = 0; i < 75 && H.playerOpen() && H.nat().t < 640000; i++) { const a = H.nat().t; await btn('player-forward10', 0); await H.waitFor(() => !H.playerOpen() || H.nat().t - a > 5000, 8000, 50); }
    r.near = H.nat(); r.ended = await H.waitFor(() => !H.playerOpen(), 40000, 50); await H.sleep(900); await H.openDetails(ED); r.after = H.$('details-primary').textContent; r.again = await start(ED); r.at = H.nat().t; r.stop = await stop(); r.pass = r.ended.ok && r.again.ok && r.at < 15000; return r;`,
};
for (const name of tests) {
  const body = T[name]; if (!body) { console.log(`--- ${name}: unknown`); continue; }
  const expr = `(async () => { ${prelude} ${extra} try { ${body} } catch (e) { return 'THROW ' + (e && (e.stack || e.message || e)); } })()`;
  console.log(`--- ${name} ${new Date().toISOString()}\n${execFileSync('node', ['cdp.mjs', port, expr], { encoding: 'utf8', maxBuffer: 1 << 24 }).trim()}`);
}
