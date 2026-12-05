// Strict schemas for everything a phone or TV sends to the relay. Anything not listed is refused:
// unknown types, extra or missing keys, wrong types, oversized or control-character text.
// Send to TV carries a catalog WorkKey only, never a URL (LORI Cast scope, CLAUDE.md).

export const NAV_KEYS = Object.freeze(['up', 'down', 'left', 'right', 'ok', 'back', 'home']);
export const PLAYBACK_ACTIONS = Object.freeze(['play', 'pause', 'stop', 'seek', 'ch+', 'ch-']);
export const RESULT_KINDS = Object.freeze(['movie', 'series', 'episode', 'channel']);
export const MAX_QUERY = 80;
export const MAX_NAME = 40;
export const MAX_TITLE = 120;
export const MAX_RESULTS = 20;
export const MAX_SEEK_SECONDS = 3600;
export const SOURCE_KINDS = Object.freeze(['m3u', 'xtream']);
export const MAX_URL = 2048;
export const MAX_SECRET = 128;
// LORI Cast Gallery/Local File (PREPARATION, docs/LORI_CAST_GALLERY_ARCHITECTURE.md option B). Shapes only: the relay
// carries the offer and WebRTC signalling (never media). Not reachable from the TV until F1–F6 and DEC-24 approval.
export const CAST_FILE_MIME = Object.freeze(['video/mp4', 'video/quicktime']);
export const MAX_CAST_FILE_BYTES = 1024 * 1024 * 1024;
export const MAX_CAST_FILE_NAME = 80;
export const MAX_SIGNAL = 16 * 1024;
export const SIGNAL_KINDS = Object.freeze(['sdp-offer', 'ice']);
// Passwords may hold any printable character; only controls and bidi/line separators are refused.
const UNSAFE_SECRET = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const secret = v => typeof v === 'string' && v.length >= 1 && v.length <= MAX_SECRET && !UNSAFE_SECRET.test(v) ? v : null;
/** http(s) URL without userinfo or fragment, at most MAX_URL characters. The TV applies its own, stricter rules. */
function sourceUrl(v, originOnly) {
  if (typeof v !== 'string' || v.length > MAX_URL || UNSAFE_TEXT.test(v)) return null;
  let u; try { u = new URL(v); } catch { return null; }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || u.hash) return null;
  if (originOnly) return u.pathname === '/' && !u.search ? u.origin : null;
  return u.href;
}

const isPlain = x => x !== null && typeof x === 'object' && !Array.isArray(x) && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const keysAre = (x, allowed) => { const k = Object.keys(x); return k.length === allowed.length && allowed.every(a => Object.hasOwn(x, a)); };
// C0/C1 controls, line/paragraph separators and bidi overrides/isolates are refused in any text.
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;

/** Normalised, trimmed text of 1..max code points, or null. */
export function cleanText(value, max) {
  if (typeof value !== 'string' || value.length > max * 4) return null;
  const text = value.normalize('NFC').trim();
  if (!text || [...text].length > max || UNSAFE_TEXT.test(text)) return null;
  return text;
}

// Port of apps/tv/src/identity/work-key.ts parseWorkKey (parity is tested from the TV suite).
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,80}$/;
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
const segment = v => typeof v === 'string' && SEGMENT.test(v) && !RESERVED.has(v);
const int = x => /^(0|[1-9]\d{0,9})$/.test(x);
export function isWorkKey(key) {
  if (typeof key !== 'string' || key.length > 200) return false;
  const p = key.split(':');
  const kind = { m: 'movie', s: 'series', e: 'episode', c: 'channel' }[p[0] ?? ''];
  if (!kind) return false;
  if (p[1] === 'tmdb') {
    if (kind === 'episode') return p.length === 5 && p.slice(2).every(int) && Number(p[2]) > 0 && Number(p[4]) > 0;
    if (kind === 'movie' || kind === 'series') return p.length === 3 && int(p[2] ?? '') && Number(p[2]) > 0;
    return false;
  }
  if (p[1] === 'p' && kind !== 'channel') return p.length === 4 && segment(p[2]) && segment(p[3]);
  if (kind === 'channel' && p[1] === 'user') return p.length === 4 && segment(p[2]) && segment(p[3]);
  if (kind === 'channel') return p.length === 3 && segment(p[1]) && segment(p[2]);
  return false;
}

const fail = reason => ({ ok: false, reason });

