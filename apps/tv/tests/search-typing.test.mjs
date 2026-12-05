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

// LORI on-screen keyboard (physical finding 2026-12-05: the Samsung IME dismissal flashes black because the
// window resizes 568 -> 1080 px). The field stays mounted, read-only (no IME), and keys edit it through the
// same debounce; Done goes to the results without any layout change.
test('LORI keyboard: Search opens on the keyboard; the read-only field is edited in place; Done focuses the results', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-header-search').fire('click'); await settle();
  const input = app.get('search-input');
  assert.equal(input.readOnly, true, 'read-only: focusing it can never open the Samsung IME');
  assert.equal(app.document.activeElement?.id, 'osk-1-0', 'focus starts on the keyboard, not the field');
  const key = ch => app.get('search-osk').querySelectorAll('button').find(b => b.textContent === ch);
  for (const ch of ['l', 'o', 'r', 'i']) { key(ch).click(); await settle(3); }
  assert.equal(input.value, 'lori'); assert.equal(app.get('search-input'), input, 'same field');
  key('ë').click(); assert.equal(input.value, 'lorië', 'Albanian letters');
  app.get('osk-4-1').click(); assert.equal(input.value, 'lori', 'Delete');
  await wait(250); await settle();
  assert.ok(titles(app).some(t => /LORI/i.test(t)), titles(app).join('|'));
  const results = app.get('search-results');
  app.get('osk-4-3').click(); await settle();
  assert.match(app.document.activeElement?.id ?? '', /^(result-|suggest-)/, `Done focused the results: ${app.document.activeElement?.id}`);
  assert.equal(app.get('search-results'), results, 'results not rebuilt by Done');
  assert.equal(app.get('search-input'), input);
  // Two columns: Right from the end of a key row enters the results; Left returns to the keyboard.
  app.get('osk-1-9').focus(); app.get('osk-1-9').fire('keydown', { key: 'ArrowRight' }); await settle();
  assert.match(app.document.activeElement?.id ?? '', /^(result-|suggest-)/, `Right enters results: ${app.document.activeElement?.id}`);
  app.document.activeElement.fire('keydown', { key: 'ArrowLeft' }); await settle();
  assert.match(app.document.activeElement?.id ?? '', /^osk-/);
  // Back from a result returns to the last key used with the query kept; the next Back leaves Search.
  app.get('osk-1-9').focus(); app.get('osk-1-9').fire('keydown', { key: 'ArrowRight' }); await settle();
  app.document.activeElement.fire('keydown', { key: 'Escape' }); app.tick(1000); await settle();
  assert.equal(app.document.activeElement?.id, 'osk-1-9', 'Back from results returns to the keyboard');
  assert.equal(app.get('search-input').value, 'lori', 'query preserved');
  app.get('osk-4-2').click(); assert.equal(input.value, '', 'Clear');
  // Phone input (LORI Remote) sets the value programmatically: works on the read-only field.
  input.value = 'track'; input.fire('input'); await wait(250); await settle();
  assert.ok(titles(app).some(t => /Track/i.test(t)), titles(app).join('|'));
});

test('LORI keyboard: the Samsung keyboard stays available and the LORI keyboard can be restored', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-header-search').fire('click'); await settle();
  app.get('osk-4-4').click(); await settle();
  const input = app.get('search-input');
  assert.equal(input.readOnly, false, 'native mode: the field takes the Samsung IME');
  assert.equal(app.document.activeElement, input);
  assert.equal(app.get('search-osk'), null);
  app.get('search-lori-keyboard').click(); await settle();
  assert.equal(app.get('search-input').readOnly, true);
  assert.equal(app.document.activeElement?.id, 'osk-1-0');
});

test('programme search: "On TV" lists matching guide programmes (airing first) without moving focus', async () => {
  const { app, input } = await openSearch();
  type(input, 'tone'); await wait(250); await settle();
  const chips = (app.get('search-results')?.querySelectorAll('button') ?? []).filter(b => /^ontv-/.test(b.id)).map(b => b.textContent);
  assert.ok(chips.length >= 1, 'programme hits shown');
  assert.ok(chips.every(c => /tone/i.test(c) && c.split(' · ').length === 3), chips.join('|'));
  assert.equal(app.document.activeElement, input, 'focus stays in the field');
});
