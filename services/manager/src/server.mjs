// LORI Manager HTTP server: node:http only, bound to 127.0.0.1. Defences:
//  - Host header must be 127.0.0.1:<port> or localhost:<port> (DNS-rebinding guard);
//  - every mutating request needs Content-Type application/json, a same-origin Origin (when sent), no
//    cross-site Sec-Fetch-Site, and (except login) the session's CSRF token in X-CSRF-Token;
//  - session cookie HttpOnly, SameSite=Strict, Path=/; login rate limited with escalating lockout;
//  - body size and request time limits; strict CSP and no external assets for the UI;
//  - responses and audit details never carry a URL credential or stream URL (secrets stay in the store).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertOutsideRepo } from './fsutil.mjs';
import { createAudit } from './audit.mjs';
import { createSessions, createLoginLimiter, csrfOk, loadAuth, loadViewer, verifyPassphrase, setPassphrase, setViewerPassphrase, clearViewerPassphrase, checkPassphraseShape } from './auth.mjs';
import { createStore } from './store.mjs';
import { createImports } from './imports.mjs';
import { writeExport, listRevisions, readRevision, writeRestorePoint } from './export.mjs';
import { createProviderStore, PROVIDER_KINDS, PROVIDER_BASES } from './providers.mjs';
import { InputError } from './validate.mjs';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const STATIC = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/app.css': ['app.css', 'text/css; charset=utf-8'] };
export const COOKIE = 'lori_mgr_sid';
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const JSON_LIMIT = 64 * 1024, UPLOAD_LIMIT = 17 * 1024 * 1024;

function headers(extra = {}) {
  return { 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
    'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'cache-control': 'no-store', ...extra };
}
function send(res, status, body, extra = {}) {
  const data = JSON.stringify(body ?? {});
  res.writeHead(status, headers({ 'content-type': 'application/json; charset=utf-8', ...extra }));
  res.end(data);
}
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie ?? '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return out;
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0, over = false; const chunks = [];
    // Past the limit the rest is drained and discarded (not buffered) so the 413 reaches the client.
    req.on('data', c => { if (over) return; size += c.length; if (size > limit) { over = true; chunks.length = 0; reject(new InputError('BODY_TOO_LARGE', 413)); return; } chunks.push(c); });
    req.on('end', () => { if (over) return; if (!size) return resolve({}); try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0; resolve(v); } catch { reject(new InputError('BODY_INVALID')); } });
    req.on('error', () => reject(new InputError('BODY_INVALID')));
  });
}

