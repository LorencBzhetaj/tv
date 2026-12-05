// In-app mini player (TV_ENHANCEMENTS_SPEC D; roadmap row 15). NOT Samsung system PiP and never a second
// stream: the one AVPlay surface is resized to a corner while the user browses LORI, and restored on
// return. OFF by default until the device proof (HARDWARE-TEST-PLAN MP-1..4: surface resize, overlays
// above the video, focus, lifecycle and memory on the UE50M70HAUXXH). If the proof fails, the approved
// fallback is the existing return-to-player behaviour (Back closes playback), pending owner approval.
export type Rect = [number, number, number, number];
/** Bottom-right 16:9 tile on the 1920×1080 surface, clear of the safe-area margin. */
export const MINI_RECT: Rect = [1920 - 480 - 64, 1080 - 270 - 48, 480, 270];
export type MiniState = 'full' | 'mini';
export interface MiniPorts {
  /** Owner flag (default false) after the device proof. */
  enabled: boolean;
  /** SessionController.resize: false when nothing plays or the TV refused. */
  resize(r: Rect | null): boolean;
  /** Player overlay covers the app (true) or lets the app take focus (false). */
  covering(on: boolean): void;
}
export function createMiniPlayer(p: MiniPorts) {
  let state: MiniState = 'full';
  return {
    state: () => state,
    /** Full → mini. Refused (stays full, nothing changes) when disabled, idle, or the resize failed. */
    shrink(): boolean {
      if (!p.enabled || state === 'mini') return false;
      if (!p.resize(MINI_RECT)) return false;
      state = 'mini'; p.covering(false); return true;
    },
    /** Mini → full (OK on the tile / return to player). If the TV refuses, playback is left mini, never lost. */
    expand(): boolean {
      if (state !== 'mini') return false;
      if (!p.resize(null)) return false;
      state = 'full'; p.covering(true); return true;
    },
    /** Playback ended or was released: the next session starts full screen. */
    reset(): void { state = 'full'; },
  };
}
