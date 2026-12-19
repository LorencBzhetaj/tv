// Package 3B / B2: the full discovery publication. Standard lists, upcoming and new releases, airing
// series, genre rows, anime, film collections and streaming-service rows, then every listed title
// enriched (all seasons including specials, capped). Metadata only: nothing here makes a title
// playable. Row ids follow the shared grammar in apps/tv/src/content/tmdb-part.ts (ROW_ID).
import { enrich } from './enrich.mjs';

export const FULL_LISTS = Object.freeze([
  ['trending', 'movie'], ['trending', 'tv'], ['popular', 'movie'], ['popular', 'tv'], ['top_rated', 'movie'], ['top_rated', 'tv'],
  ['upcoming', 'movie'], ['now_playing', 'movie'], ['on_the_air', 'tv'], ['airing_today', 'tv'],
]);
/** Display region chain for watch offers and services (Albania first; neighbours only when Albania has nothing). */
export const REGION_CHAIN = Object.freeze(['AL', 'GB', 'US']);
export const FULL_DEFAULTS = Object.freeze({ perList: 20, genreRows: 8, collections: 12, services: 6, maxSeasons: 100, maxEpisodes: 3000, maxWorks: 2000 });

const rowKind = kind => (kind === 'tv' ? 'series' : 'movies');
const keyOf = (kind, id) => `${kind === 'tv' ? 's' : 'm'}:tmdb:${id}`;
const ids = (r, n) => (r?.results ?? []).map(x => x?.id).filter(x => Number.isSafeInteger(x) && x > 0).slice(0, n);
const STREAM_TYPES = new Set(['flatrate', 'free', 'ads']);

/**
 * Builds the full publication. `o.region` overrides the first display region. Failures of single lists
 * are recorded and skipped; the publication never fails because one row failed.
 */
export async function discoverAll(client, opts = {}) {
  const o = { ...FULL_DEFAULTS, ...opts };
  const regions = o.region ? [o.region, ...REGION_CHAIN.filter(r => r !== o.region)] : [...REGION_CHAIN];
  const rows = [], keys = [], failures = [];
  const add = list => { for (const k of list) if (!keys.includes(k) && keys.length < o.maxWorks) keys.push(k); };
  const safe = async (what, fn) => { try { return await fn(); } catch (e) { failures.push({ row: what, code: e?.code ?? 'ROW_ERROR' }); return null; } };

  for (const [which, kind] of FULL_LISTS) {
    const r = await safe(`${which}-${rowKind(kind)}`, () => client.list(kind, which, 1, regions[0]));
    if (!r) continue;
    const rk = ids(r, o.perList).map(i => keyOf(kind, i));
    rows.push({ id: `${which}-${rowKind(kind)}`, keys: rk }); add(rk);
  }
  // Anime: Japanese animation, films and series.
  for (const kind of ['tv', 'movie']) {
    const r = await safe(`anime-${rowKind(kind)}`, () => client.discover(kind, { genre: 16, language: 'ja' }));
    if (r) { const rk = ids(r, o.perList).map(i => keyOf(kind, i)); rows.push({ id: `anime-${rowKind(kind)}`, keys: rk }); add(rk); }
  }
  // Genre rows, in TMDB's genre order, named from the data.
  for (const kind of ['movie', 'tv']) {
    const g = await safe(`genres-${kind}`, () => client.genres(kind));
    for (const genre of (g?.genres ?? []).filter(x => Number.isSafeInteger(x?.id) && x.id > 0 && typeof x.name === 'string').slice(0, o.genreRows)) {
      const r = await safe(`genre-${rowKind(kind)}-${genre.id}`, () => client.discover(kind, { genre: genre.id }));
      if (r) { const rk = ids(r, o.perList).map(i => keyOf(kind, i)); rows.push({ id: `genre-${rowKind(kind)}-${genre.id}`, title: genre.name.slice(0, 80), keys: rk }); add(rk); }
    }
  }
  let meta = await enrich(client, keys, { maxSeasons: o.maxSeasons, maxEpisodes: o.maxEpisodes });
  const known = new Set(meta.works.map(w => w.workKey));
  const more = async list => {
    const fresh = list.filter(k => !known.has(k) && keys.length < o.maxWorks);
    if (!fresh.length) return;
    add(fresh);
    const m = await enrich(client, fresh, { maxSeasons: o.maxSeasons, maxEpisodes: o.maxEpisodes });
    for (const w of m.works) known.add(w.workKey);
    meta = { ...meta, works: [...meta.works, ...m.works], failures: [...meta.failures, ...m.failures] };
  };

  // Collections (film series): the ones most present among the listed films, all their parts in release order.
  const counts = new Map();
  for (const w of meta.works) if (w.collection) counts.set(w.collection.id, { name: w.collection.name, n: (counts.get(w.collection.id)?.n ?? 0) + 1 });
  for (const [cid, c] of [...counts].sort((a, b) => b[1].n - a[1].n || a[0] - b[0]).slice(0, o.collections)) {
    const r = await safe(`collection-${cid}`, () => client.collection(cid));
    const parts = (r?.parts ?? []).filter(p => Number.isSafeInteger(p?.id) && p.id > 0).sort((a, b) => String(a.release_date ?? '9999').localeCompare(String(b.release_date ?? '9999')));
    const rk = parts.slice(0, 40).map(p => keyOf('movie', p.id));
    if (rk.length < 2) continue;
    await more(rk);
    rows.push({ id: `collection-${cid}`, title: String(r?.name ?? c.name).slice(0, 80), keys: rk });
  }

  // Streaming-service rows: services that stream the most listed titles in the first region that has offers.
  const services = new Map();
  for (const w of meta.works) {
    const region = regions.find(rg => w.watch?.[rg]?.length);
    for (const off of (region ? w.watch[region] : [])) if (STREAM_TYPES.has(off.type)) {
      const k = `${region}:${off.providerId}`, prev = services.get(k);
      services.set(k, { region, providerId: off.providerId, name: off.provider, n: (prev?.n ?? 0) + 1 });
    }
  }
  const top = [...services.values()].sort((a, b) => regions.indexOf(a.region) - regions.indexOf(b.region) || b.n - a.n || a.providerId - b.providerId)
    .filter((s, i, all) => all.findIndex(x => x.providerId === s.providerId) === i).slice(0, o.services);
  for (const s of top) for (const kind of ['movie', 'tv']) {
    const id = `service-${rowKind(kind)}-${s.providerId}`;
    const r = await safe(id, () => client.discover(kind, { provider: s.providerId, region: s.region }));
    const rk = ids(r, o.perList).map(i => keyOf(kind, i));
    if (!rk.length) continue;
    await more(rk);
    rows.push({ id, title: (s.region === regions[0] ? s.name : `${s.name} (${s.region})`).slice(0, 80), region: s.region, keys: rk });
  }

  const ok = new Set(meta.works.map(w => w.workKey));
  return { ...meta, rows: rows.map(r => ({ ...r, keys: r.keys.filter(k => ok.has(k)) })).filter(r => r.keys.length), rowFailures: failures, regions };
}

