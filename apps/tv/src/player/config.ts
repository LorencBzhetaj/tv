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
});
