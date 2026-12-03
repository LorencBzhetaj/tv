// Typed boundary over Samsung webapis.avplay. Only this module family touches the native player.
// Method shapes follow Samsung's AVPlay API; behaviour on UE50M70HAUXXH is UNVERIFIED until the
// S1 hardware session (H6, H7, H11) records it.

export type NativeState = 'NONE' | 'IDLE' | 'READY' | 'PLAYING' | 'PAUSED' | string;

export interface AvPlayListener {
  onbufferingstart?(): void;
  onbufferingprogress?(percent: number): void;
  onbufferingcomplete?(): void;
  oncurrentplaytime?(ms: number): void;
  onstreamcompleted?(): void;
  onerror?(error: unknown): void;
  onsubtitlechange?(duration: number, text: string): void;
}

export interface AvPlayTrack { type: string; index: number; extra_info?: string }

export interface AvPlayPort {
  getState(): NativeState;
  open(url: string): void;
  close(): void;
  stop(): void;
  prepareAsync(ready: () => void, failed: (error: unknown) => void): void;
  play(): void;
  pause(): void;
  seekTo(ms: number, done: () => void, failed: (error: unknown) => void): void;
  setListener(listener: AvPlayListener): void;
  setDisplayRect(x: number, y: number, width: number, height: number): void;
  setDisplayMethod?(method: string): void;
  getCurrentTime(): number;
  getDuration(): number;
  getTotalTrackInfo?(): AvPlayTrack[];
  setSelectTrack?(type: 'AUDIO' | 'TEXT', index: number): void;
  setSilentSubtitle?(silent: boolean): void;
  /** S1 H11-3 / P2: takes a plain filesystem path (a file:// URI is rejected); call after open(), before prepare. */
  setExternalSubtitlePath?(path: string): void;
}

/** Returns the platform player only when the documented API surface is present. */
export function platformAvPlay(scope: { webapis?: { avplay?: unknown } } = globalThis as never): AvPlayPort | null {
  const candidate = scope.webapis?.avplay as Partial<AvPlayPort> | undefined;
  const required: Array<keyof AvPlayPort> = ['getState', 'open', 'close', 'stop', 'prepareAsync', 'play', 'pause',
    'seekTo', 'setListener', 'setDisplayRect', 'getCurrentTime', 'getDuration'];
  return candidate && required.every(name => typeof candidate[name] === 'function') ? candidate as AvPlayPort : null;
}
