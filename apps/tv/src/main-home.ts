// LORI Home — standalone launcher package (E6, LORI_HOME_AND_DEBLOAT_SPEC §3.3; separate identity
// approved 2026-12-04). Reuses the Apps view, apps service, launcher contracts, focus manager, remote
// input, locales and the v3.5 boot.css design. Privileges: application.info, application.launch,
// tv.inputdevice only; no network. It never changes TV settings or other apps, and Samsung Home stays
// intact (LORI Home is opened like any app; it does not replace the system launcher).
import { FocusManager, type FocusNode } from './focus/focus-manager';
import { installRemoteInput } from './input/remote-input';
import { tizenAppCatalog } from './home/handoff';
import { createAppsService } from './home/apps-service';
import { renderAppsView, newAppsViewState } from './home/apps-view';
import { launchApp } from './home/launcher';
import { IndexedDbStore, MemoryStore, type KeyValueStore } from './storage/kv';
import { translate, type Locale, type MessageKey } from './locales';

export const HOME_ID = 'LoriHm0001.LORIHome';
/** LORI TV identities in preference order: production, then the development identity. */
export const LORI_TV_IDS = ['O12p0Tvvrb.LORITVProduction', 'LoriDv0001.LORITVDev'] as const;

async function openStore(): Promise<KeyValueStore> {
  if (!window.indexedDB) return new MemoryStore();
  try {
    const idb = new IndexedDbStore(window.indexedDB);
    const ok = await Promise.race([(async () => { await idb.put('probe', 1); return (await idb.get('probe')) === 1; })().catch(() => false), new Promise<boolean>(r => setTimeout(() => r(false), 1500))]);
    if (ok) return idb;
  } catch { /* session-only layout */ }
  return new MemoryStore();
}

async function start(): Promise<void> {
  const host = document.getElementById('app'), bootStatus = document.getElementById('boot-status');
  if (!host || !bootStatus) throw new Error('Required boot elements are missing.');
  let locale: Locale = 'en';
  try { if (window.localStorage.getItem('lori-home-locale') === 'sq') locale = 'sq'; } catch { /* default English */ }
  const t = (k: MessageKey) => translate(locale, k);
  const kv = await openStore();
  const port = tizenAppCatalog(window as never);
  const apps = port ? createAppsService({ port, kv, selfId: HOME_ID, profileId: () => 'home' }) : null;
  const state = newAppsViewState(), focus = new FocusManager(12);
  try { state.developer = window.localStorage.getItem('lori-home-developer') === '1'; } catch { /* default off */ }
  state.onDeveloper = on => { try { window.localStorage.setItem('lori-home-developer', on ? '1' : '0'); } catch { /* session only */ } };
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  const shell = el('div', 'frame home-shell'), header = el('header', 'header home-header'), main = el('main', 'main home-main');
  const title = el('h1', 'home-title'), clock = el('span', 'home-clock'), status = el('p', 'status muted');
  status.id = 'home-status'; status.setAttribute('role', 'status');
  const lang = el('button', 'quiet'); lang.type = 'button'; lang.id = 'home-language';
  header.append(title, clock, lang); shell.append(header, main, status); host.append(shell);
  const tick = () => { const d = new Date(); clock.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  // The clock refreshes through window.setInterval; hosts without it (the test DOM) show a static time.
  tick(); (window as { setInterval?: (f: () => void, ms: number) => unknown }).setInterval?.(tick, 30000);
  let seq = 0;

  async function render(preferred: string | null = null): Promise<void> {
    const mine = ++seq;
    title.textContent = t('homeTitle'); lang.textContent = locale === 'en' ? t('albanian') : t('english'); document.documentElement.lang = locale;
    for (const c of [...main.children]) c.remove();
    const lori = el('button', 'app-tile home-lori'); lori.type = 'button'; lori.id = 'home-lori';
    lori.append(el('span', 'app-initial', 'L'), el('span', 'app-name', t('homeOpenLori')));
    lori.addEventListener('click', async () => {
      if (!port) { status.textContent = t('appsUnknown'); return; }
      const installed = await port.list().catch(() => []);
      const id = LORI_TV_IDS.find(x => installed.some(a => a.id === x));
      const r = id ? await launchApp(port, installed, { appId: id, appControl: null }) : null;
      if (!r?.ok) status.textContent = t('homeLoriMissing');
    });
    const top = el('section', 'home-featured'); top.append(lori); main.append(top);
    const rows: string[][] = [['home-lori']];
    if (apps) rows.push(...await renderAppsView(apps, { container: main, locale: () => locale, status: s => { status.textContent = s; }, rerender: p => render(p), isCurrent: () => mine === seq }, state));
    else main.append(el('p', 'empty', t('appsUnknown')));
    if (mine !== seq) return;
    const cell = (r: number, c: number) => { const row = rows[r]; return row ? row[Math.min(c, row.length - 1)] : undefined; };
    const nodes: FocusNode[] = [{ id: 'home-language', region: 'header', element: () => lang, neighbors: { down: 'home-lori' } }];
    rows.forEach((row, r) => row.forEach((id, c) => {
      const up = r ? cell(r - 1, c) : 'home-language', down = cell(r + 1, c);
      nodes.push({ id, region: 'content', element: () => document.getElementById(id), neighbors: { ...(c ? { left: row[c - 1]! } : {}), ...(row[c + 1] ? { right: row[c + 1]! } : {}), ...(up ? { up } : {}), ...(down ? { down } : {}) } });
    }));
    const first = rows.flat().find(id => /^app-\d+$/.test(id)) ?? 'home-lori';
    focus.register({ id: 'home', initial: state.selected ? 'app-fav' : first, fallback: 'home-lori', nodes, scrollers: { main: () => main } });
    focus.activate('home', preferred && document.getElementById(preferred) ? preferred : undefined);
  }

  lang.addEventListener('click', () => { locale = locale === 'en' ? 'sq' : 'en'; try { window.localStorage.setItem('lori-home-locale', locale); } catch { /* session only */ } void render('home-language'); });
  shell.addEventListener('focusin', e => { if (e.target instanceof HTMLElement) focus.sync(e.target.id); });
  installRemoteInput(shell, action => {
    const target = document.activeElement;
    if (action === 'up' || action === 'down' || action === 'left' || action === 'right') { focus.move(action); return true; }
    if (action === 'ok') { if (target instanceof HTMLButtonElement) { target.click(); return true; } return false; }
    // Back leaves edit mode; at the top level LORI Home stays open (it is a launcher, not a dialog).
    if (action === 'back') { if (state.editing) { state.editing = false; state.selected = null; void render('apps-edit'); } return true; }
    return false;
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { apps?.refresh(); void render(null); } });
  await render(null);
  bootStatus.dataset.state = 'ready';
}
void start().catch(error => { const s = document.getElementById('boot-status'); if (s) { s.textContent = `LORI Home failed to start: ${String((error as Error)?.message ?? error)}`; s.className = ''; } });
