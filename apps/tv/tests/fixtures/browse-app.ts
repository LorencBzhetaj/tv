// TEST-ONLY entry (bundled by tests/p3b-screens.test.mjs, never shipped). Real frame and screens over a
// metadata catalog plus one title that only the owner's source plays. window.__browse records the
// "Look for a source" requests and controls how many sources the stub finds.
import { mountFrame } from '../../src/frame';
import { createCatalogService } from '../../src/app/catalog-service';
import { parseTmdbPart } from '../../src/content/tmdb-part';
import { MemoryStore } from '../../src/storage/kv';
import { createStores } from '../../src/storage/stores';
import { createRecentSearches } from '../../src/search/index';
import { nextPreset, presetLabel } from '../../src/player/subtitle-priority';

// `large` reproduces the shape of the 2026-12-18 publication: many full rows on one screen (B4 finding).
const large = !!(window as unknown as { __large?: boolean }).__large;
const film = (id: number, title: string, extra: Record<string, unknown> = {}) => ({ workKey: `m:tmdb:${id}`, kind: 'movie', title, playable: false, ...extra });
const part = parseTmdbPart({ schema: 1, source: 'tmdb', works: [
  film(1, 'Alpha', { year: 1994, genres: ['Drama'], originalLanguage: 'en', imdb: 'tt0000001', collection: { id: 5, name: 'Alpha Saga' } }),
  film(2, 'Beta', { year: 2008, genres: ['Comedy'], originalLanguage: 'it', imdb: 'tt0000002', collection: { id: 5, name: 'Alpha Saga' } }),
  film(3, 'Coming Soon Film', { year: 2027, genres: ['Drama'], releaseDate: '2099-01-01' }),
  { workKey: 's:tmdb:9', kind: 'series', title: 'Show', playable: false, imdb: 'tt0000009', lastEpisode: { season: 1, number: 2, airDate: new Date().toISOString().slice(0, 10) },
    seasons: [{ number: 0, name: 'Specials', episodeCount: 1 }, { number: 1, name: 'Season 1', episodeCount: 2 }],
    seasonDetails: [{ number: 0, episodes: [{ number: 1, title: 'Special One' }] }, { number: 1, episodes: [{ number: 1, title: 'Pilot' }, { number: 2, title: 'Two' }] }] },
], ...(large ? { works: Array.from({ length: 500 }, (_, i) => film(i + 100, `Film ${String(i).padStart(3, '0')}`, { genres: ['Drama'] })).concat([{ workKey: 's:tmdb:77', kind: 'series', title: 'Long Show', playable: false, seasons: [{ number: 1, name: 'Season 1', episodeCount: 1234 }], seasonDetails: [{ number: 1, episodes: Array.from({ length: 1234 }, (_, i) => ({ number: i + 1, title: `Part ${i + 1}` })) }] } as never]) } : {}),
  rows: large ? Array.from({ length: 26 }, (_, r) => ({ id: `genre-movies-${r + 1}`, title: `Row ${r}`, keys: Array.from({ length: 20 }, (_, i) => `m:tmdb:${100 + ((r * 7 + i) % 500)}`) })) : [{ id: 'upcoming-movies', keys: ['m:tmdb:3'] }, { id: 'collection-5', title: 'Alpha Saga', keys: ['m:tmdb:1', 'm:tmdb:2'] }, { id: 'genre-movies-18', title: 'Drama', keys: ['m:tmdb:1', 'm:tmdb:3'] }] });
// `__seasons`: a series with that many seasons (one real series has 556).
const many = (window as unknown as { __seasons?: number }).__seasons ?? 0;
if (part.ok && many) part.part.extras.get('s:tmdb:9' as never)!.seasons = Array.from({ length: many + 1 }, (_, n) => ({ number: n, name: n ? `Season ${n}` : 'Specials', episodeCount: 1, airDate: null, episodes: [{ number: 1, title: `Episode of ${n}`, airDate: null, runtimeMin: null, overview: '' }] })) as never;
if (!part.ok) throw new Error(part.reason);
const mine = { id: 'user-lib', entries: [{ workKey: 'm:tmdb:4', kind: 'movie' as const, title: 'Delta Mine', titles: { en: 'Delta Mine' }, aliases: [], description: '', year: 2015, genres: ['Drama'], people: [],
  posterUrl: null, rating: { value: 8, votes: 10 }, availability: 'playable' as const, sourceCount: 1, lanes: ['user' as const], offers: [], series: null }], candidates: new Map(), report: [] };
const catalog = createCatalogService([part.part, mine]);
const w = window as unknown as { __feed?: boolean; __progress?: Array<{ workKey: string; positionMs: number; durationMs: number; state: 'started' | 'completed'; updatedAt: string }> };
const ctl = { asked: [] as string[], seasons: [] as string[], searches: [] as string[], loads: false, reachable: true, more: false, answer: 0, subtitles: ['sq', 'en', 'it'] as string[] };
(window as unknown as { __browse: typeof ctl }).__browse = ctl;
const kv = (window as unknown as { __restartStore?: MemoryStore }).__restartStore ?? new MemoryStore();
Object.assign(ctl, { kv });
const stores = createStores(kv);
for (const r of w.__progress ?? []) void stores.progress.put('default', { ...r, workKey: r.workKey as never, lastSourceStableId: null });
if (w.__feed) { const x = catalog.extras('s:tmdb:9' as never)!; x.seasons = x.seasons.map(z => ({ ...z, episodes: [] })); }
const feed = { remote: true, details: async () => false, answers: (q: string) => (q === 'casa' ? [catalog.get('s:tmdb:9' as never)!] : []), searchState: () => ({ failed: !ctl.reachable, more: ctl.more }),
  search: async (q: string) => { ctl.searches.push(q); return false; }, searchMore: async () => { ctl.more = false; return true; },
  season: async (k: string, n: number) => { ctl.seasons.push(`${k}/${n}`); if (!ctl.loads) return false;
    const x = catalog.extras(k as never)!; catalog.merge({ entries: [], extras: new Map([[k as never, { ...x, seasons: x.seasons.map(z => (z.number === n ? { ...z, episodes: [{ number: 1, title: 'Loaded', airDate: null, runtimeMin: null, overview: '', stillUrl: null } as never] } : z)) }]]) }); return true; } };
mountFrame(document.getElementById('app')!, { build: 'dev', catalog, stores, ...(w.__feed ? { feed } : {}), recent: createRecentSearches(kv), persistent: false, mediaApproved: new Set<string>(),
  profileId: () => 'default', now: () => new Date().toISOString(),
  canDiscover: () => true, findSources: async k => { ctl.asked.push(k); return ctl.answer; },
  subtitles: { get: () => ctl.subtitles, next: () => (ctl.subtitles = nextPreset(ctl.subtitles)), label: presetLabel } }, {});
document.getElementById('boot-status')!.dataset.state = 'ready';
