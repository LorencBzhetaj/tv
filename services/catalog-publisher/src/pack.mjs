// Package 3B / B5 step 1: splits a publication (tmdb.json) into small files the TV reads on demand, so the
// catalog is no longer inside app.js (B4: 27.5 MB of script cost 12.7 s of cold start; 94% was episodes).
//   index.json           what cards, filters and search need (same work shape as the publication, fewer fields)
//   titles/<n>.json      full details, SHARD titles a file; seasons carry the files their episodes are in
//   seasons/<id>-<i>.json episodes of one series, at most about SEASON_BYTES a file; a long season spans files
// Metadata only, like its input. The TV parses every file as untrusted (content/packaged-catalog.ts).
export const PACK_LIMITS = Object.freeze({ works: 2000, shard: 32, seasonBytes: 200 * 1024, indexCast: 6, episodeOverview: 300, episodes: 3000 });
export const PACK_FILE = /^(index|titles\/[0-9]{1,3}|seasons\/[1-9][0-9]{0,9}-[0-9]{1,3})\.json$/;
const bytes = v => Buffer.byteLength(JSON.stringify(v));
const some = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== false && !(Array.isArray(v) && !v.length)));

/** Works listed in rows first (they fill the first screens), then file order; at most `max`. */
export function starterWorks(doc, max = PACK_LIMITS.works) {
  const listed = new Set((doc.rows ?? []).flatMap(r => r.keys));
  return [...doc.works.filter(w => listed.has(w.workKey)), ...doc.works.filter(w => !listed.has(w.workKey))].slice(0, max);
}
const episode = e => some({ number: e.number, title: e.title, overview: String(e.overview ?? '').slice(0, PACK_LIMITS.episodeOverview) || null, airDate: e.airDate, runtimeMin: e.runtimeMin });

/** Returns Map<relative path, JSON text>. `image(url)` may rename an image reference (null drops it). */
export function packPublication(doc, { max = PACK_LIMITS.works, image = u => u ?? null } = {}) {
  const works = starterWorks(doc, max), kept = new Set(works.map(w => w.workKey)), files = new Map(), index = [], titles = [];
  works.forEach((w, i) => {
    const shard = Math.floor(i / PACK_LIMITS.shard), { seasonDetails, seasons, tmdb, source, ...rest } = w;
    const poster = image(w.posterUrl), backdrop = image(w.backdropUrl);
    index.push({ d: shard, ...some({ workKey: w.workKey, kind: w.kind, title: w.title, originalTitle: w.originalTitle !== w.title ? w.originalTitle : null, year: w.year, genres: w.genres, posterUrl: poster, rating: w.rating, certification: w.certification, imdb: w.imdb,
      releaseDate: w.releaseDate, firstAirDate: w.firstAirDate, collection: w.collection, originalLanguage: w.originalLanguage, anime: w.anime, lastEpisode: w.lastEpisode, nextEpisode: w.nextEpisode,
      cast: (w.cast ?? []).slice(0, PACK_LIMITS.indexCast).map(c => ({ name: c.name })) }) });
    const full = { ...some({ ...rest, posterUrl: poster, backdropUrl: backdrop, cast: (w.cast ?? []).map(c => some({ name: c.name, character: c.character })) }), playable: false };
    if (w.kind === 'series') {
      const id = /^s:tmdb:([1-9][0-9]{0,9})$/.exec(w.workKey)?.[1], where = new Map();
      let parts = [], size = 0, n = 0;
      const flush = () => { if (parts.length) { files.set(`seasons/${id}-${n}.json`, JSON.stringify({ schema: 2, workKey: w.workKey, parts })); n++; parts = []; size = 0; } };
      for (const s of id ? seasonDetails ?? [] : []) {
        let part = null;
        if (s.episodes?.length > PACK_LIMITS.episodes) throw new Error('PACK_EPISODE_LIMIT');
        for (const e of (s.episodes ?? []).map(episode)) {
          const b = bytes(e) + 1;
          if (size && size + b > PACK_LIMITS.seasonBytes) { flush(); part = null; }
          if (!part) { part = { season: s.number, episodes: [] }; parts.push(part); size += 40; const l = where.get(s.number) ?? []; l.push(n); where.set(s.number, l); }
          part.episodes.push(e); size += b;
        }
      }
      flush();
      // Lecture Room has 556 season summaries. Episode data stays in separately bounded shards.
      const numbers = (seasons ?? []).map(s => s.number);
      if (numbers.length > 600 || new Set(numbers).size !== numbers.length ||
          numbers.some(n => !Number.isInteger(n) || n < 0 || n > 9999) || // Some series use calendar years.
          [...where].some(([n, files]) => !numbers.includes(n) || files.length > 12)) throw new Error('PACK_SEASON_LIMIT');
      full.seasons = (seasons ?? []).map(s => some({ number: s.number, name: s.name, episodeCount: s.episodeCount, airDate: s.airDate, files: where.get(s.number) ?? null }));
    }
    (titles[shard] ??= []).push(full);
  });
  titles.forEach((list, i) => files.set(`titles/${i}.json`, JSON.stringify({ schema: 2, works: list })));
  files.set('index.json', JSON.stringify({ schema: 2, source: 'tmdb', generatedAt: doc.generatedAt, attribution: doc.attribution,
    rows: doc.rows.map(r => some({ id: r.id, title: r.title, keys: r.keys.filter(k => kept.has(k)) })).filter(r => r.keys?.length), works: index }));
  for (const name of files.keys()) if (!PACK_FILE.test(name)) throw new Error(`PACK_NAME ${name}`);
  return files;
}
/** Image names referenced by a packed catalog (package-relative). */
export function packedImages(files) {
  const out = new Set();
  for (const [name, text] of files) if (name === 'index.json' || name.startsWith('titles/')) for (const w of JSON.parse(text).works) for (const u of [w.posterUrl, w.backdropUrl]) if (u) out.add(u);
  return [...out].sort();
}
