// node b4-long.mjs <port> <outDir> <navMinutes> <playMinutes>   (Package 3B / B4)
// Long use with the full packaged catalog: navigation laps (Home, Movies with a full scroll, Series, two details, search),
// then p2.mjs onlineCycles (real Blender films). One row per lap, so a drift in time or heap shows.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const [port, outDir, nav, play] = process.argv.slice(2), here = path.dirname(new URL(import.meta.url).pathname.slice(1)), sleep = ms => new Promise(r => setTimeout(r, ms));
const p2 = fs.readFileSync(path.join(here, 'p2.mjs'), 'utf8'), prelude = p2.slice(p2.indexOf('const prelude = `') + 17, p2.indexOf('`;\nconst T'));
const ev = e => JSON.parse(execFileSync('node', [path.join(here, 'cdp.mjs'), port, e], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const evr = async e => { for (let i = 0; ; i++) try { return ev(e); } catch (x) { if (i > 4) throw x; await sleep(3000); } };
if (+nav) {
  await evr(`(async () => { ${prelude} const P = window.__lnav = { running: true, rows: [], errors: [] }; const t0 = performance.now(), until = t0 + ${+nav * 60000};
    const timed = async f => { const a = performance.now(); await f(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return Math.round(performance.now() - a); };
    window.__lazyRows = false; const has = (s, ms = 20000) => H.waitFor(() => document.querySelector(s), ms, 10);
    (async () => { for (let i = 0; performance.now() < until; i++) { try { const r = { at: Math.round((performance.now() - t0) / 1000) };
      r.home = await timed(() => H.go('home')); r.movies = await timed(async () => { await H.go('movies'); await has('[id^="grid-movies-"]'); });
      const m = document.querySelector('main'), steps = Math.ceil(m.scrollHeight / 700); let worst = 0; const s0 = performance.now(); for (let k = 0; k < steps; k++) { const a = performance.now(); m.scrollTop = k * 700; await new Promise(q => requestAnimationFrame(() => requestAnimationFrame(q))); worst = Math.max(worst, performance.now() - a); await H.sleep(60); } r.scrollSteps = steps; r.scrollWorst = Math.round(worst); r.scrollMs = Math.round(performance.now() - s0);
      r.broken = [...document.querySelectorAll('#frame-screen img')].filter(x => x.complete && !x.naturalWidth).length;
      const c = document.querySelectorAll('[id^="grid-movies-"]'); r.film = await timed(async () => { c[(i * 37) % c.length].click(); await has('#frame-screen h2'); });
      r.series = await timed(async () => { await H.go('series'); await has('[id^="grid-series-"]'); }); const d = document.querySelectorAll('[id^="grid-series-"]'); r.show = await timed(async () => { d[(i * 29) % d.length].click(); await has('#frame-screen h2'); });
      r.heap = H.mem(); try { r.freeMb = Math.round(tizen.systeminfo.getAvailableMemory() / 1048576); } catch {} P.rows.push(r); } catch (e) { P.errors.push(String(e && e.message)); if (P.errors.length > 5) break; } } P.running = false; })(); return 1; })()`);
  for (;;) { await sleep(20000); const s = await evr('({ r: window.__lnav?.running ?? null, n: window.__lnav?.rows.length })'); if (s.r === null) { console.log('PAGE LOST during navigation'); process.exit(3); } if (!s.r) break; }
  const r = await evr('window.__lnav'); fs.writeFileSync(path.join(outDir, 'long-navigation.json'), JSON.stringify(r, null, 1) + '\n');
  console.log('laps', r.rows.length, 'errors', r.errors); for (const i of [0, 1, Math.floor(r.rows.length / 2), r.rows.length - 1]) console.log(JSON.stringify(r.rows[i]));
}
if (+play) {
  await evr(`(async () => { ${prelude} window.__soakMs = ${+play * 60000}; ${p2.slice(p2.indexOf('  onlineCycles: `') + 17, p2.indexOf("return 'started';`", p2.indexOf('  onlineCycles: `')))} return 1; })()`);
  for (;;) { await sleep(30000); const s = await evr('({ r: window.__psoak?.running ?? null })'); if (s.r === null) { console.log('PAGE LOST during playback'); process.exit(3); } if (!s.r) break; }
  const r = await evr('window.__psoak'); fs.writeFileSync(path.join(outDir, 'long-playback.json'), JSON.stringify(r, null, 1) + '\n');
  const st = r.rows.map(x => x[2]).sort((a, b) => a - b); console.log(JSON.stringify({ plays: r.rows.length, fails: r.fails, errors: r.errors, startMedian: st[st.length >> 1], startMax: st.at(-1), closeMax: Math.max(...r.rows.map(x => x[4])), heap: [r.rows[0]?.[5], r.rows.at(-1)?.[5]] }));
}
