// Fixture catalog for the B5 core UI preview. Invented titles, no artwork, no media URLs: the preview
// proves screens, focus and labels only. Nothing here is a real source or a rights claim.
import type { CatalogEntry } from '../catalog/unified';
import type { EpisodeRef } from '../progress/policy';
import type { WorkKey } from '../identity/work-key';

type Seed = [WorkKey, CatalogEntry['kind'], string, CatalogEntry['availability'], number | null, string[], string[], string];
const offer = (workKey: WorkKey, appName: string) => ({ workKey, appName, appId: null, url: null, offerType: 'subscription' as const, sourceRef: 'fixture' });
const seeds: Seed[] = [
  ['m:p:fixture:harbour', 'movie', 'Harbour Lights', 'playable', 2019, ['Drama'], ['Ana Prifti', 'Gent Leka'], 'A ferry captain finds an old logbook that rewrites her family history.'],
  ['m:p:fixture:northwind', 'movie', 'Northwind', 'playable', 2021, ['Adventure'], ['Mira Hoxha'], 'Two climbers race a storm across a glacier.'],
  ['m:p:fixture:quiet-hours', 'movie', 'The Quiet Hours', 'playable', 2016, ['Thriller'], ['Gent Leka'], 'A night-shift radio host takes a call that should not exist.'],
  ['m:p:fixture:paper-moon', 'movie', 'Paper Moon Café', 'playable', 2023, ['Comedy'], ['Elira Dervishi'], 'A failing café becomes the town\'s unlikely meeting place.'],
  ['m:p:fixture:orbit', 'movie', 'Orbit Nine', 'playable', 2020, ['Science Fiction'], ['Arben Kola'], 'A repair crew is stranded on a station that keeps changing course.'],
  ['m:p:fixture:summer', 'movie', 'Last Summer in Vlorë', 'playable', 2018, ['Romance', 'Drama'], ['Ana Prifti'], 'Old friends meet again for one last summer by the sea.'],
  ['m:p:fixture:elsewhere', 'movie', 'City of Glass', 'handoff', 2022, ['Mystery'], ['Dua Berisha'], 'Offered by an official app; LORI does not stream it.'],
  ['m:p:fixture:unavailable', 'movie', 'Amélie Returns', 'unavailable', 2024, ['Comedy'], ['Elira Dervishi'], 'Metadata only. No source is available.'],
  ['s:p:fixture:coast', 'series', 'Coastline', 'playable', 2022, ['Drama'], ['Mira Hoxha', 'Arben Kola'], 'Families on a fishing coast face a changing sea.'],
  ['s:p:fixture:lab', 'series', 'Night Lab', 'playable', 2020, ['Science Fiction'], ['Gent Leka'], 'Students run unofficial experiments after midnight.'],
  ['s:p:fixture:elsewhere', 'series', 'The Long Road', 'handoff', 2019, ['Drama'], ['Dua Berisha'], 'Offered by an official app; LORI does not stream it.'],
  ['c:fixture:news', 'channel', 'LORI News 24', 'playable', null, ['News'], [], ''],
  ['c:fixture:sport', 'channel', 'Sport One', 'playable', null, ['Sports'], [], ''],
  ['c:fixture:kids', 'channel', 'Kids Play', 'playable', null, ['Kids'], [], ''],
];
export const FIXTURE_ENTRIES: CatalogEntry[] = seeds.map(([workKey, kind, title, availability, year, genres, people, description]) => ({
  workKey, kind, title, titles: { en: title }, aliases: [], description, year, genres, people, posterUrl: null,
  rating: kind === 'channel' ? null : { value: 6.5 + (title.length % 30) / 10, votes: 100 + title.length * 7 },
  availability, sourceCount: availability === 'playable' ? 2 : 0, lanes: availability === 'playable' ? ['catalog'] : [],
  offers: availability === 'handoff' ? [offer(workKey, 'Partner App')] : [], series: null,
}));

const eps = (series: WorkKey, seasons: number[]): EpisodeRef[] => seasons.flatMap((count, si) => Array.from({ length: count }, (_, i) => ({
  workKey: `e:p:fixture:${series.split(':').pop()}-${si + 1}-${i + 1}` as WorkKey, seriesKey: series, season: si + 1, number: i + 1, eligible: true })));
export const FIXTURE_EPISODES: EpisodeRef[] = [...eps('s:p:fixture:coast', [4, 6]), ...eps('s:p:fixture:lab', [3])];

export const FIXTURE_SOURCES = [
  { stableSourceId: 'fixture-a', label: 'LORI Archive', quality: '1080p', lane: 'catalog' as const, lastFailureClass: null },
  { stableSourceId: 'fixture-b', label: 'My Jellyfin', quality: '720p', lane: 'user' as const, lastFailureClass: 'NETWORK' },
];
