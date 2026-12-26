// Development identity entry ("LORI TV Dev", plan M1/M2). Same frame and screens as production plus:
//  - the packaged test clip (played from inside the package: media-src 'self', no network);
//  - the bundled LORI catalog, accepted with its TEST-ONLY signature because this build allows it.
//    Production trust rejects that signature (catalog-service tests), so the key never becomes a
//    production trust anchor. Rights-pending titles stay metadata-only and no media origin is approved;
//  - the AVPlay session controller on the TV, or an HTML5 <video> stand-in in a desktop browser.
import { mountFrame, type FrameApi } from './frame';
import type { WorkKey } from './identity/work-key';
import type { DiscoveryRun } from './providers/discovery';
import { nextPreset, presetLabel, readSubtitlePriority, saveSubtitlePriority } from './player/subtitle-priority';
import type { AppServices } from './app/screens';
import type { PreferenceStorage } from './preferences';
import { TMDB_NOTICE } from './content/tmdb-part';
import { combineFeeds, createPackagedFeed, packagedReader, parsePackagedIndex, type PackagedIndex } from './content/packaged-catalog';
import { BENCH_LIMIT_KEY, limitTmdbDoc, validBenchLimit } from './content/bench-limit';
import { createCatalogService, loadBundledCatalog, localClips, localSeries, type CatalogPart } from './app/catalog-service';
import { html5AvPlay } from './app/html5-port';
import { mediaOriginApproved } from './app/playback';
import type { PlayerHost } from './app/player-view';
import { createSessionController, platformAvPlay } from './player/index';
import { browserNetwork } from './net/backoff';
import { createMediaPreflight } from './net/media-preflight';
import { fetchSidecar } from './player/sidecar-subtitles';
import { S1_POLICY } from './player/config';
import { openStorage, unreadableStore } from './storage/startup';
import { translate } from './locales';
import { createStores } from './storage/stores';
import { createHandoff, tizenAppCatalog } from './home/handoff';
import { createAppsService } from './home/apps-service';
import { createRecentSearches } from './search/index';
import { sha256Text } from './util/sha256';
import { secureHex } from './util/secure-random';
import { createLiveService } from './live/live-service';
import { createEngineRouter } from './player/engine-router';
import { applyLineup } from './live/lineup';
import { syntheticLive } from './live/synthetic-fixture';
import { sportsFixture } from './sports/sports-fixture';
import { watchFixture } from './content/watch-fixture';
import { loadGuides } from './live/live-loader';
import { createSourceRegistry } from './sources/source-registry';
import { createProfileService, guardActions, RestrictedError } from './profiles/profile-service';
import { selectCredentialStore } from './storage/credentials';
import { readPreferences } from './preferences';
import { mountRelayBridge } from './remote/relay-dom';
import type { RelaySaved } from './remote/relay-client';
import { ProviderEngine } from './providers/contracts';
import { startProviderControl } from './providers/registry-recovery';
import { createCatalogFeed, dynamicCapacity } from './app/catalog-feed';
import { createCatalogClient } from './content/catalog-client';
import { createCatalogTransport } from './content/catalog-transport';
import { importAnchor } from './content/catalog-trust';
import { createDiscovery } from './providers/discovery';
import { createTitleLinkStore } from './catalog/title-match';
import { createSourceConnector, type LiveFeed } from './sources/connector';
import { browserLibraryHttp } from './sources/http';
import { createUserAddons } from './addons/user-addons';
import { fetchAddonTransport } from './addons/fetch-transport';
import { platformScreenSaver } from './player/screen-saver';
import { createFixtureNetwork, type ProviderFixtures } from './sources/fixture-network';
import type { LibraryHttp } from './sources/user-library';
import type { AddonTransport } from './addons/stremio-client';
import type { LiveChannelInput, LiveGuideInput } from './live/live-service';

declare const __LORI_BUNDLED_CATALOG__: string;
/** Signed dev lineup publication (test-only signature), or null. */
declare const __LORI_BUNDLED_LINEUP__: string;
/** True when the package carries the starter catalog as files (`build-dev-stage.mjs --catalog <dir>`, data/*.json). */
declare const __LORI_PACKAGED_CATALOG__: boolean;
/** LORI Remote relay origin. Empty (the default) removes the relay client from the bundle entirely.
 *  Set only by `LORI_REMOTE_RELAY=<origin> node scripts/build-dev-stage.mjs`; production never has it. */
