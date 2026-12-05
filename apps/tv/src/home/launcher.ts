// LORI Home launcher preparation (docs/LORI_HOME_AND_DEBLOAT_SPEC.md, Extension E6). Launcher-level
// only: hiding affects the LORI Home view, never the TV. Filter rules are adapted from Couch TV
// (MIT, (c) 2026 Seagey) and Haven TV (MIT, (c) 2026 Free My TV contributors) and are UNVERIFIED on
// Tizen 10 until the L2 read-only check runs. Not imported by main.ts or the production bundle.
import type { KeyValueStore } from '../storage/kv';

export interface InstalledApp { id: string; name: string; show: boolean | null; iconPath: string | null }
/** Optional appControl extra data (ApplicationControlData). Only allow-listed keys; values are bounded strings. */
export interface AppControlData { key: string; value: string[] }
export interface LaunchRequest { appId: string; appControl: { operation: string; uri: string | null; data?: AppControlData[] } | null }
/** Extra-data keys LORI may send: PAYLOAD is the Samsung Smart Hub deep-link carrier ({"values": ...}). */
export const ALLOWED_DATA_KEYS = new Set(['PAYLOAD']);
export type LaunchResult = { ok: true; via: 'launch' | 'appControl' } | { ok: false; reason: 'NOT_INSTALLED' | 'NOT_OPENABLE' | 'NOT_ALLOWED' };

/** Platform port: tizen.application on the TV, a mock in tests. */
export interface AppCatalogPort {
  list(): Promise<InstalledApp[]>;
  launch(appId: string): Promise<boolean>;
  launchAppControl(appId: string, operation: string, uri: string | null, data?: AppControlData[]): Promise<boolean>;
}

/** Couch TV HIDE: system entries left out of the launcher by name. */
export const SYSTEM_NAMES = /^(e-Manual|User Guide|Security Center|Samsung Promotion|Smarthub Connection Test|Self Diagnosis)$/i;
/** Haven SAMSUNG_HIDDEN, abridged: platform namespaces and background pieces, with user-facing Samsung apps kept. */
export const SYSTEM_IDS = new RegExp(
  '^(org\\.volt\\.|org\\.tizen\\.(?!browser$|netflix|primevideo$)|ise-|ug-|d75857a5-)' +
  '|[Ss]ervice$|[Dd]aemon|Preview$|syspopup|[Hh]elper$|AdPlayer|AdSuite|[Kk]eyboard|\\.OTApp$' +
  '|^com\\.samsung\\.tv\\.(?!store$|SmartThingsApp$|aria-video$|tvplus$|gaminghub$)|^com\\.samsung\\.tizen\\.' +
  // Observed on UE50M70HAUXXH (Tizen 10, 2026-12-03): hospitality, maintenance and firmware modules
  // that the platform does not mark hidden.
  '|^com\\.samsung\\.(?!tv\\.)|^Com\\.Samsung\\.|^(ep-|csapi-|lib-|emergency-|p2p-|signlanguage-|samsung-easy-support$|test-)|^[0-9]{4}ePop|^[0-9]{2}emanual');
/** Couch TV STORE: a 10-character package id suggests a store app. A display hint only, never a trust decision. */
export const STORE_PACKAGE = /^[A-Za-z0-9]{10}$/;
/** appControl operations LORI Home may use in shortcuts (DEC-21/22 handoff). Plex eden_resume stays out. */
export const ALLOWED_OPERATIONS = new Set(['http://tizen.org/appcontrol/operation/view', 'http://tizen.org/appcontrol/operation/default']);

export const LAYOUT_LIMITS = { favorites: 24, order: 300, hidden: 300, shortcuts: 24, rows: 8, label: 40 } as const;
export const LAYOUT_SCHEMA = 1;

export interface Shortcut { id: string; label: string; target: { kind: 'lori'; route: 'search' | 'live' | 'details'; workKey: string | null } | { kind: 'app'; appId: string; operation: string | null } }
export interface HomeLayout {
  schema: typeof LAYOUT_SCHEMA; sequence: number;
  favorites: string[]; order: string[]; hidden: string[]; shortcuts: Shortcut[];
  rows: Array<'continue' | 'live' | 'favorites' | 'apps' | 'shortcuts'>;
}
export const DEFAULT_LAYOUT: HomeLayout = Object.freeze({ schema: LAYOUT_SCHEMA, sequence: 0, favorites: [], order: [], hidden: [], shortcuts: [], rows: ['continue', 'live', 'favorites', 'apps'] }) as HomeLayout;

