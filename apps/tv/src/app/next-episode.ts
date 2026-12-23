// The episode after this one, from what the catalog already holds (no request). It is offered only when it can really
// be tried: a verified source exists, or the owner's connected sources can be asked for it.
import type { CatalogService } from './catalog-service';
import type { WorkKey } from '../identity/work-key';
import { nextEpisode } from '../progress/policy';

export interface NextEpisode { workKey: WorkKey; season: number; number: number }
export function nextEpisodeFor(key: WorkKey, catalog: Pick<CatalogService, 'episodes' | 'extras'>, o: { canFind: (k: WorkKey) => boolean; today: string }): NextEpisode | null {
  const known = catalog.episodes, here = known.find(e => e.workKey === key);
  if (here) { const n = nextEpisode(here, known.filter(e => e.seriesKey === here.seriesKey)); if (n) return { workKey: n.workKey, season: n.season, number: n.number }; }
  const m = /^e:tmdb:(\d+):(\d+):(\d+)$/.exec(key);
  if (!m) return null;
  const season = +m[2]!, number = +m[3]!, seasons = catalog.extras(`s:tmdb:${m[1]}` as WorkKey)?.seasons ?? [], at = seasons.find(s => s.number === season);
  if (!at) return null;
  const later = at.episodes.filter(e => e.number > number).sort((a, b) => a.number - b.number)[0];
  let next: { season: number; number: number; airDate: string | null } | null =
    later ? { season, number: later.number, airDate: later.airDate } : !at.episodes.length && number < at.episodeCount ? { season, number: number + 1, airDate: null } : null;
  if (!next && season > 0) { // Specials (season 0) are not followed by a season.
    const s = [...seasons].sort((a, b) => a.number - b.number).find(x => x.number > season && x.episodeCount > 0);
    if (s) { const first = [...s.episodes].sort((a, b) => a.number - b.number)[0]; next = { season: s.number, number: first?.number ?? 1, airDate: first?.airDate ?? s.airDate }; }
  }
  if (!next || (next.airDate && next.airDate > o.today)) return null;
  const workKey = `e:tmdb:${m[1]}:${next.season}:${next.number}` as WorkKey;
  return o.canFind(workKey) ? { workKey, season: next.season, number: next.number } : null;
}
