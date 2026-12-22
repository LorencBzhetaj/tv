import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const { compareRegistryCheckpoint: compare } = await loadTs('src/providers/registry-checkpoint.ts');
const current = { scope: 'dev/test', sequence: 4, controlSha256: 'a'.repeat(64), cumulativeDenialsSha256: 'b'.repeat(64),
  validFromMs: 100, validUntilMs: 200 };
const check = (candidate, remote = current, now = 150) => compare(candidate, remote, current.scope, now);
test('checkpoint requires exact control and independent cumulative revocations', () => {
  assert.equal(check({ ...current }), 'consistent');
  for (const key of ['controlSha256', 'cumulativeDenialsSha256']) {
    assert.equal(check({ ...current, [key]: 'c'.repeat(64) }), 'conflict');
    assert.equal(check(current, { ...current, [key]: '' }), 'invalid');
  }
  assert.equal(check({ ...current, sequence: 3 }), 'rollback');
  assert.equal(check({ ...current, sequence: 5 }), 'unconfirmed');
  assert.equal(check({ ...current, scope: 'other' }), 'invalid');
});
test('missing storage, authority, trusted time or fresh evidence cannot match', () => {
  assert.equal(check(null), 'unavailable');
  assert.equal(check(current, null), 'unavailable');
  assert.equal(check(current, current, NaN), 'unavailable');
  assert.equal(check(current, current, 99), 'stale');
  assert.equal(check(current, current, 200), 'stale');
  assert.equal(check(current, { ...current, validUntilMs: 150 }), 'stale');
});
