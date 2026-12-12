// Unified catalog (Final-Spec-03 §6): Lane A eligible projection ∪ Lane B library ∪ metadata-only
// index, joined by WorkKey. Availability is derived from sources only: a metadata-only title is
// 'handoff' (an official-app offer exists) or 'unavailable' — never 'playable'.
import type { CatalogData } from '../content/model.js';
import type { CatalogExtensionV2 } from '../content/v2';
import type { HandoffOffer } from '../providers/contracts';
import { parseWorkKey, providerWorkKey, channelKey, type WorkKey } from '../identity/work-key';

export type Availability = 'playable' | 'handoff' | 'unavailable';
export interface CatalogEntry {
  workKey: WorkKey; kind: 'movie' | 'series' | 'episode' | 'channel';
  title: string; titles: Record<string, string>; aliases: string[]; description: string;
  year: number | null; genres: string[]; people: string[]; posterUrl: string | null;
  rating: { value: number; votes: number } | null;
  availability: Availability; sourceCount: number; lanes: Array<'catalog' | 'user'>; offers: HandoffOffer[];
  series: { seriesKey: WorkKey; season: number; episode: number } | null;
  /** Length in minutes when a source states it (W2 title matching); absent when unknown. */
  runtimeMin?: number | null;
}
export interface UserLibraryItem { workKey: WorkKey; kind: CatalogEntry['kind']; title: string; year: number | null; posterUrl: string | null; genres: string[]; candidateCount: number }
export interface MetadataOnlyRecord { workKey: WorkKey; kind: 'movie' | 'series'; titles: Record<string, string>; aliases: string[]; description: string; year: number | null; genres: string[]; people: string[]; posterUrl: string | null; rating: { value: number; votes: number } | null }

const pickTitle = (titles: Record<string, string>, locale: string) => titles[locale] ?? titles.en ?? Object.values(titles)[0] ?? '';

