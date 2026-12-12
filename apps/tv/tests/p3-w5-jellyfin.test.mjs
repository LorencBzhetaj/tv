// Package 3, W5: Jellyfin through the connector, against a FAKE loopback server. SIMULATED: no real Jellyfin, no TV.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loadTs } from './ts-load.mjs';
const { createSourceConnector } = await loadTs('src/sources/connector.ts');
const { createSourceRegistry } = await loadTs('src/sources/source-registry.ts');
const { browserLibraryHttp } = await loadTs('src/sources/http.ts');
const { createCatalogService } = await loadTs('src/app/catalog-service.ts');
const { gateCandidate } = await loadTs('src/resolver/gate.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const { SessionCredentialStore } = await loadTs('src/storage/credentials.ts');

const U = 'a'.repeat(32), TOKEN = 'T'.repeat(32), id = n => String(n).padStart(32, '0');
const film = n => ({ Id: id(n), Type: 'Movie', Name: 'Sintel', ProductionYear: 2010, ProviderIds: {}, MediaSources: [{ Id: id(n), Container: 'mp4', MediaStreams: [{ Type: 'Video', Height: 720 }] }] });
async function jellyfin(run) {
  const st = { approved: false, calls: [] };
  const s = http.createServer((req, res) => { let body = ''; req.on('data', d => { body += d; }); req.on('end', () => { const u = new URL(req.url, 'http://x'); st.calls.push(u.pathname);
    const j = v => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(v));
    if (u.pathname === '/QuickConnect/Initiate') return j({ Code: '482913', Secret: 'S'.repeat(64) });
    if (u.pathname === '/QuickConnect/Connect') return j({ Authenticated: st.approved });
    if (u.pathname === '/Users/AuthenticateWithQuickConnect') return j({ AccessToken: TOKEN, User: { Id: U } });
    if (u.pathname === '/Items') return (req.headers.authorization ?? '').includes(TOKEN) ? j({ Items: [film(1)], TotalRecordCount: 1 }) : res.writeHead(401).end();
    res.writeHead(404).end(); }); });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${s.address().port}`;
  try { await run(origin, st); } finally { await new Promise(r => s.close(r)); }
}
function setup(origin) {
  const kv = new MemoryStore(), credentials = new SessionCredentialStore();
  const registry = createSourceRegistry({ kv, credentials, networkAllowed: () => true, allowPrivateHttp: () => true, now: () => '2026-12-12T00:00:00Z' });
  const catalog = createCatalogService([{ id: 'lori', entries: [{ workKey: 'm:tmdb:45745', kind: 'movie', title: 'Sintel', titles: { en: 'Sintel' }, aliases: [], description: '', year: 2010, genres: [], people: [], posterUrl: null, rating: null, availability: 'playable', sourceCount: 1, lanes: ['catalog'], offers: [], series: null }], candidates: new Map(), report: [] }]);
  const waits = [];
  const connector = createSourceConnector({ registry, credentials, kv, http: browserLibraryHttp(fetch), catalog, buildOrigins: new Set([origin]), mediaOrigins: new Set(['https://jf.example']), allowPrivateHttp: () => true,
    nowMs: () => 0, randomId: () => 'dev1234567890abc', sleep: async (ms, sig) => { waits.push(ms); await new Promise(r => setTimeout(r, 1)); } });
  return { kv, credentials, registry, catalog, connector, waits };
}

test('W5: sign in with a code (no password typed), the library joins the same title, sign-out deletes the token', async () => {
  await jellyfin(async (origin, st) => {
    const o = setup(origin);
    const { source } = await o.registry.addJellyfin('Home', origin);
    assert.equal(await o.connector.status(source), 'needs-approval');
    assert.deepEqual(await o.connector.jellyfinSignIn(source.id, new AbortController().signal), { error: 'NEEDS_APPROVAL' });
    assert.deepEqual(st.calls, [], 'nothing contacted before the owner allowed the server');
    await o.connector.approve(source.id);
    assert.equal(await o.connector.status(source), 'needs-sign-in');
    const r = await o.connector.jellyfinSignIn(source.id, new AbortController().signal);
    assert.equal(r.code, '482913');
    setTimeout(() => { st.approved = true; }, 5);
    const done = await r.done;
    assert.deepEqual(done, { ok: true, summary: { movies: 1, series: 0, channels: 0, guide: false } });
    assert.equal(await o.connector.status(source), 'connected');
    assert.equal(o.catalog.entries.filter(e => e.title === 'Sintel').length, 1, 'joined by title and year');
    const [c] = o.catalog.candidates('m:tmdb:45745');
    assert.equal(c.providerId, source.id);
    // Gate: a connected source is known, its credential is present, media only inside the package's media origins.
    const ctx = { laneA: () => ({ eligible: true, reasons: [] }), userSource: x => o.connector.userSource(x), credentialAvailable: x => o.connector.credentialAvailable(x), userAddonsAllowed: false, revoked: { urls: new Set(), stableIds: new Set() }, countryAlpha3: null, formats: new Set(['mp4']) };
    assert.deepEqual(gateCandidate(c, ctx), { ok: false, reason: 'HTTP_PUBLIC_HOST' }, 'a plain-http stream is refused by the gate (P3-D not granted)');
    assert.deepEqual(gateCandidate({ ...c, url: 'https://jf.example/Videos/1/stream.mp4' }, ctx), { ok: true });
    assert.equal(o.connector.userSource('src-other'), null);
    await o.connector.signOut(source.id);
    assert.ok(!(await o.credentials.get(source.credentialRef)).includes(TOKEN), 'token deleted');
    assert.equal(await o.connector.status(source), 'needs-sign-in');
    assert.equal(o.connector.userSource(source.id), null);
  });
});

test('W5: a code nobody approves expires; Back cancels the wait', async () => {
  await jellyfin(async origin => {
    const o = setup(origin); const { source } = await o.registry.addJellyfin('Home', origin); await o.connector.approve(source.id);
    const ctl = new AbortController(); const r = await o.connector.jellyfinSignIn(source.id, ctl.signal);
    setTimeout(() => ctl.abort(), 5);
    assert.deepEqual(await r.done, { ok: false, reason: 'CANCELLED' });
    const r2 = await o.connector.jellyfinSignIn(source.id, new AbortController().signal);
    assert.deepEqual(await r2.done, { ok: false, reason: 'EXPIRED' }); assert.equal(o.waits.length > 50, true, 'bounded polling (5 min at 5 s)');
  });
});
