// LORI Home apps (E6, LORI_HOME_AND_DEBLOAT_SPEC §3): installed-app discovery, favourites, ordering,
// hiding and explicit launching, per profile. Reuses the tested launcher contracts (visibleApps,
// layout store with rollback, launch chain). It changes only LORI's own layout data: never TV settings,
// never other apps. Built into LORI TV Dev now; the same module backs the separate LORI Home package
// once that identity is approved.
import type { KeyValueStore } from '../storage/kv';
import { createLayoutStore, launchApp, visibleApps, LAYOUT_LIMITS, type AppCatalogPort, type InstalledApp, type LaunchResult, type ShownApp, type HomeLayout } from './launcher';

export type AppsListing = { ok: true; apps: Array<ShownApp & { hidden: boolean }> } | { ok: false; reason: 'APPS_UNKNOWN' };

export function createAppsService(o: { port: AppCatalogPort; kv: KeyValueStore; selfId: string; profileId: () => string }) {
  const layouts = createLayoutStore(o.kv);
  let installed: InstalledApp[] | null = null;
  const load = async () => { installed ??= await o.port.list().catch(() => []); return installed; };
  const edit = (change: (l: HomeLayout) => Omit<HomeLayout, 'schema' | 'sequence'>) => layouts.edit(o.profileId(), change);
  const move = <T>(list: T[], i: number, by: -1 | 1): T[] => { const j = i + by; if (i < 0 || j < 0 || j >= list.length) return list; const c = [...list]; [c[i], c[j]] = [c[j]!, c[i]!]; return c; };
  async function listing(showHidden: boolean, developer = false): Promise<AppsListing> {
    const all = await load();
    // An empty list means the platform list could not be read (no application.info), not "no apps".
    if (!all.length) { installed = null; return { ok: false, reason: 'APPS_UNKNOWN' }; }
    const layout = await layouts.current(o.profileId()), hidden = new Set(layout.hidden);
    return { ok: true, apps: visibleApps(all, layout, o.selfId, { showHidden, developer }).map(a => ({ ...a, hidden: hidden.has(a.id) })) };
  }
  return {
    listing,
    /** Explicit launch only (OK on a tile). Never automatic, never on focus. */
    async launch(appId: string): Promise<LaunchResult> { return launchApp(o.port, await load(), { appId, appControl: null }); },
    async toggleFavorite(appId: string): Promise<boolean> {
      return edit(l => {
        const on = l.favorites.includes(appId);
        return { ...l, favorites: on ? l.favorites.filter(x => x !== appId) : [...l.favorites, appId].slice(0, LAYOUT_LIMITS.favorites) };
      });
    },
    async toggleHidden(appId: string): Promise<boolean> {
      return edit(l => ({ ...l, hidden: l.hidden.includes(appId) ? l.hidden.filter(x => x !== appId) : [...l.hidden, appId].slice(0, LAYOUT_LIMITS.hidden),
        favorites: l.favorites.filter(x => x !== appId) }));
    },
    /** Moves an app one place within its group (favourites, or the rest) as currently shown. */
    async move(appId: string, by: -1 | 1): Promise<boolean> {
      const r = await listing(true, true); if (!r.ok) return false;
      return edit(l => {
        if (l.favorites.includes(appId)) return { ...l, favorites: move(l.favorites, l.favorites.indexOf(appId), by) };
        const rest = r.apps.filter(a => !a.favorite).map(a => a.id);
        return { ...l, order: move(rest, rest.indexOf(appId), by).slice(0, LAYOUT_LIMITS.order) };
      });
    },
    reset: () => layouts.reset(o.profileId()),
    undo: () => layouts.rollback(o.profileId()),
    /** After returning to LORI: apps may have been installed or removed meanwhile. */
    refresh(): void { installed = null; },
  };
}
export type AppsService = ReturnType<typeof createAppsService>;
