// Signed lineup applied on the TV (roadmap 12b): verify → anti-rollback → join with TV-held streams;
// any failure keeps the current channels; production trust refuses the test signature; the dev app shows
// the applied lineup in Settings → Sources. Host + DOM double.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const L = await loadTs('src/live/lineup.ts');
const { sha256Text } = await loadTs('src/util/sha256.ts');
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const hash = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const text = fs.readFileSync(new URL('../publisher/lineups/dev-lineup.json', import.meta.url), 'utf8');
const publish = (seq, t = text) => Object.fromEntries(L.buildLineupPublication(t, { sequence: seq, generatedAt: '2026-12-05T00:00:00Z', sha256: hash, sign: p => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + hash(p) }) }));
const dev = { allowTestSignature: true, anchors: new Map(), sha256: sha256Text };
const current = [{ id: 'old', name: 'Old', url: 'media/a.mp4', group: null, tvgId: null }];
const held = new Map([['lori-test-1', 'media/a.mp4'], ['lori-test-2', 'media/b.mp4'], ['lori-test-blocked', 'https://unapproved.invalid/live.m3u8']]);
const stream = c => (c.sourceId === 'synthetic' ? held.get(c.id) ?? null : null);
const apply = (files, o = {}) => L.applyLineup(files, o.trust ?? dev, { nowMs: Date.parse('2026-12-05T12:00:00Z'), lastSequence: o.last ?? null, current, stream: o.stream ?? stream });

test('the dev lineup is metadata only and verifies, joins in number order with the category name, and returns its sequence', async () => {
  assert.doesNotMatch(text, /https?:\/\//, 'no URL in the lineup');
  const r = await apply(publish(3));
  assert.equal(r.status, 'applied'); assert.equal(r.sequence, 3); assert.equal(r.scheme, 'test-only');
  assert.deepEqual(r.channels.map(c => [c.id, c.url, c.group, c.tvgId]), [
    ['lori-test-1', 'media/a.mp4', 'LORI test channels (lineup)', 'test1.lori'],
    ['lori-test-2', 'media/b.mp4', 'LORI test channels (lineup)', 'test2.lori'],
    ['lori-test-blocked', 'https://unapproved.invalid/live.m3u8', 'LORI test channels (lineup)', 'test3.lori']]);
});

test('any failure keeps the current channels: none, rollback, tampered file, production trust, nothing joined', async () => {
  assert.equal((await apply(null)).status, 'none');
  const rb = await apply(publish(2), { last: 3 });
  assert.equal(rb.status, 'rejected:ROLLBACK'); assert.equal(rb.channels, current); assert.equal(rb.sequence, 3, 'the known sequence is kept');
  const files = publish(4); files['live-lineup.json'] = files['live-lineup.json'].replace('LORI Test 1', 'LORI Evil 1');
  assert.match((await apply(files)).status, /^rejected:DIGEST_MISMATCH/);
  const prod = await apply(publish(4), { trust: { ...dev, allowTestSignature: false } });
  assert.equal(prod.status, 'rejected:TEST_SIGNATURE_REJECTED', 'a test key is never a production anchor'); assert.equal(prod.channels, current);
  const none = await apply(publish(4), { stream: () => null });
  assert.equal(none.status, 'empty'); assert.equal(none.channels, current);
  assert.equal((await apply(publish(3), { last: 3 })).status, 'applied', 'the same sequence is accepted again');
});

test('dev app: the bundled signed lineup is applied and shown in Settings → Sources', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-nav-settings').fire('click'); await settle();
  app.get('settings-sources').fire('click'); await settle();
  const row = app.get('source-lineup');
  assert.ok(row, 'lineup row present');
  assert.equal(row.textContent, 'Channel lineup · signed version 1, 3 channels · test signature (development build only)');
  app.get('frame-nav-live').fire('click'); await settle();
  assert.ok(app.get('live-ch-2'), 'three channels after the lineup join');
});
