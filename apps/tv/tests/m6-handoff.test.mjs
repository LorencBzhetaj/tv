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

test('handoff refuses ambiguous and partial names and rechecks installation at selection',async()=>{
  const apps=[{id:'A.Netflix',name:'Netflix'},{id:'B.Netflix',name:'Netflix'}];
  const {scope:host,calls}=scope({apps});
  const handoff=h.createHandoff(h.tizenAppCatalog(host));
  assert.equal((await handoff.openByName('Netflix')).ok,false);
  apps.pop();
  apps[0].name='Netflix unofficial';
  assert.equal((await handoff.openByName('Netflix')).ok,false);
  assert.deepEqual(calls,[]);
  apps[0].name='Netflix';
  assert.equal((await handoff.openByName('Netflix')).ok,true);
  apps.length=0;
  assert.equal((await handoff.openByName('Netflix')).ok,false);
  handoff.refresh();
  assert.equal(calls.length,1);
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

test('where to watch: provider name → installed app by folded name; never guessed ids', async () => {
  const apps = [{ id: 'A.Netflix', name: 'Netflix' }, { id: 'B.Disney', name: 'Disney+' }, { id: 'C.Prime', name: 'Prime Video' }, { id: 'D.Hidden', name: 'Hidden', show: false }];
  assert.equal(h.matchProviderApp('Netflix basic with Ads', apps)?.id, 'A.Netflix');
  assert.equal(h.matchProviderApp('Disney Plus', apps)?.id, 'B.Disney');
  assert.equal(h.matchProviderApp('Amazon Prime Video', apps)?.id, 'C.Prime');
  assert.equal(h.matchProviderApp('Hidden', apps), null, 'hidden system apps are not offered');
  assert.equal(h.matchProviderApp('TV', apps), null, 'too short to match');
  assert.equal(h.matchProviderApp('Mubi', apps), null);
  const a = scope({ apps });
  assert.deepEqual(await h.createHandoff(h.tizenAppCatalog(a.scope)).openByName('Netflix'), { ok: true, via: 'launch' });
  assert.deepEqual(a.calls, [['launch', 'A.Netflix']]);
  assert.equal((await h.createHandoff(h.tizenAppCatalog(scope({ apps }).scope)).openByName('Mubi')).reason, 'NOT_INSTALLED');
  assert.equal((await h.createHandoff(h.tizenAppCatalog(scope({ denied: true }).scope)).openByName('Netflix')).reason, 'APPS_UNKNOWN');
  assert.equal((await h.createHandoff(null).openByName('Netflix')).reason, 'NO_PLATFORM');
});

test('phone mirroring: opens Samsung Screen Mirroring only when installed; LORI captures nothing', async () => {
  const apps = [{ id: h.SCREEN_MIRRORING_APP_ID, name: 'Screen Mirroring' }];
  const a = scope({ apps });
  assert.deepEqual(await h.createHandoff(h.tizenAppCatalog(a.scope)).openMirroring(), { ok: true, via: 'launch' });
  assert.deepEqual(a.calls, [['launch', h.SCREEN_MIRRORING_APP_ID]]);
  assert.equal((await h.createHandoff(h.tizenAppCatalog(scope({ apps: [{ id: 'X.Y', name: 'Other' }] }).scope)).openMirroring()).reason, 'NOT_INSTALLED');
  assert.equal((await h.createHandoff(null).openMirroring()).reason, 'NO_PLATFORM');
});
