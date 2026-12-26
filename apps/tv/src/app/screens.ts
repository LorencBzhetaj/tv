// Integrated screens (plan M1): Home rails, Movies, Series, Search, Watchlist, Settings and Details,
// rendered into the frame's content area on the frame's FocusManager and NavigationStack. Promoted
// from the B5 preview; data comes from the CatalogService and stores, never from fixtures. Metadata
// never makes a title playable: Play exists only when the catalog verified a Lane A source.
import type { UserAddons } from '../addons/user-addons';
import { usesPlainHttp } from '../sources/source-registry';
import type { SourceConnector, ConnectStatus } from '../sources/connector';
import type { TitleLinkStore } from '../catalog/title-match';
import type { FocusManager, FocusNode } from '../focus/focus-manager';
import type { NavigationEntry, NavigationStack } from '../navigation/navigation-stack';
import { format, translate, type Locale, type MessageKey } from '../locales';
import type { Stores, ProgressRecord } from '../storage/stores';
import type { createRecentSearches, SearchResult } from '../search/index';
import { continueWatching, episodesFromProgress, episodeRowState, resumePosition } from '../progress/policy';
import { clock, homeModel, primaryAction, searchModel, nearestSurvivor, sourcesPanel, type Card, type PrimaryAction } from '../ui/view-models';
import type { CatalogEntry } from '../catalog/unified';
import type { WorkKey } from '../identity/work-key';
import type { CatalogService } from './catalog-service';
import type { ScreenFeed } from '../content/packaged-catalog';
import type { ProviderControl } from '../providers/provider-control';
import { watchFor } from '../content/tmdb-part';
import { secureRandomBytes } from '../util/secure-random';
import { applyFilter, availabilityState, collectionMates, cycle, episodeNews, filterOptions, NO_FILTER, rowsFor, rowTitleKey, seasonOrder, upcomingDate, whatTonight, type BrowseFilter } from './browse';
import type { LiveService } from '../live/live-service';
import { quickTiles, quickRing, toggleQuick, QUICK_SWITCH_MAX } from '../live/quick-switch';
import { sportsList, sportsOf, isStale, mapEventToChannels, watchTarget, type SportsFeed, type SportsTab } from '../sports/sports';
import type { SourceRegistry, AddError, SourceStatus } from '../sources/source-registry';
import type { Handoff, HandoffResult } from '../home/handoff';
import type { AppsService } from '../home/apps-service';
import { renderAppsView, newAppsViewState } from '../home/apps-view';
import { kidsVisible, PROFILE_LIMITS, type Profile } from '../profiles/profiles';
import type { ProfileService, GateResult } from '../profiles/profile-service';
import type { PinCheck } from '../profiles/pin';

/** Samsung IME keys (S1 K1-1 measured Done = 65376). */
export const IME_DONE = 65376, IME_CANCEL = 65385;
/** Titles added to "All titles" per press, and the most one screen shows. */
export const GRID_PAGE = 60, GRID_MAX = 360;
/** Rows built when Movies or Series opens; the rest are built one step ahead of the focus (B5: 26 rows took 1.5–3.3 s on the TV). */
export const FIRST_ROWS = 5;
/** Episodes shown at once; longer seasons get a row of ranges (a TMDB season can have hundreds). */
export const EPISODE_PAGE = 50;
/** Season buttons shown at once; a series with more gets a row of season ranges (one packaged series has 556). */
export const SEASON_PAGE = 24;
/** Longest discovery rail once the catalog service has added pages to it. */
const RAIL_CARDS = 100;
/** Results the local index returns for one query; further pages are not asked for beyond it. */
const SEARCH_LIMIT = 60;
export type Screen = 'home' | 'live' | 'guide' | 'sports' | 'movies' | 'series' | 'search' | 'favorites' | 'watchlist' | 'apps' | 'profiles' | 'settings' | 'details' | 'sources';
export type NavScreen = Exclude<Screen, 'details' | 'sources'>;
export const NAV_SCREENS: readonly NavScreen[] = ['home', 'live', 'guide', 'sports', 'movies', 'series', 'search', 'favorites', 'watchlist', 'apps', 'profiles', 'settings'];
/** Live and Guide need a live source; without one (production today) their nav items stay disabled. */
export const LIVE_SCREENS: ReadonlySet<NavScreen> = new Set(['live', 'guide']);
/** Package-local artwork only (img-src 'self'); remote image URLs are never rendered. */
/** Labelled test fixtures (title ends in '[Test]') sort after every real title in the grids. */
export const testLast = (e: { title: string }): number => (e.title.endsWith('[Test]') ? 1 : 0);
const LOCAL_IMAGE = /^media\/tmdb\/[A-Za-z0-9_.-]+$/;
/** Results refresh delay while typing; the typed text itself appears immediately (the field is never rebuilt). */
export const SEARCH_DEBOUNCE_MS = 150;
/**
 * LORI on-screen keyboard (2026-12-05). The Samsung IME shrinks the app window (1080 -> 568 px) and its
 * dismissal re-rasters the whole surface (black flash, measured as platform cost). With the LORI
 * keyboard the field stays mounted and focused but read-only, so the IME never opens and the window never
 * resizes. The Samsung keyboard remains available from the last key row.
 */
export const OSK_ROWS: readonly (readonly string[])[] = [['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'], ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'], ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ë'], ['z', 'x', 'c', 'v', 'b', 'n', 'm', 'ç', '-', "'"]];
const QUERY_MAX = 100;
const hhmm = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export interface AppServices {
  build: 'production' | 'dev';
  /** True only in a Dev package built from an approved network profile. */
  online?: boolean;
  catalog: CatalogService;
  stores: Stores;
  recent: ReturnType<typeof createRecentSearches>;
  /** False when the store is session-only (IndexedDB unavailable or not yet verified for this build). */
  persistent: boolean;
  /** Media origins and exact packaged URLs the player may open (S1: the package CSP does not bind the native player). */
  mediaApproved: ReadonlySet<string>;
  profileId(): string;
  now(): string;
  /** Live TV channels and guide (M4). Null when no live source is configured. */
  live?: LiveService | null;
  /** Result of applying the signed Manager lineup (roadmap 12b), shown in Settings → Sources. */
  lineup?: { status: string; sequence: number | null; channels: number; scheme: 'test-only' | 'ecdsa-p256-sha256' | null } | null;
  /** Signed provider registry (providers/provider-control.ts), shown in Settings → Sources. */
  providers?: Pick<ProviderControl, 'rows' | 'status' | 'sequence' | 'scheme' | 'locked'> | null;
  /** Sports Center feed (fixture until a licensed feed is chosen). Null: the Sports item stays disabled. */
  sports?: (() => SportsFeed) | null;
  /** The user's own sources (M5). Null when this build has no Source Manager. */
  sources?: SourceRegistry | null;
  /** Official-app handoff (M6). Null when the platform has no application API (PC preview). */
  handoff?: Handoff | null;
  /** Profiles and parental PIN (M7, ADR-006). */
  profiles?: ProfileService | null;
  /** Starts the app again (offered when the saved profiles could not be opened). */
  restart?: () => void;
  /** Installed apps launcher (E6 LORI Home). Null without the application API. */
  apps?: AppsService | null;
  /** Catalog service origin whose image proxy may be shown besides package artwork. Absent: package artwork only. */
  imageOrigin?: string | null;
  /** Details, seasons and catalog search on demand: packaged files, the catalog service, or both. */
  feed?: ScreenFeed | null;
  /** Dev builds with --provider-fixtures: the simulated-provider notice shown on Sources. */
  fixtureNotice?: string;
  /** W6: user add-ons (off by default; signed-control kill switch). */
  addons?: UserAddons | null;
  /** W3: connects saved sources whose server this package approves, after the owner's yes on the TV. */
  connector?: SourceConnector | null;
  /** W2: the owner's "Not the same title" decisions. Null: titles are linked automatically only. */
  titleLinks?: TitleLinkStore | null;
  /** 3B: whether any source beyond the packaged catalog can be asked for this title (add-ons, user libraries). */
  canDiscover?: (k: WorkKey) => boolean;
  /** 3B: asks every source now (shared with Play); resolves to the number of eligible candidates found. */
  findSources?: (k: WorkKey, signal?: AbortSignal) => Promise<number>;
  /** 3B: subtitle language priority (empty: off unless the viewer chooses); Settings cycles the presets. */
  subtitles?: { get(): readonly string[]; next(): readonly string[]; label(list: readonly string[]): string } | null;
}
export interface ScreenFrame {
  container: HTMLElement;
  main: HTMLElement;
  focus: FocusManager;
  navigation: NavigationStack;
  locale(): Locale;
  /** Header and sidebar nodes for a screen scope; content row 0 links up into them. */
  chrome(scope: string, firstContent: string | undefined, nav: NavScreen): FocusNode[];
  /** Frame chrome follows the screen: title, selected nav item, Settings section visibility. */
  showing(screen: Screen, nav: NavScreen): void;
  /** Rows for the Settings screen (the frame's own preference controls). */
  settingsRows(): string[][];
  status(text: string): void;
  play(entry: CatalogEntry, action: Extract<PrimaryAction, { kind: 'play' }>): void;
  /** Open a live channel in the player (zapping continues there). */
  playLive(channelId: string, ring?: readonly string[] | null): void;
  /** The live channel the player is on or last played (Multi-Watch active tile). */
  activeLive?(): string | null;
  /** The active profile changed: per-profile frame state (quality) reloads. */
  profileChanged(): void;
}

