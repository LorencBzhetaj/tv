// B5 core UI preview on fixture data: Home rails, Movies, Series, Details (one primary button and a
// Sources panel), Search, Watchlist and Settings, on the existing FocusManager, NavigationStack and
// remote input. A separate preview entry: not imported by main.ts, so the production bundle and its
// locked CSP are unchanged. Play never starts media here; it reports what the resolver would receive.
import { FocusManager, type FocusNode } from '../focus/focus-manager';
import { NavigationStack, type NavigationEntry } from '../navigation/navigation-stack';
import { installRemoteInput, type RemoteAction, type KeyInput } from '../input/remote-input';
import { MemoryStore, type KeyValueStore } from '../storage/kv';
import { createStores } from '../storage/stores';
import { continueWatching } from '../progress/policy';
import { createSearchIndex, createRecentSearches } from '../search/index';
import { homeModel, primaryAction, searchModel, nearestSurvivor, sourcesPanel, type Card, type UiLocale } from './view-models';
import { FIXTURE_ENTRIES, FIXTURE_EPISODES, FIXTURE_SOURCES } from './fixtures';
import type { CatalogEntry } from '../catalog/unified';
import type { WorkKey } from '../identity/work-key';

type Screen = 'home' | 'movies' | 'series' | 'search' | 'watchlist' | 'settings' | 'details';
const NAV: Exclude<Screen, 'details'>[] = ['home', 'movies', 'series', 'search', 'watchlist', 'settings'];
const T = {
  en: { home: 'Home', movies: 'Movies', series: 'Series', search: 'Search', watchlist: 'Watchlist', settings: 'Settings', continue: 'Continue Watching', live: 'Live TV',
    elsewhere: 'On other apps', playable: 'Watch now', handoff: 'On other apps', unavailable: 'Not available', people: 'People', addWl: 'Add to Watchlist', removeWl: 'Remove from Watchlist',
    sources: 'Sources', close: 'Close', noResults: 'No results', clear: 'Clear', edit: 'Edit search', recent: 'Recent searches', clearRecent: 'Clear recent searches', emptyWl: 'Your Watchlist is empty.',
    language: 'Language', autoplay: 'Autoplay next episode', on: 'On', off: 'Off', fixture: 'Preview · fixture data · no playback', cast: 'Cast', episodes: 'Episodes',
    wouldPlay: (k: string, ms: number) => `Preview: the resolver would receive ${k} from ${Math.round(ms / 1000)} s. No media starts here.`, handoffNote: (a: string) => `Preview: would open ${a}. Handoff is not run here.`, placeholder: 'No artwork' },
  sq: { home: 'Kryefaqja', movies: 'Filma', series: 'Seriale', search: 'Kërko', watchlist: 'Lista për shikim', settings: 'Cilësimet', continue: 'Vazhdo shikimin', live: 'TV drejtpërdrejt',
    elsewhere: 'Në aplikacione të tjera', playable: 'Shiko tani', handoff: 'Në aplikacione të tjera', unavailable: 'Jo në dispozicion', people: 'Njerëz', addWl: 'Shto në listë', removeWl: 'Hiq nga lista',
    sources: 'Burimet', close: 'Mbyll', noResults: 'Asnjë rezultat', clear: 'Pastro', edit: 'Ndrysho kërkimin', recent: 'Kërkimet e fundit', clearRecent: 'Pastro kërkimet', emptyWl: 'Lista jote është bosh.',
    language: 'Gjuha', autoplay: 'Luaj automatikisht episodin tjetër', on: 'Po', off: 'Jo', fixture: 'Provë · të dhëna fiktive · pa riprodhim', cast: 'Aktorët', episodes: 'Episodet',
    wouldPlay: (k: string, ms: number) => `Provë: zgjidhësi do të merrte ${k} nga ${Math.round(ms / 1000)} s. Asgjë nuk luhet këtu.`, handoffNote: (a: string) => `Provë: do të hapej ${a}.`, placeholder: 'Pa imazh' },
} as const;
const PROFILE = 'preview';

