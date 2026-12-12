// Playback timing policy. Every value is PROPOSED (Final-Spec-03 DEC-02) and must be replaced by
// measured values after the S1 hardware session (H6 release timing, H7 hung prepare).
export interface PlaybackPolicy {
  readonly verified: false | { by: string; at: string };
  /** prepareAsync deadline. */
  readonly startupMs: number;
  /** Media-time advance required before a session counts as playing. */
  readonly verifyAdvanceMs: number;
  /** Wall-clock limit for that advance after play(). */
  readonly verifyDeadlineMs: number;
  /** Bound for Stop+Close to reach NONE. */
  readonly releaseMs: number;
  /** Close is attempted while prepareAsync is pending (H7-1 decides whether this is safe). */
  readonly closeDuringPrepare: boolean;
  readonly bufferingLiveMs: number;
  readonly bufferingVodMs: number;
  /** Clock unchanged while PLAYING and not buffering. */
  readonly frozenMs: number;
  readonly liveReopens: { readonly max: number; readonly windowMs: number };
  readonly vodReopens: number;
  readonly reopenDelayMs: number;
  readonly watchdogTickMs: number;
  /** VOD forward-jump guard (roadmap row 4): a position jump larger than this without a seek is undone once, then recovered. Default 120 s. */
  readonly forwardJumpMs?: number;
  /**
   * Repeated short stalls (package 3, W8; IPTV Deck's rule, Competitive-03 §01): the `count`-th buffering pause of at
   * least `minMs` within `windowMs` hands playback to the next version of the same title or channel at once, without a
   * same-source reopen. Pauses shorter than minMs are ignored; one long stall still follows the buffering limits above.
   */
  readonly repeatedStall?: { readonly count: number; readonly minMs: number; readonly windowMs: number };
}

export const PROPOSED_POLICY: PlaybackPolicy = Object.freeze({
  verified: false,
  startupMs: 15000,
  verifyAdvanceMs: 3000,
  verifyDeadlineMs: 10000,
  releaseMs: 5000,
  closeDuringPrepare: true,
  bufferingLiveMs: 20000,
  bufferingVodMs: 30000,
  frozenMs: 10000,
  liveReopens: Object.freeze({ max: 2, windowMs: 600000 }),
  vodReopens: 1,
  reopenDelayMs: 500,
  watchdogTickMs: 1000,
  repeatedStall: Object.freeze({ count: 3, minMs: 3000, windowMs: 300000 }),
});

/**
 * Policy measured on the UE50M70HAUXXH in S1 (2026-12-03, experiments/samsung-h/README.md):
 * - H6: 60/60 releases reached NONE; worst p95 stop+close ≈ 470 ms, so the 5 s release bound stands.
 * - H7-1: close() during a stuck prepareAsync reached NONE in 22 ms and the next session played, so
 *   closeDuringPrepare is safe. H7-2/3: the native prepare gives up only after ≈ 30 s, so the 15 s
 *   startup deadline keeps the decision in LORI's hands.
 * The remaining values are unchanged proposals (no hardware row measured them).
 */
export const S1_POLICY: PlaybackPolicy = Object.freeze({
  ...PROPOSED_POLICY,
  verified: Object.freeze({ by: 'S1 H6/H7 on UE50M70HAUXXH (release, stuck prepare)', at: '2026-12-03' }),
});
