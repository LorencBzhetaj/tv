// TEST-ONLY entry (bundled by tests/p3-w7-handoff.test.mjs, never shipped). One title whose only source always
// fails to open (strict AVPlay mock), an official-app offer, and a stub handoff that records launches.
import { mountFrame } from '../../src/frame';
import { createCatalogService } from '../../src/app/catalog-service';
import { createSessionController } from '../../src/player/session-controller';
import { MemoryStore } from '../../src/storage/kv';
import { createStores } from '../../src/storage/stores';
import { createRecentSearches } from '../../src/search/index';
// @ts-expect-error plain JS test helper
import { strictAvPlay } from '../avplay-mock.mjs';

const clock = { now: () => Date.now(), set: (fn: () => void, ms: number) => setTimeout(fn, ms), clear: (id: number) => clearTimeout(id), advance: async () => undefined };
const mock = strictAvPlay(clock, { openThrows: () => true });
const offer = { workKey: 'm:tmdb:7', appName: 'Netflix', appId: null, url: null, offerType: 'subscription' as const, sourceRef: 'test' };
const catalog = createCatalogService([{ id: 'lori', entries: [{ workKey: 'm:tmdb:7', kind: 'movie', title: 'Seven', titles: { en: 'Seven' }, aliases: [], description: '', year: 1995, genres: [], people: [], posterUrl: null, rating: null,
  availability: 'playable', sourceCount: 1, lanes: ['catalog'], offers: [], series: null }],
  candidates: new Map([['m:tmdb:7', [{ stableSourceId: 'a', workKey: 'm:tmdb:7', providerId: 'lori', lane: 'catalog' as const, name: 'a', url: 'media/a.mp4', format: 'mp4' as const, kind: 'vod' as const,
    qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static' as const, credentialRef: null, countryWhitelist: null, catalogSourceId: 'a' }]]]), report: [] }], [offer]);
const launched: string[] = [];
const handoff = { installedNames: async (n: readonly string[]) => new Set(n.filter(x => x === 'Netflix')), openByName: async (p: string) => { launched.push(p); return { ok: true as const }; },
  open: async () => ({ ok: true as const }), trailer: async () => ({ ok: false as const, reason: 'NO_PLATFORM' as const }), openMirroring: async () => ({ ok: true as const }), refresh() {} };
(window as unknown as { __handoff: unknown }).__handoff = { launched, mock };
const kv = new MemoryStore();
mountFrame(document.getElementById('app')!, { build: 'dev', catalog, handoff: handoff as never, stores: createStores(kv), recent: createRecentSearches(kv), persistent: false, mediaApproved: new Set<string>(),
  profileId: () => 'default', now: () => new Date().toISOString() }, { player: { controller: createSessionController(mock.av), surface: document.createElement('div') } });
document.getElementById('boot-status')!.dataset.state = 'ready';