declare const __LORI_REMOTE_RELAY__: string;
interface TizenFs { filesystem?: { toURI(path: string): string } }
const CLIP = 'media/lori-test-clip.mp4', TRACKS = 'media/lori-tracks-test.mp4', TRACKS_SRT = 'media/lori-tracks-test.srt';
/** Media origins of the build's network profile (scripts/net-profile.mjs): the same list as the CSP and <access>.
 *  Empty in the default offline Dev build; set only from an owner-approved profile (DEC-24 option 1, DEC-29). */
declare const __LORI_MEDIA_ORIGINS__: string;
/** True only for a stage built from an owner-approved network profile; false removes every network call from the bundle. */
declare const __LORI_NETWORKED__: boolean;
const BUILD_MEDIA_ORIGINS = new Set<string>(JSON.parse(__LORI_MEDIA_ORIGINS__) as string[]);
/** Signed provider registry publication (Manager format; test-only signature in Dev builds), or null. */
declare const __LORI_BUNDLED_REGISTRY__: string;
/** Catalog service of a PC preview (`--serve --catalog-service <file>`): origin and public key. 'null' otherwise; package-dev.mjs cannot set it. */
declare const __LORI_CATALOG_SERVICE__: { origin: string; keyId: string; publicJwk: JsonWebKey } | null;
/** Package 3, W3/W6: servers whose API the app may read (the owner's sources, add-ons), from the approved profile. Empty by default. */
declare const __LORI_API_ORIGINS__: string;
const APPROVED_API_ORIGINS = new Set<string>(JSON.parse(__LORI_API_ORIGINS__) as string[]);
/** SIMULATED provider fixtures (--provider-fixtures only; 'null' otherwise). Answered inside the app; never real acceptance. */
declare const __LORI_PROVIDER_FIXTURES__: string;
const PROVIDER_FIXTURES = JSON.parse(__LORI_PROVIDER_FIXTURES__) as ProviderFixtures | null;

