// node b3-check.mjs <port> <tmdb.json> <out.json>   (Package 3B acceptance on the TV; run on LORI TV Dev with the full catalog)
// Compares what the TV shows with the published file: rows, anime, collections, filters, specials, badges, regions, subtitle
// priority, and the ids an add-on is asked for. The add-on is SIMULATED (answered inside the app). For this page load only,
// the tool also lets it accept series, so the episode ids can be read from its request log; it answers "no streams".
import fs from 'node:fs';
const [port, dataFile, outFile] = process.argv.slice(2), d = JSON.parse(fs.readFileSync(dataFile, 'utf8')), FX = JSON.parse(fs.readFileSync(new URL('../../apps/tv/tests/fixtures/providers.json', import.meta.url), 'utf8'));
const p2 = fs.readFileSync(new URL('./p2.mjs', import.meta.url), 'utf8'), net = fs.readFileSync(new URL('./net.mjs', import.meta.url), 'utf8'), p3 = fs.readFileSync(new URL('./p3.mjs', import.meta.url), 'utf8');
const cut = (s, a) => s.slice(s.indexOf(a) + a.length, s.indexOf('`;\nconst T'));
const prelude = cut(p2, 'const prelude = `'), extra = cut(net, 'const extra = `'), p3x = cut(p3, 'const p3 = `').replace('${tv}', JSON.stringify(FX.testValues)).replace('${origins}', JSON.stringify(FX.origins));
const ws = new WebSocket((await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
let id = 0; const pend = new Map(); ws.onmessage = m => { const x = JSON.parse(m.data); pend.get(x.id)?.(x); pend.delete(x.id); }; ws.onclose = () => { console.error('inspector closed'); process.exit(2); };
const call = (method, params = {}) => new Promise(r => { const n = ++id; pend.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async body => { const r = await call('Runtime.evaluate', { expression: `(async () => { ${prelude} ${extra} ${p3x} ${body} })()`, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description?.slice(0, 400) }; return r.result.result.value; };
const R = {}, ok = (name, pass, detail) => { R[name] = { pass, ...detail }; console.log(pass ? 'PASS' : 'FAIL', name, JSON.stringify(detail).slice(0, 600)); };

await call('Page.enable');
await call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const p = JSON.parse; JSON.parse = function (s, r) { const v = p.call(JSON, s, r); if (v && v.addon && v.addon.manifest && v.origins) { v.addon.manifest.types = ['movie', 'series']; JSON.parse = p; } return v; }; })()` });
await call('Page.reload'); for (let i = 0; i < 120; i++) { await new Promise(r => setTimeout(r, 1000)); const r = await call('Runtime.evaluate', { expression: "document.getElementById('boot-status')?.dataset.state", returnByValue: true }); if (r.result?.result?.value === 'ready') break; }
await new Promise(r => setTimeout(r, 2500));

const row = i => d.rows.find(r => r.id === i), work = k => d.works.find(w => w.workKey === k), S = new Set(['flatrate', 'free', 'ads']);
// Rows: ids, sizes and first titles match the file.
for (const [sc, kind] of [['movies', 'movie'], ['series', 'series']]) {
  const tv = await ev(`await H.go('${sc}'); await H.sleep(2500); const o = {}; for (const b of document.querySelectorAll('[id^="disc-"]')) { const m = /^disc-(.*)-(\\d+)$/.exec(b.id); (o[m[1]] ??= []).push(b.querySelector('.card-title').textContent); } return o;`);
  const want = d.rows.filter(r => (kind === 'series' ? /-series($|-)/.test(r.id) : !/-series($|-)/.test(r.id)));
  const bad = want.filter(r => { const t = tv[r.id]; return !t || t.length !== Math.min(40, r.keys.length) || t.some((x, i) => x !== work(r.keys[i]).title && x.replace(/ \(\d{4}\)$/, '') !== work(r.keys[i]).title); }).map(r => r.id);
  ok(`rows-${sc}`, !bad.length && Object.keys(tv).length === want.length, { rowsOnTv: Object.keys(tv).length, rowsInFile: want.length, mismatched: bad });
  const an = row(`anime-${sc}`); ok(`anime-${sc}`, (tv[`anime-${sc}`] ?? []).length === an.keys.length && an.keys.every(k => work(k).anime), { shown: (tv[`anime-${sc}`] ?? []).length, allJapaneseAnimation: an.keys.every(k => work(k).anime) });
}
// Filters (Movies): each chip's result count equals the file, plus LORI's own titles that match.
{
  const r = await ev(`await H.go('movies'); await H.sleep(2500); const grid = () => [...document.querySelectorAll('[id^="grid-movies-"]')].map(b => ({ t: b.querySelector('.card-title').textContent, un: b.classList.contains('unavailable') })); const tap = async i => { H.$(i).click(); await H.sleep(2500); };
    const o = { all: grid().length }; await tap('flt-playable'); const g = grid(); o.playable = { n: g.length, unavailable: g.filter(x => x.un).length, titles: g.map(x => x.t) }; await tap('flt-clear');
    await tap('flt-genre'); o.genre = { label: H.$('flt-genre').textContent, titles: grid().map(x => x.t) }; await tap('flt-clear'); await tap('flt-decade'); await tap('flt-decade'); o.decade = { label: H.$('flt-decade').textContent, titles: grid().map(x => x.t) }; await tap('flt-clear');
    await tap('flt-lang'); await tap('flt-lang'); o.lang = { label: H.$('flt-lang').textContent, titles: grid().map(x => x.t) }; await tap('flt-clear'); o.back = grid().length; return o;`);
  if (r.error) ok('filters', false, r); else {
    const films = d.works.filter(w => w.kind === 'movie'), val = s => s.split(': ').pop(), has = (list, ws) => ws.filter(w => !list.some(t => t === w.title || t.startsWith(`${w.title} (`))).map(w => w.title);
    const g = films.filter(w => w.genres.includes(val(r.genre.label))), dec = films.filter(w => Math.floor(w.year / 10) * 10 === parseInt(val(r.decade.label))), la = films.filter(w => w.originalLanguage === val(r.lang.label).toLowerCase());
    ok('filter-playable', r.playable.n > 0 && r.playable.unavailable === 0, { shown: r.playable.n, notPlayableShown: r.playable.unavailable, titles: r.playable.titles });
    for (const [n, x, w] of [['genre', r.genre, g], ['decade', r.decade, dec], ['language', r.lang, la]]) ok(`filter-${n}`, !has(x.titles, w).length && x.titles.length - w.length >= 0 && x.titles.length - w.length <= 20, { label: x.label, shown: x.titles.length, inFile: w.length, missing: has(x.titles, w) });
    ok('filter-clear', r.back === r.all, { all: r.all, after: r.back });
  }
}
// Details: one title per first region (AL, GB only, US only), a series with specials, a collection film, an upcoming film.
const firstRegion = w => ['AL', 'GB', 'US'].find(r => w.watch?.[r]?.length) ?? null, open = (sc, title) => `await H.go('${sc}'); await H.sleep(1800); const c = [...document.querySelectorAll('[id^="grid-${sc}-"]')].find(n => { const t = n.querySelector('.card-title').textContent; return t === ${JSON.stringify(title)}; }); if (!c) return { missing: true }; const badge = (c.querySelector('.badge') || {}).textContent || null; c.click(); await H.sleep(1500); const scr = document.getElementById('frame-screen');`;
const uniq = t => d.works.filter(w => w.title === t).length === 1;
for (const reg of ['AL', 'GB', 'US']) {
  const w = d.works.find(x => x.kind === 'movie' && firstRegion(x) === reg && uniq(x.title) && x.watch[reg].some(o => S.has(o.type)));
  if (!w) { ok(`region-${reg}`, false, { reason: 'no such film in the file' }); continue; }
  const r = await ev(`${open('movies', w.title)} return { badge, head: ([...scr.querySelectorAll('h2')].map(h => h.textContent).find(x => /Where to watch/.test(x))) || null, chips: [...scr.querySelectorAll('[id^="wtw-"]')].map(b => b.textContent), primary: (H.$('details-primary') || {}).textContent, find: !!H.$('details-find') };`);
  ok(`region-${reg}`, r.head === `Where to watch (${reg})` && !/Play/.test(r.primary ?? ''), { title: w.title, ...r });
}
{
  const w = d.works.find(x => x.kind === 'series' && uniq(x.title) && x.imdb && (x.seasonDetails ?? []).some(s => s.number === 0 && s.episodes.length) && (x.seasonDetails ?? []).some(s => s.number === 1 && s.episodes.length > 1));
  const sp = w.seasonDetails.find(s => s.number === 0), r = await ev(`${open('series', w.title)} const ch = [...scr.querySelectorAll('[id^="season-"]')].map(b => b.textContent); H.$('season-0').click(); await H.sleep(1500); return { chips: ch, specials: [...document.querySelectorAll('.episodes li')].length, first: (document.querySelector('.episodes li') || {}).textContent };`);
  ok('specials', r.chips?.at(-1) === 'Specials' && r.specials === Math.min(60, sp.episodes.length), { title: w.title, chips: r.chips, shown: r.specials, inFile: sp.episodes.length, first: r.first });
  R.seriesUsed = w.title;
  const c = d.works.find(x => x.collection && uniq(x.title) && row(`collection-${x.collection.id}`)), cr = await ev(`${open('movies', c.title)} return { head: [...scr.querySelectorAll('h2')].map(h => h.textContent).find(x => /Part of/.test(x)) || null, mates: [...scr.querySelectorAll('[id^="coll-"] .card-title')].map(n => n.textContent) };`);
  const want = row(`collection-${c.collection.id}`).keys.filter(k => k !== c.workKey).map(k => work(k).title);
  ok('collection', cr.head === `Part of ${c.collection.name}` && JSON.stringify(cr.mates) === JSON.stringify(want), { title: c.title, ...cr, inFile: want.length });
  const u = work(row('upcoming-movies').keys[0]), ur = await ev(`${open('movies', u.title)} return { badge, primary: (H.$('details-primary') || {}).textContent, text: scr.innerText.slice(0, 300) };`);
  ok('upcoming-badge', ur.badge === `Coming ${u.releaseDate}` && !/Play/.test(ur.primary ?? ''), { title: u.title, badge: ur.badge, primary: ur.primary });
}
// Add-on ids: turn the SIMULATED add-on on, look for a film, an episode and a special; read its request log.
{
  const on = await ev(`await sources(); if (!H.$('addon-0-remove')) await fill([['addon-name', 'Fixture add-on'], ['addon-url', TV.addonManifest]], 'addon-add'); for (let i = 0; i < 2 && !/: On|Aktive/.test(text('addons-switch') || ''); i++) { await click('addons-switch', 1500); } if (H.$('addon-0-approve')) await click('addon-0-approve', 1500); if (H.$('addon-0-use')) { H.$('frame-status').textContent = ''; await click('addon-0-use', 500); await H.waitFor(() => status(), 8000, 100); } return { sw: text('addons-switch'), status: status() };`);
  const film = d.works.find(x => x.kind === 'movie' && x.imdb && uniq(x.title) && x.year < 2020), ser = d.works.find(x => x.title === R.seriesUsed), noId = d.works.find(x => x.kind === 'movie' && !x.imdb && uniq(x.title));
  const addonLog = `log().filter(x => x.origin === FO.addon && /stream/.test(x.path)).map(x => x.path.replace(/^.*\\/stream/, '/stream'))`;
  const f = await ev(`${open('movies', film.title)} const b = H.$('details-find'); if (!b) return { noButton: true }; const n = ${addonLog}.length, label = b.textContent; b.click(); await H.sleep(5000); return { label, asked: ${addonLog}.slice(n), status: status(), player: H.playerOpen() };`);
  ok('imdb-film', JSON.stringify(f.asked) === JSON.stringify([`/stream/movie/${film.imdb}.json`]) && !f.player, { addon: on, title: film.title, expected: film.imdb, ...f });
  const e = await ev(`${open('series', ser.title)} const n = ${addonLog}.length; H.$('season-1').click(); await H.sleep(1500); document.querySelectorAll('.episodes button')[1].click(); await H.sleep(5000); const a = ${addonLog}.slice(n); const m = ${addonLog}.length; H.$('season-0').click(); await H.sleep(1500); document.querySelectorAll('.episodes button')[0].click(); await H.sleep(5000); return { episode: a, special: ${addonLog}.slice(m), status: status(), player: H.playerOpen() };`);
  const num = (n, i) => ser.seasonDetails.find(s => s.number === n).episodes[i].number, we = `/stream/series/${ser.imdb}:1:${num(1, 1)}.json`, wsp = `/stream/series/${ser.imdb}:0:${num(0, 0)}.json`;
  const dec = a => (a ?? []).map(decodeURIComponent);
  ok('imdb-episode', JSON.stringify(dec(e.episode)) === JSON.stringify([we]) && JSON.stringify(dec(e.special)) === JSON.stringify([wsp]) && !e.player, { title: ser.title, expected: [we, wsp], ...e });
  if (noId) { const z = await ev(`${open('movies', noId.title)} const n = ${addonLog}.length, b = H.$('details-find'); if (b) { b.click(); await H.sleep(4500); } return { asked: ${addonLog}.slice(n), status: status() };`); ok('no-imdb-never-sent', (z.asked ?? ['?']).length === 0, { title: noId.title, ...z }); }
  R.off = await ev(`await sources(); while (H.$('addon-0-remove')) await click('addon-0-remove', 1500); if (/: On|Aktive/.test(text('addons-switch') || '')) await click('addons-switch'); return text('addons-switch');`);
}
// Subtitle priority: a fresh play turns on the first language of the order that the film has.
{
  const r = await ev(`const o = { runs: [] }, K = 'lori-tv.subtitles.v1'; const cyc = async () => { await H.go('settings'); await H.sleep(500); H.$('settings-subtitles').click(); await H.sleep(700); return H.$('settings-subtitles').textContent; }; await H.go('settings'); await H.sleep(600); let label = H.$('settings-subtitles').textContent;
    for (let i = 0; i < 4; i++) { const s = await start(SPRITE); await ready(); await H.sleep(1500); o.runs.push({ order: label, ok: s.ok, chosen: H.$('player-subtitles').textContent }); await stop(); await H.sleep(600); label = await cyc(); } o.endLabel = label; return o;`);
  const c = r.runs?.map(x => x.chosen) ?? [];
  ok('subtitle-priority', r.runs?.length === 4 && r.runs.every(x => x.ok) && /en/i.test(c[1]) && /it/i.test(c[2]) && /off/i.test(c[3]), r);
}
fs.writeFileSync(outFile, JSON.stringify(R, null, 1) + '\n'); ws.onclose = null; ws.close();