/**
 * Coverage report (B2): how many titles have identifiers, seasons with episodes and streaming offers,
 * per region and service. Counts only; no titles or personal data.
 */
export function coverageReport(doc) {
  const works = doc?.works ?? [], films = works.filter(w => w.kind === 'movie'), series = works.filter(w => w.kind === 'series');
  const seasons = series.flatMap(s => (s.seasons ?? []).map(x => ({ s, n: x.number })));
  const detailed = new Set(series.flatMap(s => (s.seasonDetails ?? []).filter(d => d.episodes?.length).map(d => `${s.workKey}#${d.number}`)));
  const byRegion = {};
  for (const w of works) for (const [region, offers] of Object.entries(w.watch ?? {})) {
    const r = byRegion[region] ??= { titles: 0, streaming: 0, services: {} };
    r.titles++;
    if (offers.some(x => STREAM_TYPES.has(x.type))) r.streaming++;
    for (const off of offers) if (STREAM_TYPES.has(off.type)) r.services[off.provider] = (r.services[off.provider] ?? 0) + 1;
  }
  for (const r of Object.values(byRegion)) r.services = Object.fromEntries(Object.entries(r.services).sort((a, b) => b[1] - a[1]).slice(0, 15));
  return {
    generatedAt: doc?.generatedAt ?? null, works: works.length, films: films.length, series: series.length,
    imdb: { films: films.filter(w => w.imdb).length, series: series.filter(w => w.imdb).length },
    seasons: { listed: seasons.length, withEpisodes: seasons.filter(x => detailed.has(`${x.s.workKey}#${x.n}`)).length, specials: seasons.filter(x => x.n === 0).length },
    anime: works.filter(w => w.anime).length, collections: (doc?.rows ?? []).filter(r => r.id.startsWith('collection-')).length,
    upcoming: (doc?.rows ?? []).find(r => r.id === 'upcoming-movies')?.keys.length ?? 0,
    rows: (doc?.rows ?? []).length, byRegion,
  };
}
