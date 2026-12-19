// B5: the focus graph of a large screen. Looking up a node must not grow with the screen, and a screen may add rows
// while the focus moves (rows are built one step ahead).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
class El { constructor(id) { this.id = id; } get isConnected() { return true; } getClientRects() { return [{}]; } closest() { return null; } matches() { return false; } getAttribute() { return null; } focus() { globalThis.document.activeElement = this; } scrollIntoView() {} }
globalThis.HTMLElement ??= El; globalThis.document ??= { activeElement: null };
const { FocusManager } = await loadTs('src/focus/focus-manager.ts');
test('a move evaluates the edge first, so a row registered during the move is reachable at once', () => {
  const f = new FocusManager(), els = new Map(), el = id => els.get(id) ?? els.set(id, new El(id)).get(id);
  let rows = 2;
  const reg = () => f.register({ id: 's', initial: 'r0', fallback: 'r0', scrollers: () => [], nodes: Array.from({ length: rows }, (_, i) => ({ id: `r${i}`, scope: 's', element: () => el(`r${i}`),
    neighbors: { up: i ? `r${i - 1}` : undefined, down: i < rows - 1 ? `r${i + 1}` : () => { if (rows < 50) { rows++; reg(); } return rows > i + 1 ? `r${i + 1}` : `r${i}`; } } })) });
  reg(); f.activate('s', 'r0');
  for (let i = 1; i < 50; i++) { f.move('down'); assert.equal(document.activeElement.id, `r${i}`); }
  f.move('up'); assert.equal(document.activeElement.id, 'r48');
});
