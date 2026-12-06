// Manager roles (UI_UX_SPEC "role-authorized", ACCEPTANCE T08-01 RBAC): admin + optional read-only viewer.
// A viewer reads every screen and the audit log; every change, import, export and passphrase action is
// refused (403 ROLE) and audited with the viewer as actor. Only the admin sets or clears the viewer passphrase.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startManager, client, PASS } from './helpers.mjs';
const VIEW = 'read only viewer passphrase';

test('admin sets the viewer passphrase; viewer reads but cannot change; refusals are audited; admin can clear it', async () => {
  const m = await startManager();
  try {
    const admin = client(m.port); assert.equal((await admin.login()).json.role, 'admin');
    assert.equal((await admin.req('POST', '/api/viewer', { current: 'wrong passphrase!!', next: VIEW })).status, 403);
    assert.equal((await admin.req('POST', '/api/viewer', { current: PASS, next: PASS })).json.error, 'VIEWER_SAME_AS_ADMIN');
    assert.equal((await admin.req('POST', '/api/viewer', { current: PASS, next: 'short' })).json.error, 'PASSPHRASE_TOO_SHORT');
    assert.equal((await admin.req('POST', '/api/viewer', { current: PASS, next: VIEW })).status, 200);
    const stored = fs.readFileSync(path.join(m.dataDir, 'auth-viewer.json'), 'utf8');
    assert.ok(!stored.includes(VIEW), 'scrypt record only');

    const viewer = client(m.port); const login = await viewer.login(VIEW);
    assert.equal(login.status, 200); assert.equal(login.json.role, 'viewer');
    assert.equal((await viewer.req('GET', '/api/session')).json.role, 'viewer');
    for (const p of ['/api/dashboard', '/api/sources', '/api/channels', '/api/epg', '/api/media', '/api/settings', '/api/audit', '/api/categories']) assert.equal((await viewer.req('GET', p)).status, 200, p);
    const writes = [['POST', '/api/sources', { kind: 'm3u', name: 'x', url: 'https://a.example/p.m3u' }], ['POST', '/api/categories', { name: 'C', kind: 'live' }],
      ['PUT', '/api/settings', { addonId: 'x' }], ['POST', '/api/export', {}], ['POST', '/api/epg/map', {}], ['POST', '/api/passphrase', { current: VIEW, next: 'another long passphrase' }],
      ['POST', '/api/viewer', { current: VIEW, clear: true }], ['DELETE', '/api/media/abc', {}]];
    for (const [method, p, body] of writes) { const r = await viewer.req(method, p, body); assert.equal(r.status, 403, `${method} ${p}`); assert.equal(r.json.error, 'ROLE'); }
    const denied = (await admin.req('GET', '/api/audit?action=ROLE_DENIED')).json;
    assert.equal(denied.total, writes.length); assert.ok(denied.entries.every(e => e.actor === 'viewer' && e.result === 'denied'));
    assert.ok(denied.chain.ok, 'hash chain intact');
    assert.equal((await viewer.req('POST', '/api/logout')).status, 200, 'a viewer may sign out');

    const v2 = client(m.port); await v2.login(VIEW);
    assert.equal((await admin.req('POST', '/api/viewer', { current: PASS, clear: true })).json.viewer, false);
    assert.equal((await v2.req('GET', '/api/dashboard')).status, 401, 'viewer sessions end when the passphrase changes');
    assert.equal((await client(m.port).login(VIEW)).status, 401, 'cleared viewer cannot sign in');
    assert.equal((await admin.req('GET', '/api/dashboard')).status, 200, 'admin session unaffected');
    const logins = (await admin.req('GET', '/api/audit?action=LOGIN')).json.entries;
    assert.ok(logins.some(e => e.actor === 'viewer' && e.details.role === 'viewer'));
  } finally { await m.stop(); }
});

test('without a viewer passphrase only the admin can sign in (unchanged behaviour)', async () => {
  const m = await startManager();
  try {
    assert.equal((await client(m.port).login(VIEW)).status, 401);
    const a = client(m.port); assert.equal((await a.login()).json.role, 'admin');
    assert.equal((await a.req('POST', '/api/categories', { kind: 'live', names: { en: 'News', sq: 'Lajme' } })).status, 201);
  } finally { await m.stop(); }
});