async function start(): Promise<void> {
  const bootStatus = document.getElementById('boot-status'), host = document.getElementById('app');
  if (!bootStatus || !host) throw new Error('Required boot elements are missing.');
  let storage: PreferenceStorage | undefined;
  try { storage = window.localStorage; } catch { /* Session-only preferences remain usable. */ }
  // B5: the catalog index is a package file, read while the rest starts; details and seasons are read when opened.
  const readPackaged = __LORI_PACKAGED_CATALOG__ ? packagedReader(p => fetch(p, { credentials: 'omit', redirect: 'error' })) : null;
  const indexText = readPackaged ? readPackaged('index.json').catch(() => null) : Promise.resolve(null);
  // Nothing is mounted until the saved data answered. When it does not, the session is restricted (unknown is never "adult")
  // and the provider registry is treated as unreadable, so a revoked provider cannot return through an empty store.
  const saved = await openStorage({ factory: window.indexedDB, onSlow: () => { bootStatus.textContent = translate(readPreferences(storage).locale, 'storageSlow'); } });
  const kv = saved.kv, unread = saved.state === 'unavailable';

  // 3B: the signed provider registry is applied before any source, add-on or catalog file. It only narrows this package's origins.
  const providers = await startProviderControl({ kv: unread ? unreadableStore : kv, trust: { allowTestSignature: true, anchors: new Map(), sha256: sha256Text }, nowMs: () => Date.now(), build: { apiOrigins: APPROVED_API_ORIGINS, mediaOrigins: BUILD_MEDIA_ORIGINS } });
  const bundledRegistry = JSON.parse(__LORI_BUNDLED_REGISTRY__) as Record<string, string> | null;
  let registryStatus = await providers.accept(bundledRegistry);
  // A failed write is tried again here: the catalog below reads the allowed servers once. Afterwards the next start repairs it.
  for (let i = 0; i < 2 && providers.locked && !unread; i++) { await new Promise(r => setTimeout(r, 250)); registryStatus = await providers.accept(bundledRegistry); }
  if (registryStatus.startsWith('rejected')) console.warn('Provider registry not applied:', registryStatus);
  const APPROVED_MEDIA_ORIGINS: ReadonlySet<string> = providers.mediaAllowed(BUILD_MEDIA_ORIGINS);
  const registryBlocks = (origin: string) => providers.blocked(origin, 'api') !== null;

  const native = platformAvPlay(window as never);
  const tizen = (window as unknown as { tizen?: TizenFs }).tizen;
  const packaged = (p: string) => (native && tizen?.filesystem ? tizen.filesystem.toURI(`wgt-package/${p}`) : p);
  const clipUri = packaged(CLIP), tracksUri = packaged(TRACKS), srtUri = packaged(TRACKS_SRT);
  const parts: CatalogPart[] = [localClips([
    { id: 'lori-test-clip', title: 'LORI Test Clip', description: 'Generated test pattern (CC0) with a public-domain tone. 12 seconds, H.264/AAC, packaged with the app.', year: 2026, genres: ['Test'], uri: clipUri },
    { id: 'lori-tracks-test', title: 'LORI Track Test', description: 'Synthetic 60-second clip (CC0): English and Albanian audio tones and English subtitles, for audio, subtitle and resume checks.', year: 2026, genres: ['Test'], uri: tracksUri, subtitles: [{ language: 'eng', uri: srtUri }] },
  ]), localSeries([{ id: 'lori-test-series', title: 'LORI Test Series [Test]', description: 'Test series: three episodes made from the packaged CC0 clips, for episode play, resume, next episode and Continue Watching checks. Not a real series.', year: 2026, genres: ['Test'],
    episodes: [{ season: 1, number: 1, title: 'Pattern', uri: clipUri }, { season: 1, number: 2, title: 'Tracks', uri: tracksUri, subtitles: [{ language: 'eng', uri: srtUri }] }, { season: 1, number: 3, title: 'Pattern again', uri: clipUri }] }])];
  const bundled = await loadBundledCatalog({ files: JSON.parse(__LORI_BUNDLED_CATALOG__) as Record<string, string> }, { allowTestSignature: true, approvedMediaOrigins: APPROVED_MEDIA_ORIGINS, sha256: sha256Text });
  if (bundled.ok) parts.push(bundled.part); else console.warn('Bundled catalog rejected:', bundled.reason);
  // Metadata only, after the source parts: it fills gaps and adds discovery rails, never sources.
  // B4 benchmark (Dev only): a stored size limit trims the packaged TMDB file; boot timings are exposed for the TV tool.
  const benchLimit = validBenchLimit(await kv.get<number>(BENCH_LIMIT_KEY).catch(() => undefined)), bench = { limit: benchLimit, tmdbWorks: 0, parseMs: 0, catalogMs: 0, readyMs: 0 };
  (window as unknown as { __loriBench?: typeof bench }).__loriBench = bench;
  let packagedIndex: PackagedIndex | null = null;
  const text = await indexText, t0 = performance.now();
  if (text !== null) {
    const r = parsePackagedIndex(text, Date.now(), benchLimit ? d => limitTmdbDoc(d, benchLimit) : undefined);
    bench.parseMs = Math.round(performance.now() - t0);
    if (r.ok) { packagedIndex = r.index; bench.tmdbWorks = r.index.part.entries.length; parts.push({ ...r.index.part, attribution: [TMDB_NOTICE] }); } else console.warn('Packaged catalog rejected:', r.reason);
  } else if (readPackaged) console.warn('Packaged catalog missing');

  const mediaApproved: ReadonlySet<string> = new Set([...APPROVED_MEDIA_ORIGINS, clipUri, tracksUri, srtUri]);
  let surface: HTMLElement, port;
  if (native) { const object = document.createElement('object'); object.type = 'application/avplayer'; surface = object; port = native; }
  else { const video = document.createElement('video'); video.playsInline = true; video.preload = 'none'; surface = video; port = html5AvPlay(video); }
  // Dual-engine integration point: the router picks the engine per start. Shaka is not bundled and the flag is off (DEC-24), so every start goes to AVPlay.
  // Networked Dev (package 2): every remote URL is preflighted (entry, final URL after redirects, HLS children) because
  // AVPlay ignores CSP and <access>; sidecar subtitles are fetched without credentials and refuse redirects.
  const remoteOnly = (url: string) => { try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password && APPROVED_MEDIA_ORIGINS.has(u.origin); } catch { return false; } };
  const networked = __LORI_NETWORKED__ && APPROVED_MEDIA_ORIGINS.size > 0 ? {
    preflight: createMediaPreflight({ fetch: (u, init) => fetch(u, init), gateOpen: () => true, allowed: remoteOnly, revoked: () => false }),
    loadSidecar: (url: string) => (remoteOnly(url) ? fetchSidecar(url, (u, init) => fetch(u, init)) : Promise.resolve(null)),
  } : null;
  const avplay = createSessionController(port, { rect: () => [0, 0, 1920, 1080], policy: S1_POLICY, allowUrl: url => mediaOriginApproved(url, mediaApproved), ...(networked ? { loadSidecar: networked.loadSidecar } : {}) });
  const engineLearning = createStores(kv).learning;
  const player: PlayerHost = { controller: createEngineRouter({ avplay, shaka: null, capabilities: () => ({ shakaEnabled: false, mse: typeof MediaSource !== 'undefined', codecs: {}, tsTransmuxOk: false }),
    stats: { get: () => engineLearning.engines(), put: s => engineLearning.putEngines(s) } }), surface, network: browserNetwork(window), screenSaver: platformScreenSaver(), preflight: networked?.preflight ?? null };
  // R3 network changes reach the controller (bounded by NETWORK_REOPENS); offline results recover in the player view.
  window.addEventListener('offline', () => player.controller.notifyNetwork(false));
  window.addEventListener('online', () => player.controller.notifyNetwork(true));

  // M4: synthetic Live TV until a legal live source is chosen (DEC-30); clearly labelled in the UI.
  const fixture = syntheticLive({ clipUrl: clipUri, tracksUrl: tracksUri, nowMs: Date.now() });
  // Guides go through the persistent guide cache: fresh data replaces it atomically, otherwise last-known-good.
  const { guides } = await loadGuides(kv, [{ id: 'synthetic', priority: 0, fresh: () => fixture.guide }], { nowMs: () => Date.now() });
  // Roadmap 12b: a signed Manager lineup (dev: test-only signature) names, orders and groups the channels the TV holds.
  // Verified, anti-rollback against the last accepted sequence, joined with TV-held streams; any failure keeps the fixture channels.
  const held = new Map(fixture.channels.map(c => [c.id, c.url]));
  const lineup = await applyLineup(JSON.parse(__LORI_BUNDLED_LINEUP__) as Record<string, string> | null, { allowTestSignature: true, anchors: new Map(), sha256: sha256Text },
    { nowMs: Date.now(), lastSequence: (await kv.get<number>('lineup/sequence').catch(() => undefined)) ?? null, current: fixture.channels, stream: c => (c.sourceId === 'synthetic' ? held.get(c.id) ?? null : null) });
  if (lineup.status === 'applied' && lineup.sequence !== null) await kv.put('lineup/sequence', lineup.sequence).catch(() => undefined); else if (lineup.status !== 'none') console.warn('Lineup not applied:', lineup.status);
  const baseLive = { channels: lineup.channels, guides, playable: (url: string) => mediaOriginApproved(url, mediaApproved), ...(lineup.manual ? { merge: { manual: lineup.manual } } : {}) };
  const live = createLiveService({ ...baseLive, origin: 'synthetic' });
  /** W4: the owner's channels and guides join the lineup; a stream outside this package's media origins is listed but not playable. */
  const liveWith = (feeds: LiveFeed[]) => {
    if (!feeds.length) return createLiveService({ ...baseLive, origin: 'synthetic' });
    const channels: LiveChannelInput[] = [...baseLive.channels, ...feeds.flatMap(f => f.channels.map(c => ({ id: `${f.sourceId}~${c.id}`, name: c.name, url: c.url, group: c.group, tvgId: c.tvgId })))];
    const userGuides: LiveGuideInput[] = feeds.flatMap((f, i) => (f.guide ? [{ id: f.sourceId, priority: 10 + i, guide: f.guide }] : []));
    return createLiveService({ ...baseLive, channels, guides: [...guides, ...userGuides], origin: 'user' });
  };
  // M5: the user's own sources are saved but never fetched or played: this build's network gate is closed
  // (connect-src 'none', no internet privilege). Credentials go to KeyManager (S1 H9; keymanager privilege
  // approved for the dev identity 2026-12-03); session memory if it is unavailable.
  const credentials = selectCredentialStore({ widgetData: false, keyManager: true }, window as never);
  const sourceRegistry = createSourceRegistry({ kv, credentials, networkAllowed: () => APPROVED_API_ORIGINS.size > 0 || !!PROVIDER_FIXTURES, allowPrivateHttp: () => false, now: () => new Date().toISOString() });
  // M7 profiles and parental PIN (ADR-006, accepted 2026-12-03): every store follows the active profile.
  // Salt and ids come only from Web Crypto; without it these calls throw and the action fails closed.
  const profiles = await createProfileService({ kv, sha256: sha256Text, now: () => Date.now(), randomId: () => secureHex(5), randomSalt: () => secureHex(16), trusted: !unread });
  // Parental control sits inside the actions: a kids (or unknown) session cannot add, change, approve, connect or remove a
  // source or add-on, nor open another app, whichever screen, remote or link asks.
  const restricted = () => profiles.restricted();
  const sources = guardActions(sourceRegistry, restricted, ['addM3u', 'addXtream', 'addJellyfin', 'setSecret', 'setEnabled', 'remove'],
    a => (a === 'addM3u' || a === 'addXtream' || a === 'addJellyfin' ? Promise.resolve({ ok: false, error: 'RESTRICTED' }) : Promise.reject(new RestrictedError())));
  // E6 LORI Home apps: installed-app list and explicit launch (application.info/launch, dev identity).
  const appPort = tizenAppCatalog(window as never), handoff = guardActions(createHandoff(appPort), restricted, ['open', 'openByName', 'trailer', 'openMirroring'], () => Promise.resolve({ ok: false, reason: 'RESTRICTED' }));
  const apps = appPort ? guardActions(createAppsService({ port: appPort, kv, selfId: 'LoriDv0001.LORITVDev', profileId: () => profiles.activeId() }), restricted, ['launch'], () => Promise.resolve({ ok: false, reason: 'RESTRICTED' })) : null;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { apps?.refresh(); handoff.refresh(); } });
  { const wf = watchFixture(); if (wf) parts.push(wf); } // labelled Where to Watch test data (Dev only)
  const titleLinks = createTitleLinkStore(kv);
  const savedLinks = await titleLinks.load().catch(() => null);
  const c0 = performance.now();
  const catalog = createCatalogService(parts, [], savedLinks ? { links: savedLinks } : {});
  bench.catalogMs = Math.round(performance.now() - c0);
  const packagedFeed = packagedIndex && readPackaged ? createPackagedFeed({ read: readPackaged, catalog, index: packagedIndex }) : null;
  // Catalog service: rows, search and titles beyond the packaged ones. Only a PC preview sets it until a host is approved (DEC-19/24).
  const refreshRows = { run: () => {} };
  const catalogClient = __LORI_CATALOG_SERVICE__ ? createCatalogClient({ origin: __LORI_CATALOG_SERVICE__.origin, kv, nowMs: () => Date.now(), onUpdate: () => refreshRows.run(),
    trust: { allowTestSignature: false, anchors: new Map([[__LORI_CATALOG_SERVICE__.keyId, await importAnchor(__LORI_CATALOG_SERVICE__.publicJwk)]]), sha256: sha256Text },
    transport: createCatalogTransport({ origin: __LORI_CATALOG_SERVICE__.origin, fetch: (u, init) => fetch(u, init), gateOpen: () => true }) }) : null;
  /** Titles of the active profile that must stay known: its watchlist, favourites and what it is watching (an episode counts as its series). */
  const ownTitles = async (): Promise<Set<WorkKey>> => {
    const p = profiles.activeId(), stores = createStores(kv), [w, l, r] = await Promise.all([stores.watchlist.all(p), stores.favorites.all(p), stores.progress.all(p)]);
    return new Set([...r.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), ...w, ...l].map(x => { const m = /^e:tmdb:(\d+):/.exec(x.workKey); return (m ? `s:tmdb:${m[1]}` : x.workKey) as WorkKey; }));
  };
  const remoteFeed = catalogClient ? createCatalogFeed({ client: catalogClient, catalog, protect: ownTitles, maxWorks: dynamicCapacity(packagedIndex?.part.entries.length ?? 0) }) : null;
  // Package 3, W1: Play asks every source at once. Lane A and attached libraries come from the catalog; providers
  // registered in the engine (user add-ons, W6) answer within the discovery limit or are left out.
  const providerEngine = new ProviderEngine();
  const discovery = createDiscovery({ engine: providerEngine, local: k => catalog.candidates(k) });
  // 3B "Look for a source": the answer found on the Details screen is handed to the Play that follows it (once,
  // within 30 s), so the owner's sources are not asked twice for the same press.
  let found: { key: WorkKey; at: number; run: DiscoveryRun; detach(): void } | undefined;
  player.beginDiscovery = k => {
    const hit = found;
    found = undefined;
    hit?.detach();
    if (hit && hit.key === k && Date.now() - hit.at < 30000) return hit.run;
    hit?.run.cancel();
    return discovery.begin(k);
  };
  const findSources = async (k: WorkKey, signal?: AbortSignal) => {
    found?.detach();
    found?.run.cancel();
    const run = discovery.begin(k);
    const cancel = () => { run.cancel(); if (found?.run === run) found = undefined; };
    found = { key: k, at: Date.now(), run, detach: () => signal?.removeEventListener('abort', cancel) };
    signal?.addEventListener('abort', cancel, { once: true });
    const list = await run.ready;
    return found?.run === run ? list.length : 0;
  };
  const canDiscover = (k: WorkKey) => providerEngine.resolvers(k).some(p => p.descriptor.lane !== 'handoff');
  let subtitleOrder = readSubtitlePriority(storage);
  const subtitles = { get: () => subtitleOrder, next: () => { subtitleOrder = nextPreset(subtitleOrder); saveSubtitlePriority(storage, subtitleOrder); return subtitleOrder; }, label: presetLabel };
  let frameApi: FrameApi | null = null;
  // W3: saved sources connect only when this package lists their server and the owner allowed it on the TV.
  // Fixture builds add the four simulated origins; requests to them are answered inside the app and never sent.
  const fixtures = PROVIDER_FIXTURES ? createFixtureNetwork(PROVIDER_FIXTURES, { nowMs: () => Date.now() }) : null;
  // Fixture builds only: the TV test tools read the simulated providers' request log (origins, paths, query names; no values).
  if (fixtures) (window as unknown as { __loriFixtures?: { log: unknown[] } }).__loriFixtures = { log: fixtures.log };
  // Real transports exist only in networked builds (the define removes them otherwise: an offline Dev stage has no fetch).
  const realHttp: LibraryHttp | null = __LORI_NETWORKED__ ? browserLibraryHttp((u, i) => fetch(u, i)) : null;
  const realAddons: AddonTransport | null = __LORI_NETWORKED__ ? fetchAddonTransport((u, i) => fetch(u, i)) : null;
  const refuse = () => Promise.reject(new Error('NETWORK_GATE_CLOSED'));
  const sourceHttp: LibraryHttp = (u, i) => (fixtures && fixtures.origins.has(new URL(u).origin) ? fixtures.http(u, i) : realHttp ? realHttp(u, i) : refuse());
  const addonTransport: AddonTransport = { get: (u, l) => (fixtures && fixtures.origins.has(new URL(u).origin) ? fixtures.addon.get(u, l) : realAddons ? realAddons.get(u, l) : refuse()) };
  const sourceOrigins = new Set([...APPROVED_API_ORIGINS, ...(fixtures?.origins ?? [])]);
  const sourcesOn = (__LORI_NETWORKED__ && APPROVED_API_ORIGINS.size > 0) || !!fixtures;
  const connector = sourcesOn ? createSourceConnector({ registry: sourceRegistry, credentials, kv, http: sourceHttp, catalog,
    buildOrigins: sourceOrigins, registryBlocks, mediaOrigins: APPROVED_MEDIA_ORIGINS, allowPrivateHttp: () => false, nowMs: () => Date.now(), randomId: () => secureHex(16), onLive: feeds => { services.live = liveWith(feeds); }, subtitlePriority: () => subtitleOrder }) : null;
  // W6: user add-ons, registered in the provider engine; off unless the signed control and the owner's switch allow them.
  const addons = sourcesOn ? createUserAddons({ kv, credentials, engine: providerEngine, transport: addonTransport,
    buildOrigins: sourceOrigins, registryBlocks, mediaOrigins: APPROVED_MEDIA_ORIGINS, controlAllows: () => catalog.userAddonsAllowed, imdbOf: k => catalog.imdbOf(k), now: () => new Date().toISOString(), subtitlePriority: () => subtitleOrder }) : null;
  player.userSource = id => connector?.userSource(id) ?? addons?.userSource(id) ?? null;
  player.credentialAvailable = ref => connector?.credentialAvailable(ref) ?? false;
  if (connector) player.resolveSource = (c, x) => connector.resolve(c, x);
  player.userAddonsAllowed = () => addons?.allowed() ?? false;
  const services: AppServices = { build: 'dev', online: __LORI_NETWORKED__, live, lineup: { status: lineup.status, sequence: lineup.sequence, channels: lineup.status === 'applied' ? lineup.channels.length : 0, scheme: lineup.scheme }, sports: () => sportsFixture(Date.now()), sources, profiles, apps, handoff, restart: () => window.location.reload(), catalog, feed: combineFeeds(packagedFeed, remoteFeed), imageOrigin: __LORI_CATALOG_SERVICE__?.origin ?? null, providers, stores: createStores(kv), recent: createRecentSearches(kv), persistent: saved.state === 'persistent' && saved.writable, mediaApproved,
    titleLinks,
    connector: connector && guardActions(connector, restricted, ['approve', 'revoke', 'test', 'connect', 'disconnect', 'jellyfinSignIn', 'signOut', 'setGuideOffset']),
    addons: addons && guardActions(addons, restricted, ['setSwitch', 'add', 'approve', 'setEnabled', 'remove', 'connect']), findSources, canDiscover, subtitles, ...(fixtures ? { fixtureNotice: fixtures.notice } : {}), profileId: () => profiles.activeId(), now: () => new Date().toISOString() };
  mountFrame(host, services, { storage, player, optionalKeys: ['ChannelUp', 'ChannelDown', 'MediaPlayPause', 'MediaPlay', 'MediaPause', ...(__LORI_REMOTE_RELAY__ ? ['ColorF2Yellow'] : [])], expose: api => { frameApi = api; (bench as { buildAll?: () => void }).buildAll = () => api.buildAll(); } });
  // LORI Remote (dev flag only). The network gate stays closed (connect-src 'none') until DEC-24.
  if (__LORI_REMOTE_RELAY__) {
    const frameEl = host.querySelector<HTMLElement>('.app-frame');
    // Session recovery: the relay TV token and approved phones live in the credential store (KeyManager on the TV).
    const RELAY_HANDLE = 'cred-loriremoterelay';
    const persist = {
      load: async () => { const raw = await credentials.get(RELAY_HANDLE).catch(() => null); try { return raw ? JSON.parse(raw) as RelaySaved : null; } catch { return null; } },
      save: async (v: RelaySaved | null) => { if (v) await credentials.put(RELAY_HANDLE, JSON.stringify(v)); else await credentials.remove(RELAY_HANDLE).catch(() => undefined); },
    };
    if (frameEl) mountRelayBridge({ frame: frameEl, catalog, origin: __LORI_REMOTE_RELAY__, locale: () => readPreferences(storage).locale, restricted: async () => profiles.restricted(),
      app: () => frameApi, sources: { addM3u: (n, u) => sources.addM3u(n, u), addXtream: (n, sv, us, pw) => sources.addXtream(n, sv, us, pw) }, persist });
  }
  bench.readyMs = Math.round(performance.now());
  bootStatus.dataset.state = 'ready';
  if (remoteFeed) { const read = () => remoteFeed.start().catch(() => undefined); void read().then(async () => { await ownTitles().then(k => remoteFeed.restore(k)).catch(() => undefined); refreshRows.run = () => { void read(); }; }); }
  catalogClient?.startPolling({ set: (fn, ms) => setTimeout(fn, ms), clear: h => clearTimeout(h as number) });
  if (connector) {
    const connectSources = () => { void connector.connectAll().catch(() => undefined); };
    connectSources();
    window.addEventListener('online', connectSources);
  }
  if (addons) void addons.sync().catch(() => undefined);
}
void start().catch(error => { const s = document.getElementById('boot-status'); if (s) { s.textContent = `LORI TV Dev failed to start: ${String((error as Error)?.message ?? error)}`; s.className = ''; } });
