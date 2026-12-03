// M6 official-app handoff: tizen.application adapter (guarded) and the handoff service outcomes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const h = await loadTs('src/home/handoff.ts');
const offer = (appId = 'Ahx1yV6i2O.Example') => ({ workKey: 'tmdb:movie:1', appName: 'Example', appId, url: null, offerType: 'subscription', sourceRef: 'ref' });

function scope({ apps = [{ id: 'Ahx1yV6i2O.Example', name: 'Example' }], launchOk = true, controlOk = true, denied = false } = {}) {
  const calls = [];
  class ApplicationControl { constructor(operation, uri) { this.operation = operation; this.uri = uri; } }
  const application = {
    getAppsInfo(ok, fail) { if (denied) throw Object.assign(new Error('SecurityError'), { name: 'SecurityError' }); ok(apps); },
    launch(id, ok, fail) { calls.push(['launch', id]); if (denied) throw new Error('SecurityError'); (launchOk ? ok : fail)(); },
    launchAppControl(c, id, ok, fail) { calls.push(['appControl', id, c.operation]); (controlOk ? ok : fail)(); },
  };
  return { scope: { tizen: { application, ApplicationControl } }, calls };
}

test('handoff: launches an installed official app; falls back to the default appControl', async () => {
  const a = scope(); const r = await h.createHandoff(h.tizenAppCatalog(a.scope)).open(offer());
  assert.deepEqual(r, { ok: true, via: 'launch' });
  const b = scope({ launchOk: false }); const r2 = await h.createHandoff(h.tizenAppCatalog(b.scope)).open(offer());
  assert.deepEqual(r2, { ok: true, via: 'appControl' });
  assert.deepEqual(b.calls.at(-1), ['appControl', 'Ahx1yV6i2O.Example', 'http://tizen.org/appcontrol/operation/default']);
});

test('handoff: not installed, missing privilege and missing platform give clear reasons, never a throw', async () => {
  assert.equal((await h.createHandoff(h.tizenAppCatalog(scope({ apps: [{ id: 'Other.App', name: 'Other' }] }).scope)).open(offer())).reason, 'NOT_INSTALLED');
  const denied = scope({ denied: true });
  assert.equal((await h.createHandoff(h.tizenAppCatalog(denied.scope)).open(offer())).reason, 'APPS_UNKNOWN', 'no application.info privilege: cannot verify');
  assert.equal(denied.calls.length, 0, 'nothing launched when the app list is unknown');
  assert.equal(h.tizenAppCatalog({}), null);
  assert.equal((await h.createHandoff(null).open(offer())).reason, 'NO_PLATFORM');
  assert.equal((await h.createHandoff(h.tizenAppCatalog(scope().scope)).open(offer(null))).reason, 'NO_APP_ID');
  assert.equal((await h.createHandoff(h.tizenAppCatalog(scope({ launchOk: false, controlOk: false }).scope)).open(offer())).reason, 'NOT_OPENABLE');
});
