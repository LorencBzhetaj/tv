// TMDB discovery publication for LORI TV (DEC-09). Server-side: fetches trending, popular and
// top-rated movie and series lists, enriches every listed title (details, genres, cast, seasons,
// episodes, trailer keys), downloads posters and backdrops, and writes a TV-ready metadata file whose
// image references are package-local (`media/tmdb/<file>`). The TV never contacts TMDB and never sees
// the token. Everything stays metadata: no title becomes playable from this file.
import fs from 'node:fs/promises';
import path from 'node:path';
import { enrich } from './enrich.mjs';
import { TMDB_ATTRIBUTION } from './tmdb-client.mjs';

export const LISTS = Object.freeze([['trending', 'movie'], ['trending', 'tv'], ['popular', 'movie'], ['popular', 'tv'], ['top_rated', 'movie'], ['top_rated', 'tv']]);
const IMAGE_URL = /^https:\/\/image\.tmdb\.org\/t\/p\/(w[0-9]{2,4})\/([A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp))$/;
const MAX_IMAGE = 1024 * 1024;

/** Downloads one TMDB image (no Authorization header; image CDN only), bounded and type-checked. */
export async function fetchImage(url, doFetch = globalThis.fetch) {
  const m = IMAGE_URL.exec(url ?? ''); if (!m) return null;
  const res = await doFetch(url, { redirect: 'error' });
  if (!res.ok) return null;
  const type = res.headers.get('content-type') ?? '';
  if (!/^image\/(jpeg|png|webp)$/.test(type.split(';')[0].trim())) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > MAX_IMAGE) return null;
  return { name: `${m[1]}-${m[2]}`, bytes: buf };
}

export async function discover(client, o = {}) {
  const perList = Math.max(1, Math.min(20, o.perList ?? 20));
  const rows = [], keys = [];
  for (const [which, kind] of LISTS) {
    const r = await client.list(kind, which);
    const ids = (r?.results ?? []).map(x => x?.id).filter(x => Number.isSafeInteger(x) && x > 0).slice(0, perList);
    const rowKeys = ids.map(i => `${kind === 'tv' ? 's' : 'm'}:tmdb:${i}`);
    rows.push({ id: `${which}-${kind === 'tv' ? 'series' : 'movies'}`, keys: rowKeys });
    for (const k of rowKeys) if (!keys.includes(k)) keys.push(k);
  }
  const meta = await enrich(client, keys, { maxSeasons: o.maxSeasons ?? 3, maxEpisodes: o.maxEpisodes ?? 40 });
  const ok = new Set(meta.works.map(w => w.workKey));
  return { ...meta, rows: rows.map(r => ({ ...r, keys: r.keys.filter(k => ok.has(k)) })) };
}

/** Rewrites image URLs to package-local paths, downloading posters and backdrops; drops remote-only images. */
export async function localizeImages(meta, o) {
  const doFetch = o.fetch ?? globalThis.fetch, files = new Map();
  const local = async url => {
    if (!url) return null;
    const got = files.has(url) ? files.get(url) : await fetchImage(url, doFetch).catch(() => null);
    files.set(url, got);
    return got ? `media/tmdb/${got.name}` : null;
  };
  const works = [];
  for (const w of meta.works) {
    const out = { ...w, posterUrl: await local(w.posterUrl), backdropUrl: await local(w.backdropUrl), cast: w.cast.map(c => ({ ...c, profileUrl: null })) };
    if (out.seasons) out.seasons = out.seasons.map(s => ({ ...s, posterUrl: null }));
    if (out.seasonDetails) out.seasonDetails = out.seasonDetails.map(s => ({ ...s, episodes: s.episodes.map(e => ({ ...e, stillUrl: null })) }));
    works.push(out);
  }
  const images = [...files.values()].filter(Boolean);
  return { meta: { ...meta, works }, images };
}

export async function writePublication(dir, meta, images, generatedAt = new Date().toISOString()) {
  await fs.mkdir(path.join(dir, 'images'), { recursive: true });
  for (const img of images) await fs.writeFile(path.join(dir, 'images', img.name), img.bytes);
  const doc = { schema: 1, source: 'tmdb', generatedAt, attribution: [TMDB_ATTRIBUTION.notice], rows: meta.rows, genres: meta.genres, works: meta.works };
  const tmp = path.join(dir, `tmdb.json.${process.pid}.tmp`);
  await fs.writeFile(tmp, JSON.stringify(doc) + '\n'); await fs.rename(tmp, path.join(dir, 'tmdb.json'));
  return doc;
}
