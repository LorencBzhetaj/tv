// Typed stores over the key-value port: progress, lists, source health, ranking preferences and the
// last verified control state (DEC-26 item 2: enforced offline for Lane B).
import type { KeyValueStore } from './kv';
import { isWorkKey, type WorkKey } from '../identity/work-key';
import type { CodecStats, SourceObservation } from '../resolver/intelligence';
import { cleanSelection } from '../live/quick-switch';
import type { EngineStats } from '../player/engine-select';

const PROFILE = /^[A-Za-z0-9_-]{1,40}$/;
const checkProfile = (profileId: string) => { if (!PROFILE.test(profileId)) throw new Error('INVALID_PROFILE'); };
const checkWork = (workKey: string) => { if (!isWorkKey(workKey)) throw new Error('INVALID_WORKKEY'); };

export interface ProgressRecord { workKey: WorkKey; positionMs: number; durationMs: number; state: 'started' | 'completed'; updatedAt: string; lastSourceStableId: string | null;
  /** When the title was last finished. Kept while it is rewatched, so "Watched" survives new progress. */
  completedAt?: string }
export interface ListEntry { workKey: WorkKey; addedAt: string }
export interface SourceHealth { stableSourceId: string; lastSuccessAt: string | null; lastFailureAt: string | null; lastFailureClass: string | null; failures: string[] }
export interface RankingPrefs { sourceOrder: string[]; preferredLabels: string[]; qualityCap: number | null; preferredAudio: string[]; preferUserSources: boolean }
export interface ControlState { policySequence: number; userAddonsAllowed: boolean; revokedProviderIds: string[]; revokedSourceIds: string[]; verifiedAt: string }

export const DEFAULT_RANKING: RankingPrefs = Object.freeze({ sourceOrder: [], preferredLabels: [], qualityCap: null, preferredAudio: [], preferUserSources: false }) as RankingPrefs;

export function createStores(kv: KeyValueStore) {
  const progressKey = (p: string, w: string) => `progress/${p}/${w}`;
  const listKey = (list: 'watchlist' | 'favorites', p: string, w: string) => `${list}/${p}/${w}`;
  const list = (name: 'watchlist' | 'favorites') => ({
    async add(profileId: string, workKey: WorkKey, at: string): Promise<void> { checkProfile(profileId); checkWork(workKey); await kv.put(listKey(name, profileId, workKey), { workKey, addedAt: at }); },
    async remove(profileId: string, workKey: WorkKey): Promise<void> { checkProfile(profileId); checkWork(workKey); await kv.delete(listKey(name, profileId, workKey)); },
    async has(profileId: string, workKey: WorkKey): Promise<boolean> { checkProfile(profileId); return (await kv.get(listKey(name, profileId, workKey))) !== undefined; },
    async all(profileId: string): Promise<ListEntry[]> {
      checkProfile(profileId);
      const keys = await kv.keys(`${name}/${profileId}/`);
      const out: ListEntry[] = [];
      for (const k of keys) { const v = await kv.get<ListEntry>(k); if (v) out.push(v); }
      return out.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
    },
  });
  return {
    progress: {
      async get(profileId: string, workKey: WorkKey): Promise<ProgressRecord | undefined> { checkProfile(profileId); checkWork(workKey); return kv.get<ProgressRecord>(progressKey(profileId, workKey)); },
      async put(profileId: string, record: ProgressRecord): Promise<void> { checkProfile(profileId); checkWork(record.workKey); await kv.put(progressKey(profileId, record.workKey), record); },
      async remove(profileId: string, workKey: WorkKey): Promise<void> { checkProfile(profileId); await kv.delete(progressKey(profileId, workKey)); },
      async all(profileId: string): Promise<ProgressRecord[]> {
        checkProfile(profileId);
        const out: ProgressRecord[] = [];
        for (const k of await kv.keys(`progress/${profileId}/`)) { const v = await kv.get<ProgressRecord>(k); if (v) out.push(v); }
        return out;
      },
    },
    watchlist: list('watchlist'),
    favorites: list('favorites'),
    health: {
      async get(id: string): Promise<SourceHealth> {
        return (await kv.get<SourceHealth>(`health/${id}`)) ?? { stableSourceId: id, lastSuccessAt: null, lastFailureAt: null, lastFailureClass: null, failures: [] };
      },
      async success(id: string, at: string): Promise<void> {
        const h = await this.get(id);
        await kv.put(`health/${id}`, { ...h, lastSuccessAt: at, failures: [] });
      },
      async failure(id: string, failure: string, at: string): Promise<void> {
        const h = await this.get(id);
        await kv.put(`health/${id}`, { ...h, lastFailureAt: at, lastFailureClass: failure, failures: [...h.failures, at].slice(-20) });
      },
    },
    ranking: {
      async get(profileId: string): Promise<RankingPrefs> { checkProfile(profileId); return { ...DEFAULT_RANKING, ...((await kv.get<RankingPrefs>(`ranking/${profileId}`)) ?? {}) }; },
      async put(profileId: string, prefs: RankingPrefs): Promise<void> { checkProfile(profileId); await kv.put(`ranking/${profileId}`, prefs); },
      async reset(profileId: string): Promise<void> { checkProfile(profileId); await kv.delete(`ranking/${profileId}`); },
    },
    /** Source learning (resolver/intelligence.ts): measured quality per source, codec outcomes on this TV, last good source per profile and title. */
    learning: {
      async observation(id: string): Promise<SourceObservation | undefined> { return kv.get<SourceObservation>(`obs/${id}`); },
      async observe(o: SourceObservation): Promise<void> { await kv.put(`obs/${o.stableSourceId}`, o); },
      async codecs(): Promise<CodecStats> { return (await kv.get<CodecStats>('codecs/device')) ?? {}; },
      async putCodecs(stats: CodecStats): Promise<void> { await kv.put('codecs/device', stats); },
      /** Dual-engine learning (player/engine-select.ts): outcomes per engine and format on this TV. */
      async engines(): Promise<EngineStats> { return (await kv.get<EngineStats>('engines/device')) ?? {}; },
      async putEngines(stats: EngineStats): Promise<void> { await kv.put('engines/device', stats); },
      async lastGood(profileId: string, workKey: WorkKey): Promise<string | null> { checkProfile(profileId); checkWork(workKey); return (await kv.get<string>(`lastgood/${profileId}/${workKey}`)) ?? null; },
      async setLastGood(profileId: string, workKey: WorkKey, id: string): Promise<void> { checkProfile(profileId); checkWork(workKey); await kv.put(`lastgood/${profileId}/${workKey}`, id); },
    },
    /** Multi-Watch Quick Switch: pinned live channel ids per profile (live/quick-switch.ts). */
    quickSwitch: {
      async get(profileId: string): Promise<string[]> { checkProfile(profileId); return cleanSelection(await kv.get(`quick/${profileId}`)); },
      async put(profileId: string, ids: readonly string[]): Promise<void> { checkProfile(profileId); await kv.put(`quick/${profileId}`, cleanSelection(ids)); },
    },
    control: {
      async get(): Promise<ControlState | undefined> { return kv.get<ControlState>('control/state'); },
      /** Only a higher policy sequence replaces the stored state (no rollback). */
      async accept(next: ControlState): Promise<boolean> {
        const current = await kv.get<ControlState>('control/state');
        if (current && next.policySequence <= current.policySequence) return false;
        await kv.put('control/state', next);
        return true;
      },
    },
  };
}
export type Stores = ReturnType<typeof createStores>;
