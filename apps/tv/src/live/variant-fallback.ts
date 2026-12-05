// Automatic quality-variant fallback for one canonical live channel (M4; research 02 concept).
// Variants arrive already ordered (declared quality within the cap, playable only: channel-merge
// variantOrder). The first one that starts wins. Rules:
// - between attempts the previous session is released first, so two sessions never overlap;
// - a media-gate refusal stops the ladder (it is a policy decision, not a stream failure);
// - when the user zaps away or closes the player mid-ladder (`current()` false), nothing more is opened
//   and a session that started late is released.
export type StartResult = { ok: true } | { ok: false; reason: string };
export interface FallbackPorts {
  play: (v: { id: string; url: string }) => Promise<StartResult>;
  /** Releases the current session; 'stuck' aborts the ladder. */
  release: () => Promise<'released' | 'stuck'>;
  /** False once the user moved on (zap, close). */
  current: () => boolean;
  onTry?: (attempt: number, of: number) => void;
}
export type FallbackOutcome = { kind: 'playing'; index: number } | { kind: 'failed'; reason: string } | { kind: 'cancelled' } | { kind: 'stuck' };

export async function playWithFallback(variants: ReadonlyArray<{ id: string; url: string }>, p: FallbackPorts): Promise<FallbackOutcome> {
  if (!variants.length) return { kind: 'failed', reason: 'NO_VARIANT' };
  let reason = 'NO_VARIANT';
  for (let i = 0; i < variants.length; i++) {
    if (i) {
      p.onTry?.(i + 1, variants.length);
      if ((await p.release()) !== 'released') return { kind: 'stuck' };
      if (!p.current()) return { kind: 'cancelled' };
    }
    const r = await p.play(variants[i]!);
    if (!p.current()) { if (r.ok) await p.release(); return { kind: 'cancelled' }; }
    if (r.ok) return { kind: 'playing', index: i };
    reason = r.reason;
    if (reason === 'MEDIA_ORIGIN_NOT_APPROVED') break;
  }
  return { kind: 'failed', reason };
}