export const isSystemApp = (a: InstalledApp) => SYSTEM_NAMES.test(a.name) || SYSTEM_IDS.test(a.id);
const APP_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export interface ShownApp extends InstalledApp { favorite: boolean; storeHint: boolean }
/**
 * Apps for the launcher: drops this app, system entries, apps the platform marks hidden (unless the
 * user pinned them), and the user's hidden list; then favorites, the user's order, and the name.
 */
/** LORI's own development, diagnostic and test packages. Hidden from the default layout (even when
 *  pinned); shown only in the optional developer view. Production LORI TV is not listed here. */
export const DEV_APP_ID = /^(LoriDv0001|LoriRp0001|LoriHm0001|AvB09LoriX|AvP09LoriT|HsA10LoriX)./;
export const isDevApp = (a: Pick<InstalledApp, 'id'>): boolean => DEV_APP_ID.test(a.id);

export function visibleApps(all: readonly InstalledApp[], layout: HomeLayout, selfId: string, options: { showHidden?: boolean; developer?: boolean } = {}): ShownApp[] {
  const hidden = new Set(layout.hidden), fav = new Map(layout.favorites.map((id, i) => [id, i])), pos = new Map(layout.order.map((id, i) => [id, i]));
  const seen = new Set<string>();
  const out: ShownApp[] = [];
  for (const a of all) {
    if (!APP_ID.test(a.id) || seen.has(a.id) || a.id === selfId) continue;
    seen.add(a.id);
    if (isDevApp(a) && !options.developer) continue;
    const pinned = fav.has(a.id) || pos.has(a.id);
    if (isSystemApp(a) && !pinned) continue;
    if (a.show === false && !pinned) continue;
    if (hidden.has(a.id) && !options.showHidden) continue;
    out.push({ ...a, favorite: fav.has(a.id), storeHint: STORE_PACKAGE.test(a.id.split('.')[0] ?? '') });
  }
  const big = Number.MAX_SAFE_INTEGER;
  return out.sort((x, y) => (fav.get(x.id) ?? big) - (fav.get(y.id) ?? big) || (pos.get(x.id) ?? big) - (pos.get(y.id) ?? big)
    || x.name.localeCompare(y.name, 'en', { sensitivity: 'base' }) || x.id.localeCompare(y.id, 'en'));
}

/** Validates a layout (from storage or the Manager). Returns null when it must be rejected. */
export function validateLayout(input: unknown): HomeLayout | null {
  if (!input || typeof input !== 'object') return null;
  const o = input as Record<string, unknown>;
  if (o.schema !== LAYOUT_SCHEMA || !Number.isSafeInteger(o.sequence) || (o.sequence as number) < 0) return null;
  const ids = (v: unknown, max: number) => Array.isArray(v) && v.length <= max && v.every(x => typeof x === 'string' && APP_ID.test(x)) && new Set(v).size === v.length ? v as string[] : null;
  const favorites = ids(o.favorites, LAYOUT_LIMITS.favorites), order = ids(o.order, LAYOUT_LIMITS.order), hidden = ids(o.hidden, LAYOUT_LIMITS.hidden);
  if (!favorites || !order || !hidden) return null;
  const rowKinds = new Set(['continue', 'live', 'favorites', 'apps', 'shortcuts']);
  if (!Array.isArray(o.rows) || !o.rows.length || o.rows.length > LAYOUT_LIMITS.rows || !o.rows.every(r => rowKinds.has(r as string)) || new Set(o.rows).size !== o.rows.length) return null;
  if (!Array.isArray(o.shortcuts) || o.shortcuts.length > LAYOUT_LIMITS.shortcuts) return null;
  const shortcuts: Shortcut[] = [];
  for (const s of o.shortcuts as Array<Record<string, unknown>>) {
    if (!s || typeof s.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(s.id) || typeof s.label !== 'string' || !s.label.trim() || s.label.length > LAYOUT_LIMITS.label) return null;
    const t = s.target as Record<string, unknown> | undefined;
    if (t?.kind === 'lori') {
      if (!['search', 'live', 'details'].includes(t.route as string)) return null;
      const wk = t.workKey ?? null;
      if (t.route === 'details' ? !(typeof wk === 'string' && /^[mse]:[a-z0-9:._-]{1,120}$/i.test(wk)) : wk !== null) return null;
      shortcuts.push({ id: s.id, label: s.label, target: { kind: 'lori', route: t.route as 'search', workKey: wk as string | null } });
    } else if (t?.kind === 'app') {
      const op = t.operation ?? null;
      if (typeof t.appId !== 'string' || !APP_ID.test(t.appId) || (op !== null && !ALLOWED_OPERATIONS.has(op as string))) return null;
      shortcuts.push({ id: s.id, label: s.label, target: { kind: 'app', appId: t.appId, operation: op as string | null } });
    } else return null;
  }
  if (new Set(shortcuts.map(s => s.id)).size !== shortcuts.length) return null;
  return { schema: LAYOUT_SCHEMA, sequence: o.sequence as number, favorites, order, hidden, shortcuts, rows: o.rows as HomeLayout['rows'] };
}

