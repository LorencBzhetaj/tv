import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRelayServer, PWA_CSP } from '../src/server.mjs';
import { createRelayState } from '../src/state.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

async function start(options = {}) {
  const relay = createRelayServer({ heartbeatMs: 60_000, ...options });
  await new Promise(r => relay.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${relay.server.address().port}`;
  const streams = [];
  async function call(method, p, { token, body, headers = {}, raw } = {}) {
    const h = { ...headers };
    if (token) h.authorization = `Bearer ${token}`;
    if (body !== undefined || raw !== undefined) h['content-type'] ??= 'application/json';
    const res = await fetch(base + p, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const text = await res.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* static */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  /** Minimal SSE reader: collects { event, data } and resolves waiters. */
  function sse(p, token) {
    const events = []; const waiters = [];
    const req = http.get(base + p, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    const ready = new Promise((resolve, reject) => {
      req.on('response', res => {
        resolve(res.statusCode);
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', chunk => {
          buf += chunk;
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, i); buf = buf.slice(i + 2);
            const ev = /^event: (.+)$/m.exec(block)?.[1]; const data = /^data: (.+)$/m.exec(block)?.[1];
            if (!ev) continue;
            events.push({ event: ev, data: JSON.parse(data) });
            for (const w of [...waiters]) if (w.match(events.at(-1))) { waiters.splice(waiters.indexOf(w), 1); w.resolve(events.at(-1)); }
          }
        });
      });
      req.on('error', reject);
    });
    const s = { events, ready, close: () => req.destroy(),
      next: (event, timeout = 2000) => new Promise((resolve, reject) => {
        const found = events.find(e => e.event === event && !e.taken); if (found) { found.taken = true; return resolve(found); }
        const w = { match: e => e.event === event && !e.taken && (e.taken = true), resolve };
        waiters.push(w); setTimeout(() => reject(new Error(`no ${event} event`)), timeout).unref();
      }) };
    streams.push(s);
    return s;
  }
  const stop = async () => { for (const s of streams) s.close(); relay.server.closeAllConnections?.(); await new Promise(r => relay.server.close(r)); };
  return { relay, base, call, sse, stop };
}

async function pairPhone(t, { allow = true } = {}) {
  const reg = await t.call('POST', '/api/v1/tv/register', { body: { name: 'Living room' } });
  assert.equal(reg.status, 201);
  const stream = t.sse('/api/v1/tv/events', reg.json.tvToken);
  assert.equal(await stream.ready, 200);
  await stream.next('ready');
  const pair = await t.call('POST', '/api/v1/phone/pair', { body: { code: reg.json.code.toLowerCase().replace(/(.{4})/, '$1-'), deviceName: 'Test phone' } });
  assert.equal(pair.status, 201);
  assert.equal(pair.json.status, 'pending');
  const prompt = await stream.next('pair-request');
  assert.equal(prompt.data.deviceName, 'Test phone');
  if (allow !== null) assert.equal((await t.call('POST', '/api/v1/tv/decision', { token: reg.json.tvToken, body: { sessionId: prompt.data.sessionId, allow } })).status, 200);
  return { tvToken: reg.json.tvToken, phone: pair.json.sessionToken, sessionId: prompt.data.sessionId, stream, code: reg.json.code };
}

test('pairing needs the TV on-screen confirmation; then validated commands reach only that TV', async () => {
  const t = await start();
  try {
    const p = await pairPhone(t, { allow: null });
    // Unconfirmed: the phone cannot command yet.
    assert.equal((await t.call('GET', '/api/v1/phone/session', { token: p.phone })).json.status, 'pending');
    const early = await t.call('POST', '/api/v1/phone/command', { token: p.phone, body: { type: 'nav', key: 'up' } });
    assert.deepEqual([early.status, early.json.error], [403, 'NOT_CONFIRMED']);
    assert.equal((await t.call('POST', '/api/v1/tv/decision', { token: p.tvToken, body: { sessionId: p.sessionId, allow: true } })).status, 200);
    assert.equal((await t.call('GET', '/api/v1/phone/session', { token: p.phone })).json.status, 'active');
    // A second TV listening elsewhere never sees this phone's commands.
    const other = await t.call('POST', '/api/v1/tv/register', { body: {} });
    const otherStream = t.sse('/api/v1/tv/events', other.json.tvToken); await otherStream.ready;
    const ok = await t.call('POST', '/api/v1/phone/command', { token: p.phone, body: { type: 'playback', action: 'seek', seconds: 30 } });
    assert.equal(ok.status, 202);
    const cmd = await p.stream.next('command');
    assert.deepEqual(cmd.data, { sessionId: p.sessionId, id: ok.json.id, msg: { type: 'playback', action: 'seek', seconds: 30 } });
    for (const bad of [{ type: 'send', workKey: 'https://evil.example/a.mp4' }, { type: 'nav', key: 'up', x: 1 }, { type: 'exec', cmd: 'x' }]) {
      assert.equal((await t.call('POST', '/api/v1/phone/command', { token: p.phone, body: bad })).status, 400);
    }
    await new Promise(r => setTimeout(r, 50));
    assert.equal(p.stream.events.filter(e => e.event === 'command').length, 1);
    assert.equal(otherStream.events.filter(e => e.event === 'command').length, 0);
    // The other TV cannot decide or revoke this session.
    assert.equal((await t.call('POST', '/api/v1/tv/revoke', { token: other.json.tvToken, body: { sessionId: p.sessionId } })).json.revoked, 0);
    assert.equal((await t.call('POST', '/api/v1/tv/decision', { token: other.json.tvToken, body: { sessionId: p.sessionId, allow: true } })).status, 409);
  } finally { await t.stop(); }
});

test('codes are single-use, wrong codes are refused, and a denied phone is dropped', async () => {
  const t = await start();
  try {
    const p = await pairPhone(t, { allow: false });
    assert.equal((await t.call('GET', '/api/v1/phone/session', { token: p.phone })).status, 401);
    const ended = await p.stream.next('session-ended');
    assert.equal(ended.data.reason, 'denied');
    const reuse = await t.call('POST', '/api/v1/phone/pair', { body: { code: p.code, deviceName: 'Another' } });
    assert.deepEqual([reuse.status, reuse.json.error], [403, 'INVALID_CODE']);
    assert.equal((await t.call('POST', '/api/v1/phone/pair', { body: { code: 'ABCD-EFGH', deviceName: 'X' } })).status, 403);
    assert.equal((await t.call('POST', '/api/v1/phone/pair', { body: { code: 'ABCD-EFGH', deviceName: 'X', extra: 1 } })).status, 400);
  } finally { await t.stop(); }
});

test('the TV revokes a phone; its token stops working at once', async () => {
  const t = await start();
  try {
    const p = await pairPhone(t);
    assert.equal((await t.call('GET', '/api/v1/tv/sessions', { token: p.tvToken })).json.sessions.length, 1);
    assert.equal((await t.call('POST', '/api/v1/tv/revoke', { token: p.tvToken, body: {} })).json.revoked, 1);
    assert.equal((await p.stream.next('session-ended')).data.reason, 'revoked');
    assert.equal((await t.call('POST', '/api/v1/phone/command', { token: p.phone, body: { type: 'nav', key: 'ok' } })).status, 401);
  } finally { await t.stop(); }
});

test('tokens are typed and tamper-evident; SSE tickets are single-use', async () => {
  const t = await start();
  try {
    const p = await pairPhone(t);
    const tampered = p.phone.slice(0, -2) + (p.phone.endsWith('AA') ? 'BB' : 'AA');
    for (const tok of [tampered, p.tvToken, 'ph.x.y', '', 'a'.repeat(500)]) assert.equal((await t.call('GET', '/api/v1/phone/session', { token: tok })).status, 401);
    assert.equal((await t.call('GET', '/api/v1/tv/sessions', { token: p.phone })).status, 401);
    assert.equal((await t.call('GET', '/api/v1/tv/sessions')).status, 401);
    const ticket = (await t.call('POST', '/api/v1/tv/stream-ticket', { token: p.tvToken, body: {} })).json.ticket;
    const s1 = t.sse(`/api/v1/tv/events?ticket=${encodeURIComponent(ticket)}`); assert.equal(await s1.ready, 200);
    const s2 = t.sse(`/api/v1/tv/events?ticket=${encodeURIComponent(ticket)}`); assert.equal(await s2.ready, 401);
  } finally { await t.stop(); }
});

test('no TV listening: commands are refused, not queued', async () => {
  const t = await start();
  try {
    const p = await pairPhone(t);
    p.stream.close();
    await new Promise(r => setTimeout(r, 50));
    const r = await t.call('POST', '/api/v1/phone/command', { token: p.phone, body: { type: 'nav', key: 'ok' } });
    assert.deepEqual([r.status, r.json.error], [409, 'TV_OFFLINE']);
  } finally { await t.stop(); }
});

test('per-IP pairing and per-session command limits answer 429 with Retry-After', async () => {
  const t = await start();
  try {
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await t.call('POST', '/api/v1/phone/pair', { body: { code: 'ABCD-EFGH', deviceName: 'X' } })).status);
    assert.deepEqual(statuses.slice(0, 5), [403, 403, 403, 403, 403]);
    const limited = await t.call('POST', '/api/v1/phone/pair', { body: { code: 'ABCD-EFGH', deviceName: 'X' } });
    assert.equal(limited.status, 429); assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  } finally { await t.stop(); }
  const t2 = await start({ limits: { session: (await import('../src/rate-limit.mjs')).createRateLimiter({ capacity: 3, refillPerSecond: 0.001 }) } });
  try {
    const p = await pairPhone(t2);
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await t2.call('POST', '/api/v1/phone/command', { token: p.phone, body: { type: 'nav', key: 'down' } })).status);
    assert.deepEqual(codes, [202, 202, 202, 429]);
  } finally { await t2.stop(); }
});

test('request hygiene: content type, size, origin and CORS', async () => {
  const t = await start({ tvOrigins: ['http://tv.test'] });
  try {
    assert.equal((await t.call('POST', '/api/v1/tv/register', { raw: '{}', headers: { 'content-type': 'text/plain' } })).status, 415);
    assert.equal((await t.call('POST', '/api/v1/tv/register', { raw: '{"name":"' + 'x'.repeat(5000) + '"}' })).status, 413);
    assert.equal((await t.call('POST', '/api/v1/tv/register', { raw: '{bad' })).status, 400);
    const foreign = await t.call('POST', '/api/v1/phone/pair', { body: { code: 'ABCD-EFGH', deviceName: 'X' }, headers: { origin: 'https://evil.example' } });
    assert.deepEqual([foreign.status, foreign.json.error], [403, 'ORIGIN']);
    const pre = await t.call('OPTIONS', '/api/v1/tv/register', { headers: { origin: 'http://tv.test' } });
    assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), 'http://tv.test');
    assert.equal((await t.call('OPTIONS', '/api/v1/tv/register', { headers: { origin: 'https://evil.example' } })).status, 403);
    assert.equal((await t.call('GET', '/api/v1/nope/x')).status, 404);
  } finally { await t.stop(); }
});

test('the PWA is served from an allowlist with a strict CSP; traversal finds nothing', async () => {
  const t = await start({ staticDir: path.resolve(here, '../../../apps/remote') });
  try {
    const index = await t.call('GET', '/');
    assert.equal(index.status, 200);
    assert.equal(index.headers.get('content-security-policy'), PWA_CSP);
    assert.match(index.headers.get('content-type'), /^text\/html/);
    assert.equal(index.headers.get('x-frame-options'), 'DENY');
    assert.doesNotMatch(PWA_CSP, /unsafe|\*|https?:/);
    for (const p of ['/manifest.webmanifest', '/sw.js', '/app.js', '/app.css']) assert.equal((await t.call('GET', p)).status, 200, p);
    for (const p of ['/../services/remote-relay/src/server.mjs', '/%2e%2e/%2e%2e/package.json', '/tests/', '/.hidden']) assert.equal((await t.call('GET', p)).status, 404, p);
  } finally { await t.stop(); }
});

test('codes expire after 5 minutes, pending pairings after 2, sessions after 8 hours', () => {
  let now = 1_000_000;
  const s = createRelayState({ now: () => now });
  const tv = s.authTv(s.registerTv('TV').tvToken);
  const { code } = s.newCode(tv);
  now += 5 * 60_000;
  assert.equal(s.submitCode(code, 'P').ok, false);
  const fresh = s.newCode(tv).code;
  const pending = s.submitCode(fresh, 'P');
  assert.equal(pending.ok, true);
  now += 2 * 60_000;
  assert.equal(s.authPhone(pending.sessionToken), null);
  const again = s.submitCode(s.newCode(tv).code, 'P');
  assert.equal(s.decide(tv, again.sessionId, true).status, 'active');
  const session = s.authPhone(again.sessionToken);
  assert.ok(session);
  now += 8 * 3600_000 - 1;
  assert.ok(s.authPhone(again.sessionToken));
  now += 1;
  assert.equal(s.authPhone(again.sessionToken), null);
  assert.equal(s.command(session, { type: 'nav', key: 'ok' }).ok, false);
});

test('session and TV capacity are bounded', () => {
  const s = createRelayState({ maxTvs: 2, maxSessionsPerTv: 1 });
  const a = s.registerTv('A'); s.registerTv('B');
  assert.equal(s.registerTv('C').ok, false);
  const tv = s.authTv(a.tvToken);
  assert.equal(s.submitCode(a.code, 'P1').ok, true);
  assert.equal(s.submitCode(s.newCode(tv).code, 'P2').reason, 'TOO_MANY_SESSIONS');
});
