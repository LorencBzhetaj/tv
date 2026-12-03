// Apps view shared by LORI TV Dev (Apps screen) and the standalone LORI Home package (E6).
// OK launches; edit mode changes only LORI's own layout (favourite, order, hide, undo, reset).
import type { AppsService } from './apps-service';
import { format, translate, type Locale, type MessageKey } from '../locales';

export interface AppsViewState { editing: boolean; showHidden: boolean; developer: boolean; selected: string | null; onDeveloper?: (on: boolean) => void }
export interface AppsViewHost { container: HTMLElement; locale(): Locale; status(text: string): void; rerender(preferred: string | null): Promise<void>; isCurrent(): boolean }
export const newAppsViewState = (): AppsViewState => ({ editing: false, showHidden: false, developer: false, selected: null });
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const btn = (id: string, text: string, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.id = id; return b; };

export async function renderAppsView(a: AppsService, h: AppsViewHost, st: AppsViewState): Promise<string[][]> {
const t = (key: MessageKey) => translate(h.locale(), key);
  const r = await a.listing(st.showHidden, st.developer); if (!h.isCurrent()) return [];
  h.container.append(el('p', 'muted', t('appsNote')));
  const bar = el('div', 'apps-bar'), rows: string[][] = [];
  const tool = (id: string, key: MessageKey, run: () => Promise<void>) => { const b = btn(id, t(key), 'chip'); b.addEventListener('click', () => { void run(); }); bar.append(b); return id; };
  rows.push([
    tool('apps-edit', st.editing ? 'appsDone' : 'appsEdit', async () => { st.editing = !st.editing; st.selected = null; await h.rerender('apps-edit'); }),
    tool('apps-show-hidden', st.showHidden ? 'appsHideHidden' : 'appsShowHidden', async () => { st.showHidden = !st.showHidden; await h.rerender('apps-show-hidden'); }),
    ...(st.editing ? [
      tool('apps-undo', 'appsUndo', async () => { h.status(t((await a.undo()) ? 'appsUndone' : 'appsNothingToUndo')); await h.rerender('apps-undo'); }),
      tool('apps-developer', st.developer ? 'appsDeveloperOff' : 'appsDeveloperOn', async () => { st.developer = !st.developer; st.onDeveloper?.(st.developer); await h.rerender('apps-developer'); }),
      tool('apps-reset', 'appsReset', async () => { await a.reset(); h.status(t('appsResetDone')); await h.rerender('apps-reset'); }),
    ] : []),
  ]);
  h.container.append(bar);
  if (!r.ok) { h.container.append(el('p', 'empty', t('appsUnknown'))); return rows; }
  if (!r.apps.length) h.container.append(el('p', 'empty', t('appsNone')));
  const chosen = st.editing && st.selected ? r.apps.find(x => x.id === st.selected) ?? null : null;
  if (chosen) {
    const acts = el('div', 'apps-bar'), ids: string[] = [], tileOf = () => `app-${r.apps.findIndex(x => x.id === chosen.id)}`;
    const act = (id: string, key: MessageKey, run: () => Promise<unknown>, focusAfter: () => string) => { const b = btn(id, t(key), 'chip'); b.addEventListener('click', async () => { await run(); await h.rerender(focusAfter()); }); acts.append(b); ids.push(id); };
    acts.append(el('span', 'muted', format(h.locale(), 'appsSelect', chosen.name)));
    act('app-fav', chosen.favorite ? 'appsUnfavorite' : 'appsFavorite', () => a.toggleFavorite(chosen.id), () => 'app-fav');
    act('app-earlier', 'appsEarlier', () => a.move(chosen.id, -1), () => 'app-earlier');
    act('app-later', 'appsLater', () => a.move(chosen.id, 1), () => 'app-later');
    act('app-hide', chosen.hidden ? 'appsUnhide' : 'appsHide', async () => { await a.toggleHidden(chosen.id); if (!st.showHidden && !chosen.hidden) st.selected = null; }, () => (st.selected ? 'app-hide' : tileOf()));
    h.container.append(acts); rows.push(ids);
  }
  const g = el('div', 'grid apps-grid');
  r.apps.forEach((x, i) => {
    const id = `app-${i}`, b = btn(id, '', `app-tile${x.favorite ? ' favorite' : ''}${x.hidden ? ' hidden-app' : ''}${x.id === st.selected ? ' selected' : ''}`);
    b.append(el('span', 'app-initial', (x.name.trim()[0] ?? '?').toUpperCase()), el('span', 'app-name', x.name));
    if (x.favorite) b.append(el('span', 'app-badge', '★'));
    if (x.hidden) b.append(el('span', 'app-badge muted', t('appsHiddenTag')));
    b.addEventListener('click', async () => {
      if (st.editing) { st.selected = x.id; await h.rerender('app-fav'); return; }
      const res = await a.launch(x.id);
      if (!res.ok) { h.status(res.reason === 'NOT_INSTALLED' ? t('appsGone') : format(h.locale(), 'appsOpenFailed', x.name)); if (res.reason === 'NOT_INSTALLED') { a.refresh(); await h.rerender(null); } }
    });
    g.append(b); (rows[rows.length - (i % 6 === 0 ? 0 : 1)] ??= []).push(id);
  });
  h.container.append(g);
  return rows;
}
