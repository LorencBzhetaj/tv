// Local admin authentication: one passphrase, hashed with scrypt into auth.json outside the repository;
// in-memory sessions (HttpOnly SameSite=Strict cookie) carrying a per-session CSRF token; a login rate
// limiter with escalating lockout. Nothing here logs or returns the passphrase or its hash.
import crypto from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import { readJson, writeJsonAtomic } from './fsutil.mjs';

const scrypt = promisify(crypto.scrypt);
export const SCRYPT = Object.freeze({ N: 1 << 15, r: 8, p: 1, keylen: 32 });
export const PASSPHRASE = Object.freeze({ min: 12, max: 256 });

function err(code) { const e = new Error(code); e.code = code; return e; }

export function checkPassphraseShape(pass) {
  if (typeof pass !== 'string' || pass.length < PASSPHRASE.min) throw err('PASSPHRASE_TOO_SHORT');
  if (pass.length > PASSPHRASE.max) throw err('PASSPHRASE_TOO_LONG');
}

async function derive(pass, salt, { N, r, p, keylen }) {
  return scrypt(pass.normalize('NFKC'), salt, keylen, { N, r, p, maxmem: 128 * N * r * 2 });
}

export async function hashPassphrase(pass) {
  checkPassphraseShape(pass);
  const salt = crypto.randomBytes(16);
  const key = await derive(pass, salt, SCRYPT);
  return { v: 1, alg: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, keylen: SCRYPT.keylen, salt: salt.toString('base64'), hash: key.toString('base64') };
}

export async function verifyPassphrase(record, pass) {
  if (!record || record.alg !== 'scrypt' || typeof pass !== 'string' || pass.length > PASSPHRASE.max) return false;
  const expected = Buffer.from(record.hash, 'base64');
  const key = await derive(pass, Buffer.from(record.salt, 'base64'), record);
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

export const authFile = dataDir => path.join(dataDir, 'auth.json');
export const loadAuth = dataDir => readJson(authFile(dataDir), null);
export async function setPassphrase(dataDir, pass) { await writeJsonAtomic(authFile(dataDir), await hashPassphrase(pass)); }
/** Optional read-only role (UI_UX_SPEC "role-authorized", T08-01): a separate viewer passphrase in
 *  auth-viewer.json. A viewer reads every screen and the audit log but cannot change, import or export. */
export const viewerFile = dataDir => path.join(dataDir, 'auth-viewer.json');
export const loadViewer = dataDir => readJson(viewerFile(dataDir), null);
export async function setViewerPassphrase(dataDir, pass) {
  if (await verifyPassphrase(await loadAuth(dataDir), pass)) throw err('VIEWER_SAME_AS_ADMIN');
  await writeJsonAtomic(viewerFile(dataDir), await hashPassphrase(pass));
}
export async function clearViewerPassphrase(dataDir) { await writeJsonAtomic(viewerFile(dataDir), null); }
export const ROLES = Object.freeze(['admin', 'viewer']);

/** Sessions: 30 min idle, 8 h absolute. Ids and CSRF tokens are 256-bit random. */
export function createSessions({ now = Date.now, idleMs = 30 * 60_000, absoluteMs = 8 * 3600_000 } = {}) {
  const map = new Map();
  const token = () => crypto.randomBytes(32).toString('base64url');
  return {
    create(role = 'admin') { const s = { id: token(), csrf: token(), role: role === 'viewer' ? 'viewer' : 'admin', created: now(), seen: now() }; map.set(s.id, s); return s; },
    destroyRole(role) { for (const [id, s] of map) if (s.role === role) map.delete(id); },
    get(id) {
      if (typeof id !== 'string' || !id) return null;
      const s = map.get(id); if (!s) return null;
      const t = now();
      if (t - s.seen > idleMs || t - s.created > absoluteMs) { map.delete(id); return null; }
      s.seen = t; return s;
    },
    destroy(id) { map.delete(id); },
    destroyAll() { map.clear(); },
    get size() { return map.size; },
  };
}

export function csrfOk(session, header) {
  if (!session || typeof header !== 'string' || header.length !== session.csrf.length) return false;
  return crypto.timingSafeEqual(Buffer.from(header), Buffer.from(session.csrf));
}

/** max failures within windowMs lock the key for lockMs, doubling on each further lockout (cap 24 h). */
export function createLoginLimiter({ now = Date.now, max = 5, windowMs = 15 * 60_000, lockMs = 15 * 60_000 } = {}) {
  const state = new Map();
  const entry = key => { let e = state.get(key); if (!e) { e = { fails: [], lockedUntil: 0, lockouts: 0 }; state.set(key, e); } return e; };
  return {
    check(key) {
      const e = entry(key), t = now();
      if (e.lockedUntil > t) return { allowed: false, retryAfterMs: e.lockedUntil - t };
      return { allowed: true, retryAfterMs: 0 };
    },
    fail(key) {
      const e = entry(key), t = now();
      e.fails = e.fails.filter(x => t - x < windowMs); e.fails.push(t);
      if (e.fails.length >= max) { e.lockedUntil = t + Math.min(lockMs * 2 ** e.lockouts, 24 * 3600_000); e.lockouts++; e.fails = []; }
    },
    succeed(key) { const e = entry(key); e.fails = []; e.lockouts = 0; },
  };
}
