// M7 profiles UI: add/switch/remove, per-profile isolation, kids fail-closed, honest missing-PIN notice.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

test('profiles: add a kids profile, switch to it (fails closed: no titles, no live), switch back, remove', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  assert.equal(app.get('frame-header-profiles').disabled, false);
  app.get('frame-header-profiles').fire('click'); await settle();
  const all = n => [n.textContent, ...n.children.map(all)].join(' ');
  assert.match(all(app.get('frame-screen')), /Parental PIN is not set up yet/);
  app.get('profile-name').value = 'Ana';
  app.get('profile-kids').fire('click'); await settle();
  assert.equal(app.get('profile-kids').getAttribute('aria-pressed'), 'true');
  app.get('profile-add').fire('click'); await settle();
  assert.equal(app.get('frame-status').textContent, 'Profile Ana added.');
  app.get('profile-1').fire('click'); await settle();
  assert.equal(app.get('frame-status').textContent, 'Now watching as Ana.');
  assert.match(all(app.get('frame-screen')), /Kids profile: Ana/);
  assert.equal(app.document.getElementById('rail-movies-0'), null, 'uncertified titles are hidden for kids');
  app.get('frame-nav-live').fire('click'); await settle();
  assert.match(all(app.get('frame-screen')), /not available in kids profiles/);
  app.get('frame-header-profiles').fire('click'); await settle();
  app.get('profile-0').fire('click'); await settle();
  assert.ok(app.document.getElementById('rail-movies-0'), 'adult profile sees the catalog again');
  app.get('frame-header-profiles').fire('click'); await settle();
  app.get('profile-remove-0').fire('click'); await settle();
  assert.equal(app.get('profile-remove-0').textContent, 'Press again to remove');
  app.get('profile-remove-0').fire('click'); await settle();
  assert.equal(app.get('frame-status').textContent, 'Profile removed.');
  assert.equal(app.document.getElementById('profile-1'), null);
});

test('profiles: production identity keeps Profiles disabled', async () => {
  const app = await boot(); await settle();
  assert.equal(app.get('frame-header-profiles').disabled, true);
  assert.equal(app.get('frame-nav-profiles').disabled, true);
});
