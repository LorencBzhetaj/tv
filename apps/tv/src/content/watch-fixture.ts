// Where to Watch TEST fixture for the Dev build only (no TMDB enrich run yet, DEC-09 terms open).
// Fictional titles, labelled "[Test]" (title suffix, so they sort after the real catalog) and in the overview. One offer names YouTube, an app that is
// installed on the test TV, so the provider-app launch path can be checked; "LORI Test Stream" is not an
// app, so the NOT_INSTALLED path shows. Metadata only: nothing here is playable.
import { parseTmdbPart, type TmdbPart } from './tmdb-part';

export function watchFixture(): TmdbPart | null {
  const offers = (extra: object[] = []) => ({ GB: [{ providerId: 192, provider: 'YouTube', type: 'flatrate' }, { providerId: 990001, provider: 'LORI Test Stream', type: 'free' }, ...extra] });
  const work = (n: number, kind: 'movie' | 'series', watch: object) => ({
    workKey: `${kind === 'movie' ? 'm' : 's'}:tmdb:${990000000 + n}`, kind, title: `Where to Watch Test ${n} [Test]`, playable: false,
    overview: 'Test metadata: a fictional title used to check the Where to Watch section and streaming-service rails. Not a real offer.',
    genres: ['Test'], cast: [], trailers: [], watch,
  });
  const r = parseTmdbPart({ schema: 1, source: 'tmdb', attribution: ['Where to Watch test data (fictional, LORI Dev only).'], rows: [], works: [
    work(1, 'movie', offers([{ providerId: 990002, provider: 'LORI Test Store', type: 'rent' }])), work(2, 'movie', offers()), work(3, 'series', offers()), work(4, 'series', offers()),
  ] });
  return r.ok ? r.part : null;
}