/** Launch chain (Couch TV / Haven order): launch, then an allow-listed appControl, then a clear failure. */
export async function launchApp(port: AppCatalogPort, installed: readonly InstalledApp[], req: LaunchRequest): Promise<LaunchResult> {
  if (!installed.some(a => a.id === req.appId)) return { ok: false, reason: 'NOT_INSTALLED' };
  if (req.appControl && !ALLOWED_OPERATIONS.has(req.appControl.operation)) return { ok: false, reason: 'NOT_ALLOWED' };
  if (req.appControl?.data && (req.appControl.data.length > 2 || req.appControl.data.some(d => !ALLOWED_DATA_KEYS.has(d.key) || d.value.length !== 1 || d.value.some(v => typeof v !== 'string' || v.length > 300)))) return { ok: false, reason: 'NOT_ALLOWED' };
  if (!req.appControl) { try { if (await port.launch(req.appId)) return { ok: true, via: 'launch' }; } catch { /* fall through */ } }
  const op = req.appControl ?? { operation: 'http://tizen.org/appcontrol/operation/default', uri: null };
  try { if (await port.launchAppControl(req.appId, op.operation, op.uri, req.appControl?.data)) return { ok: true, via: 'appControl' }; } catch { /* fall through */ }
  return { ok: false, reason: 'NOT_OPENABLE' };
}

/**
 * Per-profile layout store. Keeps the previous accepted layout for rollback; a Manager document is
 * accepted only if valid and newer. reset() returns to defaults (unhide everything) and is reversible
 * through rollback(). Changes only LORI Home data, never the TV.
 */
export function createLayoutStore(kv: KeyValueStore) {
  const key = (p: string, slot: 'current' | 'previous') => { if (!/^[A-Za-z0-9_-]{1,40}$/.test(p)) throw new Error('INVALID_PROFILE'); return `home-layout/${p}/${slot}`; };
  async function current(p: string): Promise<HomeLayout> { return validateLayout(await kv.get(key(p, 'current'))) ?? DEFAULT_LAYOUT; }
  async function commit(p: string, next: HomeLayout) { await kv.put(key(p, 'previous'), await current(p)); await kv.put(key(p, 'current'), next); }
  return {
    current,
    async accept(p: string, doc: unknown): Promise<{ ok: true } | { ok: false; reason: 'INVALID' | 'STALE' }> {
      const next = validateLayout(doc);
      if (!next) return { ok: false, reason: 'INVALID' };
      if (next.sequence <= (await current(p)).sequence) return { ok: false, reason: 'STALE' };
      await commit(p, next); return { ok: true };
    },
    async edit(p: string, change: (l: HomeLayout) => Omit<HomeLayout, 'schema' | 'sequence'>): Promise<boolean> {
      const cur = await current(p);
      const next = validateLayout({ ...change(structuredClone(cur)), schema: LAYOUT_SCHEMA, sequence: cur.sequence + 1 });
      if (!next) return false;
      await commit(p, next); return true;
    },
    async reset(p: string) { const cur = await current(p); await commit(p, { ...DEFAULT_LAYOUT, sequence: cur.sequence + 1 }); },
    async rollback(p: string): Promise<boolean> {
      const prev = validateLayout(await kv.get(key(p, 'previous')));
      if (!prev) return false;
      const cur = await current(p);
      await kv.put(key(p, 'current'), { ...prev, sequence: cur.sequence + 1 }); await kv.delete(key(p, 'previous')); return true;
    },
  };
}
