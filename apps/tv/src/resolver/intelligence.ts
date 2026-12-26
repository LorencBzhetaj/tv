// Intelligent source selection on top of the deterministic ranking (resolver/ranking.ts):
// - upstream hierarchy: the same upstream stream reached through several providers is tried once
//   (the best-ranked alias is kept, the others are reported as aliases, never retried after it fails);
// - declared vs measured quality: once a source has played, the height AVPlay reported replaces the
//   label ("4K" that measures 720p ranks as 720p, and is flagged in the notes);
// - codec learning: decoder failures on THIS TV for a codec (HEVC, AV1, E-AC-3...) demote other sources
//   with that codec until a success shows the codec works;
// - automatic source selection: the last source that played this title for this profile goes first,
//   unless it has recently failed.
// Pure functions; persistence is in storage/stores.ts `learning`. Metadata never grants playback: this
// only reorders candidates that already passed the gate.
import type { Candidate } from '../providers/contracts';
import { rankCandidates, recentFailures, type RankingInputs } from './ranking';
import { isNetworkError } from '../player/errors';
import type { FailureClass } from '../player/session-controller';
import type { AvPlayTrack } from '../player/avplay-port';

export interface SourceObservation { stableSourceId: string; height: number | null; codec: string | null; bitrateKbps: number | null; at: string }
export type CodecStats = Record<string, { ok: number; fail: number }>;
export interface Intelligence {
  observations: ReadonlyMap<string, SourceObservation>;
  codecs: CodecStats;
  /** Last stableSourceId that played this title for this profile. */
  lastGood: string | null;
}
export const LEARNING_LIMITS = Object.freeze({ codecFailThreshold: 2, mismatchRatio: 1.4, maxCodecs: 16, retryBetterMs: 3600000 });

// A token may be followed by digits ("DDP5.1", "x265") but not glued inside a word.
const tok = (alts: string) => new RegExp(`(?<![a-z0-9])(?:${alts})(?![a-z])`, 'i');
const CODEC_PATTERNS: Array<[RegExp, string]> = [
  [tok('hevc|h\\.?265|x265'), 'hevc'], [tok('av1'), 'av1'], [tok('vp9'), 'vp9'],
  [tok('e-?ac-?3|ddp|dd\\+|atmos'), 'eac3'], [tok('ac-?3|dd5\\.1|dolby digital'), 'ac3'], [tok('dts(?:-?hd)?'), 'dts'],
  [tok('avc|h\\.?264|x264'), 'avc'],
];
const FOURCC: Record<string, string> = { h264: 'avc', avc1: 'avc', hevc: 'hevc', h265: 'hevc', hvc1: 'hevc', hev1: 'hevc', av01: 'av1', vp90: 'vp9', vp9: 'vp9' };

/** Codec hints a source declares in its name or group label (empty when silent). */
export function codecHints(c: Pick<Candidate, 'name' | 'groupLabel'>): string[] {
  const text = `${c.name} ${c.groupLabel ?? ''}`;
  const out: string[] = [];
  for (const [re, codec] of CODEC_PATTERNS) if (re.test(text) && !out.includes(codec)) out.push(codec);
  return out;
}

