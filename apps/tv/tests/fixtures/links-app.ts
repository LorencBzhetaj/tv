// TEST-ONLY entry (bundled by tests/p3-w2-title-ui.test.mjs, never shipped). A LORI title and a fixture user
// library whose film is linked to it by title and year, with the real link store, frame and screens.
import { mountFrame } from '../../src/frame';
import { createCatalogService } from '../../src/app/catalog-service';
import { createTitleLinkStore } from '../../src/catalog/title-match';
import { MemoryStore } from '../../src/storage/kv';
import { createStores } from '../../src/storage/stores';
import { createRecentSearches } from '../../src/search/index';
import type { CatalogEntry } from '../../src/catalog/unified';

const entry = (workKey: string, title: string, lanes: Array<'catalog' | 'user'>): CatalogEntry => ({ workKey, kind: 'movie', title, titles: { en: title }, aliases: [], description: '', year: 2000,
  genres: [], people: [], posterUrl: null, rating: null, availability: 'playable', sourceCount: 1, lanes, offers: [], series: null });
const cand = (id: string, workKey: string, lane: 'catalog' | 'user') => ({ stableSourceId: id, workKey, providerId: lane === 'user' ? 'src-x' : 'lori', lane, name: id, url: `media/${id}.mp4`, format: 'mp4' as const, kind: 'vod' as const,
  qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static' as const, credentialRef: null, countryWhitelist: null, catalogSourceId: lane === 'catalog' ? id : null });
const kv = new MemoryStore();
const titleLinks = createTitleLinkStore(kv);
const catalog = createCatalogService([{ id: 'lori', entries: [entry('m:tmdb:1', 'Alpha', ['catalog'])], candidates: new Map([['m:tmdb:1', [cand('a', 'm:tmdb:1', 'catalog')]]]), report: [] }]);
catalog.attachUser('src-x', { id: 'src-x', entries: [entry('m:p:src-x:9', 'Alpha (2000)', ['user'])], candidates: new Map(), report: [] }, k => (k === 'm:p:src-x:9' ? [cand('u', k, 'user')] : []));
(window as unknown as { __links: unknown }).__links = { catalog, titleLinks };
mountFrame(document.getElementById('app')!, { build: 'dev', catalog, titleLinks, stores: createStores(kv), recent: createRecentSearches(kv), persistent: false, mediaApproved: new Set<string>(),
  profileId: () => 'default', now: () => new Date().toISOString() }, {});
document.getElementById('boot-status')!.dataset.state = 'ready';
