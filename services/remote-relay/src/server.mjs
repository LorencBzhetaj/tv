// LORI Remote relay over node:http. JSON API for the TV and the phone, SSE delivery to the TV, and the
// phone PWA's static files. No dependencies, no database, no outbound requests: the relay never fetches
// anything, so it cannot be used as a proxy (no SSRF surface).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRelayState } from './state.mjs';
import { createRateLimiter } from './rate-limit.mjs';
import { validateCommand, validateResults, validateFields, cleanText, normalizeCode, MAX_NAME } from './schema.mjs';

export const MAX_BODY = 4096;
export const PWA_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const BASE_HEADERS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin' };

/** Static files of apps/remote, read once at start-up. Only these exact paths are ever served. */
export function loadStatic(dir) {
  const files = new Map();
  if (!dir || !fs.existsSync(dir)) return files;
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (e.name !== 'tests' && !e.name.startsWith('.')) walk(r); continue; }
      const type = TYPES[path.extname(e.name)];
      if (e.isFile() && type && !e.name.startsWith('.')) files.set(`/${r}`, { type, body: fs.readFileSync(path.join(dir, r)) });
    }
  };
  walk('');
  return files;
}

export function createRelayServer(options = {}) {
  const state = options.state ?? createRelayState(options.stateOptions);
  const now = options.now ?? (() => Date.now());
  const trustProxy = options.trustProxy === true;
  const tvOrigins = new Set(options.tvOrigins ?? []);
  const publicOrigin = options.publicOrigin ?? null;
  const heartbeatMs = options.heartbeatMs ?? 20_000;
  const maxStreams = options.maxStreams ?? 400;
  const files = options.staticFiles ?? loadStatic(options.staticDir);
  const log = options.log ?? (() => {});
  const lim = (capacity, refillPerSecond) => createRateLimiter({ capacity, refillPerSecond, now });
  const limits = {
    ip: lim(60, 2),                 // every API request, per client IP
    pairIp: lim(5, 1 / 12),         // code submissions and TV registrations: 5 per minute per IP
    pairGlobal: lim(30, 0.5),       // code submissions, all clients: bounds distributed guessing
    session: lim(20, 10),           // commands per phone session
    tv: lim(30, 2),                 // TV API calls per TV
    ...options.limits,
  };
  let streams = 0;

  function clientIp(req) {
    if (trustProxy) { const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map(s => s.trim()).filter(Boolean); if (xff.length) return xff[xff.length - 1]; }
    return req.socket.remoteAddress ?? 'unknown';
  }
  function send(res, status, body, extra = {}) {
    if (res.headersSent) return;
    const data = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, { ...BASE_HEADERS, 'cache-control': 'no-store', ...(body === undefined ? {} : { 'content-type': 'application/json; charset=utf-8' }), ...extra });
    res.end(data);
  }
  const err = (res, status, error, extra) => send(res, status, { error }, extra);
  const tooMany = (res, wait) => err(res, 429, 'RATE_LIMITED', { 'retry-after': String(wait) });

  function readJson(req) {
    return new Promise((resolve) => {
      const type = String(req.headers['content-type'] ?? '');
      if (!/^application\/json(\s*;\s*charset=utf-8)?$/i.test(type)) { req.resume(); return resolve({ error: 415 }); }
      const declared = Number(req.headers['content-length'] ?? NaN);
      if (Number.isFinite(declared) && declared > MAX_BODY) { req.resume(); return resolve({ error: 413 }); }
      const chunks = []; let size = 0; let done = false;
      req.on('data', c => { if (done) return; size += c.length; if (size > MAX_BODY) { done = true; req.resume(); resolve({ error: 413 }); } else chunks.push(c); });
      req.on('end', () => { if (done) return; done = true; try { resolve({ value: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); } catch { resolve({ error: 400 }); } });
      req.on('error', () => { if (!done) { done = true; resolve({ error: 400 }); } });
    });
  }
  function bearer(req) { const h = String(req.headers.authorization ?? ''); return h.startsWith('Bearer ') ? h.slice(7).trim() : null; }

  function cors(req, res) {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && tvOrigins.has(origin)) { res.setHeader('access-control-allow-origin', origin); res.setHeader('vary', 'Origin'); return true; }
    return false;
  }
  /** Phone API: a browser request from another site is refused (bearer tokens already prevent CSRF). */
  function sameOrigin(req) {
    const origin = req.headers.origin;
    if (origin === undefined) return true;
    const own = publicOrigin ?? `${req.socket.encrypted ? 'https' : 'http'}://${req.headers.host}`;
    return origin === own;
  }

  function openStream(req, res, tv) {
    if (streams >= maxStreams) return err(res, 503, 'BUSY');
    streams++;
    res.writeHead(200, { ...BASE_HEADERS, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' });
    res.write('retry: 5000\n\n');
    let closed = false;
    const write = (event, data) => { if (!closed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
    const stop = () => { if (closed) return; closed = true; streams--; clearInterval(beat); remove(); res.end(); };
    const remove = state.listen(tv, (event, data) => { write(event, data); if (event === 'closed') stop(); });
    const beat = setInterval(() => { if (!closed) res.write(`: ${now()}\n\n`); }, heartbeatMs);
    beat.unref?.();
    write('ready', { tvId: tv.id, sessions: state.listSessions(tv) });
    req.on('close', stop); res.on('error', stop);
  }

  async function tvApi(req, res, route) {
    const allowed = cors(req, res);
    if (req.method === 'OPTIONS') {
      if (!allowed) return err(res, 403, 'ORIGIN');
      return send(res, 204, undefined, { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '600' });
    }
    if (route === 'register' && req.method === 'POST') {
      const wait = limits.pairIp.take(clientIp(req)); if (wait) return tooMany(res, wait);
      const body = await readJson(req); if (body.error) return err(res, body.error, 'BODY');
      const f = validateFields(body.value, [], ['name']); if (!f) return err(res, 400, 'SCHEMA');
      const name = f.name === undefined ? 'LORI TV' : cleanText(f.name, MAX_NAME); if (!name) return err(res, 400, 'SCHEMA');
      const r = state.registerTv(name); if (!r.ok) return err(res, 503, r.reason);
      log('tv-register');
      return send(res, 201, r);
    }
    if (route === 'events' && req.method === 'GET') {
      const url = new URL(req.url, 'http://relay');
      const ticket = url.searchParams.get('ticket');
      const tv = ticket ? state.redeemTicket(ticket) : state.authTv(bearer(req));
      if (!tv) return err(res, 401, 'AUTH');
      return openStream(req, res, tv);
    }
    const tv = state.authTv(bearer(req));
    if (!tv) { req.resume(); return err(res, 401, 'AUTH'); }
    const wait = limits.tv.take(tv.id); if (wait) { req.resume(); return tooMany(res, wait); }
    if (route === 'sessions' && req.method === 'GET') return send(res, 200, { sessions: state.listSessions(tv) });
    if (req.method !== 'POST') return err(res, 405, 'METHOD');
    const body = await readJson(req); if (body.error) return err(res, body.error, 'BODY');
    switch (route) {
      case 'code': { if (!validateFields(body.value, [])) return err(res, 400, 'SCHEMA'); return send(res, 200, state.newCode(tv)); }
      case 'cancel-code': { if (!validateFields(body.value, [])) return err(res, 400, 'SCHEMA'); state.cancelCode(tv); return send(res, 200, { ok: true }); }
      case 'stream-ticket': { if (!validateFields(body.value, [])) return err(res, 400, 'SCHEMA'); return send(res, 200, state.issueTicket(tv)); }
      case 'decision': {
        const f = validateFields(body.value, ['sessionId', 'allow']);
        if (!f || typeof f.sessionId !== 'string' || typeof f.allow !== 'boolean') return err(res, 400, 'SCHEMA');
        const r = state.decide(tv, f.sessionId, f.allow); return r.ok ? send(res, 200, r) : err(res, 409, r.reason);
      }
      case 'revoke': {
        const f = validateFields(body.value, [], ['sessionId']);
        if (!f || (f.sessionId !== undefined && typeof f.sessionId !== 'string')) return err(res, 400, 'SCHEMA');
        return send(res, 200, { revoked: state.revoke(tv, f.sessionId) });
      }
      case 'results': {
        const r = validateResults(body.value); if (!r.ok) return err(res, 400, 'SCHEMA');
        return state.putResults(tv, r.sessionId, r.query, r.items) ? send(res, 200, { ok: true }) : err(res, 409, 'NO_SESSION');
      }
      case 'logout': { if (!validateFields(body.value, [])) return err(res, 400, 'SCHEMA'); state.logoutTv(tv); return send(res, 200, { ok: true }); }
      default: return err(res, 404, 'NOT_FOUND');
    }
  }

  async function phoneApi(req, res, route) {
    if (!sameOrigin(req)) { req.resume(); return err(res, 403, 'ORIGIN'); }
    if (route === 'pair' && req.method === 'POST') {
      const ip = clientIp(req);
      const wait = limits.pairIp.take(ip) || limits.pairGlobal.take('all'); if (wait) { req.resume(); return tooMany(res, wait); }
      const body = await readJson(req); if (body.error) return err(res, body.error, 'BODY');
      const f = validateFields(body.value, ['code', 'deviceName']); if (!f) return err(res, 400, 'SCHEMA');
      const code = normalizeCode(f.code), deviceName = cleanText(f.deviceName, MAX_NAME);
      if (!code || !deviceName) return err(res, 400, 'SCHEMA');
      const r = state.submitCode(code, deviceName);
      if (!r.ok) { log('pair-refused'); return err(res, r.reason === 'INVALID_CODE' ? 403 : 409, r.reason); }
      log('pair-pending');
      return send(res, 201, { sessionToken: r.sessionToken, status: r.status, expiresAt: r.expiresAt });
    }
    const session = state.authPhone(bearer(req));
    if (!session) { req.resume(); return err(res, 401, 'AUTH'); }
    const wait = limits.session.take(session.id); if (wait) { req.resume(); return tooMany(res, wait); }
    if (route === 'session' && req.method === 'GET') return send(res, 200, { status: session.status, tvName: state.tvOf(session)?.name ?? null, expiresAt: session.expiresAt, tvOnline: (state.tvOf(session)?.listeners.size ?? 0) > 0 });
    if (route === 'results' && req.method === 'GET') {
      if (session.status !== 'active') return err(res, 403, 'NOT_CONFIRMED');
      const r = state.getResults(session); return send(res, 200, r ? { query: r.query, items: r.items } : { query: null, items: [] });
    }
    if (req.method !== 'POST') return err(res, 405, 'METHOD');
    const body = await readJson(req); if (body.error) return err(res, body.error, 'BODY');
    if (route === 'unpair') { if (!validateFields(body.value, [])) return err(res, 400, 'SCHEMA'); state.unpair(session); return send(res, 200, { ok: true }); }
    if (route === 'command') {
      const v = validateCommand(body.value); if (!v.ok) return err(res, 400, v.reason);
      const r = state.command(session, v.msg);
      if (!r.ok) return err(res, r.reason === 'TV_OFFLINE' ? 409 : 403, r.reason);
      return send(res, 202, { id: r.id });
    }
    return err(res, 404, 'NOT_FOUND');
  }

  function staticFile(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return err(res, 405, 'METHOD');
    const f = files.get(pathname === '/' ? '/index.html' : pathname);
    if (!f) return err(res, 404, 'NOT_FOUND');
    const headers = { ...BASE_HEADERS, 'content-type': f.type, 'content-length': String(f.body.length), 'cache-control': pathname === '/sw.js' || pathname === '/' || pathname.endsWith('.html') ? 'no-cache' : 'public, max-age=300',
      'content-security-policy': PWA_CSP, 'permissions-policy': 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()' };
    if (options.hsts) headers['strict-transport-security'] = 'max-age=31536000';
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : f.body);
  }

  async function handle(req, res) {
    let url;
    try { url = new URL(req.url ?? '/', 'http://relay'); } catch { return err(res, 400, 'URL'); }
    const p = url.pathname;
    if (p === '/healthz') return send(res, 200, { ok: true });
    const api = /^\/api\/v1\/(tv|phone)\/([a-z-]{1,20})$/.exec(p);
    if (api) {
      const wait = limits.ip.take(clientIp(req));
      if (wait) { req.resume(); return tooMany(res, wait); }
      return api[1] === 'tv' ? tvApi(req, res, api[2]) : phoneApi(req, res, api[2]);
    }
    if (p.startsWith('/api/')) return err(res, 404, 'NOT_FOUND');
    return staticFile(req, res, p);
  }

  const server = http.createServer((req, res) => { handle(req, res).catch(() => err(res, 500, 'INTERNAL')); });
  server.requestTimeout = 15_000; server.headersTimeout = 10_000; server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 50;
  const sweeper = setInterval(() => state.sweep(), 15_000); sweeper.unref?.();
  server.on('close', () => clearInterval(sweeper));
  return { server, state, limits };
}
