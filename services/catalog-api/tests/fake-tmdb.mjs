// Synthetic TMDB for tests: API (through the publisher's real client) and image CDN. No network.
import { createTmdbClient } from '../../catalog-publisher/src/tmdb-client.mjs';

export const TOKEN = 'eyJ0ZXN0IjoiMSJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl';
export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);

const movie = id => ({ id, title: `Movie ${id}`, release_date: '2020-05-01', overview: `Overview ${id}`, poster_path: `/p${id}.jpg`, backdrop_path: `/b${id}.jpg`, vote_average: 7.1, vote_count: 10, genre_ids: [28] });
const show = id => ({ id, name: `Show ${id}`, first_air_date: '2019-02-03', overview: `Overview ${id}`, poster_path: `/p${id}.jpg`, backdrop_path: null, vote_average: 8, vote_count: 4, genre_ids: [18] });

/** Default router. `state.version` shifts list contents (to simulate TMDB changing its lists). */
export function defaultRoute(u, state) {
  const p = u.pathname.replace(/^\/3/, ''), page = Number(u.searchParams.get('page') ?? 1), v = state.version ?? 0;
  const list = (make, base) => ({ page, total_pages: 3, results: Array.from({ length: 20 }, (_, i) => make(base + v * 10000 + page * 100 + i)) });
  if (p === '/genre/movie/list') return { body: { genres: [{ id: 28, name: 'Action' }, { id: 18, name: 'Drama' }] } };
  if (p === '/genre/tv/list') return { body: { genres: [{ id: 18, name: 'Drama' }, { id: 10765, name: 'Sci-Fi & Fantasy' }] } };
  if (p === '/trending/movie/week' || p === '/movie/popular' || p === '/movie/top_rated' || p === '/movie/upcoming' || p === '/movie/now_playing' || p === '/discover/movie') return { body: list(movie, 1000) };
  if (p === '/trending/tv/week' || p === '/tv/popular' || p === '/tv/top_rated' || p === '/tv/on_the_air' || p === '/tv/airing_today' || p === '/discover/tv') return { body: list(show, 5000) };
  if (p === '/search/multi') return { body: { page, total_pages: 2, results: [
    { ...movie(77), media_type: 'movie' }, { ...show(88), media_type: 'tv' }, { id: 9, name: 'A Person', media_type: 'person' },
    { ...movie(66), media_type: 'movie', adult: true }, { media_type: 'movie', id: -1, title: 'bad' }] } };
  let m;
  if ((m = /^\/movie\/(\d+)$/.exec(p))) {
    if (m[1] === '404') return { status: 404, body: { status_message: 'nope' } };
    return { body: { ...movie(Number(m[1])), runtime: 101, genres: [{ id: 28, name: 'Action' }], credits: { cast: [{ id: 1, name: 'Actor', character: 'Hero', order: 0, profile_path: '/a1.jpg' }], crew: [{ id: 2, name: 'Dir', job: 'Director' }] },
      videos: { results: [{ site: 'YouTube', key: 'abcDEF123_-', type: 'Trailer', official: true, name: 'Trailer' }] }, release_dates: { results: [{ iso_3166_1: 'GB', release_dates: [{ certification: '12A' }] }] } } };
  }
  if ((m = /^\/tv\/(\d+)$/.exec(p))) return { body: { ...show(Number(m[1])), genres: [{ id: 18, name: 'Drama' }], seasons: [{ season_number: 0, name: 'Specials', episode_count: 1 }, { season_number: 1, name: 'Season 1', episode_count: 2, poster_path: '/s1.jpg' }], credits: { cast: [] }, videos: { results: [] }, content_ratings: { results: [{ iso_3166_1: 'US', rating: 'TV-14' }] } } };
  if ((m = /^\/tv\/(\d+)\/season\/(\d+)$/.exec(p))) return { body: { season_number: Number(m[2]), name: `Season ${m[2]}`, overview: 'S', episodes: Array.from({ length: Number(m[2]) === 9 ? 150 : 2 }, (_, i) => ({ episode_number: i + 1, name: `Ep ${i + 1}`, overview: 'x'.repeat(3000), still_path: `/e${i}.jpg`, runtime: 42 })) } };
  return { status: 404, body: {} };
}

/** TMDB API fake: records calls; `state.fail` = status to return for everything (or a function). */
export function fakeTmdb(state = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    const u = new URL(url); calls.push({ path: u.pathname, search: u.search, auth: init?.headers?.Authorization, redirect: init?.redirect });
    if (state.delay) await state.delay;
    const forced = typeof state.fail === 'function' ? state.fail(u) : state.fail;
    if (forced === 'network') throw new Error('ECONNRESET');
    const r = forced ? { status: forced, body: {}, headers: forced === 429 ? { 'retry-after': '1' } : {} } : (state.route ?? defaultRoute)(u, state);
    const status = r.status ?? 200;
    return { status, ok: status < 300, headers: { get: n => (r.headers ?? {})[n.toLowerCase()] ?? null }, text: async () => JSON.stringify(r.body ?? {}) };
  };
  const client = createTmdbClient({ token: TOKEN, fetch, cache: { get: async () => null, put: async () => {} }, sleep: async () => {}, maxAttempts: 2, rps: 1e6, burst: 1e6 });
  return { client, calls, state };
}

/** Image CDN fake. `state.images[file]` overrides { status, type, bytes, length }. */
export function fakeImages(state = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, redirect: init?.redirect, credentials: init?.credentials });
    if (state.fail === 'network') throw new Error('ECONNRESET');
    const file = url.split('/').pop(), o = (state.images ?? {})[file] ?? {};
    const status = o.status ?? state.fail ?? 200, bytes = o.bytes ?? JPEG;
    const headers = { 'content-type': o.type ?? 'image/jpeg', ...(o.length ? { 'content-length': String(o.length) } : {}) };
    return { status, ok: status < 300, headers: { get: n => headers[n.toLowerCase()] ?? null }, body: null, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
  };
  return { fetch, calls, state };
}

export function clock(start = Date.parse('2026-12-04T10:00:00Z')) { let t = start; return { now: () => t, advance: ms => { t += ms; } }; }
