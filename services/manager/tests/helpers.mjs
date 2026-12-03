// Shared test helpers: a throwaway data dir outside the repo, a running Manager on an ephemeral port, and
// a small HTTP client that behaves like the UI (cookie + CSRF header + JSON).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createManagerServer } from '../src/server.mjs';
import { setPassphrase } from '../src/auth.mjs';

export const PASS = 'correct horse battery staple';

export function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'lori-manager-test-')); }

export async function startManager(opts = {}) {
  const dataDir = opts.dataDir ?? tmpDir();
  if (opts.passphrase !== false) await setPassphrase(dataDir, opts.passphrase ?? PASS);
  const m = await createManagerServer({ dataDir, port: 0, ...opts.server });
  const { port } = await m.listen();
  return { ...m, port, dataDir, async stop() { await m.close(); if (!opts.keep) fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

/** Raw request with full header control (Host, Origin, Content-Type). */
export function raw(port, { method = 'GET', path: p = '/', headers = {}, body } = {}) {
  const payload = body === undefined ? undefined : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: `127.0.0.1:${port}`, ...(payload ? { 'content-length': payload.length } : {}), ...headers } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, text, json }); });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

export function client(port) {
  let cookie = null, csrf = null;
  const c = {
    get csrf() { return csrf; }, get cookie() { return cookie; },
    async req(method, p, body, extra = {}) {
      const headers = { ...(method !== 'GET' ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...(csrf && method !== 'GET' ? { 'x-csrf-token': csrf } : {}), ...extra };
      const r = await raw(port, { method, path: p, headers, body: method !== 'GET' ? (body ?? {}) : undefined });
      const set = r.headers['set-cookie']?.[0]; if (set) cookie = set.split(';')[0];
      return r;
    },
    async login(passphrase = PASS) { const r = await c.req('POST', '/api/login', { passphrase }); if (r.json?.csrf) csrf = r.json.csrf; return r; },
  };
  return c;
}