/** Phone → TV command. Returns a fresh, frozen object holding only validated fields. */
export function validateCommand(x) {
  if (!isPlain(x) || typeof x.type !== 'string') return fail('SCHEMA');
  switch (x.type) {
    case 'nav':
      if (!keysAre(x, ['type', 'key']) || !NAV_KEYS.includes(x.key)) return fail('SCHEMA');
      return { ok: true, msg: Object.freeze({ type: 'nav', key: x.key }) };
    case 'playback': {
      if (!PLAYBACK_ACTIONS.includes(x.action)) return fail('SCHEMA');
      if (x.action === 'seek') {
        if (!keysAre(x, ['type', 'action', 'seconds']) || !Number.isSafeInteger(x.seconds) || x.seconds === 0 || Math.abs(x.seconds) > MAX_SEEK_SECONDS) return fail('SCHEMA');
        return { ok: true, msg: Object.freeze({ type: 'playback', action: 'seek', seconds: x.seconds }) };
      }
      if (!keysAre(x, ['type', 'action'])) return fail('SCHEMA');
      return { ok: true, msg: Object.freeze({ type: 'playback', action: x.action }) };
    }
    case 'search': {
      if (!keysAre(x, ['type', 'query'])) return fail('SCHEMA');
      const query = cleanText(x.query, MAX_QUERY);
      return query ? { ok: true, msg: Object.freeze({ type: 'search', query }) } : fail('SCHEMA');
    }
    case 'send':
      if (!keysAre(x, ['type', 'workKey']) || !isWorkKey(x.workKey)) return fail('SCHEMA');
      return { ok: true, msg: Object.freeze({ type: 'send', workKey: x.workKey }) };
    case 'open':
      // Direct navigation to a title's Details on the TV (no playback change). A WorkKey only.
      if (!keysAre(x, ['type', 'workKey']) || !isWorkKey(x.workKey)) return fail('SCHEMA');
      return { ok: true, msg: Object.freeze({ type: 'open', workKey: x.workKey }) };
    case 'cast-file': {
      // One chosen file: base name only (no path), size, MIME, optional duration. The TV re-checks and asks first.
      const withDuration = keysAre(x, ['type', 'name', 'size', 'mime', 'durationS']);
      if (!withDuration && !keysAre(x, ['type', 'name', 'size', 'mime'])) return fail('SCHEMA');
      const name = cleanText(x.name, MAX_CAST_FILE_NAME);
      if (!name || /[\\/]/.test(name) || !Number.isSafeInteger(x.size) || x.size < 1 || x.size > MAX_CAST_FILE_BYTES || !CAST_FILE_MIME.includes(x.mime)) return fail('SCHEMA');
      if (withDuration && (typeof x.durationS !== 'number' || !Number.isFinite(x.durationS) || x.durationS < 0 || x.durationS > 3 * 3600)) return fail('SCHEMA');
      return { ok: true, msg: Object.freeze({ type: 'cast-file', name, size: x.size, mime: x.mime, ...(withDuration ? { durationS: x.durationS } : {}) }) };
    }
    case 'cast-file-signal': {
      // WebRTC signalling for an accepted cast-file (SDP offer / ICE candidate), bounded; never logged.
      if (!keysAre(x, ['type', 'kind', 'data']) || !SIGNAL_KINDS.includes(x.kind) || typeof x.data !== 'string' || !x.data || x.data.length > MAX_SIGNAL || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x.data)) return fail('SCHEMA');
      return { ok: true, msg: Object.freeze({ type: 'cast-file-signal', kind: x.kind, data: x.data }) };
    }
    case 'cast-url': {
      // LORI Cast stage 2: one direct https media URL. The relay only checks shape; the TV applies the SSRF
      // rules and its own media-origin approval, and asks on screen before anything plays.
      if (!keysAre(x, ['type', 'url'])) return fail('SCHEMA');
      const url = sourceUrl(x.url, false);
      return url && url.startsWith('https:') ? { ok: true, msg: Object.freeze({ type: 'cast-url', url }) } : fail('SCHEMA');
    }
    case 'add-source': {
      // Add a source from the phone (roadmap item 10). The TV asks before saving; secrets are forwarded
      // once, never stored or logged here, and never sent back to any phone.
      if (!SOURCE_KINDS.includes(x.kind)) return fail('SCHEMA');
      const name = cleanText(x.name, MAX_NAME);
      if (!name) return fail('SCHEMA');
      if (x.kind === 'm3u') {
        const url = keysAre(x, ['type', 'kind', 'name', 'url']) ? sourceUrl(x.url, false) : null;
        return url ? { ok: true, msg: Object.freeze({ type: 'add-source', kind: 'm3u', name, url }) } : fail('SCHEMA');
      }
      if (!keysAre(x, ['type', 'kind', 'name', 'server', 'username', 'password'])) return fail('SCHEMA');
      const server = sourceUrl(x.server, true), username = secret(x.username), password = secret(x.password);
      return server && username && password ? { ok: true, msg: Object.freeze({ type: 'add-source', kind: 'xtream', name, server, username, password }) } : fail('SCHEMA');
    }
    default: return fail('SCHEMA');
  }
}

/** TV → phone search results (titles only; never URLs or artwork links). */
export function validateResults(x) {
  if (!isPlain(x) || !keysAre(x, ['sessionId', 'query', 'items']) || typeof x.sessionId !== 'string' || !Array.isArray(x.items) || x.items.length > MAX_RESULTS) return fail('SCHEMA');
  const query = cleanText(x.query, MAX_QUERY);
  if (!query) return fail('SCHEMA');
  const items = [];
  for (const it of x.items) {
    if (!isPlain(it) || !keysAre(it, ['workKey', 'title', 'year', 'kind']) || !isWorkKey(it.workKey) || !RESULT_KINDS.includes(it.kind)) return fail('SCHEMA');
    if (!(it.year === null || (Number.isSafeInteger(it.year) && it.year >= 1800 && it.year <= 2200))) return fail('SCHEMA');
    const title = cleanText(it.title, MAX_TITLE);
    if (!title) return fail('SCHEMA');
    items.push(Object.freeze({ workKey: it.workKey, title, year: it.year, kind: it.kind }));
  }
  return { ok: true, sessionId: x.sessionId, query, items: Object.freeze(items) };
}

/** `{ only: [...] }` objects with optional string fields, e.g. `{ name }` or `{ code, deviceName }`. */
export function validateFields(x, required, optional = []) {
  if (!isPlain(x)) return null;
  const keys = Object.keys(x);
  if (!required.every(k => Object.hasOwn(x, k)) || !keys.every(k => required.includes(k) || optional.includes(k))) return null;
  return x;
}

/** Pairing code: 8 symbols from an alphabet without 0/O/1/I; dashes and spaces are ignored. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 8;
export function normalizeCode(value) {
  if (typeof value !== 'string' || value.length > 20) return null;
  const code = value.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== CODE_LENGTH || [...code].some(c => !CODE_ALPHABET.includes(c))) return null;
  return code;
}
