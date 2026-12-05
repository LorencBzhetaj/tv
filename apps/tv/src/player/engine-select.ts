// Dual-engine playback (DEC-24 option 1 + 2): automatic choice between AVPlay (native, ignores CSP; the
// in-app origin gate is advisory) and Shaka on MSE (every request passes the preventive guard first).
// Pure decision logic; both engines sit behind the same SessionController contract, so the resolver,
// fallback and progress code do not change. Shaka stays OFF until DEC-24 is decided on hardware evidence
// (experiments/shaka/DEC24-HTTPS-EXPERIMENT.md) and the owner approves; with it off this always returns
// AVPlay, which is today's behaviour.
import type { MediaFormat } from '../providers/contracts';

export type Engine = 'avplay' | 'shaka';
export interface EngineCapabilities {
  /** Owner-approved feature flag (DEC-24). False: AVPlay only. */
  shakaEnabled: boolean;
  /** MSE present and the vendor build verified at startup. */
  mse: boolean;
  /** MediaSource.isTypeSupported results by codec family, measured on the device. */
  codecs: Partial<Record<'avc' | 'hevc' | 'aac' | 'ac3' | 'eac3', boolean>>;
  /** Shaka's TS transmux measured acceptable on this model (lab SH-05/SH-06). */
  tsTransmuxOk: boolean;
}
export interface EngineRequest {
  url: string; format: MediaFormat; kind: 'vod' | 'live';
  /** Codec hints for the candidate (resolver/intelligence codecHints or measured). */
  codecs: readonly string[];
  /** DRM-protected sources stay on AVPlay (no EME work in scope). */
  drm: boolean;
  /** The URL's origin is on the guard's exact allow-list (Shaka can only fetch listed origins). */
  guardApproved: boolean;
}
/** Per-device engine learning: failures by engine and format (bounded, reset by a success). */
export type EngineStats = Partial<Record<`${Engine}:${MediaFormat}`, { ok: number; fail: number }>>;
export interface EngineDecision { engine: Engine; fallback: Engine | null; reason: string }

const FAIL_LIMIT = 2;
const failing = (s: EngineStats, e: Engine, f: MediaFormat) => (s[`${e}:${f}`]?.fail ?? 0) >= FAIL_LIMIT;

export function selectEngine(r: EngineRequest, cap: EngineCapabilities, stats: EngineStats = {}): EngineDecision {
  const avplay = (reason: string, fallback: Engine | null = null): EngineDecision => ({ engine: 'avplay', fallback, reason });
  if (!cap.shakaEnabled) return avplay('SHAKA_DISABLED');
  if (!cap.mse) return avplay('NO_MSE');
  if (r.drm) return avplay('DRM');
  if (r.format === 'mp4') return avplay('PROGRESSIVE_MP4'); // AVPlay plays progressive MP4 natively; no segment requests to guard.
  if (!r.guardApproved) return avplay('ORIGIN_NOT_ON_GUARD');
  if (r.format === 'ts' && !cap.tsTransmuxOk) return avplay('TS_TRANSMUX_UNPROVEN');
  const unsupported = r.codecs.find(c => (c === 'avc' || c === 'hevc' || c === 'aac' || c === 'ac3' || c === 'eac3') && cap.codecs[c] === false);
  if (unsupported) return avplay(`CODEC_${unsupported.toUpperCase()}_NO_MSE`);
  if (failing(stats, 'shaka', r.format) && !failing(stats, 'avplay', r.format)) return avplay('SHAKA_FAILED_ON_DEVICE', 'shaka');
  // Shaka first for HLS on a guarded origin: requests are checked BEFORE they leave the TV.
  return { engine: 'shaka', fallback: failing(stats, 'avplay', r.format) ? null : 'avplay', reason: 'GUARDED_HLS' };
}

export function recordEngineOutcome(stats: EngineStats, engine: Engine, format: MediaFormat, ok: boolean): EngineStats {
  const k = `${engine}:${format}` as const, s = stats[k] ?? { ok: 0, fail: 0 };
  return { ...stats, [k]: ok ? { ok: Math.min(s.ok + 1, 50), fail: 0 } : { ok: s.ok, fail: Math.min(s.fail + 1, 10) } };
}

/**
 * Engine fallback is only for engine faults (decoder/MSE/player errors). A refusal by the guard or the
 * origin gate, an HTTP 401/403, or a rights decision is NOT retried on the other engine: switching engines
 * must never bypass a policy decision.
 */
export function engineFallbackAllowed(failure: string, code: string): boolean {
  if (/ORIGIN|GUARD|REQUEST_FILTER|NOT_APPROVED|POLICY|REVOKED|RIGHTS|HTTP_40[13]|UNAUTHORIZED|FORBIDDEN/i.test(`${failure} ${code}`)) return false;
  return /NATIVE_ERROR|NO_CLOCK_ADVANCE|FROZEN_FRAME|DECODE|MEDIA_SOURCE|MSE|PREPARE_TIMEOUT|3016|3014|4032/i.test(`${failure} ${code}`);
}
