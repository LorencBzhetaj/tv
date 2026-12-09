// Dev network profile: one approved origin list renders the CSP, <access>, privileges and in-app gate list.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseNetProfile, devNetworkConfig, checkOrigin, accessXml } from '../scripts/net-profile.mjs';
import { DEV_CSP, DEV_PRIVILEGES } from '../scripts/build-dev-stage.mjs';

const base = { csp: DEV_CSP, privileges: DEV_PRIVILEGES };
const profile = origins => ({ version: 1, decision: 'test decision', origins });

test('no profile keeps the offline Dev policy exactly', () => {
  const n = devNetworkConfig(null, base);
  assert.equal(n.csp, DEV_CSP); assert.deepEqual(n.privileges, DEV_PRIVILEGES);
  assert.deepEqual(n.access, []); assert.deepEqual(n.mediaOrigins, []); assert.equal(n.networked, false);
  assert.match(n.csp, /connect-src 'none'/);
});

test('a profile lists exactly its origins in CSP, <access>, privileges and the gate', () => {
  const p = parseNetProfile(profile([
    { origin: 'https://media.example-cdn.org', uses: ['media'], note: 'films' },
    { origin: 'https://art.example-cdn.org', uses: ['img'], note: 'posters' },
  ]));
  const n = devNetworkConfig(p, base);
  assert.match(n.csp, /connect-src 'self' https:\/\/media\.example-cdn\.org;/);
  assert.match(n.csp, /media-src 'self' https:\/\/media\.example-cdn\.org;/);
  assert.match(n.csp, /img-src 'self' https:\/\/art\.example-cdn\.org;/);
  assert.match(n.csp, /default-src 'none'/); assert.match(n.csp, /script-src 'self';/);
  assert.doesNotMatch(n.csp, /connect-src[^;]*art\./);
  assert.deepEqual(n.privileges, [...DEV_PRIVILEGES, 'http://tizen.org/privilege/internet']);
  assert.deepEqual(n.access, ['https://art.example-cdn.org', 'https://media.example-cdn.org']);
  assert.deepEqual(n.mediaOrigins, ['https://media.example-cdn.org']);
  assert.equal(accessXml(n.access).match(/subdomains="false"/g).length, 2);
});

test('only bare public https origins are accepted', () => {
  for (const bad of ['http://media.example-cdn.org', 'https://*.archive.org', 'https://archive.org/', 'https://archive.org/details',
    'https://u:p@archive.org', 'https://192.168.0.4', 'https://[::1]', 'https://localhost', 'https://nas.local', 'https://tv', 'https://x.invalid', '', 'archive.org'])
    assert.throws(() => checkOrigin(bad), /Network profile/, bad);
  assert.equal(checkOrigin('https://archive.org'), 'https://archive.org');
  assert.equal(checkOrigin('https://cdn.example-cdn.org:8443'), 'https://cdn.example-cdn.org:8443');
});

test('malformed profiles are refused', () => {
  const ok = { origin: 'https://archive.org', uses: ['media'], note: 'n' };
  for (const bad of [null, { ...profile([ok]), version: 2 }, { ...profile([ok]), decision: '' }, profile([]),
    profile([ok, ok]), profile([{ ...ok, uses: ['connect'] }]), profile([{ ...ok, uses: [] }]), profile([{ ...ok, note: ' ' }]),
    profile(Array.from({ length: 33 }, (_, i) => ({ ...ok, origin: `https://h${i}.example-cdn.org` })))])
    assert.throws(() => parseNetProfile(bad), /Network profile|Cannot/);
});

test('the package 2 example is a valid profile and is marked as a proposal', () => {
  const text = fs.readFileSync(new URL('../net-profiles/package2-proposal.example.json', import.meta.url), 'utf8');
  const p = parseNetProfile(text);
  assert.match(p.decision, /NOT APPROVED/);
  const n = devNetworkConfig(p, base);
  assert.equal(n.mediaOrigins.length, 4);
  assert.doesNotMatch(n.csp, /\*/);
});
