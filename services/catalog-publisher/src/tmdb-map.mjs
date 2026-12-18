// Maps TMDB responses to LORI catalog metadata (Final-Spec-03 v2 extension shapes). Metadata only:
// nothing here makes a title playable (Lane A sources come only from rights-approved seeds).
// Trailers are recorded as YouTube video keys for an official-app handoff, never played by LORI.
export const IMAGE_SIZES = Object.freeze({ poster: 'w342', backdrop: 'w780', profile: 'w185', still: 'w300' });
/** Certification lookup order for the kids filter (Albania first, then UK, then US). */
export const CERT_COUNTRIES = Object.freeze(['AL', 'GB', 'US']);

export const str = (v, max = 4000) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
export const year = d => { const y = Number(String(d ?? '').slice(0, 4)); return Number.isInteger(y) && y > 1800 ? y : null; };
const isoDate = d => (/^\d{4}-\d\d-\d\d$/.test(String(d ?? '')) ? d : null);
const id = v => (Number.isSafeInteger(v) && v > 0 ? v : null);
export const rating = x => (typeof x?.vote_average === 'number' && x.vote_average >= 0 && x.vote_average <= 10 && Number.isInteger(x.vote_count) && x.vote_count > 0 ? { value: Math.round(x.vote_average * 10) / 10, votes: x.vote_count } : null);

const lang = v => (typeof v === 'string' && /^[a-z]{2}$/.test(v) ? v : null);
/** TMDB genre id 16 is Animation; with Japanese as the original language it is listed as anime. */
export const ANIMATION_GENRE = 16;
export const isAnime = (genres, language) => language === 'ja' && (genres ?? []).some(g => g?.id === ANIMATION_GENRE);
const episodeMark = e => (Number.isInteger(e?.season_number) && e.season_number >= 0 && Number.isInteger(e?.episode_number) && e.episode_number > 0 ? { season: e.season_number, number: e.episode_number, airDate: isoDate(e.air_date) } : null);

