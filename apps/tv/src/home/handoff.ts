// Official-app handoff (M6; AC-HND-1..4, Lane C). "Available in <app>" opens the provider's own Samsung
// app; LORI never plays, scrapes or deep-links into protected content. Launch order and the
// allow-listed operations come from launcher.ts (launch, then appControl default/view). Without the
// application.launch/info privileges (not in the dev manifest yet) the platform calls fail and the
// user is told to open the app from the TV's Home: a clear message, never a silent failure.
import { launchApp, type AppCatalogPort, type AppControlData, type InstalledApp, type LaunchResult } from './launcher';
import type { HandoffOffer } from '../providers/contracts';

interface TizenApplicationApi {
  getAppsInfo(ok: (list: Array<{ id: string; name: string; show?: boolean; iconPath?: string }>) => void, fail?: (e: unknown) => void): void;
  launch(id: string, ok?: () => void, fail?: (e: unknown) => void): void;
  launchAppControl(control: unknown, id: string | null, ok?: () => void, fail?: (e: unknown) => void): void;
}
interface TizenScope { tizen?: { application?: TizenApplicationApi; ApplicationControl?: new (operation: string, uri: string | null, mime?: string | null, category?: string | null, data?: unknown[]) => unknown; ApplicationControlData?: new (key: string, value: string[]) => unknown } }

/** tizen.application adapter. Every call is guarded: a SecurityError (missing privilege) is a false/empty result. */
export function tizenAppCatalog(scope: TizenScope): AppCatalogPort | null {
  const app = scope.tizen?.application, Control = scope.tizen?.ApplicationControl, Data = scope.tizen?.ApplicationControlData;
  if (!app || typeof app.launch !== 'function') return null;
  const call = (run: (ok: () => void, fail: () => void) => void) => new Promise<boolean>(resolve => { try { run(() => resolve(true), () => resolve(false)); } catch { resolve(false); } });
  return {
    list: () => new Promise<InstalledApp[]>(resolve => {
      try { app.getAppsInfo(list => resolve(list.map(a => ({ id: String(a.id), name: String(a.name), show: typeof a.show === 'boolean' ? a.show : null, iconPath: a.iconPath ?? null }))), () => resolve([])); } catch { resolve([]); }
    }),
    launch: id => call((ok, fail) => app.launch(id, ok, fail)),
    launchAppControl: (id, operation, uri, data) => call((ok, fail) => {
      if (!Control || (data?.length && !Data)) { fail(); return; }
      const extra = data?.length ? data.map(d => new Data!(d.key, d.value)) : undefined;
      app.launchAppControl(extra ? new Control(operation, uri, null, null, extra) : new Control(operation, uri), id, ok, fail);
    }),
  };
}

/** Samsung YouTube app on the UE50M70HAUXXH (observed app list 2026-12-03). */
export const YOUTUBE_APP_ID = '9Ur5IzDKqV.TizenYouTube';
/** Samsung's own Screen Mirroring receiver (present on the UE50M70HAUXXH, TV probe 2026-12-04; foreground behaviour after launch unconfirmed). */
export const SCREEN_MIRRORING_APP_ID = 'org.tizen.ScreenMirroring-app-tv';
/**
 * Candidate deep-link forms for one exact video (no public Samsung/YouTube document confirms one for the
 * Tizen YouTube app). B is the default: the watch URL as a view operation PLUS the Smart Hub PAYLOAD
 * carrier, so whichever the app reads opens the video. A and C exist for the dev-build physical check.
 * All are official URLs or official launch parameters; LORI never fetches or extracts anything.
 */
export type TrailerVariant = 'A' | 'B' | 'C';
export function trailerControl(key: string, v: TrailerVariant): { operation: string; uri: string | null; data: AppControlData[] } {
  const payload: AppControlData = { key: 'PAYLOAD', value: [JSON.stringify({ values: `v=${key}` })] };
  if (v === 'A') return { operation: 'http://tizen.org/appcontrol/operation/default', uri: null, data: [payload] };
  if (v === 'C') return { operation: 'http://tizen.org/appcontrol/operation/view', uri: `https://www.youtube.com/tv#/watch?v=${key}`, data: [] };
  return { operation: 'http://tizen.org/appcontrol/operation/view', uri: `https://www.youtube.com/watch?v=${key}`, data: [payload] };
}
export type TrailerResult = { ok: true; deepLink: boolean } | { ok: false; reason: 'NOT_INSTALLED' | 'NOT_OPENABLE' | 'NO_PLATFORM' | 'APPS_UNKNOWN' | 'INVALID' };

export type HandoffResult = LaunchResult | { ok: false; reason: 'NO_APP_ID' | 'NO_PLATFORM' | 'APPS_UNKNOWN' };