export function createScreens(f: ScreenFrame, s: AppServices) {
  let detailsSeason: number | null = null, episodeFrom = 0, searchSeq = 0, searchStale = false, nativeKeyboard = false, oskRows: string[][] = [], oskLast = 'osk-1-0', searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** Multi-Watch pinned channel ids for the active profile (loaded on every render). */
  let quick: string[] = [];
  let screen: Screen = 'home', detailsKey: WorkKey | null = null, query = '', seq = 0, sourcesOpen = false;
  /** 3B browse filters, per screen, kept while the app runs. */
  const browse: Record<'movies' | 'series', BrowseFilter> = { movies: { ...NO_FILTER }, series: { ...NO_FILTER } };
  /** "All titles" grows by pages (B4): the screen stays bounded whatever the catalog size; filters and search reach the rest. */
  const gridShown: Record<'movies' | 'series', number> = { movies: GRID_PAGE, series: GRID_PAGE };
  const t = (key: MessageKey) => translate(f.locale(), key);
  /** Parental control: asked again at every action, never remembered from a render. Fails closed (profile-service.ts). */
  const restricted = () => !!s.profiles?.restricted();
  const allows = (k: WorkKey) => !s.profiles || s.profiles.allows(k, x => s.catalog.certification(x));
  const refused = (): boolean => { if (!restricted()) return false; f.status(t('restricted')); return true; };
  const navOf = (x: Screen): NavScreen => (x === 'details' ? (f.navigation.current.state.from as NavScreen | undefined) ?? 'home' : x === 'sources' ? 'settings' : x);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const btn = (id: string, text: string, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.id = id; return b; };
  const clear = (node: HTMLElement) => { for (const child of [...node.children]) child.remove(); };
  const content = (id: string): FocusNode['element'] => () => document.getElementById(id);

  /** Rows of the open screen that are not built yet, in order. Each step appends its elements and returns its focus rows. */
  let pending: Array<() => string[][]> = [], shownRows: string[][] = [];
  /** Builds the next step and extends the focus graph. Focus and scroll stay where they are. */
  function grow(): boolean {
    const next = pending.shift(); if (!next) return false;
    shownRows.push(...next()); graph(shownRows, null); return true;
  }
  // A pointer or wheel can scroll without moving the focus.
  f.main.addEventListener('scroll', () => { if (pending.length && f.main.scrollTop + 2 * f.main.clientHeight > f.main.scrollHeight) grow(); });
  /** Discovery rail of the catalog service: its next page is added when the focus comes near its end. Focus never moves. */
  function growRail(id: string, ids: string[], shown: Set<WorkKey>, filter: BrowseFilter): void {
    const feed = s.feed, mine = seq, row = ids.length ? document.getElementById(ids[0]!)?.parentElement : null;
    if (!feed?.rowMore || !row) return;
    let busy = false;
    row.addEventListener('focusin', () => {
      const at = ids.indexOf((document.activeElement as HTMLElement | null)?.id ?? '');
      if (busy || at < ids.length - 4 || ids.length >= RAIL_CARDS || shownRows.reduce((n, r) => n + r.length, 0) > 1000) return;
      busy = true;
      void feed.rowMore!(id).then(keys => {
        busy = false;
        if (mine !== seq || !keys.length) return;
        const list = applyFilter(keys.flatMap(k => { const e = s.catalog.get(k); return e && !shown.has(e.workKey) ? [e] : []; }), filter, k => s.catalog.extras(k));
        for (const e of list) { const card = `disc-${id}-${ids.length}`; row.append(cardEl(plain(e), card)); ids.push(card); }
        if (list.length) graph(shownRows, null);
      }, () => { busy = false; });
    });
  }
  function growSoon(): void { const mine = seq; setTimeout(() => { if (mine === seq) grow(); }, 0); }

  function graph(rows: string[][], initial: string | null): { scope: string; start: string } {
    const scope = `screen-${screen}`, nav = navOf(screen), firstContent = rows[0]?.[0];
    const nodes = f.chrome(scope, firstContent, nav);
    const navId = `frame-nav-${nav}`;
    const cell = (r: number, c: number) => { const row = rows[r]; return row ? row[Math.min(c, row.length - 1)] : undefined; };
    rows.forEach((row, r) => row.forEach((id, c) => {
      const up = (r ? cell(r - 1, c) : undefined) ?? 'frame-menu';
      // Near the end of what is built: going down builds one more step (at once on the last row, ahead of time before it).
      const down = pending.length && rows === shownRows && r >= rows.length - 2 ? () => { if (r >= rows.length - 1) grow(); else growSoon(); return cell(r + 1, c) ?? id; } : cell(r + 1, c);
      nodes.push({ id, region: 'content', element: content(id), neighbors: { left: c ? row[c - 1]! : navId, ...(row[c + 1] ? { right: row[c + 1]! } : {}), up, ...(down ? { down } : {}) } });
    }));
    if (screen === 'search' && !nativeKeyboard && oskRows.length > 1) linkSearchColumns(nodes, rows.slice(1 + oskRows.length));
    const start = initial ?? firstContent ?? 'frame-menu';
    f.focus.register({ id: scope, initial: start, fallback: 'frame-menu', nodes, scrollers: { main: () => f.main } });
    return { scope, start };
  }

  /**
   * Search with the LORI keyboard is two columns: keyboard left, compact results right (visible while
   * typing). Right from the end of a key row enters the results; Left from a first card returns to the
   * keyboard; Up from the first result row goes to the field.
   */
  function linkSearchColumns(nodes: FocusNode[], resultRows: string[][]): void {
    const first = resultRows[0]?.[0];
    if (!first) return;
    const byId = new Map(nodes.map(n => [n.id, n]));
    for (const row of oskRows) { const n = byId.get(row[row.length - 1]!); if (n) n.neighbors = { ...n.neighbors, right: first }; }
    resultRows.forEach((row, r) => {
      const back = oskRows[Math.min(r + 1, oskRows.length - 1)]!;
      const head = byId.get(row[0]!); if (head) head.neighbors = { ...head.neighbors, left: back[back.length - 1]! };
      if (r === 0) for (const id of row) { const n = byId.get(id); if (n) n.neighbors = { ...n.neighbors, up: 'search-input' }; }
    });
  }
  const imageAllowed = (u: string): boolean => LOCAL_IMAGE.test(u) || (!!s.imageOrigin && u.startsWith(`${s.imageOrigin}/v1/image/`) && /^w[0-9]{3}\/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$/.test(u.slice(s.imageOrigin.length + 10)));
  function cardEl(c: Card, id: string) {
    const b = btn(id, '', `card ${c.availability}`);
    b.addEventListener('focus', () => s.feed?.pinNavigation?.(detailsKey ?? c.workKey));
    const art = el('span', 'art', c.posterUrl ? '' : t('noArtwork')); art.setAttribute('aria-hidden', 'true');
    if (c.posterUrl && imageAllowed(c.posterUrl)) { const i = el('img', 'poster'); i.loading = 'lazy'; i.decoding = 'async'; i.src = c.posterUrl; i.alt = ''; art.append(i); }
    b.append(art, el('span', 'card-title', c.title));
    if (c.badge) b.append(el('span', 'badge', c.badge));
    else if (c.availability === 'unavailable') b.append(el('span', 'badge muted', t('unavailable')));
    if (c.progress !== null) { const bar = el('span', 'progress'); bar.style.setProperty('--p', String(c.progress)); b.append(bar); }
    b.addEventListener('click', () => { void go('details', c.workKey); });
    return b;
  }
  function rail(title: string, cards: Card[], prefix: string, parent: HTMLElement = f.container) {
    const section = el('section', 'rail'), row = el('div', 'rail-row');
    section.append(el('h2', '', title), row);
    const ids = cards.map((c, i) => { const id = `${prefix}-${i}`; row.append(cardEl(c, id)); return id; });
    parent.append(section);
    return ids;
  }
  function grid(cards: Card[], prefix: string, cols = 6) {
    const g = el('div', 'grid'), rows: string[][] = [];
    cards.forEach((c, i) => { const id = `${prefix}-${i}`; g.append(cardEl(c, id)); (rows[Math.floor(i / cols)] ??= []).push(id); });
    f.container.append(g);
    return rows;
  }
  /** Card badge: the app for an official-app title, "Your source" for a title only the owner's source plays, the date for a coming title. */
  const plain = (e: CatalogEntry): Card => {
    const state = availabilityState(e), coming = state === 'none' ? upcomingDate(s.catalog.extras(e.workKey), s.now()) : null;
    const badge = state === 'app' ? e.offers[0]?.appName ?? null : state === 'source' ? t('stateSource') : coming ? format(f.locale(), 'comingOn', coming) : null;
    return { workKey: e.workKey, title: e.title, posterUrl: e.posterUrl, availability: e.availability, badge, progress: null };
  };
  /** Looks for a source now and plays it when one is found (never shown as Play before that). */
  let finding: AbortController | undefined;
  async function findAndPlay(entry: CatalogEntry, key: WorkKey, title: string, startMs: number): Promise<void> {
    if (!s.findSources) return;
    if (!allows(entry.workKey)) { f.status(t('restricted')); return; }
    finding?.abort();
    const request = finding = new AbortController();
    f.status(t('findingSource'));
    const n = await s.findSources(key, request.signal).catch(() => 0);
    if (request.signal.aborted) return;
    if (n > 0) f.play({ ...entry, title }, { kind: 'play', workKey: key, startMs, label: title });
    else f.status(t('noSourceFound'));
  }

  async function render(preferred?: string | null, keepScroll = false): Promise<void> {
    finding?.abort();
    const mine = ++seq, profile = s.profileId();
    // A failing list is shown as empty: a render that stopped here would leave the previous screen, perhaps another profile's, in place.
    const [progress, watchlist, pinned] = await Promise.all([s.stores.progress.all(profile).catch(() => []), s.stores.watchlist.all(profile).catch(() => []), s.stores.quickSwitch ? s.stores.quickSwitch.get(profile).catch(() => []) : Promise.resolve([] as string[])]);
    quick = pinned;
    if (mine !== seq) return;
    const top = f.main.scrollTop;
    closeSources();
    clear(f.container);
    f.showing(screen, navOf(screen));
    let rows: string[][] = [], initial: string | null = null;
    pending = []; shownRows = [];
    const active = s.profiles ? s.profiles.current() : null, kids = restricted();
    // Kids profiles fail closed (T05-01): only titles with an explicit kids-safe certification. The
    // catalog has no certification data yet, so a kids profile shows nothing rather than guessing.
    const entries = kids ? s.catalog.entries.filter(e => kidsVisible(e, k => s.catalog.certification(k))) : s.catalog.entries;
    if (kids && screen !== 'profiles' && screen !== 'settings' && screen !== 'sources') f.container.append(el('p', 'muted kids-note', active!.name ? format(f.locale(), 'kidsActive', active!.name) : t('profilesUnread')));
    if (screen === 'home') {
      const known = s.catalog.episodes, episodes = [...known, ...episodesFromProgress(progress, known)];
      const model = homeModel(entries, { continueWatching: continueWatching(progress, episodes, s.now()), progress, watchlist, episodes, ...(s.findSources && s.canDiscover ? { canFind: s.canDiscover } : {}) });
      // In progress from a source found on demand: the card says a source is looked for again, never that it is ready to play.
      for (const r of model.rails) if (r.id === 'continue') for (const c of r.cards) if (c.availability !== 'playable') c.badge = t('findSource');
      for (const r of model.rails) rows.push(rail(t(r.id === 'live' ? 'live' : r.id), r.cards, `rail-${r.id}`));
      if (!model.rails.length) f.container.append(el('p', 'empty', t('emptyLibrary')));
    } else if (screen === 'sports' && s.sports) {
      rows = renderSports(s.sports(), kids);
    } else if ((screen === 'live' || screen === 'guide') && kids) {
      f.container.append(el('p', 'empty', t('kidsNoLive')));
    } else if (screen === 'profiles' && s.profiles) {
      rows = await renderProfiles(s.profiles, active!, mine);
    } else if ((screen === 'live' || screen === 'guide') && s.live) {
      rows = screen === 'live' ? renderLive(s.live) : renderGuide(s.live);
    } else if (screen === 'live' || screen === 'guide') {
      f.container.append(el('p', 'empty', t('noChannels')));
    } else if (screen === 'movies' || screen === 'series') {
      const kind = screen === 'movies' ? 'movie' : 'series', which = screen;
      const all = entries.filter(e => e.kind === kind), xs = (k: WorkKey) => s.catalog.extras(k);
      const filter = browse[which], list = applyFilter(all, filter, xs).sort((a, b) => (a.availability === 'playable' ? 0 : 1) - (b.availability === 'playable' ? 0 : 1) || testLast(a) - testLast(b) || a.title.localeCompare(b.title, 'en'));
      // 3B filters and "What tonight?": a focusable row of chips; each press re-renders with focus kept on the chip.
      const opts = filterOptions(all, xs), bar = el('div', 'chips browse-filters'), fids: string[] = [];
      const chip = (id: string, label: string, on: boolean, act: () => void | Promise<void>) => { const b = btn(id, label, on ? 'chip selected' : 'chip'); b.setAttribute('aria-pressed', String(on)); b.addEventListener('click', () => { void act(); }); bar.append(b); fids.push(id); };
      const again = (id: string) => () => { gridShown[which] = GRID_PAGE; return render(id, true); };
      chip('flt-playable', t('filterPlayable'), filter.playableOnly, () => { filter.playableOnly = !filter.playableOnly; return again('flt-playable')(); });
      if (opts.genres.length) chip('flt-genre', format(f.locale(), 'filterGenre', filter.genre ?? t('filterAny')), filter.genre !== null, () => { filter.genre = cycle(opts.genres, filter.genre); return again('flt-genre')(); });
      if (opts.decades.length) chip('flt-decade', format(f.locale(), 'filterDecade', filter.decade === null ? t('filterAny') : `${filter.decade}s`), filter.decade !== null, () => { filter.decade = cycle(opts.decades, filter.decade); return again('flt-decade')(); });
      if (opts.languages.length > 1) chip('flt-lang', format(f.locale(), 'filterLanguage', filter.language?.toUpperCase() ?? t('filterAny')), filter.language !== null, () => { filter.language = cycle(opts.languages, filter.language); return again('flt-lang')(); });
      chip('flt-tonight', t('whatTonight'), false, async () => {
        const done = new Set(progress.filter(r => !!r.completedAt).map(r => r.workKey));
        const pick = whatTonight(list.length ? list : all, done, n => { try { return (secureRandomBytes(1)[0]! / 256) * n; } catch { return 0; } });
        if (pick) await go('details', pick); else f.status(t('tonightNone'));
      });
      if (filter.playableOnly || filter.genre !== null || filter.decade !== null || filter.language !== null) chip('flt-clear', t('filterClear'), false, () => { browse[which] = { ...NO_FILTER }; return again('flt-playable')(); });
      f.container.append(bar); rows.push(fids);
      // Discovery rows (TMDB metadata): standard, anime, services, collections, genres. Info only; Play appears only with a verified source.
      const allowed = new Set(list.map(e => e.workKey)), discovery = rowsFor(s.catalog.discovery, kind);
      if (discovery.length) f.container.append(el('p', 'muted discover-note', t('discoverNote')));
      let shown = 0;
      const steps: Array<() => string[][]> = [];
      for (const r of discovery) {
        const cards = r.keys.flatMap(k => { const e = s.catalog.get(k); return e && allowed.has(e.workKey) ? [plain(e)] : []; });
        const key = rowTitleKey(r.id), title = key ? t(key as MessageKey) : r.title ?? r.id;
        if (cards.length) { steps.push(() => { const ids = rail(title, cards, `disc-${r.id}`); growRail(r.id, ids, allowed, filter); return [ids]; }); shown++; }
      }
      // Streaming-service categories built on the TV from "where to watch" when the data has no service rows.
      if (!discovery.some(r => r.id.startsWith('service-'))) {
        const byService = new Map<string, typeof list>();
        for (const e of list) for (const o of watchFor(s.catalog.extras(e.workKey))?.offers ?? []) {
          if (o.type !== 'flatrate' && o.type !== 'free' && o.type !== 'ads') continue;
          const l = byService.get(o.provider) ?? []; if (!l.includes(e)) l.push(e); byService.set(o.provider, l);
        }
        const services = [...byService].filter(([, l]) => l.length >= 2).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, 6);
        services.forEach(([name, l], i) => { steps.push(() => { if (!i) f.container.append(el('p', 'muted attribution', t('wtwAttribution'))); return [rail(name, l.slice(0, 20).map(plain), `svc-${which}-${i}`)]; }); shown++; });
      } else f.container.append(el('p', 'muted attribution', t('wtwAttribution')));
      if (!all.length) f.container.append(el('p', 'empty', t('emptyLibrary')));
      else if (!list.length) f.container.append(el('p', 'empty', t('filterEmpty')));
      // "All titles": the grid grows two lines at a time; "Show more" adds a page to the same grid, so nothing is rebuilt.
      const box = el('div', 'grid'), step = 12;
      const gridSteps = (from: number, to: number): Array<() => string[][]> => {
        const out: Array<() => string[][]> = [];
        for (let a = from; a < to; a += step) out.push(() => {
          if (!a) { if (shown) f.container.append(el('h2', '', t('allTitles'))); f.container.append(box); }
          const ids: string[][] = [];
          list.slice(a, Math.min(to, a + step)).forEach((e, i) => { const id = `grid-${which}-${a + i}`; box.append(cardEl(plain(e), id)); (ids[Math.floor(i / 6)] ??= []).push(id); });
          return ids;
        });
        if (to < list.length) out.push(() => more(to));
        return out;
      };
      const more = (visible: number): string[][] => {
        const note = el('p', 'muted', format(f.locale(), visible < GRID_MAX ? 'gridShown' : 'gridLimit', String(visible), String(list.length))); f.container.append(note);
        if (visible >= GRID_MAX) return [];
        const b = btn(`grid-more-${which}`, t('gridMore'), 'chip');
        b.addEventListener('click', () => {
          const to = Math.min(list.length, GRID_MAX, visible + GRID_PAGE); gridShown[which] = to;
          note.remove(); b.remove(); shownRows.pop(); pending.push(...gridSteps(visible, to)); grow(); f.focus.focus(`grid-${which}-${visible}`);
        });
        f.container.append(b); return [[b.id]];
      };
      steps.push(...gridSteps(0, Math.min(list.length, gridShown[which])));
      shownRows = rows; pending = steps;
      // Enough for the first view, plus everything up to the card the viewer comes back to.
      while (pending.length && (rows.length < FIRST_ROWS || (preferred && !document.getElementById(preferred)))) rows.push(...pending.shift()!());
      initial = rows[1]?.[0] ?? null;
    } else if (screen === 'watchlist' || screen === 'favorites') {
      const saved = screen === 'watchlist' ? watchlist : await s.stores.favorites.all(profile).catch(() => []);
      if (mine !== seq) return;
      const list = saved.flatMap(w => { const e = s.catalog.get(w.workKey); return e && (!kids || allows(e.workKey)) ? [plain(e)] : []; });
      if (!list.length) f.container.append(el('p', 'empty', t(screen === 'watchlist' ? 'emptyWatchlist' : 'emptyFavorites')));
      rows = grid(list, `grid-${screen}`);
    } else if (screen === 'apps') {
      if (kids) f.container.append(el('p', 'empty', t('kidsNoApps')));
      else if (s.apps) { rows = await renderApps(s.apps, mine); initial = appsState.selected ? 'app-fav' : rows.flat().find(id => /^app-\d+$/.test(id)) ?? null; }
    } else if (screen === 'search') { rows = kids ? [] : await renderSearch(mine); if (!kids && !nativeKeyboard) initial = 'osk-1-0'; }
    else if (screen === 'settings') {
      rows = f.settingsRows();
      if (s.providers?.locked) { const n = el('p', 'storage-warning', t('providersLocked')); n.id = 'providers-locked'; f.container.append(n); }
      if (s.catalog.attributions.length) { const about = el('section', 'attribution'); about.append(el('h3', '', t('dataSources'))); for (const a of s.catalog.attributions) {
        // TMDB API Terms §3: the approved logo next to the notice, less prominent than LORI's own name.
        if (/\bTMDB\b/.test(a)) { const logo = el('img', 'tmdb-logo') as HTMLImageElement; logo.src = 'media/tmdb/logo.svg'; logo.alt = 'TMDB'; about.append(logo); }
        about.append(el('p', 'muted', a));
      } f.container.append(about); }
      if (s.subtitles) {
        const sub = s.subtitles, sec = el('section', 'subtitle-priority'), cur = sub.get();
        const b = btn('settings-subtitles', `${t('subtitleLanguages')}: ${cur.length ? sub.label(cur) : t('subtitlesOffDefault')}`, 'chip');
        b.addEventListener('click', () => { sub.next(); void render('settings-subtitles', true); });
        sec.append(el('h3', '', t('subtitleLanguages')), el('p', 'muted', t('subtitleLanguagesCopy')), b); f.container.append(sec); rows = [...rows, [b.id]];
      }
      if (s.sources && !kids) { const b = btn('settings-sources', t('manageSources')); b.addEventListener('click', () => { void go('sources'); }); f.container.append(b); rows = [['settings-sources'], ...rows]; }
      if (!kids) {
        // Phone mirroring (explicit mode): guidance plus Samsung's own receiver; LORI never captures the phone.
        const m = el('section', 'mirroring'); m.append(el('h3', '', t('mirrorTitle')), el('p', 'muted', t('mirrorAndroid')), el('p', 'muted', t('mirrorIphone')), el('p', 'muted', t('mirrorPrivacy')));
        f.container.append(m);
        if (s.handoff) { const h = s.handoff, b = btn('settings-mirror', t('mirrorOpen')); b.addEventListener('click', async () => { if (refused()) return; const r = await h.openMirroring(); f.status(r.ok ? t('mirrorOpened') : t('mirrorUnavailable')); }); m.append(b); const i = rows[0]?.[0] === 'settings-sources' ? 1 : 0; rows = [...rows.slice(0, i), ['settings-mirror'], ...rows.slice(i)]; }
      }
    } else if (screen === 'sources' && s.sources) { if (kids) f.container.append(el('p', 'empty', t('restricted'))); else rows = await renderSources(s.sources, mine); }
    else if (screen === 'details' && detailsKey) {
      const entry = s.catalog.get(detailsKey);
      if (entry && !allows(entry.workKey)) f.container.append(el('p', 'empty', t('restricted')));
      else if (entry) ({ rows, initial } = await renderDetails(entry, progress, watchlist.some(w => w.workKey === detailsKey), await s.stores.favorites.has(profile, entry.workKey).catch(() => false)));
    }
    if (mine !== seq) return;
    const { scope, start } = graph(rows, initial);
    f.focus.activate(scope, preferred && document.getElementById(preferred) ? preferred : start);
    f.main.scrollTop = keepScroll ? top : preferred ? f.main.scrollTop : 0;
    // A long description pushes the buttons below the first view: the focused one must still be seen.
    if (screen === 'details' && !keepScroll && !preferred) document.activeElement?.scrollIntoView({ block: 'nearest' });
  }

  function originNote(live: LiveService) {
    if (live.origin === 'synthetic') f.container.append(el('p', 'muted live-note', t('liveSynthetic')));
  }
  function watchChannel(live: LiveService, id: string) {
    if (refused()) return;
    const c = live.get(id);
    if (!c?.playable) { f.status(t('channelUnavailable')); return; }
    f.playLive(id);
  }
  /**
   * Multi-Watch Quick Switch: tiles for up to four pinned channels (logo badge, Now/Next, active channel marked).
   * Tiles never decode video: one stream plays at a time (this TV has one decoder per app), and CH± in the
   * player switches only between the pinned channels.
   */
  function renderQuick(live: LiveService, now: number): string[][] {
    f.container.append(el('h2', 'rail-title', t('multiWatch')));
    const tiles = quickTiles(live, quick, now, f.activeLive ? f.activeLive() : null);
    if (!tiles.length) { f.container.append(el('p', 'muted mw-hint', format(f.locale(), 'mwHint', String(QUICK_SWITCH_MAX)))); return []; }
    const row = el('div', 'mw-tiles'), ids: string[] = [], ring = quickRing(live, quick);
    tiles.forEach((tile, i) => {
      const id = `mw-tile-${i}`, b = btn(id, '', `mw-tile${tile.active ? ' active' : ''}${tile.playable ? '' : ' unavailable'}`);
      b.setAttribute('aria-current', tile.active ? 'true' : 'false');
      const head = el('span', 'mw-head');
      head.append(el('span', 'mw-logo', tile.monogram), el('span', 'mw-num', String(tile.number)), el('span', 'mw-name', tile.name));
      if (tile.active) head.append(el('span', 'mw-badge', t('mwWatching')));
      b.append(head, el('span', 'mw-now', tile.playable ? (tile.now ? `${t('nowLabel')}: ${tile.now.title}` : t('noGuide')) : t('unavailable')));
      if (tile.next) b.append(el('span', 'mw-next', `${t('nextLabel')}: ${tile.next.title} · ${hhmm(tile.next.startMs)}`));
      b.addEventListener('click', () => { if (refused()) return; if (!tile.playable) { f.status(t('channelUnavailable')); return; } f.playLive(tile.id, ring); });
      row.append(b); ids.push(id);
    });
    f.container.append(row, el('p', 'muted mw-note', t('mwOneStream')));
    return [ids];
  }
  function togglePin(channelId: string, focusId: string) {
    const r = toggleQuick(quick, channelId);
    if (r.result === 'full') { f.status(format(f.locale(), 'mwFull', String(QUICK_SWITCH_MAX))); return; }
    quick = r.list;
    void s.stores.quickSwitch.put(s.profileId(), quick).then(() => { f.status(t(r.result === 'added' ? 'mwAdded' : 'mwRemoved')); return render(focusId, true); });
  }
  /** Live: Multi-Watch tiles, then one row per channel with Now/Next and a pin button. Focusing never plays; OK opens the channel. */
  function renderLive(live: LiveService): string[][] {
    originNote(live);
    const list = el('div', 'live-list'), now = Date.parse(s.now()), rows: string[][] = [];
    if (!live.channels().length) f.container.append(el('p', 'empty', t('noChannels')));
    else rows.push(...renderQuick(live, now));
    live.channels().forEach((c, i) => {
      const nn = live.nowNext(c.id, now), id = `live-ch-${i}`;
      const b = btn(id, '', `channel${c.playable ? '' : ' unavailable'}`);
      b.append(el('span', 'ch-number', String(c.number)), el('span', 'ch-name', c.name));
      const info = nn.now ? `${t('nowLabel')}: ${nn.now.title} (${hhmm(nn.now.startMs)}–${hhmm(nn.now.stopMs)})${nn.next ? ` · ${t('nextLabel')}: ${nn.next.title}` : ''}` : t('noGuide');
      b.append(el('span', 'ch-info', c.playable ? info : `${t('unavailable')} · ${info}`));
      b.addEventListener('click', () => watchChannel(live, c.id));
      const pinId = `live-pin-${i}`, pinned = quick.includes(c.id), pin = btn(pinId, t(pinned ? 'mwRemove' : 'mwAdd'), `chip mw-pin${pinned ? ' selected' : ''}`);
      pin.addEventListener('click', () => togglePin(c.id, pinId));
      const line = el('div', 'live-row'); line.append(b, pin);
      list.append(line); rows.push([id, pinId]);
    });
    f.container.append(list);
    return rows;
  }
  /** Sports Center: tabs, sport filter, event rows; Watch only for a live/imminent event with a mapped playable channel. */
  function renderSports(feed: SportsFeed, kids: boolean): string[][] {
    const now = Date.parse(s.now()), rows: string[][] = [];
    if (feed.origin === 'fixture') f.container.append(el('p', 'muted live-note', t('sportsFixture')));
    if (isStale(feed, now)) f.container.append(el('p', 'muted', t('sportsStale')));
    const tabs = el('div', 'chips'), tabIds: string[] = [];
    for (const tab of ['live', 'upcoming', 'results'] as SportsTab[]) {
      const id = `sports-tab-${tab}`, b = btn(id, t(tab === 'live' ? 'sportsLive' : tab === 'upcoming' ? 'sportsUpcoming' : 'sportsResults'), `chip${sportsState.tab === tab ? ' selected' : ''}`);
      b.addEventListener('click', () => { sportsState.tab = tab; void render(id); }); tabs.append(b); tabIds.push(id);
    }
    f.container.append(tabs); rows.push(tabIds);
    const sports = sportsOf(feed);
    if (sports.length > 1) {
      const chips = el('div', 'chips'), ids: string[] = [];
      for (const sp of [null, ...sports]) {
        const id = `sports-filter-${sp ? sports.indexOf(sp) : 'all'}`, b = btn(id, sp ?? t('sportsAll'), `chip${sportsState.sport === sp ? ' selected' : ''}`);
        b.addEventListener('click', () => { sportsState.sport = sp; void render(id); }); chips.append(b); ids.push(id);
      }
      f.container.append(chips); rows.push(ids);
    }
    const list = sportsList(feed, sportsState.tab, sportsState.sport), box = el('div', 'live-list');
    if (!list.length) f.container.append(el('p', 'empty', t('sportsNone')));
    list.forEach((e, i) => {
      const id = `sports-ev-${i}`;
      // Kids profiles: information only (live channels are closed to kids).
      const matches = kids ? [] : mapEventToChannels(e, s.live ?? null), target = kids ? null : watchTarget(e, matches, now);
      const b = btn(id, '', `channel${target ? '' : ' info-only'}`);
      const score = e.score ? `${e.score.home}–${e.score.away}` : e.status === 'finished' ? t('sportsNoScore') : hhmm(e.startMs);
      b.append(el('span', 'ch-number', score), el('span', 'ch-name', e.eventTitle || `${e.home} – ${e.away}`));
      const where = matches.length ? matches.map(m => m.channelName + (m.playable ? '' : ` (${t('unavailable')})`)).join(', ') : t('sportsNoChannel');
      b.append(el('span', 'ch-info', `${e.sport} · ${e.competition} · ${where}`));
      b.addEventListener('click', () => { if (target && s.live) watchChannel(s.live, target.channelId); else f.status(e.status === 'finished' ? t('sportsEnded') : e.status === 'cancelled' ? t('sportsCancelled') : !matches.length ? t('sportsNoChannel') : (e.status === 'live' || watchTarget(e, matches.map(m => ({ ...m, playable: true })), Date.parse(s.now()))) ? t('channelUnavailable') : t('sportsNotLive')); });
      box.append(b); rows.push([id]);
    });
    f.container.append(box);
    return rows;
  }
  /** Guide: channel rows × programmes from the current slot on (up to 6 within 3 h). */
  function renderGuide(live: LiveService): string[][] {
    originNote(live);
    const now = Date.parse(s.now()), g = el('div', 'guide'), rows: string[][] = [];
    live.channels().forEach((c, ci) => {
      const row = el('div', 'guide-row'), label = el('div', 'guide-channel', `${c.number} ${c.name}`), cells = el('div', 'guide-cells'), ids: string[] = [];
      row.append(label, cells);
      const progs = live.schedule(c.id, now, now + 3 * 3600000, 6);
      if (!progs.length) cells.append(el('span', 'muted', t('noGuide')));
      progs.forEach((p, pi) => {
        const airing = p.startMs <= now && now < p.stopMs, id = `guide-${ci}-${pi}`;
        const b = btn(id, '', `programme${airing ? ' airing' : ''}${c.playable ? '' : ' unavailable'}`);
        b.append(el('span', 'prog-time', `${hhmm(p.startMs)}–${hhmm(p.stopMs)}`), el('span', 'prog-title', p.title));
        b.addEventListener('click', () => { if (airing) watchChannel(live, c.id); else f.status(format(f.locale(), 'startsAt', hhmm(p.startMs), p.title)); });
        cells.append(b); ids.push(id);
      });
      g.append(row); if (ids.length) rows.push(ids);
    });
    f.container.append(g);
    return rows;
  }

  let pendingRemove: string | null = null;
  /** A Jellyfin Quick Connect wait in progress; leaving the Sources screen or starting another cancels it. */
  let signInAbort: AbortController | null = null;
  /** A4: the add-on disclosure was acknowledged once on this screen visit (the next press turns add-ons on). */
  let addonDisclosureShown = false;
  const sportsState: { tab: SportsTab; sport: string | null } = { tab: 'live', sport: null };
  const connectKey: Record<ConnectStatus, MessageKey> = { disabled: 'srcDisabled', 'credential-missing': 'srcCredentialMissing', 'not-in-build': 'srcNotInBuild', 'needs-approval': 'srcNeedsApproval', 'needs-sign-in': 'srcNeedsSignIn', ready: 'srcReady', connected: 'srcConnected', failed: 'srcFailed', 'blocked-by-registry': 'srcRegistryBlocked' };
  const statusKey: Record<SourceStatus, MessageKey> = { 'waiting-network': 'srcWaitingNetwork', disabled: 'srcDisabled', 'credential-missing': 'srcCredentialMissing', ready: 'srcReady' };
  const errorKey = (e: AddError): MessageKey => ({ NAME: 'srcErrName', URL_INVALID: 'srcErrUrl', HTTPS_REQUIRED: 'srcErrSecure', CREDENTIALS_IN_URL: 'srcErrUserinfo', PATH_NOT_ALLOWED: 'srcErrServer', QUERY_NOT_ALLOWED: 'srcErrServer', CREDENTIAL_CHARSET: 'srcErrCharset', LIMIT: 'srcErrLimit', DUPLICATE: 'srcErrDuplicate', RESTRICTED: 'restricted' } as const)[e];
  const shown = (d: string) => { try { return decodeURI(d); } catch { return d; } };
  /** Samsung IME: Done/Cancel leave the field so the remote keeps working (S1 K1-1). */
  function field(id: string, label: string, type = 'text') {
    const wrap = el('label', 'field'), input = el('input', 'field-input'); input.id = id; input.type = type; input.autocomplete = 'off'; input.setAttribute('aria-label', label);
    wrap.append(el('span', 'field-label', label), input);
    input.addEventListener('keydown', ev => { if (ev.keyCode === IME_DONE || ev.keyCode === IME_CANCEL) { ev.preventDefault(); if (!f.focus.move('down')) f.focus.move('right'); } });
    return { wrap, input };
  }
  /** Source Manager (M5): the user's own M3U/Xtream sources. Saved only; nothing is fetched or played while the network gate is closed. */
  async function renderSources(reg: SourceRegistry, mine: number): Promise<string[][]> {
    const cx = s.connector ?? null;
    const list = await reg.list(), statuses = await Promise.all(list.map(x => reg.status(x))), cstat = cx ? await Promise.all(list.map(x => cx.status(x))) : [];
    if (mine !== seq) return [];
    const rows: string[][] = [];
    f.container.append(el('h2', '', t('sources')), el('p', 'muted', t(cx ? 'srcNetworkOpen' : 'srcNetworkNote')));
    if (s.fixtureNotice) { const n = el('p', 'muted', `[Test] ${s.fixtureNotice}`); n.id = 'sources-fixture-notice'; f.container.append(n); }
    if (!reg.credentialsPersistent()) f.container.append(el('p', 'muted', t('srcSessionCredentials')));
    const built = el('div', 'source-list');
    built.append(el('p', 'source-row', `${t('lori')} · ${t('srcBuiltIn')}`));
    if (s.live?.origin === 'synthetic') built.append(el('p', 'source-row', `${t('live')} · ${t('srcSynthetic')}`));
    if (s.lineup && s.lineup.status !== 'none') {
      const L = s.lineup, row = el('p', 'source-row', L.status === 'applied' ? `${t('liveLineup')} · ${format(f.locale(), 'lineupApplied', String(L.sequence), String(L.channels))}${L.scheme === 'test-only' ? ` · ${t('lineupTestSigned')}` : ''}` : `${t('liveLineup')} · ${t('lineupNotApplied')}`);
      row.id = 'source-lineup'; built.append(row);
    }
    if (s.providers?.sequence) {
      const P = s.providers, head = el('p', 'source-row', `${t('providers')} · ${format(f.locale(), 'providersVersion', String(P.sequence))}${P.scheme === 'test-only' ? ` · ${t('lineupTestSigned')}` : ''}${P.status.startsWith('rejected') ? ` · ${t('providersRejected')}` : ''}`);
      head.id = 'source-providers'; built.append(head);
      const words = { run: 'providerRun', disabled: 'srcRegistryBlocked', revoked: 'providerRevoked', 'not-in-build': 'srcNotInBuild' } as const;
      for (const p of P.rows()) built.append(el('p', 'source-row muted', `${p.name} · ${t(words[p.decision])}`));
    }
    f.container.append(built);
    if (!list.length) f.container.append(el('p', 'empty', t('srcNone')));
    const mineList = el('div', 'source-list'); f.container.append(mineList);
    list.forEach((x, i) => {
      const row = el('div', 'source-item');
      const cs = cstat[i], label = cs ? (cs === 'failed' ? format(f.locale(), 'srcFailed', cx!.failure(x.id) ?? '') : t(connectKey[cs])) : t(statusKey[statuses[i]!]);
      const toggle = btn(`src-${i}-toggle`, `${x.name} · ${x.kind === 'm3u' ? 'M3U' : x.kind === 'xtream' ? 'Xtream' : 'Jellyfin'} · ${shown(x.display)} · ${label}`, 'source-toggle');
      toggle.setAttribute('aria-pressed', String(x.enabled));
      toggle.addEventListener('click', async () => { if (x.enabled) s.connector?.disconnect(x.id); await reg.setEnabled(x.id, !x.enabled); await render(toggle.id, true); });
      const remove = btn(`src-${i}-remove`, pendingRemove === x.id ? t('srcConfirmRemove') : t('srcRemove'), 'quiet');
      remove.addEventListener('click', async () => {
        if (pendingRemove !== x.id) { pendingRemove = x.id; remove.textContent = t('srcConfirmRemove'); return; }
        pendingRemove = null; await s.connector?.revoke(x.id); await reg.remove(x.id); f.status(t('srcRemoved')); await render(list.length > 1 ? `src-${Math.max(0, i - 1)}-toggle` : 'm3u-name', true);
      });
      const extra: HTMLButtonElement[] = [];
      if (cx && cs === 'needs-approval') {
        const origin = cx.originOf(x) ?? '';
        const a = btn(`src-${i}-approve`, format(f.locale(), 'srcApprove', origin), 'primary');
        a.addEventListener('click', async () => { await cx.approve(x.id); await render(a.id.replace('approve', 'test'), true); });
        extra.push(a);
      }
      if (cx && x.kind === 'jellyfin' && (cs === 'needs-sign-in' || cs === 'connected' || cs === 'ready' || cs === 'failed')) {
        const signedIn = cs !== 'needs-sign-in';
        const sb = btn(`src-${i}-signin`, t(signedIn ? 'srcSignOut' : 'srcSignIn'));
        sb.addEventListener('click', async () => {
          if (signedIn) { const ended = await cx.signOut(x.id); f.status(t(ended ? 'srcSignedOut' : 'srcSignedOutLocal')); await render(sb.id, true); return; }
          signInAbort?.abort(); const ctl = new AbortController(); signInAbort = ctl;
          const r = await cx.jellyfinSignIn(x.id, ctl.signal);
          if ('error' in r) { f.status(format(f.locale(), 'srcTestFail', r.error)); return; }
          f.status(format(f.locale(), 'srcSignInCode', r.code));
          const done = await r.done; if (signInAbort === ctl) signInAbort = null;
          if (done.ok || done.reason !== 'CANCELLED') { f.status(done.ok ? format(f.locale(), 'srcTestOk', done.summary.movies, done.summary.series, done.summary.channels, '') : format(f.locale(), 'srcTestFail', done.reason)); if (screen === 'sources') await render(sb.id, true); }
        });
        extra.push(sb);
      }
      if (cx && (cs === 'ready' || cs === 'connected' || cs === 'failed')) {
        const test = btn(`src-${i}-test`, t('srcTest'));
        test.addEventListener('click', async () => {
          const r = await cx.test(x.id);
          f.status(r.ok ? format(f.locale(), 'srcTestOk', r.summary.movies, r.summary.series, r.summary.channels, r.summary.guide ? t('srcGuideYes') : '') : format(f.locale(), 'srcTestFail', r.reason));
        });
        const link = btn(`src-${i}-connect`, t(cs === 'connected' ? 'srcDisconnect' : 'srcConnect'));
        link.addEventListener('click', async () => {
          if (cs === 'connected') cx.disconnect(x.id);
          else { const r = await cx.connect(x.id); f.status(r.ok ? format(f.locale(), 'srcTestOk', r.summary.movies, r.summary.series, r.summary.channels, r.summary.guide ? t('srcGuideYes') : '') : format(f.locale(), 'srcTestFail', r.reason)); }
          await render(link.id, true);
        });
        extra.push(test, link);
      }
      row.append(toggle, ...extra, remove); mineList.append(row); rows.push([toggle.id, ...extra.map(b => b.id), remove.id]);
      if (usesPlainHttp(x)) mineList.append(el('p', 'muted', t('srcHttpWarning')));
    });
    const form = (title: string, fields: Array<ReturnType<typeof field>>, submitId: string, submit: () => Promise<{ ok: boolean; error?: AddError }>) => {
      const sec = el('section', 'source-form'); sec.append(el('h3', '', title));
      for (const x of fields) { sec.append(x.wrap); rows.push([x.input.id]); }
      const go2 = btn(submitId, t('srcAdd'), 'primary');
      go2.addEventListener('click', async () => {
        const r = await submit();
        if (!r.ok) { f.status(t(errorKey(r.error!))); return; }
        for (const x of fields) x.input.value = '';
        f.status(t('srcSaved')); await render('src-0-toggle', true);
      });
      sec.append(go2); rows.push([go2.id]); f.container.append(sec);
    };
    const mName = field('m3u-name', t('srcName')), mUrl = field('m3u-url', t('srcPlaylistUrl'), 'url');
    form(t('srcAddM3u'), [mName, mUrl], 'm3u-add', () => reg.addM3u(mName.input.value, mUrl.input.value));
    const xName = field('xt-name', t('srcName')), xServer = field('xt-server', t('srcServer'), 'url'), xUser = field('xt-user', t('srcUsername')), xPass = field('xt-pass', t('srcPassword'), 'password');
    form(t('srcAddXtream'), [xName, xServer, xUser, xPass], 'xt-add', async () => { const r = await reg.addXtream(xName.input.value, xServer.input.value, xUser.input.value, xPass.input.value); xPass.input.value = ''; return r; });
    const jName = field('jf-name', t('srcName')), jServer = field('jf-server', t('srcServer'), 'url');
    form(t('srcAddJellyfin'), [jName, jServer], 'jf-add', () => reg.addJellyfin(jName.input.value, jServer.input.value));
    if (s.addons) rows.push(...await renderAddons(s.addons));
    return rows;
  }

  /** W6: user add-ons. Off by default; typed address only; the signed control can turn them all off. */
  async function renderAddons(ad: UserAddons): Promise<string[][]> {
    const rows: string[][] = [], items = await ad.list(), st = await Promise.all(items.map(a => ad.status(a)));
    const sec = el('section', 'source-form'); sec.append(el('h3', '', t('addons')), el('p', 'muted', t('addonsNote')));
    const blocked = !ad.allowed() && st.some(x => x === 'blocked-by-control') || (!items.length && !ad.allowed() && ad.switchedOn);
    // A4: what turning add-ons on discloses is shown first; a second, explicit press turns them on.
    const confirming = addonDisclosureShown && !ad.switchedOn;
    if (!ad.switchedOn) sec.append(el('p', 'muted addon-disclosure', t('addonsDisclosure')));
    const sw = btn('addons-switch', t(ad.switchedOn ? 'addonsOn' : confirming ? 'addonsConfirm' : 'addonsOff'), confirming ? 'primary' : 'source-toggle'); sw.setAttribute('aria-pressed', String(ad.switchedOn));
    sw.addEventListener('click', async () => {
      if (!ad.switchedOn && !addonDisclosureShown) { addonDisclosureShown = true; await render(sw.id, true); return; }
      addonDisclosureShown = false; await ad.setSwitch(!ad.switchedOn); if (ad.switchedOn) await ad.sync(); await render(sw.id, true);
    });
    sec.append(sw); rows.push([sw.id]);
    if (blocked) sec.append(el('p', 'muted', t('addonsBlocked')));
    items.forEach((a, i) => {
      const row = el('div', 'source-item'), ids: string[] = [];
      const label = el('p', 'source-row', `${a.name} · ${a.origin} · ${t(`addonSt_${st[i]}` as MessageKey)}`); row.append(label);
      if (st[i] === 'needs-approval') { const b = btn(`addon-${i}-approve`, format(f.locale(), 'srcApprove', a.origin), 'primary'); b.addEventListener('click', async () => { await ad.approve(a.id); await render(`addon-${i}-use`, true); }); row.append(b); ids.push(b.id); }
      if (st[i] === 'ready' || st[i] === 'failed') { const b = btn(`addon-${i}-use`, t('addonUse')); b.addEventListener('click', async () => { const r = await ad.connect(a.id); f.status(r.ok ? format(f.locale(), 'addonConnected', r.name) : format(f.locale(), 'srcTestFail', r.reason)); await render(b.id, true); }); row.append(b); ids.push(b.id); }
      const rm = btn(`addon-${i}-remove`, t('srcRemove'), 'quiet'); rm.addEventListener('click', async () => { await ad.remove(a.id); f.status(t('srcRemoved')); await render('addons-switch', true); }); row.append(rm); ids.push(rm.id);
      sec.append(row); rows.push(ids);
    });
    const aName = field('addon-name', t('srcName')), aUrl = field('addon-url', t('addonUrl'), 'url');
    for (const x of [aName, aUrl]) { sec.append(x.wrap); rows.push([x.input.id]); }
    const add = btn('addon-add', t('addonAdd'), 'primary');
    add.addEventListener('click', async () => {
      const r = await ad.add(aName.input.value, aUrl.input.value);
      if (!r.ok) { f.status(t(`addonErr_${r.error}` as MessageKey)); return; }
      aName.input.value = ''; aUrl.input.value = ''; f.status(t('srcSaved')); await render('addons-switch', true);
    });
    sec.append(add); rows.push([add.id]); f.container.append(sec);
    return rows;
  }

  /** Apps (E6): OK launches; edit mode changes only LORI's own layout (favourite, order, hide). */
  const appsState = newAppsViewState();
  const renderApps = (a: AppsService, mine: number) => renderAppsView(a, { container: f.container, locale: f.locale, status: f.status, rerender: p => render(p, true), isCurrent: () => mine === seq }, appsState);

  /** Profiles (M7, ADR-006): pick, add (optionally kids), two-step remove, parental PIN. */
  let gate: { label: string; run: (pin: string) => Promise<GateResult>; done: () => Promise<void> } | null = null;
  const pinMessage = (r: GateResult | PinCheck): string | null => {
    const c = typeof r === 'object' && 'pin' in r ? r.pin : typeof r === 'object' && !r.ok ? r : null;
    if (!c) return null;
    if (c.reason === 'WRONG') return format(f.locale(), 'pinWrong', c.left ?? 0);
    if (c.reason === 'LOCKED') return format(f.locale(), 'pinLocked', Math.max(1, Math.ceil((c.retryAfterMs ?? 60000) / 60000)));
    if (c.reason === 'INVALID') return t('pinInvalid');
    if (c.reason === 'RESTRICTED') return t('restricted');
    return t('pinNotSet');
  };
  const refusal = (r: GateResult): string => (r === 'UNKNOWN' ? t('profileUnknown') : r === 'RESTRICTED' ? t('restricted') : r === 'STORAGE' ? t('profilesUnread') : pinMessage(r) ?? '');
  async function guarded(label: string, run: (pin?: string) => Promise<GateResult>, done: () => Promise<void>) {
    const r = await run();
    if (r === 'PIN_REQUIRED') { gate = { label, run: pin => run(pin), done }; await render('pin-gate-input', true); return; }
    if (r === 'ok') { await done(); return; }
    f.status(refusal(r));
  }
  async function renderProfiles(p: ProfileService, active: Profile, mine: number): Promise<string[][]> {
    if (!p.known()) {
      // The saved profiles could not be read: say so and offer the two ways on. Nothing is reset or guessed here.
      const again = btn('profiles-retry', t('retry'), 'primary');
      again.addEventListener('click', async () => { f.status(t('preparingProfiles')); if (await p.retry()) { f.profileChanged(); await go('home'); } else if (s.restart) s.restart(); else f.status(t('profilesUnread')); });
      f.container.append(el('p', 'empty', t('profilesUnread')), again); return [[again.id]];
    }
    const list = await p.list().catch(() => [active]); if (mine !== seq) return [];
    const rows: string[][] = [];
    if (gate) {
      const g = gate, sec = el('section', 'source-form pin-gate'), input = field('pin-gate-input', t('pinEnter'), 'password');
      input.input.setAttribute('inputmode', 'numeric'); input.input.maxLength = 4;
      const ok = btn('pin-gate-ok', t('pinUnlock'), 'primary'), cancel = btn('pin-gate-cancel', t('cancel'));
      ok.addEventListener('click', async () => {
        const r = await g.run(input.input.value); input.input.value = '';
        if (r === 'ok') { gate = null; await g.done(); return; }
        f.status(refusal(r));
      });
      cancel.addEventListener('click', async () => { gate = null; await render('profile-0', true); });
      sec.append(el('h3', '', g.label), input.wrap, ok, cancel); f.container.append(sec);
      rows.push([input.input.id], [ok.id, cancel.id]);
      return rows;
    }
    f.container.append(el('p', 'muted', t(p.pinSet() ? 'pinOnNote' : 'pinNotEnabled')));
    const row = el('div', 'profile-row'), ids: string[] = [];
    list.forEach((x, i) => {
      const b = btn(`profile-${i}`, '', `profile${x.id === active.id ? ' active' : ''}`);
      b.append(el('span', 'profile-avatar', x.name.slice(0, 1).toUpperCase()), el('span', 'profile-name', x.name));
      if (x.kids) b.append(el('span', 'badge', t('kids')));
      b.setAttribute('aria-pressed', String(x.id === active.id));
      b.addEventListener('click', () => guarded(format(f.locale(), 'pinToSwitch', x.name), pin => p.switchTo(x.id, pin), async () => {
        query = ''; browse.movies = { ...NO_FILTER }; browse.series = { ...NO_FILTER }; clear(f.container); // Nothing of the previous profile stays on screen.
        f.profileChanged(); await go('home'); f.status(format(f.locale(), 'profileSwitched', x.name));
      }));
      row.append(b); ids.push(b.id);
    });
    f.container.append(row); rows.push(ids);
    const others = list.filter(x => x.id !== 'default' && x.id !== active.id);
    if (others.length && !restricted()) {
      const rm = el('div', 'chips'), rmIds: string[] = [];
      others.forEach((x, i) => {
        const b = btn(`profile-remove-${i}`, pendingRemove === x.id ? t('srcConfirmRemove') : format(f.locale(), 'removeProfile', x.name), 'chip');
        b.addEventListener('click', async () => {
          if (pendingRemove !== x.id) { pendingRemove = x.id; b.textContent = t('srcConfirmRemove'); return; }
          pendingRemove = null;
          await guarded(format(f.locale(), 'pinToRemove', x.name), pin => p.remove(x.id, pin), async () => { await render('profile-0', true); f.status(t('profileRemoved')); });
        });
        rm.append(b); rmIds.push(b.id);
      });
      f.container.append(rm); rows.push(rmIds);
    }
    if (restricted()) return rows; // Kids profiles cannot add profiles or change the PIN.
    if (list.length < PROFILE_LIMITS.max) {
      const sec = el('section', 'source-form'), name = field('profile-name', t('srcName'));
      let kidsOn = false;
      const kidsBtn = btn('profile-kids', '', 'quiet'); const kl = () => { kidsBtn.textContent = `${t('kidsProfile')}: ${kidsOn ? t('yes') : t('no')}`; kidsBtn.setAttribute('aria-pressed', String(kidsOn)); }; kl();
      kidsBtn.addEventListener('click', () => { kidsOn = !kidsOn; kl(); });
      const add = btn('profile-add', t('addProfile'), 'primary');
      add.addEventListener('click', async () => {
        const r = await p.create(name.input.value, kidsOn);
        if ('error' in r) { f.status(t(r.error === 'NAME' ? 'srcErrName' : r.error === 'RESTRICTED' ? 'restricted' : 'profileLimit')); return; }
        await render('profile-0', true); f.status(format(f.locale(), 'profileAdded', r.name));
      });
      sec.append(el('h3', '', t('addProfile')), name.wrap, kidsBtn, add); f.container.append(sec);
      rows.push([name.input.id], [kidsBtn.id], [add.id]);
    }
    // Parental PIN (ADR-006): set, change, clear. Reset when forgotten = clear app data (said on screen).
    const pinSec = el('section', 'source-form'); pinSec.append(el('h3', '', t('pinTitle')), el('p', 'muted', t('pinResetNote')));
    const numeric = (x: ReturnType<typeof field>) => { x.input.setAttribute('inputmode', 'numeric'); x.input.maxLength = 4; return x; };
    const current = p.pinSet() ? numeric(field('pin-current', t('pinCurrent'), 'password')) : null;
    const next = numeric(field('pin-new', t('pinNew'), 'password')), again = numeric(field('pin-repeat', t('pinRepeat'), 'password'));
    const save = btn('pin-save', t(p.pinSet() ? 'pinChange' : 'pinSetButton'), 'primary');
    const clearAll = () => { for (const x of [current, next, again]) if (x) x.input.value = ''; };
    save.addEventListener('click', async () => {
      if (next.input.value !== again.input.value) { f.status(t('pinMismatch')); return; }
      const r = await p.setPin(next.input.value, current?.input.value); clearAll();
      if (!r.ok) { f.status(pinMessage(r) ?? ''); return; }
      await render('profile-0', true); f.status(t('pinSaved'));
    });
    for (const x of [current, next, again]) if (x) { pinSec.append(x.wrap); rows.push([x.input.id]); }
    pinSec.append(save); const last = [save.id];
    if (current) {
      const off = btn('pin-clear', t('pinClear'));
      off.addEventListener('click', async () => { const r = await p.clearPin(current.input.value); clearAll(); if (!r.ok) { f.status(pinMessage(r) ?? ''); return; } await render('profile-0', true); f.status(t('pinCleared')); });
      pinSec.append(off); last.push(off.id);
    }
    rows.push(last); f.container.append(pinSec);
    return rows;
  }

  async function renderDetails(e: CatalogEntry, progress: ProgressRecord[], inList: boolean, favorite: boolean) {
    const x = s.catalog.extras(e.workKey);
    const wrap = el('section', 'details'), art = el('div', 'details-art', e.posterUrl ? '' : t('noArtwork')), body = el('div', 'details-body');
    art.setAttribute('aria-hidden', 'true');
    if (e.posterUrl && imageAllowed(e.posterUrl)) { const i = el('img', 'poster'); i.src = e.posterUrl; i.alt = ''; art.append(i); }
    if (x?.backdropUrl && imageAllowed(x.backdropUrl)) { const b = el('img', 'details-backdrop'); b.src = x.backdropUrl; b.alt = ''; b.setAttribute('aria-hidden', 'true'); f.container.append(b); }
    wrap.append(art, body); f.container.append(wrap);
    body.append(el('h2', 'details-title', e.title));
    const meta = [e.year, x?.certification?.rating, x?.runtimeMin ? `${x.runtimeMin} min` : null, ...e.genres, e.rating ? `★ ${e.rating.value.toFixed(1)}` : null].filter(Boolean).join(' · ');
    if (x?.originalTitle && x.originalTitle !== e.title) body.append(el('p', 'meta', x.originalTitle));
    if (meta) body.append(el('p', 'meta', meta));
    if (e.description) body.append(el('p', 'desc', e.description));
    if (x?.directors.length) body.append(el('p', 'meta', `${t('director')}: ${x.directors.join(', ')}`));
    if (x?.cast.length) body.append(el('p', 'meta', `${t('cast')}: ${x.cast.slice(0, 12).map(c => c.character ? `${c.name} (${c.character})` : c.name).join(', ')}`));
    else if (e.people.length) body.append(el('p', 'meta', `${t('cast')}: ${e.people.slice(0, 20).join(', ')}`));
    if (e.availability === 'unavailable' && x) body.append(el('p', 'muted', t('metadataOnly')));
    const coming = upcomingDate(x, s.now()); if (coming) body.append(el('p', 'meta', format(f.locale(), 'comingOn', coming)));
    const news = e.kind === 'series' ? episodeNews(x, s.now()) : null;
    if (news) body.append(el('p', 'meta news', news.kind === 'new' ? format(f.locale(), 'newEpisode', news.season, news.number) : format(f.locale(), 'nextEpisode', news.season, news.number, news.date)));
    const kids = restricted();
    const action = primaryAction(e, { locale: f.locale(), progress, episodes: s.catalog.episodes });
    const actions = el('div', 'actions'), row: string[] = [];
    if (action.kind === 'unavailable' || (kids && action.kind !== 'play')) body.append(el('p', 'availability', action.kind === 'unavailable' ? action.label : t('kidsNoApps')));
    else {
      const p = btn('details-primary', action.label, 'primary');
      // A series primary action plays an episode: the player title carries its tag, as the episode rows do.
      const ep = action.kind === 'play' && action.workKey !== e.workKey ? s.catalog.episodes?.find(x => x.workKey === action.workKey) : undefined;
      const playing = ep ? { ...e, title: `${e.title} · S${ep.season} E${ep.number}` } : e;
      p.addEventListener('click', () => { if (action.kind === 'play') f.play(playing, action); else void handoff(e, action.appName); });
      actions.append(p); row.push(p.id);
    }
    // 3B: a title with no verified source yet can still be looked up in the owner's sources (add-ons, libraries).
    if (e.kind === 'movie' && e.availability !== 'playable' && s.findSources && s.canDiscover?.(e.workKey)) {
      const fb = btn('details-find', t('findSource'), action.kind === 'unavailable' ? 'primary' : '');
      const start = resumePosition(progress.find(r => r.workKey === e.workKey));
      fb.addEventListener('click', () => { void findAndPlay(e, e.workKey, e.title, start); });
      actions.append(fb); row.push(fb.id);
    }
    const w = btn('details-watchlist', inList ? t('removeWatchlist') : t('addWatchlist'));
    w.addEventListener('click', async () => {
      try { if (inList) await s.stores.watchlist.remove(s.profileId(), e.workKey); else await s.stores.watchlist.add(s.profileId(), e.workKey, s.now()); } catch { f.status(t('storageError')); return; }
      if (screen === 'details' && detailsKey === e.workKey) await render('details-watchlist', true);
    });
    actions.append(w); row.push(w.id);
    const fav = btn('details-favorite', t(favorite ? 'removeFavorite' : 'addFavorite'));
    fav.addEventListener('click', async () => {
      try { if (favorite) await s.stores.favorites.remove(s.profileId(), e.workKey); else await s.stores.favorites.add(s.profileId(), e.workKey, s.now()); } catch { f.status(t('storageError')); return; }
      if (screen === 'details' && detailsKey === e.workKey) await render('details-favorite', true);
    });
    actions.append(fav); row.push(fav.id);
    const trailer = x?.trailers[0];
    if (trailer && s.handoff && !kids) { // Other apps are closed to kids profiles.
      const b = btn('details-trailer', t('trailer'));
      b.addEventListener('click', async () => {
        const r = await s.handoff!.trailer(trailer.key);
        f.status(r.ok ? t(r.deepLink ? 'trailerOpening' : 'trailerYoutubeOpened') : t(r.reason === 'NOT_INSTALLED' ? 'trailerNoYoutube' : 'trailerFromHome'));
      });
      actions.append(b); row.push(b.id);
      // Dev build only, temporary: one physical session finds which exact-video form the YouTube app honours.
      if (s.build === 'dev') for (const v of ['A', 'B', 'C'] as const) {
        const d = btn(`details-trailer-${v}`, `Trailer test ${v}`, 'quiet');
        d.addEventListener('click', async () => { const r = await s.handoff!.trailer(trailer.key, v); f.status(`Trailer test ${v}: ${r.ok ? 'launched' : r.reason}`); });
        actions.append(d); row.push(d.id);
      }
    }
    const candidates = s.catalog.candidates(e.workKey);
    const health = await Promise.all(candidates.map(c => s.stores.health.get(c.stableSourceId)));
    const sources = sourcesPanel(e, candidates.map((c, i) => ({ stableSourceId: c.stableSourceId, label: c.name, quality: c.qualityLabel, lane: c.lane === 'user' ? 'user' as const : 'catalog' as const, lastFailureClass: health[i]?.lastFailureClass ?? null })));
    if (sources.length) { const b = btn('details-sources', `${t('sources')} (${sources.length})`); b.addEventListener('click', () => openSources(sources)); actions.append(b); row.push(b.id); }
    // W2: a source linked by title and year can be separated again; the decision is stored and survives refreshes.
    if (s.titleLinks && !kids) s.catalog.linkedTo(e.workKey).slice(0, 4).forEach((l, i) => {
      const b = btn(`details-split-${i}`, format(f.locale(), 'notSameTitle', l.title || l.workKey), 'quiet');
      b.addEventListener('click', async () => {
        try { s.catalog.setLinks(await s.titleLinks!.split(l.workKey, e.workKey)); f.status(format(f.locale(), 'titleSplit', l.title || l.workKey)); void render('details-primary', true); }
        catch { f.status(t('storageError')); }
      });
      actions.append(b); row.push(b.id);
    });
    body.append(actions);
    const rows = [row];
    // Where to watch (JustWatch via TMDB): information and an app launch only; never makes the title playable here.
    const wtw = watchFor(x);
    if (wtw) {
      const sec = el('div', 'where-to-watch'), chipRow = el('div', 'chips'), ids: string[] = [];
      sec.append(el('h2', '', `${t('whereToWatch')} (${wtw.region})`));
      const seen = new Set<string>();
      wtw.offers.forEach((o, i) => {
        const label = `${o.provider} · ${t(`offer_${o.type}` as MessageKey)}`;
        if (seen.has(label)) return; seen.add(label);
        const b = btn(`wtw-${i}`, label, 'chip');
        b.addEventListener('click', async () => {
          if (refused()) return;
          if (!s.handoff) { f.status(t('trailerFromHome')); return; }
          const r = await s.handoff.openByName(o.provider);
          f.status(r.ok ? format(f.locale(), 'wtwOpening', o.provider) : r.reason === 'NOT_INSTALLED' ? format(f.locale(), 'wtwNotInstalled', o.provider) : t('trailerFromHome'));
        });
        chipRow.append(b); ids.push(b.id);
      });
      sec.append(chipRow, el('p', 'muted attribution', t('wtwAttribution')));
      body.append(sec); if (ids.length) rows.push(ids);
      // D5: mark the providers whose official app is installed on this TV (read from the TV's app list;
      // unknown when the list cannot be read). Information only; LORI's own playback stays first.
      if (s.handoff && ids.length) {
        const names = wtw.offers.map(o => o.provider), key = e.workKey;
        void s.handoff.installedNames(names).then(have => {
          if (!have || screen !== 'details' || detailsKey !== key) return;
          wtw.offers.forEach((o, i) => { const b = document.getElementById(`wtw-${i}`); if (b && have.has(o.provider) && !b.dataset.installed) { b.dataset.installed = '1'; b.textContent += ` · ${t('appInstalled')}`; } });
        }).catch(() => {});
      }
    }
    const mates = collectionMates(e.workKey, x, s.catalog.discovery, k => !!s.catalog.get(k) && allows(k));
    if (mates.length && x?.collection) rows.push(rail(format(f.locale(), 'partOf', x.collection.name), mates.map(k => plain(s.catalog.get(k)!)), 'coll', body));
    if (x?.seasons.length) {
      const seasonsRow: string[] = [], bar = el('div', 'season-bar');
      const ordered = seasonOrder(x.seasons), chosen = ordered.find(z => z.number === detailsSeason) ?? ordered[0]!;
      // Hundreds of seasons: one range of season buttons on screen, every range one press away. Choosing a range opens its first season.
      const page = Math.floor(ordered.indexOf(chosen) / SEASON_PAGE) * SEASON_PAGE;
      const pick = (z: (typeof ordered)[number], focusId: string) => async () => { detailsSeason = z.number; episodeFrom = 0; const key = e.workKey; if (s.feed && !z.episodes.length) await s.feed.season(key, z.number); if (screen === 'details' && detailsKey === key && detailsSeason === z.number) void render(focusId, true); };
      if (ordered.length > SEASON_PAGE) {
        const ranges = el('div', 'chips season-ranges'), ids: string[] = [];
        for (let a = 0; a < ordered.length; a += SEASON_PAGE) {
          const part = ordered.slice(a, a + SEASON_PAGE), named = part.filter(z => z.number !== 0), b = btn(`seasons-${a}`, named.length ? format(f.locale(), 'seasonRange', String(named[0]!.number), String(named[named.length - 1]!.number)) : t('specials'), a === page ? 'chip selected' : 'chip');
          b.setAttribute('aria-pressed', String(a === page)); b.addEventListener('click', pick(part[0]!, b.id));
          ranges.append(b); ids.push(b.id);
        }
        body.append(ranges); rows.push(ids);
      }
      for (const z of ordered.slice(page, page + SEASON_PAGE)) {
        const b = btn(`season-${z.number}`, z.number === 0 ? t('specials') : z.name || format(f.locale(), 'seasonN', String(z.number)), z === chosen ? 'chip selected' : 'chip');
        b.addEventListener('click', pick(z, b.id));
        bar.append(b); seasonsRow.push(b.id);
      }
      body.append(bar); rows.push(seasonsRow);
      // Episodes are focusable rows so the remote can scroll through them. Information only, unless the owner's
      // sources can be asked: then OK looks for a source for exactly this episode (B1 ids) and plays it if found.
      const list = el('ol', 'episodes'), series = /^s:tmdb:([1-9][0-9]{0,9})$/.exec(e.workKey)?.[1];
      // A long season is paged: one range of episodes on screen, every range one press away.
      if (episodeFrom >= chosen.episodes.length) episodeFrom = 0;
      if (chosen.episodes.length > EPISODE_PAGE) {
        const ranges = el('div', 'chips episode-ranges'), ids: string[] = [];
        for (let a = 0; a < chosen.episodes.length; a += EPISODE_PAGE) {
          const part = chosen.episodes.slice(a, a + EPISODE_PAGE), b = btn(`episodes-${a}`, `${part[0]!.number}–${part[part.length - 1]!.number}`, a === episodeFrom ? 'chip selected' : 'chip');
          b.setAttribute('aria-pressed', String(a === episodeFrom)); b.addEventListener('click', () => { episodeFrom = a; void render(b.id, true); });
          ranges.append(b); ids.push(b.id);
        }
        body.append(ranges); rows.push(ids);
      }
      for (const ep of chosen.episodes.slice(episodeFrom, episodeFrom + EPISODE_PAGE)) {
        const item = el('li'), li = btn(`episode-${ep.number}`, '', 'episode'); item.append(li); rows.push([li.id]);
        li.append(el('span', 'episode-title', `${ep.number}. ${ep.title}`), el('span', 'meta', [ep.airDate, ep.runtimeMin ? `${ep.runtimeMin} min` : null].filter(Boolean).join(' · ')));
        if (ep.overview) li.append(el('span', 'desc', ep.overview));
        const key = series ? `e:tmdb:${series}:${chosen.number}:${ep.number}` as WorkKey : null;
        const state = key ? episodeRowState(progress.find(r => r.workKey === key), { watched: t('watched'), resumeAt: c => format(f.locale(), 'resumeAt', c) }, clock) : '';
        if (state) li.append(el('span', 'meta', state));
        if (key && s.findSources && s.canDiscover?.(key)) { li.append(el('span', 'meta', t('findSource'))); li.addEventListener('click', () => { void findAndPlay(e, key, `${e.title} · S${chosen.number} E${ep.number}`, resumePosition(progress.find(r => r.workKey === key))); }); }
        list.append(item);
      }
      if (!chosen.episodes.length) {
        list.append(el('li', 'muted', format(f.locale(), 'episodesCount', String(chosen.episodeCount))));
        if (s.feed && chosen.episodeCount) {
          const again = btn('season-retry', t('retry'), 'chip'), n = chosen.number;
          list.append(el('li', 'muted', t('episodesNotLoaded')));
          again.addEventListener('click', async () => { const got = await s.feed!.season(e.workKey, n); if (screen === 'details' && detailsKey === e.workKey) { if (got) await render(`season-${n}`, true); else f.status(t('episodesNotLoaded')); } });
          const li = el('li'); li.append(again); list.append(li); rows.push([again.id]);
        }
      }
      body.append(list);
    }
    // Episodes from a verified publication or the packaged test series (roadmap 12b): OK plays an episode with a verified source.
    const pubEps = !x?.seasons.length && s.catalog.episodesOf ? s.catalog.episodesOf(e.workKey) : [];
    if (pubEps.length) {
      body.append(el('h2', 'rail-title', t('episodesTitle')));
      const list = el('ol', 'episodes'), rec = new Map(progress.map(r => [r.workKey, r]));
      for (const ep of pubEps) {
        const id = `pubep-${ep.season}-${ep.number}`, tag = `S${ep.season} E${ep.number}`, r = rec.get(ep.workKey), start = resumePosition(r);
        const state = !ep.eligible ? t('unavailable') : episodeRowState(r, { watched: t('watched'), resumeAt: c => format(f.locale(), 'resumeAt', c) }, clock);
        const item = el('li'), b = btn(id, '', `episode${ep.eligible ? '' : ' unavailable'}`);
        b.append(el('span', 'episode-title', `${tag} · ${ep.title}`)); if (state) b.append(el('span', 'meta', state));
        b.addEventListener('click', () => {
          if (!ep.eligible) { f.status(t('noSourceEpisode')); return; }
          f.play({ ...e, title: `${e.title} · ${tag}` }, { kind: 'play', workKey: ep.workKey, startMs: start, label: tag });
        });
        item.append(b); list.append(item); rows.push([id]);
      }
      body.append(list);
    }
    return { rows, initial: row[0] ?? null };
  }

  async function handoff(e: CatalogEntry, appName: string): Promise<void> {
    if (refused()) return;
    const offer = e.offers[0];
    const r: HandoffResult = offer && s.handoff ? await s.handoff.open(offer) : { ok: false, reason: 'NO_PLATFORM' };
    if (r.ok) { f.status(format(f.locale(), 'handoffOpening', appName)); return; }
    f.status(format(f.locale(), r.reason === 'NOT_INSTALLED' ? 'handoffNotInstalled' : 'handoffFromHome', appName));
  }
  function openSources(rows: ReturnType<typeof sourcesPanel>) {
    const panel = el('section', 'sources'); panel.id = 'sources-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'sources-title');
    const heading = el('h2', '', t('sources')); heading.id = 'sources-title'; panel.append(heading);
    rows.forEach((r, i) => { const text = [r.label, r.quality, r.lane === 'user' ? t('mine') : t('lori'), r.note ? format(f.locale(), 'lastFailure', r.note.replace(/^last failure: /, '')) : null].filter(Boolean).join(' · '); const p = el('p', 'source-row', text); p.id = `source-${i}`; panel.append(p); });
    const c = btn('sources-close', t('close')); c.addEventListener('click', () => closeSources()); panel.append(c);
    f.main.append(panel); f.container.inert = true; sourcesOpen = true;
    f.focus.register({ id: 'sources', initial: c.id, fallback: c.id, nodes: [{ id: c.id, region: 'dialog', element: content(c.id), neighbors: {} }] });
    f.focus.push('sources');
  }
  /** Back/Close on the Sources panel. Returns whether a panel was open. */
  function closeSources(restore = true): boolean {
    if (!sourcesOpen) return false;
    document.getElementById('sources-panel')?.remove(); f.container.inert = false; sourcesOpen = false;
    if (restore) f.focus.pop();
    return true;
  }

  /**
   * Search keeps the text field mounted while typing (Tizen: destroying the focused field closes the
   * Samsung IME, which showed as a keyboard blackout and lag on every letter). Typing updates only the
   * results area, debounced; a newer query always wins over a slower older one; focus never moves.
   */
  async function renderSearch(mine: number): Promise<string[][]> {
    const input = el('input', 'search-input'); input.id = 'search-input'; input.type = 'search'; input.value = query; input.setAttribute('aria-label', t('search')); input.autocomplete = 'off';
    // LORI keyboard: read-only so focusing the field never opens the Samsung IME (TV-verified: no window resize).
    input.readOnly = !nativeKeyboard; input.maxLength = QUERY_MAX;
    const results = el('div', 'search-results'); results.id = 'search-results';
    const remote = el('p', 'muted search-remote'); remote.id = 'search-remote'; remote.setAttribute('role', 'status');
    input.addEventListener('input', () => { query = input.value; scheduleSearch(); });
    // Remote results that arrived while focus was on a result card are applied when focus returns to the field.
    input.addEventListener('focusin', () => { if (searchStale) { searchStale = false; void refreshSearch(); } });
    // S1 K1-1: the Samsung IME reports Done as keyCode 65376 (Cancel is 65385). Both close the keyboard by
    // moving focus out of the field so the remote keeps working; Done also records the query.
    input.addEventListener('keydown', ev => {
      const done = ev.key === 'Enter' || ev.keyCode === IME_DONE, cancel = ev.keyCode === IME_CANCEL;
      if (done) void s.recent.add(s.profileId(), query);
      if ((done && ev.keyCode === IME_DONE) || cancel) {
        // Results first (a pending debounce runs now), so Down lands on the newest results.
        ev.preventDefault();
        void flushSearch().then(() => {
          if (document.activeElement !== input) return;
          const first = results.querySelectorAll('button')[0];
          if (first?.id) f.focus.focus(first.id); else if (!f.focus.move('down')) f.focus.focus('frame-header-search');
        });
      } else if (done) void flushSearch();
    });
    const keyboard = nativeKeyboard ? null : renderKeyboard(input, results);
    if (nativeKeyboard) {
      const back = btn('search-lori-keyboard', t('oskLori'), 'quiet');
      back.addEventListener('click', () => { nativeKeyboard = false; void render('osk-1-0'); });
      oskRows = [[back.id]];
      f.container.append(input, back, remote, results);
    } else { const layout = el('div', 'search-layout'); layout.append(keyboard!, results); f.container.append(input, remote, layout); }
    // Requirement 3B-1: the local cache is not the searchable catalog. Without the catalog service, say what is searched.
    if (!s.feed || s.feed.remote === false) f.container.append(el('p', 'muted search-scope', t('searchLocalOnly')));
    searchSeq++; if (searchTimer !== null) { clearTimeout(searchTimer); searchTimer = null; }
    const rows = await searchResults(results, () => mine === seq);
    remoteSearch();
    return [['search-input'], ...oskRows, ...rows];
  }
  /** The LORI keyboard: mounted once per Search render; keys edit the same field through the same debounce. */
  function renderKeyboard(input: HTMLInputElement, results: HTMLElement): HTMLElement {
    const pad = el('div', 'osk'); pad.id = 'search-osk'; oskRows = [];
    pad.addEventListener('focusin', e => { const id = (e.target as HTMLElement | null)?.id; if (id && id.startsWith('osk-')) oskLast = id; });
    const edit = (next: string) => { query = next.slice(0, QUERY_MAX); input.value = query; scheduleSearch(); };
    const key = (id: string, label: string, run: () => void, cls = 'osk-key') => { const b = btn(id, label, cls); b.addEventListener('click', run); return b; };
    OSK_ROWS.forEach((chars, r) => {
      const row = el('div', 'osk-row'), ids: string[] = [];
      chars.forEach((ch, c) => { const b = key(`osk-${r}-${c}`, ch, () => edit(input.value + ch)); row.append(b); ids.push(b.id); });
      pad.append(row); oskRows.push(ids);
    });
    const last = el('div', 'osk-row'), r = OSK_ROWS.length;
    const actions: Array<[string, string, () => void, string]> = [
      [`osk-${r}-0`, t('oskSpace'), () => { if (input.value && !input.value.endsWith(' ')) edit(input.value + ' '); }, 'osk-key wide'],
      [`osk-${r}-1`, t('oskDelete'), () => edit(input.value.slice(0, -1)), 'osk-key wide'],
      [`osk-${r}-2`, t('clear'), () => edit(''), 'osk-key wide'],
      [`osk-${r}-3`, t('oskDone'), () => {
        if (query.trim()) void s.recent.add(s.profileId(), query);
        // Results first (a pending debounce runs now); focus then moves to them. No layout change, no IME.
        void flushSearch().then(() => { const first = results.querySelectorAll('button')[0]; if (first?.id && screen === 'search') f.focus.focus(first.id); });
      }, 'osk-key wide primary'],
      [`osk-${r}-4`, t('oskNative'), () => { nativeKeyboard = true; void render('search-input'); }, 'osk-key wide quiet'],
    ];
    const ids = actions.map(([id, label, run, cls]) => { const b = key(id, label, run, cls); last.append(b); return id; });
    pad.append(last); oskRows.push(ids);
    // OK on the read-only field goes to the keyboard.
    input.addEventListener('click', () => { if (!nativeKeyboard) f.focus.focus('osk-1-0'); });
    return pad;
  }
  /** Fills the results area for the current query; returns its focus rows ([] when superseded). */
  async function searchResults(into: HTMLElement, current: () => boolean): Promise<string[][]> {
    const q = query, frag = el('div'), rows: string[][] = [];
    const chips = (ids: Array<[string, string, () => void]>) => { const r = el('div', 'chips'); frag.append(r); rows.push(ids.map(([id, text, run]) => { const b = btn(id, text, 'chip'); b.addEventListener('click', run); r.append(b); return id; })); };
    if (!q.trim()) {
      const list = await s.recent.list(s.profileId());
      if (!current() || q !== query) return [];
      if (list.length) {
        frag.append(el('h2', '', t('recent')));
        chips([...list.map((x, i): [string, string, () => void] => [`recent-${i}`, x, () => { query = x; void render('search-input'); }]),
          ['recent-clear', t('clearRecent'), () => { void s.recent.clear(s.profileId()).then(() => render('search-input')); }]]);
      }
    } else {
      const index = s.catalog.index;
      const suggestions = index.suggest(q);
      if (suggestions.length) chips(suggestions.map((x, i): [string, string, () => void] => [`suggest-${i}`, x, () => { query = x; void s.recent.add(s.profileId(), x); void render('search-input'); }]));
      const m = searchModel(withAnswers(index.search(q), s.feed?.answers?.(q) ?? []));
      // Programmes on TV (roadmap row 13): mapped guides only, never for a kids profile (live is closed to kids).
      const live = s.live && !restricted() ? s.live : null;
      const onTv = live ? live.searchProgrammes(q, Date.parse(s.now()), { limit: 12 }) : [];
      if (m.empty && !onTv.length) {
        frag.append(el('p', 'empty', t('noResults')));
        chips([['search-clear', t('clear'), () => { query = ''; void render('search-input'); }], ['search-edit', t('editSearch'), () => { f.focus.focus('search-input'); }]]);
      }
      for (const g of m.groups) rows.push(rail(t(g.id), g.cards, `result-${g.id}`, frag));
      if (s.feed?.searchMore && s.feed.searchState?.().more && m.groups.reduce((n, g) => n + g.cards.length, 0) < SEARCH_LIMIT) chips([['search-more', t('searchMore'), () => { searchNote('searchingCatalog'); void s.feed!.searchMore!().then(() => { if (q !== query || screen !== 'search') return; searchNote(null); const here = document.activeElement?.id === 'search-more'; void refreshSearch().then(() => { if (!here || screen !== 'search') return; const last = [...document.getElementById('search-results')?.querySelectorAll('button') ?? []].filter(b => b.id.startsWith('result-')).pop(); f.focus.focus(document.getElementById('search-more') ? 'search-more' : last?.id ?? 'search-input'); }); }); }]]);
      if (live && onTv.length) {
        frag.append(el('h2', '', t('onTv')));
        chips(onTv.map((h, i): [string, string, () => void] => [`ontv-${i}`, `${h.live ? t('nowLabel') : hhmm(h.programme.startMs)} · ${h.programme.title} · ${h.channelName}`,
          () => { if (h.live) watchChannel(live, h.channelId); else f.status(format(f.locale(), 'startsAt', hhmm(h.programme.startMs), h.programme.title)); }]));
      }
      if (m.people.length) { frag.append(el('h2', '', t('people'))); chips(m.people.map((p, i): [string, string, () => void] => [`person-${i}`, `${p.name} (${p.count})`, () => { query = p.name; void render('search-input'); }])); }
    }
    if (!current() || q !== query) return [];
    clear(into); into.append(...[...frag.children]);
    return rows;
  }
  /** Debounced results refresh while typing; the field, keyboard and focus are left alone. */
  function scheduleSearch(): void {
    if (searchTimer !== null) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { searchTimer = null; void refreshSearch().then(remoteSearch); }, SEARCH_DEBOUNCE_MS);
  }
  function flushSearch(): Promise<void> { if (searchTimer === null) return Promise.resolve(); clearTimeout(searchTimer); searchTimer = null; return refreshSearch().then(remoteSearch); }
  /**
   * Dynamic catalog search after the local results are shown. Only the results area is swapped (the
   * field and keyboard stay); a superseded query or screen drops the answer; when focus is on a result
   * card the swap waits until focus returns to the field, so focus is never pulled away.
   */
  function remoteSearch(): void {
    const q = query, screenSeq = seq;
    if (!s.feed || s.feed.remote === false || !normalizedQuery(q) || screen !== 'search') return;
    searchNote('searchingCatalog');
    void s.feed.search(q).then(changed => {
      if (q === query && screen === 'search') searchNote(s.feed?.searchState?.().failed ? 'catalogUnreachable' : null);
      if ((!changed && !s.feed?.searchState?.().more && !s.feed?.answers?.(q).length) || q !== query || screenSeq !== seq || screen !== 'search') return;
      if (document.getElementById('search-results')?.contains(document.activeElement)) { searchStale = true; return; }
      void refreshSearch();
    });
  }
  /** Adds the service's answers the local index did not match (a translated or original title), after the local ones. */
  function withAnswers(local: SearchResult, answers: readonly CatalogEntry[]): SearchResult {
    const have = new Set(local.hits.map(h => h.entry.workKey)), extra = answers.filter(e => !have.has(e.workKey) && (e.kind === 'movie' || e.kind === 'series'));
    return extra.length ? { ...local, hits: [...local.hits, ...extra.map(entry => ({ entry, score: 0, matched: 'title' as const }))].slice(0, SEARCH_LIMIT) } : local;
  }
  /** One line above the results: still searching, or the service did not answer (not the same as "nothing found"). */
  function searchNote(key: MessageKey | null): void { const n = document.getElementById('search-remote'); if (n) n.textContent = key ? t(key) : ''; }
  const normalizedQuery = (q: string) => q.trim().length > 0 && q.trim().length <= 100;
  async function refreshSearch(): Promise<void> {
    const mine = ++searchSeq, screenSeq = seq;
    const into = document.getElementById('search-results');
    if (screen !== 'search' || !into) return;
    const rows = await searchResults(into, () => mine === searchSeq && screenSeq === seq && screen === 'search');
    if (mine !== searchSeq || screenSeq !== seq || screen !== 'search') return;
    // Re-register the screen's focus graph with the new result rows WITHOUT moving focus (no focus()
    // call on the field: that would restart the IME). The current element is synced instead.
    const active = document.activeElement instanceof HTMLElement ? document.activeElement.id : '';
    graph([['search-input'], ...oskRows, ...rows], 'search-input');
    if (active) f.focus.sync(active);
  }


  /** Details and the open season's episodes, read before the single render of the Details screen. Opens on the season last watched. */
  async function openDetails(key: WorkKey): Promise<string | undefined> {
    const mine = seq;
    await s.feed?.details(key);
    if (mine !== seq || detailsKey !== key) return;
    const ordered = seasonOrder(s.catalog.extras(key)?.seasons ?? []), id = /^s:tmdb:(\d+)$/.exec(s.catalog.canonical?.(key) ?? key)?.[1];
    let watched: number | null = null;
    if (id && detailsSeason === null) {
      const last = (await s.stores.progress.all(s.profileId()).catch(() => [])).filter(r => r.workKey.startsWith(`e:tmdb:${id}:`)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      if (mine !== seq || detailsKey !== key) return;
      const at = last ? last.workKey.split(':').map(Number) : null;
      if (at && ordered.some(z => z.number === at[3])) { detailsSeason = at[3]!; watched = at[4]!; }
    }
    const first = ordered.find(z => z.number === detailsSeason) ?? ordered[0];
    if (s.feed && first && !first.episodes.length && first.episodeCount) await s.feed.season(key, first.number);
    if (mine !== seq || detailsKey !== key) return;
    if (watched !== null) {
      const i = s.catalog.extras(key)?.seasons.find(z => z.number === detailsSeason)?.episodes.findIndex(e => e.number === watched) ?? -1;
      if (i >= 0) {
        episodeFrom = Math.floor(i / EPISODE_PAGE) * EPISODE_PAGE;
        return `episode-${watched}`;
      }
    }
    return undefined;
  }
  async function go(next: Screen, key: WorkKey | null = null): Promise<void> {
    finding?.abort();
    closeSources();
    f.status('');
    // Checked here, so every way in is covered: buttons, a phone, a deep link, a card drawn before a profile change.
    if (next === 'sources' && refused()) return;
    if (next === 'details' && key && !allows(key)) { f.status(t('restricted')); return; }
    // A second press while the screen opens must not open it twice (Back would then seem to do nothing).
    if (next === screen && ((next === 'details' && key === detailsKey) || next === 'sources')) return;
    if (next === 'details' || next === 'sources') {
      const from = navOf(screen);
      if (!f.navigation.push({ screen: next, focus: null, state: { workKey: key, from } }, { screen, focus: f.focus.capture(), state: { workKey: detailsKey, from: navOf(screen) } })) return;
      detailsKey = key; detailsSeason = null; episodeFrom = 0; pendingRemove = null; gate = null;
    } else { f.navigation.resetTo({ screen: next, focus: null, state: {} }); detailsKey = null; gate = null; pendingRemove = null; appsState.editing = false; appsState.selected = null; }
    if (next !== 'sources') { signInAbort?.abort(); signInAbort = null; addonDisclosureShown = false; }
    screen = next;
    s.feed?.pinNavigation?.(detailsKey);
    // Dynamic details (bounded by the feed timeout) before the first render, so the screen is built once.
    let preferred: string | undefined;
    if (next === 'details' && key) { const mine = ++seq; preferred = await openDetails(key); if (mine !== seq || detailsKey !== key) return; }
    await render(preferred);
  }

  /** NavigationStack restore: previous screen with its focus and scroll (AC-WL-2 for removed cards). */
  async function restore(entry: NavigationEntry): Promise<void> {
    finding?.abort();
    const prevScreen = screen, prevKey = detailsKey, origin = entry.focus?.node ?? null;
    screen = entry.screen as Screen; detailsKey = (entry.state.workKey as WorkKey | null) ?? null;
    if ((screen === 'sources' && restricted()) || (screen === 'details' && detailsKey && !allows(detailsKey))) { await go('home'); return; }
    s.feed?.pinNavigation?.(detailsKey);
    if (screen === 'details' && detailsKey) { const key = detailsKey, mine = seq; await openDetails(key); if (mine !== seq || detailsKey !== key) return; }
    let preferred = origin;
    const list = screen === 'watchlist' || screen === 'favorites' ? screen : null;
    if (prevScreen === 'details' && list && prevKey && origin && !(await s.stores[list].has(s.profileId(), prevKey))) {
      const left = (await s.stores[list].all(s.profileId())).length, old = Array.from({ length: left + 1 }, (_, j) => `grid-${list}-${j}`);
      const survivor = nearestSurvivor(old, origin), at = old.indexOf(origin), si = survivor ? old.indexOf(survivor) : -1;
      preferred = si < 0 ? `frame-nav-${list}` : `grid-${list}-${si > at ? si - 1 : si}`;
    }
    await render(preferred);
    if (entry.focus && preferred === origin) { const top = entry.focus.scroll.main?.top; if (typeof top === 'number') f.main.scrollTop = top; }
  }

  return {
    go, restore, closeSources,
    /**
     * Back inside Search with the LORI keyboard (UI_UX_SPEC Global Search: "Back closes keyboard first, preserves
     * query; next returns origin"): from a result or suggestion, focus returns to the last key used and the query
     * stays. Returns whether Back was consumed.
     */
    searchBack(): boolean {
      if (screen !== 'search' || nativeKeyboard) return false;
      const a = document.activeElement as HTMLElement | null;
      if (!a || !document.getElementById('search-results')?.contains(a)) return false;
      f.focus.focus(document.getElementById(oskLast) ? oskLast : 'osk-1-0');
      return true;
    },
    /** Re-render in place (language change, playback finished) keeping focus and scroll. */
    refresh: (preferred?: string | null) => render(preferred ?? (document.activeElement as HTMLElement | null)?.id ?? null, true),
    screen: () => screen,
    /** Builds every remaining row of the open screen (Dev test tools read whole lists). */
    buildAll: () => { while (grow()) { /* next step */ } },
    nav: () => navOf(screen),
  };
}
export type Screens = ReturnType<typeof createScreens>;
