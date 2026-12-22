// Content Engine v2 extension, WorkKey identity, projection cache, storage ports, credentials and
// progress rules. Host-only; IndexedDB/WidgetData/KeyManager behaviour on the TV stays UNVERIFIED.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
import { core as content, fixture, withSeries, context, publicationSetup } from './content-fixtures.mjs';

const c = await loadTs('src/core/index.ts');

test('WorkKey: stable formats, strict parsing, no title-derived keys', () => {
  assert.equal(c.movieKey(278), 'm:tmdb:278');
  assert.equal(c.episodeKey(1396, 1, 2), 'e:tmdb:1396:1:2');
  assert.equal(c.channelKey('lori-live', 'euronews-en'), 'c:lori-live:euronews-en');
  assert.equal(c.userChannelKey('src1', 'tvg-123'), 'c:user:src1:tvg-123');
  assert.equal(c.providerWorkKey('movie', 'lori-archive', 'night_1968'), 'm:p:lori-archive:night_1968');
  for (const bad of ['m:tmdb:0', 'm:tmdb:abc', 'e:tmdb:1:1:0', 'x:tmdb:1', 'm:p:__proto__:a', 'Night of the Living Dead', '', 'm:tmdb:1:2'])
    assert.equal(c.parseWorkKey(bad), null, bad);
  assert.throws(() => c.movieKey(-1));
  assert.deepEqual(c.parseWorkKey('e:tmdb:1396:1:2').parts, ['1396', '1', '2']);
});

test('AliasTable re-maps without losing identity and refuses cycles and kind changes (AC-ID-3)', () => {
  const t = new c.AliasTable();
  t.set('m:p:lori-archive:night', 'm:tmdb:10331');
  assert.equal(t.resolve('m:p:lori-archive:night'), 'm:tmdb:10331');
  assert.throws(() => t.set('m:tmdb:10331', 'm:p:lori-archive:night'), /ALIAS_CYCLE/);
  assert.throws(() => t.set('m:tmdb:1', 's:tmdb:1'), /INVALID_ALIAS/);
});

test('v2 extension validates against a v1 catalog and rejects broken references', () => {
  const f = withSeries(fixture());
  const p = f.provider.id;
  const ext = c.emptyExtension();
  ext.WorkIdentity.push({ recordId: `${p}:series`, recordKind: 'Series', workKey: 's:tmdb:1396', externalIds: { tmdb: 1396, imdb: 'tt0903747' } });
  ext.WorkIdentity.push({ recordId: `${p}:episode`, recordKind: 'Episode', workKey: 'e:tmdb:1396:1:1', externalIds: { tmdb: null, imdb: null } });
  ext.MediaMeta.push({ recordId: `${p}:series`, releaseDate: '2008-01-20', runtimeMs: null, rating: { source: 'tmdb', value: 8.9, votes: 1000 }, originalLanguage: 'en', castIds: ['person-1'] });
  ext.Person.push({ id: 'person-1', externalIds: { tmdb: 17419 }, names: { en: 'Bryan Cranston' }, profileArtworkId: null });
  ext.Credit.push({ workKey: 's:tmdb:1396', personId: 'person-1', role: 'cast', character: 'Walter White', order: 0 });
  ext.SourceProfile.push({ sourceId: `${p}:mp4`, stableSourceId: 'stable-mp4', audioLanguages: ['en'], subtitles: [{ language: 'en', format: 'webvtt', url: 'https://media.example.org/en.vtt', default: true }], qualityLabel: '720p', refresh: 'static', origin: 'native' });
  ext.HandoffTarget.push({ workKey: 's:tmdb:1396', appId: 'AbCdEfGhIj.netflix', appName: 'Netflix', payloadKind: 'launch', regions: ['AL'], offerType: 'subscription', sourceRef: 'test:availability' });
  const ok = c.validateExtension(ext, f.data);
  assert.equal(ok.ok, true, JSON.stringify(ok.reasons));
  const bad = structuredClone(ext);
  bad.WorkIdentity[0].workKey = 's:tmdb:999';
  bad.Credit[0].personId = 'missing';
  bad.SourceProfile[0].subtitles[0].url = 'http://media.example.org/en.vtt';
  bad.SourceProfile[0].sourceId = 'unknown';
  const r = c.validateExtension(bad, f.data);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.includes('IDENTITY_TMDB_MISMATCH') && r.reasons.includes('CREDIT') && r.reasons.includes('PROFILE_SOURCE'), r.reasons.join());
  assert.equal(c.validateExtension({ schemaVersion: 1 }, f.data).ok, false);
});

