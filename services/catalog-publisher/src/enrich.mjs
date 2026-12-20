// Fetches and maps TMDB metadata for a list of work keys (m:tmdb:<id>, s:tmdb:<id>). Series include
// every regular season and the specials with their episodes (capped). Output is metadata only, ready to merge into a
// signed catalog together with TMDB_ATTRIBUTION.
import { TMDB_ATTRIBUTION } from './tmdb-client.mjs';
import { imageBase, genreMap, mapMovie, mapSeries, mapSeason } from './tmdb-map.mjs';

export async function enrich(client, workKeys, o = {}) {
  const maxEpisodes = o.maxEpisodes ?? 3000;
  const maxSeasons = o.maxSeasons ?? 100;
  const base = imageBase(await client.configuration());
  const genres = genreMap(await client.genres('movie'), await client.genres('tv'));
  const works = [], failures = [];
  for (const key of workKeys) {
    const m = /^(m|s):tmdb:(\d{1,10})$/.exec(key);
    if (!m) { failures.push({ key, code: 'WORK_KEY' }); continue; }
    try {
      if (m[1] === 'm') works.push(mapMovie(await client.movie(Number(m[2])), base, genres));
      else {
        const series = mapSeries(await client.tv(Number(m[2])), base, genres);
        series.seasonDetails = [];
        // Regular seasons in order, then specials (season 0). One failed season is reported; the series stays.
        const regular = series.seasons.filter(x => x.number > 0);
        if (regular.length > maxSeasons) failures.push({ key, code: 'SEASON_LIMIT' });
        const wanted = [...regular.slice(0, maxSeasons), ...series.seasons.filter(x => x.number === 0)];
        for (const s of wanted) {
          try {
            const sd = mapSeason(series.tmdb, await client.season(series.tmdb, s.number), base);
            if (sd.episodes.length > maxEpisodes) { failures.push({ key: `${key}#${s.number}`, code: 'EPISODE_LIMIT' }); continue; }
            series.seasonDetails.push(sd);
          }
          catch (e) { failures.push({ key: `${key}#${s.number}`, code: e.code ?? 'SEASON_ERROR' }); }
        }
        works.push(series);
      }
    } catch (e) { failures.push({ key, code: e.code ?? 'MAP_ERROR' }); }
  }
  return { attribution: [TMDB_ATTRIBUTION.notice], generatedFrom: 'tmdb', works, failures, genres: Object.fromEntries(genres) };
}
