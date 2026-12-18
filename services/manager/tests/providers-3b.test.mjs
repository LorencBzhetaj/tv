// Package 3B requirement 3: provider registry in the Manager — create with a written basis and exact origins,
// activate, deactivate, revoke (final), changes to trust fields reset to disabled, health check with the
// fetcher's rules, export writes a growing sequence the TV parser accepts; viewers cannot change anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startManager, client } from './helpers.mjs';
import { parseRegistry, applyRegistry } from '../../../apps/tv/src/providers/registry.ts';

const entry = (extra = {}) => ({ kind: 'addon', name: 'Licensed Films', basis: 'written-permission', basisRef: 'Letter 2026-12-18, ref LF-1',
  apiOrigins: ['https://api.licensed.example'], mediaOrigins: ['https://media.licensed.example'], contentTypes: ['movie', 'series'], ...extra });

test('registry: create, activate, trust change resets, revoke is final, export sequence grows and parses on the TV', async () => {
  let fetched = [];
  const m = await startManager({ server: { fetchText: async (u) => { fetched.push(u); if (u.includes('down')) throw Object.assign(new Error('x'), { code: 'FETCH_FAILED' }); return 'ok'; } } });
  try {
    const a = client(m.port); await a.login();
    assert.equal((await a.req('PUT', '/api/providers/licensed-films', entry({ basis: 'vibes' }))).json.error, 'PROVIDER_BASIS');
    assert.equal((await a.req('PUT', '/api/providers/licensed-films', entry({ apiOrigins: ['http://api.licensed.example'] }))).json.error, 'PROVIDER_API_ORIGINS');
    assert.equal((await a.req('PUT', '/api/providers/licensed-films', entry({ mediaOrigins: ['https://192.168.0.2'] }))).json.error, 'PROVIDER_MEDIA_ORIGINS', 'private hosts refused');
    const created = await a.req('PUT', '/api/providers/licensed-films', entry());
    assert.equal(created.status, 200); assert.equal(created.json.provider.status, 'disabled', 'new providers start disabled');
    assert.equal((await a.req('POST', '/api/providers/licensed-films/status', { status: 'active' })).json.provider.status, 'active');
    const changed = await a.req('PUT', '/api/providers/licensed-films', entry({ mediaOrigins: ['https://cdn2.licensed.example'] }));
    assert.equal(changed.json.statusReset, true); assert.equal(changed.json.provider.status, 'disabled');
    await a.req('POST', '/api/providers/licensed-films/status', { status: 'active' });
    const health = (await a.req('POST', '/api/providers/licensed-films/check')).json.health;
    assert.equal(health.ok, true); assert.deepEqual(fetched, ['https://api.licensed.example/']);
    await a.req('PUT', '/api/providers/down-one', entry({ name: 'Down', apiOrigins: ['https://down.example'] }));
    assert.equal((await a.req('POST', '/api/providers/down-one/check')).json.health.ok, false);
    const e1 = await a.req('POST', '/api/export', {}); assert.equal(e1.status, 200);
    const doc1 = JSON.parse(fs.readFileSync(path.join(e1.json.dir, 'provider-registry.json'), 'utf8'));
    assert.equal(doc1.sequence, 1);
    const parsed = parseRegistry(doc1); assert.equal(parsed.ok, true, parsed.reason);
    const decisions = applyRegistry(parsed.registry, { apiOrigins: new Set(['https://api.licensed.example']), mediaOrigins: new Set(['https://cdn2.licensed.example']) });
    assert.deepEqual(decisions.map(d => [d.id, d.decision]), [['licensed-films', 'run'], ['down-one', 'disabled']]);
    assert.equal((await a.req('POST', '/api/providers/licensed-films/status', { status: 'revoked' })).json.provider.status, 'revoked');
    assert.equal((await a.req('POST', '/api/providers/licensed-films/status', { status: 'active' })).json.error, 'PROVIDER_REVOKED', 'revocation is final');
    assert.equal((await a.req('PUT', '/api/providers/licensed-films', entry())).json.error, 'PROVIDER_REVOKED');
    await new Promise(r => setTimeout(r, 1100));
    const e2 = await a.req('POST', '/api/export', {});
    const doc2 = JSON.parse(fs.readFileSync(path.join(e2.json.dir, 'provider-registry.json'), 'utf8'));
    assert.equal(doc2.sequence, 2);
    assert.equal(applyRegistry(parseRegistry(doc2).registry, { apiOrigins: new Set(), mediaOrigins: new Set() })[0].decision, 'revoked');
    const audit = (await a.req('GET', '/api/audit?limit=100')).json.entries.map(x => x.action);
    for (const act of ['PROVIDER_SAVE', 'PROVIDER_ACTIVE', 'PROVIDER_STATUS_RESET', 'PROVIDER_CHECK', 'PROVIDER_REVOKED']) assert.ok(audit.includes(act), act);
  } finally { await m.stop(); }
});
