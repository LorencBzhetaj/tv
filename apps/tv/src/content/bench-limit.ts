// Package 3B / B4 (Dev builds only): one installed build measures several packaged-catalog sizes. A Dev-only
// stored key (`bench/catalogLimit`, set by the TV benchmark tool) keeps the first N works of the packaged TMDB
// file before parsing; works listed in rows come first, so rows stay filled. Metadata only, like the file itself.
export const BENCH_LIMIT_KEY = 'bench/catalogLimit';
export const BENCH_LIMITS = Object.freeze({ min: 50, max: 2000 });
export function validBenchLimit(v: unknown): number | null {
  return Number.isInteger(v) && (v as number) >= BENCH_LIMITS.min && (v as number) <= BENCH_LIMITS.max ? (v as number) : null;
}
/** Returns a copy of the publication with at most `n` works (row members first, then file order). */
export function limitTmdbDoc(doc: unknown, n: number): unknown {
  if (!doc || typeof doc !== 'object' || !Array.isArray((doc as { works?: unknown }).works)) return doc;
  const d = doc as { works: Array<{ workKey?: unknown }>; rows?: Array<{ keys?: unknown }> };
  const listed = new Set((d.rows ?? []).flatMap(r => (Array.isArray(r.keys) ? r.keys : [])));
  const order = [...d.works.filter(w => listed.has(w.workKey)), ...d.works.filter(w => !listed.has(w.workKey))];
  const keep = order.slice(0, n), kept = new Set(keep.map(w => w.workKey));
  return { ...d, works: keep, rows: (d.rows ?? []).map(r => ({ ...r, keys: Array.isArray(r.keys) ? r.keys.filter(k => kept.has(k)) : [] })) };
}
