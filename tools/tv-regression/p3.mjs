// node p3.mjs <port> <test>...  Package 3 acceptance on the TV (LORI TV Dev built with --provider-fixtures).
// REAL: playback of approved online films. SIMULATED: every provider answer (the *.fixture.lori.test origins are
// answered inside the app); fixture rows are integration evidence, never real provider acceptance.
// Test values come from apps/tv/tests/fixtures/providers.json (fixture-only values, not accounts) and are never printed.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [port, ...tests] = process.argv.slice(2);
const p2 = fs.readFileSync(new URL('./p2.mjs', import.meta.url), 'utf8'), net = fs.readFileSync(new URL('./net.mjs', import.meta.url), 'utf8');
const prelude = p2.slice(p2.indexOf('const prelude = `') + 17, p2.indexOf('`;\nconst T'));
const extra = net.slice(net.indexOf('const extra = `') + 15, net.indexOf('`;\nconst T'));
const FX = JSON.parse(fs.readFileSync(new URL('../../apps/tv/tests/fixtures/providers.json', import.meta.url), 'utf8'));
const tv = JSON.stringify(FX.testValues), origins = JSON.stringify(FX.origins);
const p3 = `
const TV = ${tv}, FO = ${origins};
const log = () => (window.__loriFixtures ? window.__loriFixtures.log : null);
const text = id => (H.$(id) ? H.$(id).textContent : null);
const sources = async () => { await H.go('settings'); H.$('settings-sources').click(); await H.waitFor(() => H.$('m3u-name'), 5000, 50); await H.sleep(300); };
const rows = () => [...document.querySelectorAll('[id^="src-"][id$="-toggle"]')].map(b => b.textContent);
const fill = async (pairs, submit) => { await H.waitFor(() => pairs.every(([id]) => H.$(id)) && H.$(submit), 8000, 100); await H.sleep(300); for (const [id, v] of pairs) { H.$(id).value = v; } H.$(submit).click(); await H.sleep(1500); await H.waitFor(() => H.$(submit), 8000, 100); };
const idxOf = name => rows().findIndex(r => r.startsWith(name + ' ·'));
const click = async (id, wait = 900) => { await H.waitFor(() => H.$(id), 8000, 100); const b = H.$(id); if (!b) return false; b.click(); await H.sleep(wait); await H.waitFor(() => H.$('m3u-add'), 8000, 100); return true; };
const status = () => (H.$('frame-status') || {}).textContent || '';
const titles = () => [...document.querySelectorAll('[id^="grid-movies-"]')].map(n => (n.children[1] ? n.children[1].textContent : n.textContent));
`;
const T = {
  // Step 1: the fixture notice, nothing contacted before the owner's yes.
  p3boot: `await sources(); return { notice: text('sources-fixture-notice'), log: log() && log().length, rows: rows(), addons: text('addons-switch'), disclosure: !!document.querySelector('.addon-disclosure') };`,
  // Step 4: add the four fixture sources through the real screens; allow, test and connect each one.
  p3add: `
    const r = { steps: [] }; await sources();
    await fill([['m3u-name', 'Fixture M3U'], ['m3u-url', TV.m3uUrl]], 'm3u-add');
    await fill([['xt-name', 'Fixture Xtream'], ['xt-server', FO.xtream], ['xt-user', TV.xtreamUsername], ['xt-pass', TV.xtreamPassword]], 'xt-add');
    await fill([['jf-name', 'Fixture Jellyfin'], ['jf-server', FO.jellyfin]], 'jf-add');
    r.added = rows(); r.logBefore = log().length;
    for (const name of ['Fixture M3U', 'Fixture Xtream', 'Fixture Jellyfin']) {
      let i = idxOf(name); await click('src-' + i + '-approve');
      i = idxOf(name);
      if (name === 'Fixture Jellyfin') { await click('src-' + i + '-signin', 300); const code = status(); await H.waitFor(() => /connected|lidhur/.test(rows()[idxOf(name)] || ''), 30000, 500); r.steps.push({ name, signin: code.replace(/[0-9]{6}/, 'CODE'), row: rows()[idxOf(name)] }); continue; }
      await click('src-' + i + '-test', 1500); const tested = status();
      await click('src-' + idxOf(name) + '-connect', 1500); r.steps.push({ name, tested, connected: status(), row: rows()[idxOf(name)] });
    }
    // Add-on: disclosure first, then the explicit second press; allow; use.
    await fill([['addon-name', 'Fixture add-on'], ['addon-url', TV.addonManifest]], 'addon-add');
    r.addonFirst = text('addons-switch'); await click('addons-switch'); r.addonConfirm = text('addons-switch'); r.disclosure = (document.querySelector('.addon-disclosure') || {}).textContent;
    await click('addons-switch'); r.addonOn = text('addons-switch');
    await click('addon-0-approve'); await click('addon-0-use', 1500); r.addonStatus = status();
    r.shown = document.getElementById('frame-screen').innerText.includes(TV.xtreamPassword) || document.getElementById('frame-screen').innerText.includes('fixture-token-0001');
    r.pass = r.steps.every(s => /connected|lidhur/.test(s.row)) && /in use|përdorim/.test(r.addonStatus) && !r.shown; return r;`,
  // Step 4 (part 2): Test source per connected source, then the add-on: disclosure, explicit second press, allow, use.
  p3addon: `
    const r = { tests: [] }; await sources();
    for (const name of ['Fixture M3U', 'Fixture Xtream', 'Fixture Jellyfin']) { H.$('frame-status').textContent = ''; await click('src-' + idxOf(name) + '-test', 300); await H.waitFor(() => status(), 8000, 100); r.tests.push([name, status()]); }
    if (!H.$('addon-0-remove')) await fill([['addon-name', 'Fixture add-on'], ['addon-url', TV.addonManifest]], 'addon-add');
    r.listed = (document.querySelector('[id^="addon-0"]') || {}).id; r.addonRow = [...document.querySelectorAll('.source-row')].map(x => x.textContent).filter(x => /Fixture add-on/.test(x));
    r.first = text('addons-switch'); await click('addons-switch'); await H.waitFor(() => /understand|kuptoj/.test(text('addons-switch') || ''), 8000, 100);
    r.confirm = text('addons-switch'); r.disclosure = (document.querySelector('.addon-disclosure') || {}).textContent;
    await click('addons-switch'); await H.waitFor(() => /: On|Aktive/.test(text('addons-switch') || ''), 8000, 100); r.on = text('addons-switch');
    await click('addon-0-approve'); H.$('frame-status').textContent = ''; await click('addon-0-use', 300); await H.waitFor(() => status(), 8000, 100); r.use = status();
    r.addonRowAfter = [...document.querySelectorAll('.source-row')].map(x => x.textContent).filter(x => /Fixture add-on/.test(x));
    r.screenSecrets = ['fixture-only-0001', 'fixture-token-0001', 'fixture-0001'].filter(x => document.body.innerText.includes(x));
    r.pass = r.tests.every(([, t]) => /Works/.test(t)) && /IMDb/.test(r.disclosure || '') && /IP/.test(r.disclosure || '') && /understand/.test(r.confirm || '') && /in use/.test(r.use) && !r.screenSecrets.length; return r;`,
  // Step 5: one tile per film; "Not the same title" separates a title-linked source.
  p3tiles: `
    await H.go('movies'); const all = titles(), count = t => all.filter(x => x.replace(/ \\(\\d{4}\\)$/, '') === t).length;
    const r = { sintel: count('Sintel'), ed: count('Elephants Dream'), bbb: count('Big Buck Bunny'), fixtureFilm: all.includes('LORI Fixture Film (2026)'), homeVideo: all.includes('Fixture Home Video') };
    await H.openDetails('Big Buck Bunny'); r.bbbSources = text('details-sources');
    await H.openDetails('Elephants Dream'); r.edSources = text('details-sources'); r.split = text('details-split-0');
    r.pass = r.sintel === 1 && r.ed === 1 && r.bbb === 1 && r.fixtureFilm; return r;`,
  p3split: `
    await H.openDetails('Elephants Dream'); const b = H.$('details-split-0'); if (!b) return { pass: false, reason: 'no split button' };
    b.click(); await H.sleep(1200); await H.go('movies'); const all = titles();
    const r = { after: all.filter(x => /Elephants Dream/.test(x)) }; r.pass = r.after.length === 2; return r;`,
  p3splitKept: `await H.go('movies'); const r = { after: titles().filter(x => /Elephants Dream/.test(x)) }; r.pass = r.after.length === 2; return r;`,
  // Step 6: LORI's 720p and 480p Big Buck Bunny made to fail (real 404 on the same server) with the 720p limit:
  // the fixture add-on's 360p file plays. No fixture-origin address may reach AVPlay.
  p3fallback: `
    const r = {}; await setQuality('720'); const real = [];
    N.rewrite = u => { real.push(u.split('?')[0]); return /6402b77c.*-(720|480)\\.mp4$/.test(u) ? u.replace(/[^/]+$/, 'lori-missing-file.mp4') : u; };
    try { const s = await start('Big Buck Bunny'); r.start = { ok: s.ok, opens: s.opens, hosts: s.hosts, status: s.status }; if (s.ok) { await ready(); r.size = size(); } r.stop = await stop(); }
    finally { N.rewrite = null; await setQuality('auto'); }
    r.fixtureOpened = real.some(u => /fixture\\.lori\\.test/.test(u));
    r.pass = r.start.ok && /-360\\.mp4$/.test(r.start.opens.at(-1) || '') && !r.fixtureOpened && /x360$/.test(r.size || ''); return r;`,
  // Isolation: an M3U with a wrong token fails alone; the other sources stay connected.
  p3isolation: `
    await sources(); await fill([['m3u-name', 'Wrong token'], ['m3u-url', FO.m3u + '/other.m3u?token=wrong']], 'm3u-add');
    let i = idxOf('Wrong token'); await click('src-' + i + '-approve'); i = idxOf('Wrong token'); await click('src-' + i + '-connect', 1500);
    const r = { wrong: status(), rows: rows() };
    i = idxOf('Wrong token'); await click('src-' + i + '-remove', 300); await click('src-' + idxOf('Wrong token') + '-remove', 1200);
    r.others = rows(); r.pass = /UNAUTHORIZED/.test(r.wrong) && r.others.filter(x => /connected|lidhur/.test(x)).length === 3 && !r.others.some(x => x.startsWith('Wrong token')); return r;`,
  // Step 7: Back 0–500 ms after Play, 20 times: the player never starts behind the closed screen.
  p3cancel: `
    const r = { runs: [] };
    for (let k = 0; k < 20; k++) { const d = [0, 25, 50, 100, 150, 200, 300, 400, 500, 75][k % 10];
      await H.openDetails('Big Buck Bunny'); H.$('details-primary').focus(); await H.press('ok', 1, 0); await H.sleep(d); await H.press('back', 1, 0);
      let played = false; const t0 = performance.now(); while (performance.now() - t0 < 3500) { if (H.nat().state === 'PLAYING') played = true; await H.sleep(50); }
      if (H.playerOpen()) await stop();
      r.runs.push({ d, played, after: H.nat().state, open: H.playerOpen() }); }
    r.pass = r.runs.every(x => !x.played && x.after === 'NONE' && !x.open); return r;`,
  // Step 8: Live TV from the fixture M3U (simulated list, real files), guide by tvg-id, unapproved channel listed but not playable.
  p3live: `
    await H.go('live'); const chans = [...document.querySelectorAll('[id^="live-ch-"]')].map(b => ({ id: b.id, name: (b.querySelector('.ch-name') || {}).textContent, info: (b.querySelector('.ch-info') || {}).textContent, unavailable: b.className.includes('unavailable') }));
    const fx = chans.filter(c => /Fixture/.test(c.name)); const r = { fixture: fx };
    const k1 = fx.find(c => /Kanal 1/.test(c.name)); if (k1) { H.$(k1.id).focus(); await H.press('ok', 1, 0); r.play = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 40000, 50); r.title = text('player-title'); await H.sleep(3000); r.stop = await stop(); }
    r.pass = !!k1 && /fixture hour/.test(k1.info || '') && r.play && r.play.ok && fx.some(c => /Unapproved/.test(c.name) && c.unavailable); return r;`,
  // Step 9: what the add-on received; then switched off, nothing more.
  p3privacy: `
    const addon = () => log().filter(x => x.origin === FO.addon).map(x => x.path.replace(/^\\/fixture-0001/, '') + (x.query.length ? '?' + x.query.join(',') : ''));
    const before = addon(); await start('Tears of Steel'); await H.sleep(2000); await stop(); await start('Sintel'); await H.sleep(2000); await stop();
    const r = { before, after: addon() };
    await sources(); await click('addons-switch'); r.off = text('addons-switch'); const n = addon().length; await start('Big Buck Bunny'); await H.sleep(1500); await stop(); r.afterOff = addon().length - n;
    r.otherQueries = log().filter(x => x.origin !== FO.xtream && x.query.some(q => /user|pass/.test(q))).length; r.tokenElsewhere = log().filter(x => x.origin !== FO.jellyfin && x.hasAuth).length;
    r.pass = r.after.every(p => p === '/manifest.json' || /^\\/stream\\/movie\\/tt\\d+\\.json$/.test(p)) && r.after.includes('/stream/movie/tt1727587.json') && !r.after.slice(before.length).some(p => /tt2285752/.test(p)) && r.afterOff === 0 && r.otherQueries === 0 && r.tokenElsewhere === 0; return r;`,
  // Step 10: stored data holds no fixture secret (IndexedDB and localStorage).
  p3storage: `
    const out = []; for (const d of await indexedDB.databases()) { const db = await new Promise((ok, no) => { const q = indexedDB.open(d.name); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
      for (const s of db.objectStoreNames) { const os = db.transaction(s).objectStore(s); out.push(JSON.stringify(await new Promise(ok => { const q = os.getAll(); q.onsuccess = () => ok(q.result); }))); } db.close(); }
    for (let i = 0; i < localStorage.length; i++) out.push(localStorage.getItem(localStorage.key(i)));
    const dump = out.join('\\n'), secrets = [TV.xtreamPassword, 'fixture-token-0001', 'FixtureJellyfinToken000000000001', 'fixture-0001'];
    const r = { bytes: dump.length, found: secrets.map(s => dump.includes(s)) }; r.pass = r.found.every(x => !x); return r;`,
  // Step 3: the six approved shorts: start, 20 s at normal speed, a seek.
  p3films: `
    const r = { runs: [] }; for (const title of ['Cosmos Laundromat: First Cycle', 'Spring', 'Charge', 'WING IT!', 'Glass Half', 'Caminandes 3: Llamigos']) {
      const s = await start(title), x = { title, ok: s.ok, ms: s.ms, opens: s.opens, status: s.status };
      if (s.ok) { await ready(); x.size = size(); const t = H.nat().t, p = performance.now(); await H.sleep(20000); x.rate = Math.round((H.nat().t - t) / (performance.now() - p) * 100) / 100; const a = H.nat().t; await btn('player-forward10', 0); x.seek = (await H.waitFor(() => H.nat().t - a > 5000, 20000, 50)).ok; }
      if (H.playerOpen()) await stop(); r.runs.push(x); await H.sleep(500); }
    r.pass = r.runs.every(x => x.ok && x.rate > 0.93 && x.rate < 1.07 && x.seek); return r;`,
  // Diagnostic (2026-12-12): Tears of Steel at 720p with download.blender.org made to fail; logs every fetch the media check makes.
  p3tosdebug: `
    const r = { fetches: [] }; const f0 = window.fetch; window.fetch = async (u, i) => { const t = performance.now(); try { const res = await f0(u, i); r.fetches.push([String(u).split('/').pop(), res.status, res.headers.get('content-type'), Math.round(performance.now() - t)]); return res; } catch (e) { r.fetches.push([String(u).split('/').pop(), 'ERR ' + (e && e.name), Math.round(performance.now() - t)]); throw e; } };
    await setQuality('720'); const real = []; N.rewrite = u => { real.push(u.split('/').pop()); return u.includes('//download.blender.org/') ? u.replace(/[^/]+$/, 'lori-missing-file.mp4') : u; };
    try { await H.openDetails('Tears of Steel'); H.$('details-primary').focus(); await H.press('ok', 1, 0); const st = []; const w = setInterval(() => { const x = H.pstatus(); if (x && st.at(-1) !== x) st.push(x); }, 50);
      await H.waitFor(() => (H.nat().state === 'PLAYING' && H.nat().t > 500) || /No source/.test(H.pstatus() || ''), 60000, 50); clearInterval(w); r.statuses = st; r.state = H.nat().state; if (H.playerOpen()) await stop(); }
    finally { N.rewrite = null; window.fetch = f0; await setQuality('auto'); }
    r.real = real; return r;`,
  // Cleanup: remove the fixture sources and the add-on (their secrets leave the credential store).
  p3cleanup: `
    await sources(); const r = { before: rows() };
    for (const name of ['Fixture M3U', 'Fixture Xtream', 'Fixture Jellyfin']) { const i = idxOf(name); if (i < 0) continue; await click('src-' + i + '-remove', 300); await click('src-' + idxOf(name) + '-remove', 1200); }
    while (H.$('addon-0-remove')) await click('addon-0-remove', 1200);
    if (/On|Aktive/.test(text('addons-switch') || '')) await click('addons-switch');
    r.after = rows(); r.addons = text('addons-switch'); r.pass = !r.after.some(x => /^Fixture/.test(x)) && !H.$('addon-0-remove'); return r;`,
};
for (const name of tests) {
  const body = T[name]; if (!body) { console.log(`--- ${name}: unknown`); continue; }
  const expr = `(async () => { ${prelude} ${extra} ${p3} try { ${body} } catch (e) { return 'THROW ' + (e && (e.stack || e.message || e)); } })()`;
  console.log(`--- ${name} ${new Date().toISOString()}\n${execFileSync('node', ['cdp.mjs', port, expr], { encoding: 'utf8', maxBuffer: 1 << 24 }).trim()}`);
}
