// Persistent guide cache (M4 Live; research 02 concept, clean-room). One guide per authorized source,
// stored in the KeyValueStore (IndexedDB on the TV).
// Replacement is atomic:
// - the new generation is written in chunks;
// - the source pointer switches with ONE put, and only after every chunk is written and counted;
// - old chunks are deleted afterwards.
// A failed or truncated import therefore keeps the last-known-good guide. Overdue sources refresh on
// app resume. A failing source never blocks the others.
import type { KeyValueStore } from '../storage/kv';
import type { GuideProgramme } from './xmltv';

export interface GuidePointer { generation: number; chunks: number; count: number; importedAt: number; truncated: boolean }
export const GUIDE_STORE_LIMITS = Object.freeze({ chunk: 500, programmes: 200_000, sources: 8, minImport: 1 });
const SOURCE = /^[A-Za-z0-9_-]{1,40}$/;
const ptrKey = (src: string) => `guide/${src}/current`;
const chunkKey = (src: string, gen: number, i: number) => `guide/${src}/g${gen}/c${String(i).padStart(4, '0')}`;

export type ReplaceResult = { ok: true; generation: number; count: number } | { ok: false; reason: 'BAD_SOURCE' | 'EMPTY' | 'TOO_LARGE' | 'WRITE_FAILED' | 'TRUNCATED_REFUSED'; kept: number | null };

export function createGuideStore(kv: KeyValueStore, o: { nowMs: () => number }) {
  const locks = new Map<string, Promise<unknown>>();
  /** One import at a time per source. */
  const serial = <T>(src: string, fn: () => Promise<T>): Promise<T> => { const prev = locks.get(src) ?? Promise.resolve(); const r = prev.then(fn, fn); locks.set(src, r.catch(() => undefined)); return r; };
  const pointer = async (src: string) => { const p = await kv.get<GuidePointer>(ptrKey(src)); return p && Number.isInteger(p.generation) && Number.isInteger(p.chunks) ? p : null; };

  /**
   * Atomic replace. An import marked truncated may replace the guide only when there is no
   * last-known-good guide. A partial guide never overwrites a complete one.
   */
  function replace(src: string, programmes: readonly GuideProgramme[], opts: { truncated?: boolean } = {}): Promise<ReplaceResult> {
    if (!SOURCE.test(src)) return Promise.resolve({ ok: false, reason: 'BAD_SOURCE', kept: null });
    return serial(src, async () => {
      const cur = await pointer(src), kept = cur?.generation ?? null;
      if (programmes.length < GUIDE_STORE_LIMITS.minImport) return { ok: false, reason: 'EMPTY', kept };
      if (programmes.length > GUIDE_STORE_LIMITS.programmes) return { ok: false, reason: 'TOO_LARGE', kept };
      if (opts.truncated && cur && !cur.truncated) return { ok: false, reason: 'TRUNCATED_REFUSED', kept };
      const gen = (cur?.generation ?? 0) + 1, n = Math.ceil(programmes.length / GUIDE_STORE_LIMITS.chunk);
      try {
        for (let i = 0; i < n; i++) await kv.put(chunkKey(src, gen, i), programmes.slice(i * GUIDE_STORE_LIMITS.chunk, (i + 1) * GUIDE_STORE_LIMITS.chunk));
        // Verify what was written before switching (a quota or engine failure must not publish a short guide).
        let count = 0;
        for (let i = 0; i < n; i++) count += ((await kv.get<GuideProgramme[]>(chunkKey(src, gen, i))) ?? []).length;
        if (count !== programmes.length) throw new Error('COUNT');
        await kv.put(ptrKey(src), { generation: gen, chunks: n, count, importedAt: o.nowMs(), truncated: !!opts.truncated } satisfies GuidePointer);
      } catch {
        for (const k of await kv.keys(`guide/${src}/g${gen}/`).catch(() => [] as string[])) await kv.delete(k).catch(() => undefined);
        return { ok: false, reason: 'WRITE_FAILED', kept };
      }
      await sweep(src, gen);
      return { ok: true, generation: gen, count: programmes.length };
    });
  }
  /** Deletes every generation except `keep` (best effort, small deletes). */
  async function sweep(src: string, keep: number): Promise<void> {
    for (const k of await kv.keys(`guide/${src}/g`).catch(() => [] as string[])) if (!k.startsWith(`guide/${src}/g${keep}/`)) await kv.delete(k).catch(() => undefined);
  }
  /** The current guide for a source; null when none or incomplete (an incomplete pointer is never trusted). */
  async function load(src: string): Promise<{ programmes: GuideProgramme[]; pointer: GuidePointer } | null> {
    if (!SOURCE.test(src)) return null;
    const p = await pointer(src);
    if (!p) return null;
    const out: GuideProgramme[] = [];
    for (let i = 0; i < p.chunks; i++) { const c = await kv.get<GuideProgramme[]>(chunkKey(src, p.generation, i)); if (!Array.isArray(c)) return null; out.push(...c); }
    return out.length === p.count ? { programmes: out, pointer: p } : null;
  }
  const overdue = async (src: string, maxAgeMs: number) => { const p = await pointer(src); return !p || o.nowMs() - p.importedAt >= maxAgeMs; };
  /**
   * App resume: refresh every overdue source through `fetchGuide`. The fetch is injected and is
   * network-gated by its caller (DEC-24). Failures keep the last good guide and never block other sources.
   */
  async function refreshOverdue(sources: readonly string[], maxAgeMs: number, fetchGuide: (src: string) => Promise<{ programmes: GuideProgramme[]; truncated: boolean } | null>): Promise<Record<string, ReplaceResult | 'fresh' | 'unreachable'>> {
    const out: Record<string, ReplaceResult | 'fresh' | 'unreachable'> = {};
    for (const src of sources.slice(0, GUIDE_STORE_LIMITS.sources)) {
      if (!(await overdue(src, maxAgeMs))) { out[src] = 'fresh'; continue; }
      const g = await fetchGuide(src).catch(() => null);
      out[src] = g ? await replace(src, g.programmes, { truncated: g.truncated }) : 'unreachable';
    }
    return out;
  }
  return { replace, load, overdue, refreshOverdue, pointer };
}
export type GuideStore = ReturnType<typeof createGuideStore>;