/** Origin + path, lower-case host, no query or fragment: tokens and session parameters do not make a different upstream. */
export function upstreamKey(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/{2,}/g, '/')}`;
  } catch { return null; }
}

/** The video track AVPlay reports after prepare (extra_info is JSON with Width/Height/Bit_rate/fourCC). */
export function measureVideo(tracks: readonly AvPlayTrack[]): { height: number | null; codec: string | null; bitrateKbps: number | null } | null {
  const v = tracks.find(t => String(t.type).toUpperCase() === 'VIDEO');
  if (!v?.extra_info) return null;
  let info: Record<string, unknown>;
  try { info = JSON.parse(v.extra_info) as Record<string, unknown>; } catch { return null; }
  const num = (x: unknown) => { const n = Number(x); return Number.isFinite(n) && n > 0 && n < 1e9 ? n : null; };
  const height = num(info.Height ?? info.height);
  const rate = num(info.Bit_rate ?? info.bitrate);
  const fourcc = String(info.fourCC ?? info.codec ?? '').toLowerCase().slice(0, 8);
  return { height: height && height <= 4320 ? Math.round(height) : null, codec: FOURCC[fourcc] ?? null, bitrateKbps: rate ? Math.round(rate / 1000) : null };
}

const LABEL_HEIGHT: Record<string, number> = { '2160p': 2160, '4k': 2160, '1080p': 1080, '720p': 720, '576p': 576, '480p': 480, '360p': 360 };
const heightLabel = (h: number) => (h >= 2000 ? '2160p' : h >= 1000 ? '1080p' : h >= 700 ? '720p' : h >= 560 ? '576p' : h >= 460 ? '480p' : '360p');

/** Declared label claims clearly more than was measured (e.g. "4K" measured at 720p). */
export function labelMismatch(c: Candidate, obs: SourceObservation | undefined): boolean {
  const declared = LABEL_HEIGHT[(c.qualityLabel ?? '').toLowerCase()];
  return !!(declared && obs?.height && declared >= obs.height * LEARNING_LIMITS.mismatchRatio);
}

/** A failure that says the decoder (not the network or the source) could not play it. */
export function isDecodeFailure(failure: FailureClass, code: string): boolean {
  if (code === 'still-buffering' || code === 'playback-deadline') return false; // Slow, not undecodable.
  if (failure === 'NO_CLOCK_ADVANCE' || failure === 'FROZEN_FRAME') return true;
  return failure === 'NATIVE_ERROR' && !isNetworkError(code) && /UNSUPPORTED|CODEC|DECOD|NOT_SUPPORTED|FORMAT/i.test(code);
}

export function recordCodecOutcome(stats: CodecStats, codecs: readonly string[], ok: boolean): CodecStats {
  const next: CodecStats = { ...stats };
  for (const codec of codecs) {
    if (!/^[a-z0-9]{2,8}$/.test(codec)) continue;
    if (!next[codec] && Object.keys(next).length >= LEARNING_LIMITS.maxCodecs) continue;
    const s = next[codec] ?? { ok: 0, fail: 0 };
    // A success clears the doubt; failures count up to a small cap so one good play can recover.
    next[codec] = ok ? { ok: Math.min(s.ok + 1, 50), fail: 0 } : { ok: s.ok, fail: Math.min(s.fail + 1, 10) };
  }
  return next;
}
export const codecBlocked = (stats: CodecStats, codec: string) => (stats[codec]?.fail ?? 0) >= LEARNING_LIMITS.codecFailThreshold;

export interface IntelligentRanking {
  ranked: Candidate[];
  /** kept stableSourceId → dropped aliases of the same upstream. */
  aliases: Map<string, string[]>;
  /** Why the first candidate is first (for diagnostics / the source picker). */
  notes: Map<string, string[]>;
}

export function intelligentRank(candidates: readonly Candidate[], base: RankingInputs, intel: Intelligence): IntelligentRanking {
  const byId = new Map(candidates.map(c => [c.stableSourceId, c] as const));
  // Measured quality replaces the declared label for the base ranking (cap and quality order then use reality).
  const view = candidates.map(c => {
    const o = intel.observations.get(c.stableSourceId);
    return o?.height ? { ...c, qualityLabel: heightLabel(o.height) } : c;
  });
  const baseOrder = rankCandidates(view, base).map(c => byId.get(c.stableSourceId)!);
  const pos = new Map(baseOrder.map((c, i) => [c.stableSourceId, i] as const));
  const codecsOf = (c: Candidate) => { const o = intel.observations.get(c.stableSourceId)?.codec; return o ? [o] : codecHints(c); };
  const blocked = (c: Candidate) => (codecsOf(c).some(k => codecBlocked(intel.codecs, k)) ? 1 : 0);
  const demoted = (c: Candidate) => (recentFailures(base.health.get(c.stableSourceId), base.nowMs) >= 3 ? 1 : 0);
  // The viewer's quality setting comes first. Inside it the last good source stays first, except when a better one
  // is worth trying: never tried, no failure in the last day, or proven here and healthy for an hour. One failed try
  // sends the title back to the source that works. (TV runs 2026-12-10: a film stayed on its first quality for good,
  // whatever the setting said. This narrows AC-RES-4: past success wins between sources of equal quality.)
  const heightOf = (c: Candidate) => intel.observations.get(c.stableSourceId)?.height ?? LABEL_HEIGHT[(c.qualityLabel ?? '').toLowerCase()] ?? 0;
  const overCap = (c: Candidate) => (base.prefs.qualityCap !== null && heightOf(c) > base.prefs.qualityCap ? 1 : 0);
  const played = (c: Candidate) => c.stableSourceId === intel.lastGood || !!base.health.get(c.stableSourceId)?.lastSuccessAt;
  const worthTrying = (c: Candidate) => {
    if (demoted(c) || blocked(c) || overCap(c)) return false;
    const h = base.health.get(c.stableSourceId), failedAt = h?.failures.at(-1);
    return recentFailures(h, base.nowMs) === 0 || (!!h?.lastSuccessAt && base.nowMs - Date.parse(failedAt!) > LEARNING_LIMITS.retryBetterMs);
  };
  const last = candidates.find(c => c.stableSourceId === intel.lastGood && !overCap(c));
  const known = candidates.filter(c => (last ? c === last : played(c) && !overCap(c)));
  const floor = known.length ? Math.max(...known.map(heightOf)) : Infinity;
  const better = candidates.filter(c => heightOf(c) > floor && worthTrying(c)), top = Math.max(0, ...better.map(heightOf));
  const upgrade = (c: Candidate) => (better.includes(c) && heightOf(c) === top ? 0 : 1);
  const sticky = (c: Candidate) => (c === last && !better.length && !demoted(c) && !blocked(c) ? 0 : 1);
  const mismatch = (c: Candidate) => (labelMismatch(c, intel.observations.get(c.stableSourceId)) ? 1 : 0);
  // "Up to 720p" also holds for fallback: files above the limit are left out, not tried last. Only a title with
  // nothing inside the limit still plays, from its lowest file first (the setting chooses among several sources).
  const inside = baseOrder.filter(c => !overCap(c)), allowed = inside.length ? inside : baseOrder;
  const excess = (c: Candidate) => (inside.length ? 0 : heightOf(c));
  const ordered = [...allowed].sort((a, b) =>
    demoted(a) - demoted(b) || blocked(a) - blocked(b) || excess(a) - excess(b) || upgrade(a) - upgrade(b) || sticky(a) - sticky(b) || pos.get(a.stableSourceId)! - pos.get(b.stableSourceId)!);
  // A label that overstates quality is reported, not punished: the measured height already ranks it where it belongs.
  const kept = new Map<string, string>(), aliases = new Map<string, string[]>(), ranked: Candidate[] = [];
  for (const c of ordered) {
    const key = c.upstream ?? upstreamKey(c.url);
    const head = key ? kept.get(key) : undefined;
    if (head) { aliases.set(head, [...(aliases.get(head) ?? []), c.stableSourceId]); continue; }
    if (key) kept.set(key, c.stableSourceId);
    ranked.push(c);
  }
  const notes = new Map<string, string[]>();
  for (const c of ranked) {
    const n: string[] = [];
    if (!sticky(c)) n.push('LAST_GOOD');
    if (blocked(c)) n.push('CODEC_FAILED_ON_DEVICE');
    if (mismatch(c)) n.push('LABEL_OVERSTATES_QUALITY');
    if (demoted(c)) n.push('RECENT_FAILURES');
    if (intel.observations.get(c.stableSourceId)?.height) n.push(`MEASURED_${heightLabel(intel.observations.get(c.stableSourceId)!.height!)}`);
    if (aliases.has(c.stableSourceId)) n.push(`ALIASES_${aliases.get(c.stableSourceId)!.length}`);
    if (n.length) notes.set(c.stableSourceId, n);
  }
  return { ranked, aliases, notes };
}
