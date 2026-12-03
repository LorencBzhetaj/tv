// Relay state: TVs, pairing codes, phone sessions and live TV listeners. Memory only, by design:
// a restart drops every pairing (the TV asks for a new code). Secrets are stored as SHA-256 hashes
// and compared in constant time. No I/O here; the clock and randomness are injectable for tests.
import crypto from 'node:crypto';
import { CODE_ALPHABET, CODE_LENGTH } from './schema.mjs';

export const DEFAULTS = Object.freeze({
  codeTtlMs: 5 * 60_000,        // pairing code
  pendingTtlMs: 2 * 60_000,     // phone waits this long for the TV's on-screen confirmation
  sessionTtlMs: 8 * 3600_000,   // paired phone session (absolute; re-pair after)
  tvTtlMs: 24 * 3600_000,       // TV registration (absolute; the TV re-registers)
  ticketTtlMs: 30_000,          // single-use SSE ticket
  maxTvs: 200,
  maxSessionsPerTv: 4,
  maxListenersPerTv: 2,
});

const hash = s => crypto.createHash('sha256').update(s, 'utf8').digest();
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);

export function createRelayState(options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  const now = cfg.now ?? (() => Date.now());
  const random = cfg.randomBytes ?? (n => crypto.randomBytes(n));
  const tvs = new Map();       // tvId -> tv
  const sessions = new Map();  // sessionId -> session
  const tickets = new Map();   // ticketId -> { hash, tvId, expiresAt }

  const id = () => random(9).toString('base64url');
  /** `<prefix>.<id>.<secret>`: the id selects the record, the secret is compared by hash. */
  function mint(prefix) { const rid = id(); const secret = random(32).toString('base64url'); return { rid, token: `${prefix}.${rid}.${secret}`, digest: hash(secret) }; }
  function parse(token, prefix) {
    if (typeof token !== 'string' || token.length > 120) return null;
    const p = token.split('.');
    if (p.length !== 3 || p[0] !== prefix || !/^[A-Za-z0-9_-]{8,20}$/.test(p[1]) || !/^[A-Za-z0-9_-]{40,50}$/.test(p[2])) return null;
    return { rid: p[1], digest: hash(p[2]) };
  }
  function newCode() {
    // 256 % 32 === 0, so byte % 32 is uniform over the alphabet (no modulo bias).
    const bytes = random(CODE_LENGTH);
    let code = '';
    for (const b of bytes) code += CODE_ALPHABET[b % CODE_ALPHABET.length];
    return code;
  }
  function emit(tv, event, data) { for (const l of tv.listeners) { try { l(event, data); } catch { /* a broken stream is removed by its owner */ } } }

  function endSession(s, reason) {
    if (!sessions.delete(s.id)) return;
    const tv = tvs.get(s.tvId);
    if (tv) { tv.sessions.delete(s.id); emit(tv, 'session-ended', { sessionId: s.id, reason }); }
  }
  function dropTv(tv, reason) {
    for (const sid of [...tv.sessions]) { const s = sessions.get(sid); if (s) endSession(s, reason); }
    for (const l of tv.listeners) { try { l('closed', { reason }); } catch { /* ignore */ } }
    tv.listeners.clear();
    tvs.delete(tv.id);
  }

  function sweep() {
    const t = now();
    for (const tv of [...tvs.values()]) {
      if (tv.expiresAt <= t) { dropTv(tv, 'expired'); continue; }
      if (tv.code && tv.code.expiresAt <= t) tv.code = null;
    }
    for (const s of [...sessions.values()]) {
      if (s.status === 'pending' && s.pendingUntil <= t) endSession(s, 'not-confirmed');
      else if (s.expiresAt <= t) endSession(s, 'expired');
    }
    for (const [k, v] of tickets) if (v.expiresAt <= t) tickets.delete(k);
  }

  function issueCode(tv) {
    const code = newCode();
    tv.code = { digest: hash(code), expiresAt: now() + cfg.codeTtlMs };
    return { code, codeExpiresAt: tv.code.expiresAt };
  }

  return {
    config: cfg,
    sweep,
    registerTv(name) {
      sweep();
      if (tvs.size >= cfg.maxTvs) return { ok: false, reason: 'CAPACITY' };
      const m = mint('tv');
      const tv = { id: m.rid, digest: m.digest, name, expiresAt: now() + cfg.tvTtlMs, code: null, sessions: new Set(), listeners: new Set(), results: new Map() };
      tvs.set(tv.id, tv);
      return { ok: true, tvId: tv.id, tvToken: m.token, tvExpiresAt: tv.expiresAt, ...issueCode(tv) };
    },
    authTv(token) {
      const p = parse(token, 'tv'); if (!p) return null;
      const tv = tvs.get(p.rid);
      if (!tv || !same(tv.digest, p.digest) || tv.expiresAt <= now()) return null;
      return tv;
    },
    newCode(tv) { return issueCode(tv); },
    cancelCode(tv) { tv.code = null; },
    logoutTv(tv) { dropTv(tv, 'tv-logout'); },

    /** Phone submits a code. Every active code is compared (constant time each); a match is single-use. */
    submitCode(code, deviceName) {
      sweep();
      const digest = hash(code);
      let match = null;
      for (const tv of tvs.values()) if (tv.code && same(tv.code.digest, digest)) match = tv;
      if (!match) return { ok: false, reason: 'INVALID_CODE' };
      match.code = null;
      if (match.sessions.size >= cfg.maxSessionsPerTv) return { ok: false, reason: 'TOO_MANY_SESSIONS' };
      const m = mint('ph');
      const t = now();
      const s = { id: m.rid, digest: m.digest, tvId: match.id, deviceName, status: 'pending', pendingUntil: t + cfg.pendingTtlMs, expiresAt: t + cfg.pendingTtlMs, seq: 0 };
      sessions.set(s.id, s); match.sessions.add(s.id);
      emit(match, 'pair-request', { sessionId: s.id, deviceName, expiresAt: s.pendingUntil });
      return { ok: true, sessionToken: m.token, sessionId: s.id, status: s.status, expiresAt: s.expiresAt };
    },
    /** The TV's on-screen answer. Only a pending session of this TV can be decided. */
    decide(tv, sessionId, allow) {
      sweep();
      const s = typeof sessionId === 'string' ? sessions.get(sessionId) : undefined;
      if (!s || s.tvId !== tv.id || s.status !== 'pending') return { ok: false, reason: 'NOT_PENDING' };
      if (!allow) { endSession(s, 'denied'); return { ok: true, status: 'denied' }; }
      s.status = 'active'; s.expiresAt = now() + cfg.sessionTtlMs;
      return { ok: true, status: 'active', expiresAt: s.expiresAt };
    },
    revoke(tv, sessionId) {
      const ids = sessionId === undefined ? [...tv.sessions] : [sessionId];
      let n = 0;
      for (const sid of ids) { const s = sessions.get(sid); if (s && s.tvId === tv.id) { endSession(s, 'revoked'); n++; } }
      return n;
    },
    listSessions(tv) {
      sweep();
      return [...tv.sessions].map(sid => sessions.get(sid)).filter(Boolean).map(s => ({ sessionId: s.id, deviceName: s.deviceName, status: s.status, expiresAt: s.expiresAt }));
    },

    authPhone(token) {
      const p = parse(token, 'ph'); if (!p) return null;
      const s = sessions.get(p.rid);
      if (!s || !same(s.digest, p.digest)) return null;
      sweep();
      return sessions.has(s.id) ? s : null;
    },
    tvOf(session) { return tvs.get(session.tvId) ?? null; },
    unpair(session) { endSession(session, 'phone-unpaired'); },

    /** Forwards a validated command. Rejected unless the session is active and the TV is listening. */
    command(session, msg) {
      sweep();
      if (!sessions.has(session.id)) return { ok: false, reason: 'NO_SESSION' };
      if (session.status !== 'active') return { ok: false, reason: 'NOT_CONFIRMED' };
      const tv = tvs.get(session.tvId);
      if (!tv || tv.listeners.size === 0) return { ok: false, reason: 'TV_OFFLINE' };
      const commandId = ++session.seq;
      emit(tv, 'command', { sessionId: session.id, id: commandId, msg });
      return { ok: true, id: commandId };
    },
    putResults(tv, sessionId, query, items) {
      const s = sessions.get(sessionId);
      if (!s || s.tvId !== tv.id || s.status !== 'active') return false;
      tv.results.set(sessionId, { query, items, at: now() });
      return true;
    },
    getResults(session) { return tvs.get(session.tvId)?.results.get(session.id) ?? null; },

    /** Single-use ticket so a browser EventSource (no custom headers) can open the stream. */
    issueTicket(tv) {
      sweep();
      const m = mint('tk');
      tickets.set(m.rid, { digest: m.digest, tvId: tv.id, expiresAt: now() + cfg.ticketTtlMs });
      return { ticket: m.token, expiresAt: now() + cfg.ticketTtlMs };
    },
    redeemTicket(token) {
      const p = parse(token, 'tk'); if (!p) return null;
      const t = tickets.get(p.rid);
      if (!t || !same(t.digest, p.digest)) return null;
      tickets.delete(p.rid);
      if (t.expiresAt <= now()) return null;
      return tvs.get(t.tvId) ?? null;
    },
    /** Adds a listener; the oldest is closed when the per-TV limit is reached. Returns a remover. */
    listen(tv, listener) {
      if (tv.listeners.size >= cfg.maxListenersPerTv) {
        const oldest = tv.listeners.values().next().value;
        tv.listeners.delete(oldest);
        try { oldest('closed', { reason: 'replaced' }); } catch { /* ignore */ }
      }
      tv.listeners.add(listener);
      return () => { tv.listeners.delete(listener); };
    },
    stats() { return { tvs: tvs.size, sessions: sessions.size, tickets: tickets.size }; },
  };
}
