// Package 3B requirement 3 (TV side): the signed provider registry is strict, never rolls back, and a provider
// runs only inside this package's approved origins (Tizen's signed boundary); revoked and disabled never run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const R = await loadTs('src/providers/registry.ts');

const p = (id, extra = {}) => ({ id, kind: 'addon', name: id, status: 'active', basis: 'owner-entitled', basisRef: 'Owner subscription', apiOrigins: ['https://api.example'], mediaOrigins: ['https://media.example'], contentTypes: ['movie'], updatedAt: '2026-12-18T10:00:00.000Z', ...extra });
const doc = (providers, sequence = 1) => ({ schemaVersion: 1, kind: 'lori-provider-registry', sequence, generatedAt: '2026-12-18T10:00:00.000Z', providers });

test('parse: valid document; any bad entry rejects the whole registry', () => {
  assert.equal(R.parseRegistry(doc([p('one')])).ok, true);
  for (const [bad, reason] of [[p('xxx', { basis: 'none' }), 'PROVIDER_BASIS'], [p('UPPER'), 'PROVIDER_ID'], [p('yyy', { apiOrigins: ['https://api.example/path'] }), 'PROVIDER_API_ORIGINS'],
    [p('zzz', { mediaOrigins: ['https://10.0.0.5'] }), 'PROVIDER_MEDIA_ORIGINS'], [p('www', { contentTypes: [] }), 'PROVIDER_CONTENT_TYPES'], [p('vvv', { status: 'on' }), 'PROVIDER_STATUS']])
    assert.deepEqual(R.parseRegistry(doc([p('ok-one'), bad])), { ok: false, reason });
  assert.deepEqual(R.parseRegistry(doc([p('dup'), p('dup')])), { ok: false, reason: 'PROVIDER_DUPLICATE' });
  assert.deepEqual(R.parseRegistry({ ...doc([]), sequence: 0 }), { ok: false, reason: 'REGISTRY_INVALID' });
});

test('apply: run only inside the package origins; disabled and revoked never run; newer sequence only', () => {
  const r = R.parseRegistry(doc([p('in-build'), p('outside', { mediaOrigins: ['https://other.example'] }), p('off', { status: 'disabled' }), p('gone', { status: 'revoked' })], 3)).registry;
  const d = R.applyRegistry(r, { apiOrigins: new Set(['https://api.example']), mediaOrigins: new Set(['https://media.example']) });
  assert.deepEqual(d.map(x => [x.id, x.decision, x.missing]), [['in-build', 'run', []], ['outside', 'not-in-build', ['https://other.example']], ['off', 'disabled', []], ['gone', 'revoked', []]]);
  assert.deepEqual(R.originsNeeded(r), { api: ['https://api.example'], media: ['https://media.example', 'https://other.example'] });
  assert.equal(R.newer(r, { ...r, sequence: 3 }), false); assert.equal(R.newer(r, { ...r, sequence: 4 }), true); assert.equal(R.newer(null, r), true);
});

test('health summary: unknown, healthy, degraded, failing', () => {
  const s = R.healthSummary([{ providerId: 'a', ok: 0, failed: 0 }, { providerId: 'b', ok: 9, failed: 1 }, { providerId: 'c', ok: 2, failed: 1 }, { providerId: 'd', ok: 0, failed: 4 }]);
  assert.deepEqual(s.map(x => x.state), ['unknown', 'healthy', 'degraded', 'failing']);
});
