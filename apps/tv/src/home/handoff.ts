// Official-app handoff (M6; AC-HND-1..4, Lane C). "Available in <app>" opens the provider's own Samsung
// app; LORI never plays, scrapes or deep-links into protected content. Launch order and the
// allow-listed operations come from launcher.ts (launch, then appControl default/view). Without the
// application.launch/info privileges (not in the dev manifest yet) the platform calls fail and the
// user is told to open the app from the TV's Home: a clear message, never a silent failure.
import { launchApp, type AppCatalogPort, type InstalledApp, type LaunchResult } from './launcher';
import type { HandoffOffer } from '../providers/contracts';

interface TizenApplicationApi {
  getAppsInfo(ok: (list: Array<{ id: string; name: string; show?: boolean; iconPath?: string }>) => void, fail?: (e: unknown) => void): void;
  launch(id: string, ok?: () => void, fail?: (e: unknown) => void): void;
  launchAppControl(control: unknown, id: string | null, ok?: () => void, fail?: (e: unknown) => void): void;
}
interface TizenScope { tizen?: { application?: TizenApplicationApi; ApplicationControl?: new (operation: string, uri: string | null) => unknown } }

/** tizen.application adapter. Every call is guarded: a SecurityError (missing privilege) is a false/empty result. */
export function tizenAppCatalog(scope: TizenScope): AppCatalogPort | null {
  const app = scope.tizen?.application, Control = scope.tizen?.ApplicationControl;
  if (!app || typeof app.launch !== 'function') return null;
  const call = (run: (ok: () => void, fail: () => void) => void) => new Promise<boolean>(resolve => { try { run(() => resolve(true), () => resolve(false)); } catch { resolve(false); } });
  return {
    list: () => new Promise<InstalledApp[]>(resolve => {
      try { app.getAppsInfo(list => resolve(list.map(a => ({ id: String(a.id), name: String(a.name), show: typeof a.show === 'boolean' ? a.show : null, iconPath: a.iconPath ?? null }))), () => resolve([])); } catch { resolve([]); }
    }),
    launch: id => call((ok, fail) => app.launch(id, ok, fail)),
    launchAppControl: (id, operation, uri) => call((ok, fail) => { if (!Control) { fail(); return; } app.launchAppControl(new Control(operation, uri), id, ok, fail); }),
  };
}

export type HandoffResult = LaunchResult | { ok: false; reason: 'NO_APP_ID' | 'NO_PLATFORM' | 'APPS_UNKNOWN' };

export function createHandoff(port: AppCatalogPort | null) {
  let installed: InstalledApp[] | null = null;
  return {
    async open(offer: HandoffOffer): Promise<HandoffResult> {
      if (!offer.appId) return { ok: false, reason: 'NO_APP_ID' };
      if (!port) return { ok: false, reason: 'NO_PLATFORM' };
      installed ??= await port.list().catch(() => []);
      // An empty list means the app list could not be read (no application.info privilege), not "nothing installed".
      if (!installed.length) { installed = null; return { ok: false, reason: 'APPS_UNKNOWN' }; }
      return launchApp(port, installed, { appId: offer.appId, appControl: null });
    },
    /** Called after the TV returns to LORI (apps may have been installed meanwhile). */
    refresh(): void { installed = null; },
  };
}
export type Handoff = ReturnType<typeof createHandoff>;