export async function createManagerServer({ dataDir, port = 8787, now = Date.now, fetchText, limiter: limiterOpts = {}, sessionOpts = {} } = {}) {
  dataDir = assertOutsideRepo(dataDir);
  const store = await createStore(dataDir, { now });
  const audit = await createAudit(dataDir, { now, secrets: () => store.secretValues() });
  const imports = createImports(store, { now, ...(fetchText ? { fetchText } : {}) });
  const providers = await createProviderStore(dataDir, { now, ...(fetchText ? { fetchText } : {}) });
  const sessions = createSessions({ now, ...sessionOpts });
  const limiter = createLoginLimiter({ now, ...limiterOpts });
  const statics = Object.fromEntries(Object.entries(STATIC).map(([k, [f, type]]) => [k, { body: fs.readFileSync(path.join(PUBLIC, f)), type }]));
  let boundPort = port;

  const routes = [];
  // Role rule: every mutating route needs the admin role unless it says otherwise; reads are open to viewers.
  const route = (method, pattern, handler, { auth = true, upload = false, role = method === 'GET' ? 'viewer' : 'admin' } = {}) => {
    const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([A-Za-z0-9_-]{1,40})'; }) + '$');
    routes.push({ method, re, keys, handler, auth, upload, role });
  };
  const ok = (data, status = 200) => ({ status, data });
  const log = (action, target, details, result = 'ok', actor = 'admin') => audit.append({ action, target, details, result, actor });

  // ---- session ----
  route('GET', '/api/session', async ({ session }) => ok({ authenticated: !!session, csrf: session?.csrf ?? null, role: session?.role ?? null, setupRequired: !(await loadAuth(dataDir)) }), { auth: false });
  route('POST', '/api/login', async ({ body, req, res }) => {
    const key = req.socket.remoteAddress ?? 'local';
    const gate = limiter.check(key);
    if (!gate.allowed) { await log('LOGIN', null, { retryAfterS: Math.ceil(gate.retryAfterMs / 1000) }, 'rate-limited'); return { status: 429, data: { error: 'RATE_LIMITED', retryAfterS: Math.ceil(gate.retryAfterMs / 1000) }, headers: { 'retry-after': String(Math.ceil(gate.retryAfterMs / 1000)) } }; }
    const record = await loadAuth(dataDir);
    if (!record) return { status: 503, data: { error: 'SETUP_REQUIRED' } };
    const role = (await verifyPassphrase(record, body.passphrase)) ? 'admin' : (await verifyPassphrase(await loadViewer(dataDir), body.passphrase)) ? 'viewer' : null;
    if (!role) { limiter.fail(key); await log('LOGIN', null, {}, 'denied', 'unknown'); return { status: 401, data: { error: 'LOGIN_FAILED' } }; }
    limiter.succeed(key);
    const s = sessions.create(role);
    res.setHeader('set-cookie', `${COOKIE}=${s.id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`);
    await log('LOGIN', null, { role }, 'ok', role);
    return ok({ authenticated: true, csrf: s.csrf, role });
  }, { auth: false });
  route('POST', '/api/logout', async ({ session, res }) => { sessions.destroy(session.id); res.setHeader('set-cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`); await log('LOGOUT', null, {}, 'ok', session.role); return ok({}); }, { role: 'viewer' });
  // Admin sets or clears the viewer passphrase (re-entering the admin passphrase); viewer sessions end.
  route('POST', '/api/viewer', async ({ body }) => {
    if (!(await verifyPassphrase(await loadAuth(dataDir), body.current))) { await log('VIEWER_PASSPHRASE', null, {}, 'denied'); return { status: 403, data: { error: 'LOGIN_FAILED' } }; }
    if (body.clear === true) await clearViewerPassphrase(dataDir);
    else { try { checkPassphraseShape(body.next); await setViewerPassphrase(dataDir, body.next); } catch (e) { throw new InputError(e.code ?? 'BODY_INVALID'); } }
    sessions.destroyRole('viewer');
    await log('VIEWER_PASSPHRASE', null, { cleared: body.clear === true });
    return ok({ viewer: body.clear !== true });
  });
  route('POST', '/api/passphrase', async ({ body, res }) => {
    const record = await loadAuth(dataDir);
    if (!(await verifyPassphrase(record, body.current))) { await log('PASSPHRASE_CHANGE', null, {}, 'denied'); return { status: 403, data: { error: 'LOGIN_FAILED' } }; }
    try { checkPassphraseShape(body.next); } catch (e) { throw new InputError(e.code); }
    await setPassphrase(dataDir, body.next);
    sessions.destroyAll();
    res.setHeader('set-cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
    await log('PASSPHRASE_CHANGE', null, {});
    return ok({ reauthenticate: true });
  });

  // ---- dashboard / audit ----
  route('GET', '/api/dashboard', async () => ok({ ...store.dashboard(), recent: (await audit.read({ limit: 8 })).entries }));
  route('GET', '/api/audit', async ({ query }) => {
    const limit = Math.min(Math.max(Number(query.get('limit')) || 50, 1), 500), offset = Math.max(Number(query.get('offset')) || 0, 0);
    const action = query.get('action'); return ok({ ...(await audit.read({ limit, offset, action: action && /^[A-Z_]{1,40}$/.test(action) ? action : null })), chain: await audit.verify() });
  });

  // ---- sources ----
  route('GET', '/api/sources', async () => ok({ sources: store.listSources() }));
  route('POST', '/api/sources', async ({ body }) => { const s = await store.createSource(body); await log('SOURCE_CREATE', s.id, { kind: s.kind, authorized: s.authorized }); return ok({ source: s }, 201); });
  route('PUT', '/api/sources/:id', async ({ body, params }) => {
    const r = await store.updateSource(params.id, body);
    await log('SOURCE_UPDATE', params.id, { changes: r.changes.join(',') || 'name' });
    if (r.authReset) await log('SOURCE_AUTHORIZATION_RESET', params.id, { reason: 'endpoint-changed' });
    return ok(r);
  });
  route('DELETE', '/api/sources/:id', async ({ params }) => { const r = await store.deleteSource(params.id); await log('SOURCE_DELETE', params.id, r); return ok(r); });
  route('POST', '/api/sources/:id/enabled', async ({ body, params }) => { const s = await store.setEnabled(params.id, body.enabled); await log(s.enabled ? 'SOURCE_ENABLE' : 'SOURCE_DISABLE', params.id, {}); return ok({ source: s }); });
  route('POST', '/api/sources/:id/authorization', async ({ body, params }) => { const s = await store.authorize(params.id, body); await log(s.authorized ? 'SOURCE_AUTHORIZE' : 'SOURCE_UNAUTHORIZE', params.id, {}); return ok({ source: s }); });

  // ---- imports ----
  route('POST', '/api/sources/:id/import', async ({ body, params }) => {
    const r = await imports.run(params.id, body);
    await log('IMPORT_VALIDATE', params.id, r.report.ok ? { kind: r.report.kind, channels: r.report.channels ?? r.report.guideChannels } : { code: r.report.code }, r.report.ok ? 'ok' : 'failed');
    return ok(r, r.report.ok ? 200 : 422);
  }, { upload: true });
  route('POST', '/api/imports/:id/commit', async ({ params }) => { const r = await imports.commit(params.id); await log('IMPORT_COMMIT', r.sourceId, { added: r.added ?? r.guideChannels ?? 0, removed: r.removed ?? 0 }); return ok(r); });
  route('DELETE', '/api/imports/:id', async ({ params }) => ok({ discarded: imports.discard(params.id) }));

  // ---- catalog ----
  route('GET', '/api/channels', async () => ok({ channels: store.listChannels(), categories: store.listCategories().filter(c => c.kind === 'live') }));
  route('PUT', '/api/channels/:id', async ({ body, params }) => { const ch = await store.updateChannel(params.id, body); await log('CHANNEL_UPDATE', params.id, { fields: Object.keys(body).join(',').slice(0, 80) }); return ok({ channel: ch }); });
  route('GET', '/api/channels/groups', async () => ok({ groups: store.channelGroups() }));
  route('POST', '/api/channels/merge', async ({ body }) => { const r = await store.mergeChannelGroup(body); await log('CHANNEL_MERGE', r.head, { members: r.members.length }); return ok(r); });
  route('POST', '/api/channels/unmerge', async ({ body }) => { const r = await store.unmergeChannelGroup(body); await log('CHANNEL_UNMERGE', r.head, { only: r.only ? 1 : 0 }); return ok(r); });
  route('POST', '/api/channels/:id/automerge', async ({ params }) => { const r = await store.resetUnmerge(params.id); await log('CHANNEL_AUTOMERGE', params.id, {}); return ok(r); });
  route('GET', '/api/categories', async () => ok({ categories: store.listCategories() }));
  route('POST', '/api/categories', async ({ body }) => { const c = await store.saveCategory(null, body); await log('CATEGORY_CREATE', c.id, { kind: c.kind }); return ok({ category: c }, 201); });
  route('PUT', '/api/categories/:id', async ({ body, params }) => { const c = await store.saveCategory(params.id, body); await log('CATEGORY_UPDATE', c.id, {}); return ok({ category: c }); });
  route('DELETE', '/api/categories/:id', async ({ params }) => { const r = await store.deleteCategory(params.id); await log('CATEGORY_DELETE', params.id, r); return ok(r); });
  route('GET', '/api/epg', async () => ok(store.epgView()));
  route('POST', '/api/epg/map', async ({ body }) => { const r = await store.mapEpg(body); await log('EPG_MAP', null, r); return ok(r); });
  route('GET', '/api/media', async () => ok({ media: store.listMedia(), sources: store.listSources().filter(s => s.kind === 'direct').map(s => ({ id: s.id, name: s.name, origins: s.origins, exportable: s.exportable })), categories: store.listCategories().filter(c => c.kind !== 'live') }));
  route('POST', '/api/media', async ({ body }) => { const m = await store.saveMedia(null, body); await log('MEDIA_CREATE', m.id, { type: m.type }); return ok({ media: m }, 201); });
  route('PUT', '/api/media/:id', async ({ body, params }) => { const m = await store.saveMedia(params.id, body); await log('MEDIA_UPDATE', m.id, {}); return ok({ media: m }); });
  route('DELETE', '/api/media/:id', async ({ params }) => { await store.deleteMedia(params.id); await log('MEDIA_DELETE', params.id, {}); return ok({}); });

  // ---- provider registry (3B) ----
  route('GET', '/api/providers', async () => ok({ providers: providers.list(), kinds: PROVIDER_KINDS, bases: PROVIDER_BASES }));
  route('PUT', '/api/providers/:id', async ({ body, params }) => {
    const r = await providers.save(params.id, body);
    await log('PROVIDER_SAVE', params.id, { kind: r.provider.kind, basis: r.provider.basis });
    if (r.statusReset) await log('PROVIDER_STATUS_RESET', params.id, { reason: 'basis-or-origins-changed' });
    return ok(r);
  });
  route('POST', '/api/providers/:id/status', async ({ body, params }) => { const p = await providers.setStatus(params.id, body.status); await log(`PROVIDER_${p.status.toUpperCase()}`, params.id, {}); return ok({ provider: p }); });
  route('POST', '/api/providers/:id/check', async ({ params }) => { const r = await providers.check(params.id); await log('PROVIDER_CHECK', params.id, { ok: r.ok ? 1 : 0, code: r.code ?? '' }, r.ok ? 'ok' : 'failed'); return ok({ health: r }); });
  route('GET', '/api/providers/registry', async () => ok({ registry: providers.preview() }));

  // ---- settings / export ----
  route('GET', '/api/settings', async () => ok({ settings: store.settings() }));
  route('PUT', '/api/settings', async ({ body }) => { const s = await store.saveSettings(body); await log('SETTINGS_UPDATE', null, { addonId: s.addonId, version: s.version }); return ok({ settings: s }); });
  route('POST', '/api/export', async () => {
    try { const r = await writeExport(store, dataDir, { now, providers }); await log('EXPORT', path.basename(r.dir), r.report); return ok(r); }
    catch (e) { await log('EXPORT', null, { code: e.code ?? 'EXPORT_FAILED' }, 'failed'); throw e; }
  });

  // ---- revisions (rollback): restoring changes the Manager catalog only; publishing it again needs a new
  // export and a new, higher signed sequence (the TV refuses older sequences by design).
  route('GET', '/api/revisions', async () => ok({ revisions: await listRevisions(dataDir) }));
  route('POST', '/api/revisions/:id/restore', async ({ params }) => {
    const snap = store.checkSnapshot(await readRevision(dataDir, params.id)); // validate before writing a restore point
    const before = await writeRestorePoint(store, dataDir, { now });
    const r = await store.restoreCatalog(snap);
    await log('CATALOG_RESTORE', params.id, { ...r, restorePoint: before });
    return ok({ restored: params.id, restorePoint: before, ...r });
  });

  const allowedHosts = () => new Set([`127.0.0.1:${boundPort}`, `localhost:${boundPort}`]);

  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (!allowedHosts().has(String(req.headers.host ?? ''))) return send(res, 421, { error: 'HOST_NOT_ALLOWED' });
    if (req.method === 'GET' && STATIC[url.pathname]) { const f = statics[url.pathname]; res.writeHead(200, headers({ 'content-type': f.type })); return res.end(f.body); }
    if (!url.pathname.startsWith('/api/')) return send(res, 404, { error: 'NOT_FOUND' });
    let match = null, params = {};
    for (const r of routes) { if (r.method !== req.method) continue; const m = r.re.exec(url.pathname); if (m) { match = r; r.keys.forEach((k, i) => { params[k] = m[i + 1]; }); break; } }
    if (!match) return send(res, routes.some(r => r.re.test(url.pathname)) ? 405 : 404, { error: 'NOT_FOUND' });
    const session = sessions.get(cookies(req)[COOKIE]);
    const mutating = req.method !== 'GET';
    if (mutating) {
      const origin = req.headers.origin;
      if (origin !== undefined && !allowedHosts().has(origin.replace(/^http:\/\//, ''))) return send(res, 403, { error: 'ORIGIN_REJECTED' });
      if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return send(res, 403, { error: 'ORIGIN_REJECTED' });
      if (!/^application\/json\b/i.test(String(req.headers['content-type'] ?? ''))) return send(res, 415, { error: 'CONTENT_TYPE' });
    }
    if (match.auth) {
      if (!session) return send(res, 401, { error: 'UNAUTHENTICATED' });
      if (mutating && !csrfOk(session, req.headers['x-csrf-token'])) { await log('CSRF_REJECTED', null, { path: url.pathname.slice(0, 60) }, 'denied', session.role); return send(res, 403, { error: 'CSRF' }); }
      if (match.role === 'admin' && session.role !== 'admin') { await log('ROLE_DENIED', null, { path: url.pathname.slice(0, 60), method: req.method }, 'denied', session.role); return send(res, 403, { error: 'ROLE' }); }
    }
    try {
      const body = mutating ? await readBody(req, match.upload ? UPLOAD_LIMIT : JSON_LIMIT) : {};
      const out = await match.handler({ req, res, body, params, session, query: url.searchParams });
      send(res, out.status, out.data, out.headers);
    } catch (e) {
      if (e instanceof InputError) return send(res, e.status, { error: e.code });
      process.stderr.write(`manager: internal error ${e?.code ?? ''}\n`); // never the message: it could carry input
      send(res, 500, { error: 'INTERNAL' });
    }
  }

  const server = http.createServer({ requestTimeout: 60_000, headersTimeout: 15_000 }, (req, res) => { handle(req, res).catch(() => { try { send(res, 500, { error: 'INTERNAL' }); } catch {} }); });
  server.maxHeadersCount = 50;
  return {
    server, store, audit, dataDir,
    listen() { return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { boundPort = server.address().port; resolve({ port: boundPort, url: `http://127.0.0.1:${boundPort}/` }); }); }); },
    close() { return new Promise(r => { server.closeAllConnections?.(); server.close(() => r()); }); },
  };
}