test('control v2 carries only the DEC-32 kill switch', () => {
  assert.deepEqual(c.validateControlExtension({ schemaVersion: 2, userAddonsAllowed: false }), { ok: true, value: { schemaVersion: 2, userAddonsAllowed: false } });
  assert.equal(c.validateControlExtension({ schemaVersion: 2, userAddonsAllowed: 'no' }).ok, false);
  assert.equal(c.validateControlExtension({ schemaVersion: 2, userAddonsAllowed: true, extra: 1 }).ok, false);
});

test('projection cache reuses results until a catalog time boundary, then recomputes (N4)', () => {
  const s = publicationSetup(fixture());
  const cache = c.createProjectionCache(content.eligibleProjection);
  const ctx = context();
  const first = cache.get(s.data, s.registry, ctx);
  const again = cache.get(s.data, s.registry, { ...ctx });
  assert.equal(first, again);
  assert.equal(cache.computations(), 1);
  assert.equal(first.PlaybackSource.length > 0, true);
  // Programme ends at 01:00 → boundary; after it the projection is recomputed.
  const later = cache.get(s.data, s.registry, { ...ctx, now: '2026-01-01T02:00:00.000Z' });
  assert.equal(cache.computations(), 2);
  assert.equal(later.Programme.length, 0);
  cache.get(s.data, s.registry, { ...ctx, now: '2026-01-01T02:00:00.000Z', revokedSourceIds: ['test-provider:mp4'] });
  assert.equal(cache.computations(), 3, 'revocations always recompute');
  cache.get(s.data, s.registry, ctx);
  assert.equal(cache.computations(), 4, 'a clock that moved backwards recomputes');
});

test('stores: per-profile progress and lists keyed by WorkKey; control state never rolls back', async () => {
  const st = c.createStores(new c.MemoryStore());
  await st.progress.put('default', { workKey: 'm:tmdb:278', positionMs: 1000, durationMs: 10, state: 'started', updatedAt: '2026-01-01T00:00:00Z', lastSourceStableId: 'a' });
  await st.progress.put('default', { workKey: 'm:tmdb:278', positionMs: 2000, durationMs: 10, state: 'started', updatedAt: '2026-01-01T00:01:00Z', lastSourceStableId: 'b' });
  assert.equal((await st.progress.all('default')).length, 1, 'one history across providers (AC-PRG-1)');
  assert.equal((await st.progress.all('kids')).length, 0);
  await assert.rejects(st.progress.put('default', { workKey: 'Movie title' }), /INVALID_WORKKEY/);
  await st.watchlist.add('default', 'm:tmdb:278', '2026-01-01T00:00:00Z');
  assert.equal(await st.watchlist.has('default', 'm:tmdb:278'), true);
  assert.equal(await st.favorites.has('default', 'm:tmdb:278'), false, 'favorites stay separate (AC-WL-3)');
  assert.equal(await st.control.accept({ policySequence: 5, userAddonsAllowed: false, revokedProviderIds: [], revokedSourceIds: [], verifiedAt: 'x' }), true);
  assert.equal(await st.control.accept({ policySequence: 4, userAddonsAllowed: true, revokedProviderIds: [], revokedSourceIds: [], verifiedAt: 'y' }), false);
  assert.equal((await st.control.get()).userAddonsAllowed, false);
  await st.health.failure('s1', 'NATIVE_ERROR', '2026-01-01T00:00:00Z');
  await st.health.success('s1', '2026-01-01T00:05:00Z');
  assert.deepEqual((await st.health.get('s1')).failures, []);
});

test('credential lifecycle: removed session handles and bearer URLs cannot leak through diagnostics', async () => {
  const h = 'cred-abcdefgh', store = new c.SessionCredentialStore();
  await store.put(h, 'fixture-only');
  assert.equal(await new c.SessionCredentialStore().get(h), null);
  await store.remove(h);
  assert.equal(await store.get(h), null);
  for (const url of ['https://a.test/path/fixture-only/video?opaque=fixture-only#fixture-only', 'data:,fixture-only',
    'https://a.test/series/fixture-only/fixture-only/123.mp4?ticket=fixture-only']) assert.ok(!c.redactUrl(url).includes('fixture-only'));
});