export function imageBase(configuration) {
  const base = configuration?.images?.secure_base_url;
  if (typeof base !== 'string' || !/^https:\/\/[a-z0-9.-]+\/[^\s?#]*$/i.test(base)) throw new Error('TMDB_CONFIGURATION');
  return base.endsWith('/') ? base : base + '/';
}
export const img = (base, size, p) => (typeof p === 'string' && /^\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(p) ? `${base}${size}${p}` : null);

export function genreMap(...lists) { const m = new Map(); for (const l of lists) for (const g of l?.genres ?? []) if (id(g.id) && str(g.name)) m.set(g.id, str(g.name, 60)); return m; }

function trailers(videos) {
  return (videos?.results ?? [])
    .filter(v => v?.site === 'YouTube' && /^[A-Za-z0-9_-]{6,20}$/.test(v.key ?? '') && (v.type === 'Trailer' || v.type === 'Teaser'))
    .sort((a, b) => (b.official === true) - (a.official === true) || (a.type === 'Trailer' ? 0 : 1) - (b.type === 'Trailer' ? 0 : 1))
    .slice(0, 3)
    .map(v => ({ site: 'youtube', key: v.key, name: str(v.name, 120), type: v.type === 'Trailer' ? 'trailer' : 'teaser', official: v.official === true, language: str(v.iso_639_1, 5) || null }));
}

function cast(credits, base, limit = 20) {
  return (credits?.cast ?? []).filter(c => id(c.id) && str(c.name)).sort((a, b) => (a.order ?? 999) - (b.order ?? 999)).slice(0, limit)
    .map(c => ({ tmdb: c.id, name: str(c.name, 120), character: str(c.character, 120) || null, profileUrl: img(base, IMAGE_SIZES.profile, c.profile_path) }));
}

function movieCert(releaseDates) {
  for (const cc of CERT_COUNTRIES) {
    const r = (releaseDates?.results ?? []).find(x => x.iso_3166_1 === cc);
    const c = r?.release_dates?.map(d => str(d.certification, 12)).find(Boolean);
    if (c) return { country: cc, rating: c };
  }
  return null;
}
function tvCert(contentRatings) {
  for (const cc of CERT_COUNTRIES) { const r = (contentRatings?.results ?? []).find(x => x.iso_3166_1 === cc); if (str(r?.rating, 12)) return { country: cc, rating: str(r.rating, 12) }; }
  return null;
}

/** TMDB watch providers (data by JustWatch; attribution required). Names only, per listed region; no logos, no links fetched by the TV. */
export const WATCH_REGIONS = CERT_COUNTRIES;
const OFFER_TYPES = ['flatrate', 'free', 'ads', 'rent', 'buy'];
export function watchProviders(wp) {
  const out = {};
  for (const cc of WATCH_REGIONS) {
    const r = wp?.results?.[cc];
    if (!r || typeof r !== 'object') continue;
    const offers = [];
    for (const type of OFFER_TYPES) for (const p of (Array.isArray(r[type]) ? r[type] : []).slice(0, 12)) {
      const name = str(p?.provider_name, 60);
      if (id(p?.provider_id) && name && !offers.some(o => o.providerId === p.provider_id && o.type === type)) offers.push({ providerId: p.provider_id, provider: name, type });
    }
    if (offers.length) out[cc] = offers.slice(0, 30);
  }
  return Object.keys(out).length ? out : null;
}

export function mapMovie(m, base, genres) {
  if (!id(m?.id) || !str(m.title)) throw new Error('TMDB_MOVIE_INVALID');
  return {
    workKey: `m:tmdb:${m.id}`, kind: 'movie', tmdb: m.id, imdb: /^tt\d{5,10}$/.test(m.imdb_id ?? '') ? m.imdb_id : null,
    title: str(m.title, 300), originalTitle: str(m.original_title, 300) || null, year: year(m.release_date), releaseDate: isoDate(m.release_date),
    overview: str(m.overview), runtimeMin: Number.isInteger(m.runtime) && m.runtime > 0 ? m.runtime : null,
    genres: (m.genres ?? []).map(g => genres.get(g.id) ?? str(g.name, 60)).filter(Boolean),
    posterUrl: img(base, IMAGE_SIZES.poster, m.poster_path), backdropUrl: img(base, IMAGE_SIZES.backdrop, m.backdrop_path),
    cast: cast(m.credits, base), directors: (m.credits?.crew ?? []).filter(c => c.job === 'Director' && str(c.name)).slice(0, 3).map(c => ({ tmdb: c.id, name: str(c.name, 120) })),
    certification: movieCert(m.release_dates), trailers: trailers(m.videos), rating: rating(m), watch: watchProviders(m['watch/providers']), playable: false, source: 'tmdb',
    collection: id(m.belongs_to_collection?.id) && str(m.belongs_to_collection?.name) ? { id: m.belongs_to_collection.id, name: str(m.belongs_to_collection.name, 120) } : null,
    originalLanguage: lang(m.original_language), anime: isAnime(m.genres, m.original_language),
  };
}

export function mapSeries(t, base, genres) {
  if (!id(t?.id) || !str(t.name)) throw new Error('TMDB_TV_INVALID');
  return {
    workKey: `s:tmdb:${t.id}`, kind: 'series', tmdb: t.id, imdb: /^tt\d{5,10}$/.test(t.external_ids?.imdb_id ?? '') ? t.external_ids.imdb_id : null, title: str(t.name, 300), originalTitle: str(t.original_name, 300) || null,
    year: year(t.first_air_date), firstAirDate: isoDate(t.first_air_date), overview: str(t.overview),
    genres: (t.genres ?? []).map(g => genres.get(g.id) ?? str(g.name, 60)).filter(Boolean),
    posterUrl: img(base, IMAGE_SIZES.poster, t.poster_path), backdropUrl: img(base, IMAGE_SIZES.backdrop, t.backdrop_path),
    cast: cast(t.credits, base), certification: tvCert(t.content_ratings), trailers: trailers(t.videos), rating: rating(t), watch: watchProviders(t['watch/providers']),
    seasons: (t.seasons ?? []).filter(s => Number.isInteger(s.season_number) && s.season_number >= 0).map(s => ({
      number: s.season_number, name: str(s.name, 120), episodeCount: Number.isInteger(s.episode_count) ? s.episode_count : 0, airDate: isoDate(s.air_date), posterUrl: img(base, IMAGE_SIZES.poster, s.poster_path) })),
    status: str(t.status, 40) || null, lastEpisode: episodeMark(t.last_episode_to_air), nextEpisode: episodeMark(t.next_episode_to_air),
    originalLanguage: lang(t.original_language), anime: isAnime(t.genres, t.original_language),
    playable: false, source: 'tmdb',
  };
}

export function mapSeason(seriesId, s, base) {
  if (!id(seriesId) || !Number.isInteger(s?.season_number)) throw new Error('TMDB_SEASON_INVALID');
  return {
    seriesKey: `s:tmdb:${seriesId}`, number: s.season_number, name: str(s.name, 120), overview: str(s.overview),
    episodes: (s.episodes ?? []).filter(e => Number.isInteger(e.episode_number) && e.episode_number > 0).map(e => ({
      workKey: `e:tmdb:${seriesId}:${s.season_number}:${e.episode_number}`, number: e.episode_number, title: str(e.name, 300),
      overview: str(e.overview), airDate: isoDate(e.air_date), runtimeMin: Number.isInteger(e.runtime) && e.runtime > 0 ? e.runtime : null,
      stillUrl: img(base, IMAGE_SIZES.still, e.still_path), playable: false })),
  };
}

/** Search results reduced to movie/series hits for the TV's metadata index (people are dropped). */
export function mapSearch(r, base) {
  return (r?.results ?? []).filter(x => (x.media_type === 'movie' || x.media_type === 'tv') && id(x.id)).map(x => ({
    workKey: x.media_type === 'movie' ? `m:tmdb:${x.id}` : `s:tmdb:${x.id}`, kind: x.media_type === 'movie' ? 'movie' : 'series',
    title: str(x.title ?? x.name, 300), year: year(x.release_date ?? x.first_air_date), posterUrl: img(base, IMAGE_SIZES.poster, x.poster_path), playable: false }));
}
