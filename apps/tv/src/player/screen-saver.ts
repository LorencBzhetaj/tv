// Samsung screensaver during playback (stabilization 2026-12-23). Samsung's screensaver does not know that a video is
// playing; the app has to switch it off for playback and back on afterwards through the documented call
// webapis.appcommon.setScreenSaver (AppCommon API, since 2.3, no privilege listed; read 2026-12-23). It changes only
// this app's own state. Whether the UE50M70HAUXXH honours it is UNVERIFIED until a hardware session.
export interface ScreenSaverPort { set(on: boolean, done: () => void, failed: (code: string) => void): void }
interface AppCommon { setScreenSaver?: (state: number, ok?: () => void, bad?: (e: { code?: unknown; name?: unknown }) => void) => void; AppCommonScreenSaverState?: { SCREEN_SAVER_OFF?: number; SCREEN_SAVER_ON?: number } }

/** The platform's screensaver call, or null where it does not exist (PC preview). */
export function platformScreenSaver(scope: { webapis?: { appcommon?: unknown } } = globalThis as never): ScreenSaverPort | null {
  const api = scope.webapis?.appcommon as AppCommon | undefined;
  if (typeof api?.setScreenSaver !== 'function') return null;
  const states = api.AppCommonScreenSaverState;
  return { set: (on, done, failed) => { api.setScreenSaver!(on ? states?.SCREEN_SAVER_ON ?? 1 : states?.SCREEN_SAVER_OFF ?? 0, done, e => failed(String(e?.name ?? e?.code ?? 'unknown'))); } };
}

/** Sends only changes, one at a time and in order; a failed call is asked again at the next playback change, never in a loop. */
export function createScreenSaverGuard(port: ScreenSaverPort | null) {
  let wanted = true, actual: boolean | null = true, sending = false, failure: string | null = null;
  function send(): void {
    if (!port || sending || actual === wanted) return;
    const value = wanted; let settled = false; sending = true;
    const end = (ok: boolean, code: string | null) => { if (settled) return; settled = true; sending = false; failure = code; actual = ok ? value : null; if (wanted !== value) send(); };
    try { port.set(value, () => end(true, null), code => end(false, code)); } catch (e) { end(false, e instanceof Error ? e.name : 'unknown'); }
  }
  return {
    /** True while a video plays or is about to: the screensaver stays away. False: the TV's own behaviour is back. */
    playing(on: boolean): void { wanted = !on; send(); },
    state: () => ({ supported: !!port, off: actual === false, failure }),
  };
}
export type ScreenSaverGuard = ReturnType<typeof createScreenSaverGuard>;