test('credentials: handles only, session fallback without S1 evidence, URL redaction', async () => {
  const store = c.selectCredentialStore({ widgetData: false, keyManager: false }, { webapis: { widgetdata: { write() {}, read() {}, remove() {} } } });
  assert.equal(store.kind, 'session');
  assert.equal(store.persistent, false);
  const h = c.newCredentialHandle(n => new Uint8Array(n).fill(7));
  await store.put(h, 'secret');
  assert.equal(await store.get(h), 'secret');
  await assert.rejects(store.put('user:pass', 'x'), /INVALID_HANDLE/);
  const written = new Map();
  const wd = c.selectCredentialStore({ widgetData: true, keyManager: false }, { webapis: { widgetdata: { write: (k, v) => written.set(k, v), read: k => written.get(k) ?? '', remove: k => written.delete(k) } } });
  assert.equal(wd.kind, 'widgetdata');
  await wd.put(h, 'tok'); assert.equal(await wd.get(h), 'tok'); await wd.remove(h); assert.equal(await wd.get(h), null);
  assert.equal(c.redactUrl('http://srv.example:8080/live/alice/s3cret/123.m3u8'), 'http://srv.example:8080/live/%3Credacted%3E/%3Credacted%3E/123.m3u8');
  assert.doesNotMatch(c.redactUrl('https://srv.example/get.php?username=alice&password=s3cret&type=m3u'), /alice|s3cret/);
  assert.doesNotMatch(c.redactUrl('https://bob:pw@srv.example/x'), /bob|pw@/);
});

test('progress rules: started, completed, resume −10 s, Continue Watching with next episode', () => {
  assert.equal(c.progressState(110000, 6000000), 'none');
  assert.equal(c.progressState(190000, 6000000), 'started', 'over 2 min (AC-PRG-2)');
  assert.equal(c.progressState(40000, 1200000), 'started', 'over 3 %');
  assert.equal(c.progressState(5460000, 6000000), 'completed', '≥ 90 % (AC-PRG-3)');
  assert.equal(c.resumePosition({ state: 'started', positionMs: 2550000 }), 2540000, 'AC-PRG-4');
  const eps = [1, 2, 3, 4].map(n => ({ workKey: `e:tmdb:1:1:${n}`, seriesKey: 's:tmdb:1', season: 1, number: n, eligible: n !== 4 }));
  const records = [
    { workKey: 'e:tmdb:1:1:3', positionMs: 0, durationMs: 0, state: 'completed', updatedAt: '2026-01-02T00:00:00Z', lastSourceStableId: null },
    { workKey: 'm:tmdb:278', positionMs: 600000, durationMs: 8000000, state: 'started', updatedAt: '2026-01-01T00:00:00Z', lastSourceStableId: null },
  ];
  const cw = c.continueWatching(records, eps, '2026-01-03T00:00:00Z');
  assert.deepEqual(cw.map(e => [e.workKey, e.kind]), [['m:tmdb:278', 'resume']], 'episode 4 is ineligible, so no next entry');
  eps[3].eligible = true;
  assert.deepEqual(c.continueWatching(records, eps, '2026-01-03T00:00:00Z')[0], { workKey: 'e:tmdb:1:1:4', kind: 'next', positionMs: 0, updatedAt: '2026-01-02T00:00:00Z' });
  assert.equal(c.continueWatching(records, eps, '2026-01-03T00:00:00Z', new Set(['s:tmdb:1'])).length, 1, 'removed from Continue');
});

test('autoplay (DEC-11/27): Off by default gives Up next; countdown only when every condition holds', () => {
  const next = { workKey: 'e:tmdb:1:1:2', seriesKey: 's:tmdb:1', season: 1, number: 2, eligible: true };
  const base = { enabled: false, contentKind: 'episode', completed: true, endOfStream: true, playerPlaying: true, appVisible: true, sleepTimerExpired: false, next, pinRequired: false, chainCount: 0 };
  assert.equal(c.autoplayDecision(base).action, 'up-next');
  assert.deepEqual(c.autoplayDecision({ ...base, enabled: true }), { action: 'countdown', ms: 10000 });
  for (const change of [{ contentKind: 'movie' }, { contentKind: 'live' }, { next: null }]) assert.equal(c.autoplayDecision({ ...base, enabled: true, ...change }).action, 'none');
  for (const change of [{ appVisible: false }, { sleepTimerExpired: true }, { pinRequired: true }, { playerPlaying: false }]) assert.equal(c.autoplayDecision({ ...base, enabled: true, ...change }).action, 'up-next');
  assert.equal(c.autoplayDecision({ ...base, enabled: true, completed: false }).action, 'none');
  assert.equal(c.autoplayDecision({ ...base, enabled: true, chainCount: 3 }).action, 'still-watching');
});
