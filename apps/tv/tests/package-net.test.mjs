// Networked Dev packaging (package 2): the WGT config must equal one owner-approved profile exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { networkProblems, packageableProfile, contentProblems } from '../scripts/package-dev.mjs';
import { DEV_CSP, DEV_PRIVILEGES } from '../scripts/build-dev-stage.mjs';
import { devNetworkConfig, accessXml } from '../scripts/net-profile.mjs';
const read = f => fs.readFile(new URL(`../net-profiles/${f}`, import.meta.url), 'utf8');
const profile = packageableProfile(await read('package2.json'));
const xml = p => { const n = devNetworkConfig(p, { csp: DEV_CSP, privileges: DEV_PRIVILEGES }); return `<widget>${accessXml(n.access)}${n.privileges.map(x => `<tizen:privilege name="${x}"/>`).join('')}<tizen:content-security-policy>${n.csp}</tizen:content-security-policy></widget>`; };

test('a proposal without an owner approval cannot be packaged', async () => {
  const text = await read('package2-proposal.example.json');
  assert.throws(() => packageableProfile(text), /owner approval/);
});
test('config must match: the exact profile passes, every deviation fails', () => {
  assert.deepEqual(networkProblems(xml(profile), profile), []);
  assert.deepEqual(networkProblems(xml(null), null), []);
  assert.ok(networkProblems(xml(profile), null).includes('network opened'), 'networked config is refused as offline');
  assert.ok(networkProblems(xml(null), profile).length, 'offline config is refused as networked');
  const good = xml(profile);
  for (const bad of [good.replace('<widget>', '<widget><access origin="https://archive.org" subdomains="false"/>'), good.replace('subdomains="false"', 'subdomains="true"'),
    good.replace('https://images-assets.nasa.gov', 'https://images-assets.nasa.gov https:').replace(/(connect-src[^;]*)/, '$1 https:'), good.replace('<tizen:content', '<tizen:privilege name="http://tizen.org/privilege/filesystem.write"/><tizen:content')])
    assert.ok(bad !== good && networkProblems(bad, profile).length, bad.slice(0, 80));
});
test('networked content check lifts only fetch(', () => {
  const e = t => [{ name: 'app.js', text: t }];
  assert.deepEqual(contentProblems(e('fetch(u)'), true), []);
  assert.equal(contentProblems(e('fetch(u)')).length, 1);
  for (const t of ['new WebSocket', 'XMLHttpRequest', 'Bearer ', '192.168.', 'sendBeacon']) assert.equal(contentProblems(e(t), true).length, 1, t);
});
