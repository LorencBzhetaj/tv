import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassphrase, verifyPassphrase, createLoginLimiter, createSessions, csrfOk } from '../src/auth.mjs';
import { assertOutsideRepo, repoRoot } from '../src/fsutil.mjs';
import { createManagerServer } from '../src/server.mjs';
import { startManager, client, raw, tmpDir, PASS } from './helpers.mjs';

test('scrypt: stored record has no passphrase; verify accepts only the right one; shape is enforced', async () => {
  const rec = await hashPassphrase(PASS);
  assert.equal(rec.alg, 'scrypt'); assert.ok(rec.N >= 1 << 15);
  assert.ok(!JSON.stringify(rec).includes(PASS));
  assert.equal(await verifyPassphrase(rec, PASS), true);
  assert.equal(await verifyPassphrase(rec, PASS + ' '), false);
  assert.equal(await verifyPassphrase(rec, undefined), false);
  assert.equal(await verifyPassphrase(null, PASS), false);
  await assert.rejects(hashPassphrase('short'), e => e.code === 'PASSPHRASE_TOO_SHORT');
  await assert.rejects(hashPassphrase('x'.repeat(300)), e => e.code === 'PASSPHRASE_TOO_LONG');
  const again = await hashPassphrase(PASS); assert.notEqual(again.salt, rec.salt);
});

test('limiter: 5 failures lock the key; lockouts escalate; success resets', () => {
  let t = 0; const l = createLoginLimiter({ now: () => t });
  for (let i = 0; i < 5; i++) { assert.ok(l.check('a').allowed); l.fail('a'); }
  assert.equal(l.check('a').allowed, false); assert.equal(l.check('b').allowed, true);
  t += 15 * 60_000 + 1; assert.ok(l.check('a').allowed);
  for (let i = 0; i < 5; i++) l.fail('a');
  assert.equal(l.check('a').retryAfterMs, 30 * 60_000);
  t += 30 * 60_000 + 1; l.succeed('a'); l.fail('a'); assert.ok(l.check('a').allowed);
});

test('sessions: idle and absolute expiry; csrf compare is exact', () => {
  let t = 0; const s = createSessions({ now: () => t });
  const a = s.create(); assert.equal(a.id.length, 43); assert.notEqual(a.id, a.csrf);
  t += 29 * 60_000; assert.ok(s.get(a.id)); t += 31 * 60_000; assert.equal(s.get(a.id), null);
  const b = s.create(); for (let i = 0; i < 20; i++) { t += 25 * 60_000; s.get(b.id); } assert.equal(s.get(b.id), null);
  const c = s.create(); assert.ok(csrfOk(c, c.csrf)); assert.ok(!csrfOk(c, c.csrf.slice(1) + 'x')); assert.ok(!csrfOk(c, undefined)); assert.ok(!csrfOk(null, c.csrf));
});

test('data dir: refused inside the repository', async () => {
  assert.throws(() => assertOutsideRepo(path.join(repoRoot, 'services', 'manager', 'data')), e => e.code === 'DATA_DIR_IN_REPO');
  assert.throws(() => assertOutsideRepo(repoRoot), e => e.code === 'DATA_DIR_IN_REPO');
  await assert.rejects(createManagerServer({ dataDir: path.join(repoRoot, 'tmp-data') }), e => e.code === 'DATA_DIR_IN_REPO');
  assert.ok(assertOutsideRepo(tmpDir()));
});

test('server: binds 127.0.0.1, security headers, Host guard, login cookie flags, auth required', async () => {
  const m = await startManager();
  try {
    assert.equal(m.server.address().address, '127.0.0.1');
    const page = await raw(m.port, { path: '/' });
    assert.equal(page.status, 200);
    assert.match(page.headers['content-security-policy'], /default-src 'none'; script-src 'self'; style-src 'self'/);
    assert.equal(page.headers['x-frame-options'], 'DENY'); assert.equal(page.headers['x-content-type-options'], 'nosniff');
    assert.doesNotMatch(page.text, /https?:\/\/(?!127)/, 'no external assets in the page');
    const js = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function/);
    assert.doesNotMatch(fs.readFileSync(new URL('../public/app.css', import.meta.url), 'utf8'), /url\(|@import/);

    assert.equal((await raw(m.port, { path: '/', headers: { host: 'evil.example:80' } })).status, 421);
    assert.equal((await raw(m.port, { path: '/api/session', headers: { host: `attacker.test:${m.port}` } })).status, 421);

    const c = client(m.port);
    assert.equal((await c.req('GET', '/api/sources')).status, 401);
    const bad = await c.login('wrong passphrase!!');
    assert.equal(bad.status, 401); assert.equal(c.cookie, null);
    const ok = await c.login();
    assert.equal(ok.status, 200);
    const setCookie = (await raw(m.port, { method: 'POST', path: '/api/login', headers: { 'content-type': 'application/json' }, body: { passphrase: PASS } })).headers['set-cookie'][0];
    assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Strict/); assert.match(setCookie, /Path=\//);
    assert.ok(!ok.text.includes(c.cookie.split('=')[1]), 'session id is not in the JSON body');
    assert.equal((await c.req('GET', '/api/sources')).status, 200);
    const session = await c.req('GET', '/api/session'); assert.equal(session.json.csrf, c.csrf);
  } finally { await m.stop(); }
});

