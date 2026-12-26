// Deterministic source ranking (Final-Spec-03 §7 step 3) with Haven-style user preferences on top.
import type { Candidate } from '../providers/contracts';
import type { RankingPrefs, SourceHealth } from '../storage/stores';

export interface RankingInputs {
  prefs: RankingPrefs; health: ReadonlyMap<string, SourceHealth>; nowMs: number; preferredAudio: string[];
  individualEvidence: ReadonlySet<string>; providerPriority: ReadonlyMap<string, number>;
}
const DAY = 86400000;
const QUALITY: Record<string, number> = { '2160p': 2160, '4k': 2160, '1080p': 1080, '720p': 720, '576p': 576, '480p': 480, '360p': 360 };
const FORMAT: Record<string, number> = { hls: 0, mp4: 1, ts: 2 };

export function recentFailures(h: SourceHealth | undefined, nowMs: number): number {
  return h ? h.failures.filter(at => nowMs - Date.parse(at) < DAY).length : 0;
}

export function rankCandidates(candidates: readonly Candidate[], i: RankingInputs): Candidate[] {
  const orderIndex = (c: Candidate) => { const k = i.prefs.sourceOrder.indexOf(c.providerId); return k < 0 ? Number.MAX_SAFE_INTEGER : k; };
  const labelHit = (c: Candidate) => i.prefs.preferredLabels.some(l => `${c.name} ${c.groupLabel ?? ''}`.toLowerCase().includes(l.toLowerCase())) ? 0 : 1;
  const quality = (c: Candidate) => QUALITY[c.qualityLabel ?? ''] ?? 0;
  const overCap = (c: Candidate) => (i.prefs.qualityCap !== null && quality(c) > i.prefs.qualityCap ? 1 : 0);
  const audio = (c: Candidate) => {
    const prefs = i.prefs.preferredAudio.length ? i.prefs.preferredAudio : i.preferredAudio;
    const k = prefs.findIndex(l => c.audioLanguages.includes(l));
    return k < 0 ? Number.MAX_SAFE_INTEGER : k;
  };
  const success = (c: Candidate) => { const at = i.health.get(c.stableSourceId)?.lastSuccessAt; return at && i.nowMs - Date.parse(at) < 30 * DAY ? 0 : 1; };
  const demoted = (c: Candidate) => (recentFailures(i.health.get(c.stableSourceId), i.nowMs) >= 3 ? 1 : 0);
  const lane = (c: Candidate) => ((c.lane === 'catalog') !== i.prefs.preferUserSources ? 0 : 1);
  const keys: Array<(c: Candidate) => number | string> = [
    demoted,
    c => (i.individualEvidence.has(c.stableSourceId) ? 0 : 1),
    success,
    orderIndex,
    labelHit,
    overCap,
    c => -quality(c),
    audio,
    c => (c.converted ? 1 : 0),
    c => FORMAT[c.format] ?? 9,
    c => recentFailures(i.health.get(c.stableSourceId), i.nowMs),
    lane,
    c => i.providerPriority.get(c.providerId) ?? Number.MAX_SAFE_INTEGER,
    c => c.stableSourceId,
  ];
  return [...candidates].sort((a, b) => {
    for (const key of keys) {
      const x = key(a), y = key(b);
      if (x < y) return -1;
      if (x > y) return 1;
    }
    return 0;
  });
}