export function buildUnifiedCatalog(input: {
  locale: string;
  laneA?: { projection: CatalogData; ext: CatalogExtensionV2 | null } | null;
  laneB?: UserLibraryItem[];
  metadataOnly?: MetadataOnlyRecord[];
  offers?: HandoffOffer[];
}): CatalogEntry[] {
  const out = new Map<WorkKey, CatalogEntry>();
  const offersBy = new Map<WorkKey, HandoffOffer[]>();
  for (const o of input.offers ?? []) offersBy.set(o.workKey, [...(offersBy.get(o.workKey) ?? []), o]);
  const merge = (e: CatalogEntry) => {
    const prev = out.get(e.workKey);
    if (!prev) { out.set(e.workKey, e); return; }
    prev.sourceCount += e.sourceCount;
    prev.lanes = [...new Set([...prev.lanes, ...e.lanes])].sort() as Array<'catalog' | 'user'>;
    if (e.availability === 'playable') prev.availability = 'playable';
    prev.posterUrl ??= e.posterUrl; prev.year ??= e.year; prev.rating ??= e.rating;
    if (!prev.description) prev.description = e.description;
    prev.genres = [...new Set([...prev.genres, ...e.genres])];
    prev.people = [...new Set([...prev.people, ...e.people])];
  };

  const a = input.laneA;
  if (a) {
    const ext = a.ext;
    const keyOf = new Map((ext?.WorkIdentity ?? []).map(w => [w.recordId, w.workKey]));
    const meta = new Map((ext?.MediaMeta ?? []).map(m => [m.recordId, m]));
    const personName = new Map((ext?.Person ?? []).map(p => [p.id, p.names.en ?? Object.values(p.names)[0] ?? '']));
    const artUrl = new Map(a.projection.Artwork.map(x => [x.id, x.url]));
    const episodeOf = new Map(a.projection.Episode.map(e => [e.contentItemId, e]));
    const seasonOf = new Map(a.projection.Season.map(s => [s.id, s]));
    for (const item of a.projection.ContentItem) {
      const workKey = keyOf.get(item.id) ?? providerWorkKey(item.kind === 'episode' ? 'episode' : 'movie', item.provenance.providerId, item.provenance.providerRecordId);
      const m = meta.get(item.id);
      const ep = item.kind === 'episode' ? episodeOf.get(item.id) : undefined;
      const season = ep ? seasonOf.get(ep.seasonId) : undefined;
      const seriesKey = ep ? keyOf.get(ep.seriesId) ?? null : null;
      merge({ workKey, kind: item.kind, title: pickTitle(item.titles, input.locale), titles: item.titles, aliases: item.aliases, description: pickTitle(item.descriptions, input.locale),
        year: item.year, genres: item.genres, people: (m?.castIds ?? []).map(id => personName.get(id) ?? '').filter(Boolean),
        posterUrl: artUrl.get(item.artworkIds[0] ?? '') ?? null, rating: m?.rating ? { value: m.rating.value, votes: m.rating.votes } : null,
        availability: item.sourceIds.length ? 'playable' : 'unavailable', sourceCount: item.sourceIds.length, lanes: ['catalog'], offers: [],
        series: ep && seriesKey && season ? { seriesKey, season: season.number ?? 0, episode: ep.number ?? ep.order } : null });
    }
    for (const s of a.projection.Series) {
      const workKey = keyOf.get(s.id) ?? providerWorkKey('series', s.provenance.providerId, s.provenance.providerRecordId);
      const m = meta.get(s.id);
      merge({ workKey, kind: 'series', title: pickTitle(s.titles, input.locale), titles: s.titles, aliases: s.aliases, description: pickTitle(s.descriptions, input.locale),
        year: m?.releaseDate ? Number(m.releaseDate.slice(0, 4)) : null, genres: [], people: (m?.castIds ?? []).map(id => personName.get(id) ?? '').filter(Boolean),
        posterUrl: artUrl.get(s.artworkIds[0] ?? '') ?? null, rating: m?.rating ? { value: m.rating.value, votes: m.rating.votes } : null,
        availability: s.seasonIds.length ? 'playable' : 'unavailable', sourceCount: s.seasonIds.length, lanes: ['catalog'], offers: [], series: null });
    }
    for (const ch of a.projection.Channel) {
      const workKey = keyOf.get(ch.id) ?? channelKey(ch.provenance.providerId, ch.provenance.providerRecordId);
      merge({ workKey, kind: 'channel', title: pickTitle(ch.names, input.locale), titles: ch.names, aliases: ch.aliases, description: '', year: null, genres: ch.categoryIds, people: [],
        posterUrl: artUrl.get(ch.logoArtworkId ?? '') ?? null, rating: null, availability: ch.sourceIds.length ? 'playable' : 'unavailable', sourceCount: ch.sourceIds.length, lanes: ['catalog'], offers: [], series: null });
    }
  }
  for (const u of input.laneB ?? []) {
    if (!parseWorkKey(u.workKey)) continue;
    merge({ workKey: u.workKey, kind: u.kind, title: u.title, titles: { en: u.title }, aliases: [], description: '', year: u.year, genres: u.genres, people: [], posterUrl: u.posterUrl, rating: null,
      availability: u.candidateCount > 0 ? 'playable' : 'unavailable', sourceCount: u.candidateCount, lanes: ['user'], offers: [], series: null });
  }
  for (const m of input.metadataOnly ?? []) {
    if (!parseWorkKey(m.workKey) || out.has(m.workKey)) continue;
    out.set(m.workKey, { workKey: m.workKey, kind: m.kind, title: pickTitle(m.titles, input.locale), titles: m.titles, aliases: m.aliases, description: m.description, year: m.year,
      genres: m.genres, people: m.people, posterUrl: m.posterUrl, rating: m.rating, availability: 'unavailable', sourceCount: 0, lanes: [], offers: [], series: null });
  }
  for (const entry of out.values()) {
    entry.offers = offersBy.get(entry.workKey) ?? [];
    if (entry.availability !== 'playable') entry.availability = entry.offers.length ? 'handoff' : 'unavailable';
  }
  return [...out.values()].sort((x, y) => x.workKey.localeCompare(y.workKey, 'en'));
}
