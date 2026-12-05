// Search typing on Tizen (physical finding 2026-12-05: keyboard blackout and lag per letter). The field
// must stay the same mounted element while typing, keep focus, update only the results area (debounced),
// and never let an older query's results replace a newer one. DOM double; TV check is separate.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const titles = app => (app.get('search-results')?.querySelectorAll('span') ?? []).filter(s => s.className === 'card-title').map(s => s.textContent);

async function openSearch() {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-header-search').fire('click'); await settle();
  const input = app.get('search-input'); input.focus();
  return { app, input };
}
const type = (input, text) => { input.value = text; input.fire('input'); };

test('typing keeps the same field mounted and focused; header, nav and field are never rebuilt', async () => {
  const { app, input } = await openSearch();
  const results = app.get('search-results'), heading = app.document.getElementById('frame-header-search');
  let blurred = 0; input.addEventListener('focusout', () => { blurred++; });
  for (const text of ['l', 'lo', 'lor', 'lori']) { type(input, text); await settle(5); }
  await wait(250); await settle();
  assert.equal(app.get('search-input'), input, 'same input element (IME target never destroyed)');
  assert.equal(app.get('search-results'), results, 'results container reused');
  assert.equal(app.document.getElementById('frame-header-search'), heading);
  assert.equal(app.document.activeElement, input, 'focus stays in the field after every character');
  assert.equal(blurred, 0);
  assert.equal(input.value, 'lori', 'typed text is shown immediately and never reset');
  assert.ok(titles(app).some(t => /LORI/i.test(t)), titles(app).join('|'));
});

test('debounced: rapid typing and deletion render only the final query; older results never overwrite newer', async () => {
  const { app, input } = await openSearch();
  type(input, 'lori track'); type(input, 'lori trac'); type(input, 'lori'); type(input, 'lori test clip');
  await settle(5);
  assert.deepEqual(titles(app), [], 'nothing rendered before the debounce');
  await wait(250); await settle();
  assert.ok(titles(app).includes('LORI Test Clip'), titles(app).join('|'));
  type(input, 'zzzz-nothing'); await wait(250); await settle();
  assert.ok(app.get('search-clear'), 'no-results actions for the newest query');
  assert.deepEqual(titles(app), []);
  type(input, ''); await wait(250); await settle();
  assert.equal(app.get('search-clear'), null, 'cleared query removes stale no-results UI');
  assert.equal(app.document.activeElement, input);
});

test('IME Done runs the pending search first, then Down lands on the newest results; Cancel leaves the field', async () => {
  const { app, input } = await openSearch();
  type(input, 'lori test clip');
  const ev = input.fire('keydown', { keyCode: 65376, key: 'Select' }); await settle();
  assert.equal(ev.prevented, true);
  assert.match(app.document.activeElement?.id ?? '', /^(result-|suggest-)/, `focus went to results: ${app.document.activeElement?.id}`);
  app.get('search-input').focus(); type(app.get('search-input'), 'lori');
  app.get('search-input').fire('keydown', { keyCode: 65385, key: 'Cancel' }); await settle();
  assert.notEqual(app.document.activeElement?.id, 'search-input');
});

test('leaving Search during the debounce does not draw results into another screen', async () => {
  const { app, input } = await openSearch();
  type(input, 'lori');
  app.get('frame-nav-home').fire('click'); await wait(250); await settle();
  assert.equal(app.get('search-results'), null);
  assert.equal(app.get('search-input'), null);
});
