// Package 3, W3/W4: the owner's M3U and Xtream sources through the connector, against FAKE loopback servers.
// SIMULATED: no real provider, no Samsung network or playback. Real acceptance needs the owner's source on the TV.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loadTs } from './ts-load.mjs';
const { createSourceConnector } = await loadTs('src/sources/connector.ts');
const { createSourceRegistry } = await loadTs('src/sources/source-registry.ts');
const { browserLibraryHttp } = await loadTs('src/sources/http.ts');
const { createCatalogService } = await loadTs('src/app/catalog-service.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const { SessionCredentialStore } = await loadTs('src/storage/credentials.ts');
const { matchEpg, countryTag } = await loadTs('src/live/epg-match.ts');
const { shiftGuide } = await loadTs('src/live/xmltv.ts');

const XMLTV = `<?xml version="1.0"?><tv><channel id="topchannel.al"><display-name>Top Channel</display-name></channel><channel id="rai1.it"><display-name>Rai 1</display-name></channel>
<programme channel="topchannel.al" start="20261212180000 +0000" stop="20261212190000 +0000"><title>Lajme</title></programme>
<programme channel="rai1.it" start="20261212180000 +0000" stop="20261212200000 +0000"><title>TG1</title></programme></tv>`;
const XT = { null: { user_info: { auth: 1, status: 'Active' } }, get_live_categories: [{ category_id: '1', category_name: 'Shqip' }],
  get_live_streams: [{ stream_id: 11, name: 'Top Channel', category_id: '1', epg_channel_id: 'topchannel.al' }],
  get_vod_streams: [{ stream_id: 21, name: 'Sintel (2010)', container_extension: 'mp4', tmdb: '45745' }, { stream_id: 22, name: 'Home Film', container_extension: 'mp4' }], get_series: [] };
const M3U = '#EXTM3U\n#EXTINF:-1 tvg-id="rai1.it" group-title="IT",IT| Rai 1\nhttps://cdn.example/rai1.m3u8\n#EXTINF:-1,No URL\n';
async function servers(run) {
  const calls = [];
  const s = http.createServer((req, res) => { const u = new URL(req.url, 'http://x'); calls.push(u.pathname + (u.search ? '?…' : ''));
    if (u.pathname === '/player_api.php') return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(XT[u.searchParams.get('action')] ?? null));
    if (u.pathname === '/xmltv.php') return res.writeHead(200).end(XMLTV);
    if (u.pathname === '/list.m3u') return res.writeHead(200).end(M3U);
    if (u.pathname === '/moved') return res.writeHead(302, { Location: 'http://127.0.0.1:1/elsewhere' }).end();
    if (u.pathname === '/huge') return res.writeHead(200).end('#EXTM3U\n' + 'x'.repeat(5000));
    res.writeHead(404).end(); });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${s.address().port}`;
  try { await run(origin, calls); } finally { await new Promise(r => s.close(r)); }
}
function setup(origin, buildOrigins, over = {}) {
  const kv = new MemoryStore(), credentials = new SessionCredentialStore();
  const registry = createSourceRegistry({ kv, credentials, networkAllowed: () => true, allowPrivateHttp: () => true, now: () => '2026-12-12T18:30:00Z' });
  const catalog = createCatalogService([{ id: 'lori', entries: [{ workKey: 'm:tmdb:45745', kind: 'movie', title: 'Sintel', titles: { en: 'Sintel' }, aliases: [], description: '', year: 2010, genres: [], people: [], posterUrl: null, rating: null, availability: 'playable', sourceCount: 1, lanes: ['catalog'], offers: [], series: null }], candidates: new Map(), report: [] }]);
  const feeds = [];
  const connector = createSourceConnector({ registry, credentials, kv, http: browserLibraryHttp(fetch, over.http ?? {}), catalog, buildOrigins: new Set(buildOrigins), allowPrivateHttp: () => true,
    nowMs: () => Date.parse('2026-12-12T18:30:00Z'), onLive: f => feeds.push(f) });
  return { kv, credentials, registry, catalog, connector, feeds };
}

test('W3: a server outside this package is never contacted; the owner must allow a listed one before anything is fetched', async () => {
  await servers(async (origin, calls) => {
    const out = setup(origin, []);
    const { source } = await out.registry.addXtream('Box', origin, 'bob', 'hunter2');
    assert.equal(await out.connector.status(source), 'not-in-build');
    assert.equal(await out.connector.approve(source.id), false, 'cannot approve a server the package does not list');
    assert.deepEqual(await out.connector.test(source.id), { ok: false, reason: 'NOT_IN_BUILD' });
    const listed = setup(origin, [origin]);
    const s2 = (await listed.registry.addXtream('Box', origin, 'bob', 'hunter2')).source;
    assert.equal(await listed.connector.status(s2), 'needs-approval');
    assert.deepEqual(await listed.connector.connect(s2.id), { ok: false, reason: 'NEEDS_APPROVAL' });
    assert.deepEqual(calls, [], 'no request before the owner said yes');
    assert.equal(await listed.connector.approve(s2.id), true);
    assert.equal(await listed.connector.status(s2), 'ready');
  });
});

test('W3/W4: Test source reports counts only; Connect joins films to known titles and feeds channels with the guide', async () => {
  await servers(async origin => {
    const o = setup(origin, [origin]);
    const { source } = await o.registry.addXtream('Box', origin, 'bob', 'hunter2');
    await o.connector.approve(source.id);
    const t = await o.connector.test(source.id);
    assert.deepEqual(t, { ok: true, summary: { movies: 2, series: 0, channels: 1, guide: true } });
    assert.ok(!JSON.stringify(t).includes('hunter2'));
    await o.connector.setGuideOffset(source.id, 60);
    const c = await o.connector.connect(source.id); assert.equal(c.ok, true);
    assert.equal(o.catalog.entries.filter(e => e.title === 'Sintel').length, 1, 'one Sintel tile');
    assert.deepEqual([...o.catalog.get('m:tmdb:45745').lanes].sort(), ['catalog', 'user']);
    const feed = o.feeds.at(-1)[0];
    assert.equal(feed.channels[0].name, 'Top Channel'); assert.match(feed.channels[0].url, /\/live\/bob\/hunter2\/11\./, 'the stream URL stays in memory for the player');
    const p = feed.guide.programmes.find(x => x.channelId === 'topchannel.al');
    assert.equal(new Date(p.startMs).toISOString(), '2026-12-12T19:00:00.000Z', 'guide moved by the owner\'s +60 min');
    const dump = JSON.stringify(await Promise.all((await o.kv.keys('')).map(async k => [k, await o.kv.get(k)])));
    assert.ok(!dump.includes('hunter2'), 'no secret in stored data (AC-SEC-3)');
    // AC-PRV-4: disabling removes its titles at once.
    o.connector.disconnect(source.id);
    assert.deepEqual([...o.catalog.get('m:tmdb:45745').lanes], ['catalog']); assert.equal(o.catalog.entries.some(e => e.title === 'Home Film'), false);
    assert.equal(o.feeds.at(-1).length, 0);
    // AC-PRV-5: removing deletes the secret and the approval.
    await o.connector.revoke(source.id); await o.registry.remove(source.id);
    assert.equal(await o.credentials.get(source.credentialRef), null);
  });
});

test('W3: an M3U playlist with its account in the address: channels load, the address is never reported', async () => {
  await servers(async origin => {
    const o = setup(origin, [origin]);
    const { source } = await o.registry.addM3u('List', `${origin}/list.m3u?username=bob&password=hunter2`);
    assert.ok(!source.display.includes('hunter2'), 'display form is redacted');
    await o.connector.approve(source.id);
    const r = await o.connector.connect(source.id);
    assert.deepEqual(r, { ok: true, summary: { movies: 0, series: 0, channels: 1, guide: false } });
    assert.equal(o.feeds.at(-1)[0].channels[0].url, 'https://cdn.example/rai1.m3u8');
  });
});

test('W3: the source transport refuses redirects and oversize answers', async () => {
  await servers(async origin => {
    const h = browserLibraryHttp(fetch, { maxBytes: 1000 });
    await assert.rejects(h(`${origin}/moved`), 'redirect refused');
    await assert.rejects(h(`${origin}/huge`), e => e.reason === 'TOO_LARGE');
  });
});

test('W4: guide matching by country tag, and time offset bounds', () => {
  assert.deepEqual(countryTag('IT| Rai 1'), { country: 'it', rest: 'Rai 1' }); assert.deepEqual(countryTag('Top Channel (AL)'), { country: 'al', rest: 'Top Channel' });
  const src = [{ id: 'g', priority: 0, channels: [{ id: 'rai1.it', name: 'Rai 1' }, { id: 'rai1.ch', name: 'Rai 1' }], coverageUntil: new Map([['rai1.it', 9e15], ['rai1.ch', 9e15]]) }];
  const r = matchEpg([{ id: 'a', name: 'IT| Rai 1', tvgId: null }, { id: 'b', name: 'Rai 1', tvgId: null }], src, { nowMs: 0 });
  assert.deepEqual(r.links.get('a'), { sourceId: 'g', guideId: 'rai1.it', method: 'country' });
  assert.equal(r.links.get('b'), undefined, 'without a country, two guide channels are ambiguous: no guess');
  const g = { ok: true, channels: [], programmes: [{ channelId: 'x', startMs: 0, stopMs: 1000, title: '', description: '' }], quarantined: [], truncated: false };
  assert.equal(shiftGuide(g, 30).programmes[0].startMs, 1800000); assert.equal(shiftGuide(g, 2000), g, 'beyond ±14 h: unchanged');
});