test('server: CSRF token, Origin, Sec-Fetch-Site and JSON content type are required for changes', async () => {
  const m = await startManager();
  try {
    const c = client(m.port); await c.login();
    const body = { kind: 'm3u-file', name: 'x' };
    assert.equal((await c.req('POST', '/api/sources', body, { 'x-csrf-token': '' })).status, 403);
    assert.equal((await c.req('POST', '/api/sources', body, { 'x-csrf-token': 'A'.repeat(43) })).status, 403);
    assert.equal((await c.req('POST', '/api/sources', body, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await c.req('POST', '/api/sources', body, { origin: `http://localhost:${m.port + 1}` })).status, 403);
    assert.equal((await c.req('POST', '/api/sources', body, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await c.req('POST', '/api/sources', body, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await c.req('POST', '/api/sources', body, { 'content-type': 'application/x-www-form-urlencoded' })).status, 415);
    // A cross-site form post cannot log in either: no JSON content type.
    assert.equal((await raw(m.port, { method: 'POST', path: '/api/login', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ passphrase: PASS }) })).status, 415);
    assert.equal((await c.req('GET', '/api/sources')).json.sources.length, 0, 'nothing was created');
    const good = await c.req('POST', '/api/sources', body, { origin: `http://127.0.0.1:${m.port}`, 'sec-fetch-site': 'same-origin' });
    assert.equal(good.status, 201);
    const audit = (await c.req('GET', '/api/audit')).json;
    assert.ok(audit.entries.some(e => e.action === 'CSRF_REJECTED' && e.result === 'denied'));
    // Oversized JSON is refused before parsing.
    assert.equal((await c.req('POST', '/api/categories', { kind: 'live', names: { en: 'x'.repeat(70000) } })).status, 413);
  } finally { await m.stop(); }
});

test('server: login rate limit locks out even the right passphrase; logout and passphrase change end sessions', async () => {
  const m = await startManager();
  try {
    const c = client(m.port);
    for (let i = 0; i < 5; i++) assert.equal((await c.login('not the passphrase ' + i)).status, 401);
    const locked = await c.login();
    assert.equal(locked.status, 429); assert.ok(Number(locked.headers['retry-after']) > 0); assert.equal(locked.json.error, 'RATE_LIMITED');
    const audit = (await fs.promises.readFile(m.audit.file, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l));
    assert.equal(audit.filter(e => e.action === 'LOGIN' && e.result === 'denied').length, 5);
    assert.ok(audit.some(e => e.result === 'rate-limited'));
    assert.ok(!JSON.stringify(audit).includes('not the passphrase'), 'attempted passphrases are never logged');
  } finally { await m.stop(); }

  const m2 = await startManager();
  try {
    const a = client(m2.port), b = client(m2.port); await a.login(); await b.login();
    assert.equal((await a.req('POST', '/api/logout')).status, 200);
    assert.equal((await a.req('GET', '/api/sources')).status, 401);
    assert.equal((await b.req('POST', '/api/passphrase', { current: 'wrong wrong wrong', next: 'another long passphrase' })).status, 403);
    assert.equal((await b.req('POST', '/api/passphrase', { current: PASS, next: 'short' })).status, 400);
    assert.equal((await b.req('POST', '/api/passphrase', { current: PASS, next: 'another long passphrase' })).status, 200);
    assert.equal((await b.req('GET', '/api/sources')).status, 401, 'all sessions end after a passphrase change');
    assert.equal((await client(m2.port).login()).status, 401);
    assert.equal((await client(m2.port).login('another long passphrase')).status, 200);
    const auth = fs.readFileSync(path.join(m2.dataDir, 'auth.json'), 'utf8');
    assert.ok(!auth.includes('another long passphrase'));
    const chain = await m2.audit.verify(); assert.ok(chain.ok && chain.count > 0);
  } finally { await m2.stop(); }
});

test('server: setup required when no passphrase exists', async () => {
  const m = await startManager({ passphrase: false });
  try {
    assert.equal((await raw(m.port, { path: '/api/session' })).json.setupRequired, true);
    assert.equal((await client(m.port).login()).status, 503);
  } finally { await m.stop(); }
});