export function mountCorePreview(host: HTMLElement, kv: KeyValueStore = new MemoryStore(), now: () => string = () => new Date().toISOString()) {
  const stores = createStores(kv), recent = createRecentSearches(kv);
  const index = createSearchIndex(FIXTURE_ENTRIES);
  const byKey = new Map(FIXTURE_ENTRIES.map(e => [e.workKey, e]));
  const focus = new FocusManager(12);
  const nav = new NavigationStack({ screen: 'home', focus: null, state: {} });
  let locale: UiLocale = 'en', autoplay = false, screen: Screen = 'home', detailsKey: WorkKey | null = null, sourcesOpen = false, query = '', renderSeq = 0;
  const t = () => T[locale];

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const btn = (id: string, text: string, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.id = id; return b; };
  const frame = el('div', 'core'), side = el('nav', 'core-nav'), main = el('main', 'core-main'), status = el('p', 'core-status');
  status.setAttribute('role', 'status');
  frame.append(side, main, status); host.append(frame);
  const scrollers = { main: () => main };

  /** Focus graph: sidebar column on the left, content rows; arrows move within and between rows. */
  function graph(scope: string, rows: string[][], initial: string | null) {
    const navIds = NAV.map(s => `nav-${s}`), nodes: FocusNode[] = [];
    const cell = (r: number, c: number) => { const row = rows[r]; return row ? row[Math.min(c, row.length - 1)] : undefined; };
    const firstContent = rows[0]?.[0];
    navIds.forEach((id, i) => nodes.push({ id, region: 'sidebar', element: () => document.getElementById(id),
      neighbors: { ...(i ? { up: navIds[i - 1]! } : {}), ...(navIds[i + 1] ? { down: navIds[i + 1]! } : {}), ...(firstContent ? { right: () => focus.anchor(scope, 'content', firstContent) } : {}) } }));
    rows.forEach((row, r) => row.forEach((id, c) => {
      const up = r ? cell(r - 1, c) : undefined, down = cell(r + 1, c);
      nodes.push({ id, region: 'content', element: () => document.getElementById(id), neighbors: {
        left: c ? row[c - 1]! : `nav-${screen === 'details' ? 'home' : screen}`, ...(row[c + 1] ? { right: row[c + 1]! } : {}), ...(up ? { up } : {}), ...(down ? { down } : {}) } });
    }));
    const start = initial ?? firstContent ?? `nav-${screen === 'details' ? 'home' : screen}`;
    focus.register({ id: scope, initial: start, fallback: `nav-${screen === 'details' ? 'home' : screen}`, nodes, scrollers });
    return start;
  }

  function cardEl(c: Card, id: string, onOk: () => void) {
    const b = btn(id, '', `card ${c.availability}`);
    const art = el('span', 'art', c.posterUrl ? '' : t().placeholder); art.setAttribute('aria-hidden', 'true');
    b.append(art, el('span', 'card-title', c.title));
    if (c.badge) b.append(el('span', 'badge', c.badge));
    else if (c.availability === 'unavailable') b.append(el('span', 'badge muted', t().unavailable));
    if (c.progress !== null) { const bar = el('span', 'progress'); bar.style.setProperty('--p', String(c.progress)); b.append(bar); }
    b.addEventListener('click', onOk);
    return b;
  }
  const openDetails = (k: WorkKey) => go('details', k);
  function railSection(title: string, cards: Card[], prefix: string) {
    const s = el('section', 'rail'), row = el('div', 'rail-row');
    s.append(el('h2', '', title), row);
    const ids = cards.map((c, i) => { const id = `${prefix}-${i}`; row.append(cardEl(c, id, () => openDetails(c.workKey))); return id; });
    return { s, ids };
  }
  function gridSection(cards: Card[], prefix: string, cols = 6) {
    const g = el('div', 'grid'), rows: string[][] = [];
    cards.forEach((c, i) => { const id = `${prefix}-${i}`; g.append(cardEl(c, id, () => openDetails(c.workKey))); (rows[Math.floor(i / cols)] ??= []).push(id); });
    return { g, rows };
  }
  const plain = (e: CatalogEntry): Card => ({ workKey: e.workKey, title: e.title, posterUrl: e.posterUrl, availability: e.availability, badge: e.availability === 'handoff' ? e.offers[0]?.appName ?? null : null, progress: null });

  function renderNav() {
    side.replaceChildren(el('div', 'core-brand', 'LORI TV'));
    for (const s of NAV) { const b = btn(`nav-${s}`, t()[s], `nav-item${(screen === 'details' ? 'home' : screen) === s ? ' selected' : ''}`); b.addEventListener('click', () => go(s)); side.append(b); }
    side.append(el('p', 'core-note', t().fixture));
  }

  async function render(preferred?: string | null) {
    try { await draw(preferred); } catch (error) { status.textContent = `Preview error: ${String(error)}`; console.error(error); }
  }
  async function draw(preferred?: string | null) {
    const seq = ++renderSeq;
    const [progress, wl] = await Promise.all([stores.progress.all(PROFILE), stores.watchlist.all(PROFILE)]);
    if (seq !== renderSeq) return;
    document.documentElement.lang = locale; renderNav(); main.replaceChildren(); main.scrollTop = 0;
    let rows: string[][] = [], initial: string | null = null;
    if (screen === 'home') {
      main.append(el('h1', '', t().home));
      const m = homeModel(FIXTURE_ENTRIES, { continueWatching: continueWatching(progress, FIXTURE_EPISODES, now()), progress, watchlist: wl });
      for (const r of m.rails) { const { s, ids } = railSection(t()[r.id], r.cards, `rail-${r.id}`); main.append(s); rows.push(ids); }
    } else if (screen === 'movies' || screen === 'series') {
      main.append(el('h1', '', t()[screen]));
      const kind = screen === 'movies' ? 'movie' : 'series';
      const list = FIXTURE_ENTRIES.filter(e => e.kind === kind).sort((a, b) => (a.availability === 'playable' ? 0 : 1) - (b.availability === 'playable' ? 0 : 1) || a.title.localeCompare(b.title, 'en'));
      const { g, rows: r } = gridSection(list.map(plain), `grid-${screen}`); main.append(g); rows = r;
    } else if (screen === 'watchlist') {
      main.append(el('h1', '', t().watchlist));
      const list = wl.flatMap(w => { const e = byKey.get(w.workKey); return e ? [plain(e)] : []; });
      if (!list.length) main.append(el('p', 'empty', t().emptyWl));
      const { g, rows: r } = gridSection(list, 'grid-watchlist'); main.append(g); rows = r;
    } else if (screen === 'search') rows = await renderSearch();
    else if (screen === 'settings') rows = renderSettings();
    else if (screen === 'details' && detailsKey) ({ rows, initial } = renderDetails(byKey.get(detailsKey)!, progress, wl.some(w => w.workKey === detailsKey)));
    if (seq !== renderSeq) return;
    const start = graph(screen, rows, initial);
    focus.activate(screen, preferred && document.getElementById(preferred) ? preferred : start);
  }

  function renderDetails(e: CatalogEntry, progress: Awaited<ReturnType<typeof stores.progress.all>>, inList: boolean) {
    const wrap = el('section', 'details'), art = el('div', 'details-art', t().placeholder), body = el('div', 'details-body');
    wrap.append(art, body); main.append(wrap);
    body.append(el('h1', '', e.title));
    const meta = [e.year, ...e.genres, e.rating ? `★ ${e.rating.value.toFixed(1)}` : null].filter(Boolean).join(' · ');
    if (meta) body.append(el('p', 'meta', meta));
    if (e.description) body.append(el('p', 'desc', e.description));
    if (e.people.length) body.append(el('p', 'meta', `${t().cast}: ${e.people.slice(0, 20).join(', ')}`));
    const action = primaryAction(e, { locale, progress, episodes: FIXTURE_EPISODES });
    const actions = el('div', 'actions'), row: string[] = [];
    if (action.kind === 'unavailable') { body.append(el('p', 'availability', action.label)); }
    else {
      const p = btn('details-primary', action.label, 'primary');
      p.addEventListener('click', () => { status.textContent = action.kind === 'play' ? t().wouldPlay(action.workKey, action.startMs) : t().handoffNote(action.appName); });
      actions.append(p); row.push(p.id);
    }
    const w = btn('details-watchlist', inList ? t().removeWl : t().addWl);
    w.addEventListener('click', async () => { if (inList) await stores.watchlist.remove(PROFILE, e.workKey); else await stores.watchlist.add(PROFILE, e.workKey, now()); await render('details-watchlist'); });
    actions.append(w); row.push(w.id);
    const sources = sourcesPanel(e, FIXTURE_SOURCES);
    if (sources.length) { const s = btn('details-sources', `${t().sources} (${sources.length})`); s.addEventListener('click', () => openSources(sources)); actions.append(s); row.push(s.id); }
    body.append(actions);
    const rows = [row];
    if (e.kind === 'series') {
      const eps = FIXTURE_EPISODES.filter(x => x.seriesKey === e.workKey);
      const list = el('div', 'episodes'); body.append(el('h2', '', t().episodes), list);
      eps.forEach((x, i) => { const b = btn(`ep-${i}`, `S${x.season} E${x.number}`, 'chip'); b.addEventListener('click', () => { status.textContent = t().wouldPlay(x.workKey, 0); }); list.append(b); (rows[1 + Math.floor(i / 8)] ??= []).push(b.id); });
    }
    return { rows, initial: row[0] ?? null };
  }

  function openSources(rows: ReturnType<typeof sourcesPanel>) {
    const panel = el('section', 'sources'); panel.id = 'sources-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true');
    panel.append(el('h2', '', t().sources));
    const ids = rows.map((r, i) => { const b = btn(`source-${i}`, [r.label, r.quality, r.lane === 'user' ? 'user' : 'LORI', r.note].filter(Boolean).join(' · ')); b.addEventListener('click', () => { status.textContent = `Preview: source ${r.id} selected.`; closeSources(); }); panel.append(b); return b.id; });
    const c = btn('sources-close', t().close); c.addEventListener('click', closeSources); panel.append(c); ids.push(c.id);
    frame.append(panel); main.inert = true; side.inert = true; sourcesOpen = true;
    focus.register({ id: 'sources', initial: ids[0]!, fallback: c.id, scrollers, nodes: ids.map((id, i) => ({ id, region: 'dialog', element: () => document.getElementById(id),
      neighbors: { ...(i ? { up: ids[i - 1]! } : {}), ...(ids[i + 1] ? { down: ids[i + 1]! } : {}) } })) });
    focus.push('sources');
  }
  function closeSources() { if (!sourcesOpen) return false; document.getElementById('sources-panel')?.remove(); main.inert = false; side.inert = false; sourcesOpen = false; focus.pop(); return true; }

  async function renderSearch(): Promise<string[][]> {
    main.append(el('h1', '', t().search));
    const input = el('input', 'search-input'); input.id = 'search-input'; input.type = 'search'; input.value = query; input.setAttribute('aria-label', t().search); input.autocomplete = 'off';
    input.addEventListener('input', () => { query = input.value; void render('search-input'); });
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.keyCode === 65376) { void recent.add(PROFILE, query); } });
    main.append(input);
    const rows: string[][] = [['search-input']];
    if (!query.trim()) {
      const list = await recent.list(PROFILE);
      if (list.length) {
        main.append(el('h2', '', t().recent)); const r = el('div', 'chips'); main.append(r); const ids: string[] = [];
        list.forEach((q, i) => { const b = btn(`recent-${i}`, q, 'chip'); b.addEventListener('click', () => { query = q; void render('search-input'); }); r.append(b); ids.push(b.id); });
        const c = btn('recent-clear', t().clearRecent, 'chip'); c.addEventListener('click', async () => { await recent.clear(PROFILE); await render('search-input'); }); r.append(c); ids.push(c.id);
        rows.push(ids);
      }
      return rows;
    }
    const suggestions = index.suggest(query);
    if (suggestions.length) { const r = el('div', 'chips'); main.append(r); const ids = suggestions.map((s, i) => { const b = btn(`suggest-${i}`, s, 'chip'); b.addEventListener('click', () => { query = s; void recent.add(PROFILE, s); void render('search-input'); }); r.append(b); return b.id; }); rows.push(ids); }
    const m = searchModel(index.search(query));
    if (m.empty) {
      main.append(el('p', 'empty', t().noResults)); const r = el('div', 'chips'); main.append(r);
      const c = btn('search-clear', t().clear, 'chip'); c.addEventListener('click', () => { query = ''; void render('search-input'); });
      const e = btn('search-edit', t().edit, 'chip'); e.addEventListener('click', () => focus.focus('search-input'));
      r.append(c, e); rows.push([c.id, e.id]);
    }
    for (const g of m.groups) { const { s, ids } = railSection(t()[g.id], g.cards, `result-${g.id}`); main.append(s); rows.push(ids); }
    if (m.people.length) { main.append(el('h2', '', t().people)); const r = el('div', 'chips'); main.append(r); rows.push(m.people.map((p, i) => { const b = btn(`person-${i}`, `${p.name} (${p.count})`, 'chip'); b.addEventListener('click', () => { query = p.name; void render('search-input'); }); r.append(b); return b.id; })); }
    return rows;
  }

  function renderSettings(): string[][] {
    main.append(el('h1', '', t().settings));
    const lang = btn('set-language', `${t().language}: ${locale === 'en' ? 'English' : 'Shqip'}`);
    lang.addEventListener('click', () => { locale = locale === 'en' ? 'sq' : 'en'; void render('set-language'); });
    const auto = btn('set-autoplay', `${t().autoplay}: ${autoplay ? t().on : t().off}`);
    auto.setAttribute('aria-pressed', String(autoplay));
    auto.addEventListener('click', () => { autoplay = !autoplay; void render('set-autoplay'); });
    const list = el('div', 'settings'); list.append(lang, auto); main.append(list);
    return [[lang.id], [auto.id]];
  }

  async function go(next: Screen, key: WorkKey | null = null) {
    if (sourcesOpen) closeSources();
    status.textContent = '';
    if (next === 'details') { nav.push({ screen: 'details', focus: null, state: { workKey: key } }, { screen, focus: focus.capture(), state: { workKey: detailsKey } }); detailsKey = key; }
    else nav.replace({ screen: next, focus: null, state: {} });
    screen = next; await render();
  }

  async function back(entry: NavigationEntry) {
    const prevScreen = screen, prevKey = detailsKey, origin = entry.focus?.node ?? null;
    screen = entry.screen as Screen; detailsKey = (entry.state.workKey as WorkKey | null) ?? null;
    let preferred = origin;
    if (prevScreen === 'details' && screen === 'watchlist' && prevKey && origin && !(await stores.watchlist.has(PROFILE, prevKey))) {
      // AC-WL-2: the removed card's old neighbours, re-indexed into the shortened grid.
      const left = (await stores.watchlist.all(PROFILE)).length, old = Array.from({ length: left + 1 }, (_, j) => `grid-watchlist-${j}`);
      const survivor = nearestSurvivor(old, origin), at = old.indexOf(origin), si = survivor ? old.indexOf(survivor) : -1;
      preferred = si < 0 ? 'nav-watchlist' : `grid-watchlist-${si > at ? si - 1 : si}`;
    }
    await render(preferred);
    if (entry.focus && preferred === origin) { const top = entry.focus.scroll.main?.top; if (typeof top === 'number') main.scrollTop = top; }
  }

  function dispatch(action: RemoteAction, ev: KeyInput): boolean {
    const target = (ev.target instanceof HTMLElement ? ev.target : document.activeElement) as HTMLElement | null;
    if (target?.id) focus.sync(target.id);
    const typing = target?.matches('input') ?? false;
    if (action === 'back') {
      if (typing && ev.key === 'Backspace') return false;
      const result = nav.back({ dismissModal: closeSources, dismissMenu: () => false, restore: e => { void back(e); }, requestExit: () => { if (screen !== 'home') void go('home'); else status.textContent = 'Preview: Exit would ask for confirmation here.'; } }, performance.now());
      void result;
      return true;
    }
    if (typing && action !== 'down' && action !== 'up') return false;
    if (action === 'ok') { if (target?.matches('button')) { target.click(); return true; } return false; }
    if (action === 'up' || action === 'down' || action === 'left' || action === 'right') { focus.move(action); return true; }
    return false;
  }
  frame.addEventListener('focusin', ev => { if (ev.target instanceof HTMLElement && ev.target.id) focus.sync(ev.target.id); });
  const dispose = installRemoteInput(frame, dispatch);
  const ready = render();
  return { ready, dispose: () => { dispose(); focus.clear(); frame.remove(); }, state: () => ({ screen, detailsKey, locale, autoplay, focused: focus.activeNode }) };
}
