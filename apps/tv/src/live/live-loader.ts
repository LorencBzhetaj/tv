// Guide loading with the persistent guide cache (M4 Live; research 02 concept, clean-room).
// For each prioritised guide source:
// - a fresh, parsed guide replaces the stored one atomically (guide-store) and is used;
// - when no fresh guide is available or it is refused (empty, partial over complete, write failure), the
//   last-known-good stored guide is used;
// - otherwise the source is skipped.
// Guide channel lists are stored beside the programmes (`guide-meta/<src>`), written only after the
// programmes were published. A missing list falls back to the programme channel ids (names unknown).
// Fetching stays with the caller: it is network-gated (DEC-24); the dev build passes packaged data only.
import type { KeyValueStore } from '../storage/kv';
import type { GuideChannel, GuideResult } from './xmltv';
import { createGuideStore, type GuideStore } from './guide-store';
import type { LiveGuideInput } from './live-service';

export type GuideOrigin = 'fresh' | 'cached' | 'none';
export interface GuideSourceInput { id: string; priority: number; fresh: () => Promise<GuideResult | null> | GuideResult | null }

const metaKey = (src: string) => `guide-meta/${src}`;
const CHANNELS_MAX = 50_000;

export async function loadGuides(kv: KeyValueStore, inputs: readonly GuideSourceInput[], o: { nowMs: () => number; store?: GuideStore }): Promise<{ guides: LiveGuideInput[]; report: Record<string, GuideOrigin> }> {
  const store = o.store ?? createGuideStore(kv, { nowMs: o.nowMs });
  const guides: LiveGuideInput[] = [], report: Record<string, GuideOrigin> = {};
  for (const s of inputs) {
    let g: GuideResult | null = null;
    try { g = await s.fresh(); } catch { g = null; }
    if (g && g.programmes.length) {
      const r = await store.replace(s.id, g.programmes, { truncated: g.truncated });
      if (r.ok) {
        await kv.put(metaKey(s.id), g.channels.slice(0, CHANNELS_MAX)).catch(() => undefined);
        guides.push({ id: s.id, priority: s.priority, guide: g }); report[s.id] = 'fresh'; continue;
      }
    }
    const cached = await store.load(s.id).catch(() => null);
    if (cached) {
      const stored = await kv.get<GuideChannel[]>(metaKey(s.id)).catch(() => null);
      const channels = Array.isArray(stored) ? stored.filter(c => c && typeof c.id === 'string' && typeof c.name === 'string')
        : [...new Set(cached.programmes.map(p => p.channelId))].map(id => ({ id, name: id }));
      guides.push({ id: s.id, priority: s.priority, guide: { ok: true, channels, programmes: cached.programmes, quarantined: [], truncated: cached.pointer.truncated } });
      report[s.id] = 'cached'; continue;
    }
    report[s.id] = 'none';
  }
  return { guides, report };
}