export function createHandoff(port: AppCatalogPort | null) {
  let installed: InstalledApp[] | null = null;
  return {
    /**
     * Where to watch: open the provider's own app when it is installed, matched by folded name (no app
     * ids are guessed). LORI only launches the app; it never plays or deep-links the provider's content.
     */
    async openByName(provider: string): Promise<HandoffResult | { ok: false; reason: 'NOT_INSTALLED' }> {
      if (!port) return { ok: false, reason: 'NO_PLATFORM' };
      installed = await port.list().catch(() => []);
      if (!installed.length) { installed = null; return { ok: false, reason: 'APPS_UNKNOWN' }; }
      const app = matchProviderApp(provider, installed);
      if (!app) return { ok: false, reason: 'NOT_INSTALLED' };
      return launchApp(port, installed, { appId: app.id, appControl: null });
    },
    async open(offer: HandoffOffer): Promise<HandoffResult> {
      if (!offer.appId) return { ok: false, reason: 'NO_APP_ID' };
      if (!port) return { ok: false, reason: 'NO_PLATFORM' };
      installed = await port.list().catch(() => []);
      // An empty list means the app list could not be read (no application.info privilege), not "nothing installed".
      if (!installed.length) { installed = null; return { ok: false, reason: 'APPS_UNKNOWN' }; }
      return launchApp(port, installed, { appId: offer.appId, appControl: null });
    },
    /**
     * Trailers (metadata from TMDB) open in the official YouTube app; LORI never plays them. First an
     * appControl "view" with the watch URL (deep link; UNVERIFIED on this TV until checked), then a
     * plain launch, where the user finds the trailer themselves. LORI never fetches the URL.
     */
    async trailer(key: string, variant: TrailerVariant = 'B'): Promise<TrailerResult> {
      if (!/^[A-Za-z0-9_-]{6,20}$/.test(key)) return { ok: false, reason: 'INVALID' };
      if (!port) return { ok: false, reason: 'NO_PLATFORM' };
      installed = await port.list().catch(() => []);
      if (!installed.length) { installed = null; return { ok: false, reason: 'APPS_UNKNOWN' }; }
      const deep = await launchApp(port, installed, { appId: YOUTUBE_APP_ID, appControl: trailerControl(key, variant) });
      if (deep.ok) return { ok: true, deepLink: true };
      if (deep.reason === 'NOT_INSTALLED') return { ok: false, reason: 'NOT_INSTALLED' };
      const plain = await launchApp(port, installed, { appId: YOUTUBE_APP_ID, appControl: null });
      return plain.ok ? { ok: true, deepLink: false } : { ok: false, reason: 'NOT_OPENABLE' };
    },
    /**
     * Full-phone mirroring (LORI_CAST_SPEC, explicit mode): LORI only opens Samsung's receiver; the phone
     * starts mirroring with its own OS consent and the stream stays in Samsung's system path.
     */
    async openMirroring(): Promise<HandoffResult> {
      if (!port) return { ok: false, reason: 'NO_PLATFORM' };
      installed = await port.list().catch(() => []);
      if (!installed.length) { installed = null; return { ok: false, reason: 'APPS_UNKNOWN' }; }
      return launchApp(port, installed, { appId: SCREEN_MIRRORING_APP_ID, appControl: null });
    },
    /**
     * W7: which of these provider names match an installed app. Null when the app list cannot be read
     * (no platform or privilege): then nothing is filtered and a launch reports what happened.
     */
    async installedNames(names: readonly string[]): Promise<Set<string> | null> {
      if (!port) return null;
      installed = await port.list().catch(() => []);
      if (!installed.length) { installed = null; return null; }
      const list = installed;
      return new Set(names.filter(n => !!matchProviderApp(n, list)));
    },
    /** Called after the TV returns to LORI (apps may have been installed meanwhile). */
    refresh(): void { installed = null; },
  };
}
export type Handoff = ReturnType<typeof createHandoff>;

const foldName = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\+/g, ' plus').replace(/[^a-z0-9]+/g, ' ').trim();
/** Provider name ("Disney Plus", "Amazon Prime Video", "Netflix basic with Ads") → installed app with the same core name. */
export function matchProviderApp(provider: string, installed: readonly InstalledApp[]): InstalledApp | null {
  const p = foldName(provider).replace(/\b(with ads|basic|standard|premium|kids|amazon channel|apple tv channel)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (p.length < 3) return null;
  const visible = installed.filter(a => a.show !== false);
  // Never guess between multiple registrations or launch a partial-name lookalike.
  const names = new Set([p]);
  if (p === 'amazon prime video') names.add('prime video');
  const matches = visible.filter(a => names.has(foldName(a.name)));
  return matches.length === 1 ? matches[0]! : null;
}
