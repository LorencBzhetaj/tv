// M8 / S11 review aid: the manifest diff reads both package manifests, and production stays network-locked
// with no privileges until the owner opens the DEC-24 gate (this test fails the day that changes silently).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readManifest, diffManifests } from '../scripts/manifest-diff.mjs';
import { root } from '../scripts/lib.mjs';

test('production manifest: no privileges, no <access>, connect/media none; dev differs only as reviewed', () => {
  const prod = readManifest(fs.readFileSync(path.join(root, 'config.xml'), 'utf8'));
  assert.equal(prod.id, 'O12p0Tvvrb.LORITVProduction');
  assert.deepEqual(prod.privileges, []); assert.deepEqual(prod.access, []);
  assert.equal(prod.csp['connect-src'], "'none'"); assert.equal(prod.csp['media-src'], "'none'");
  const dev = readManifest(`<widget><tizen:application id="LoriDv0001.LORITVDev" required_version="10.0"/><tizen:privilege name="http://tizen.org/privilege/tv.inputdevice"/><access origin="https://media.example" subdomains="false"/><tizen:content-security-policy>default-src 'none'; media-src 'self'; connect-src 'none'</tizen:content-security-policy></widget>`);
  const rows = diffManifests(prod, dev);
  assert.ok(rows.find(r => r.what === 'privilege tv.inputdevice').differs);
  assert.deepEqual(rows.find(r => r.what === 'access https://media.example'), { what: 'access https://media.example', production: '—', dev: 'yes', differs: true });
  assert.equal(rows.find(r => r.what === 'csp connect-src').differs, false);
});
