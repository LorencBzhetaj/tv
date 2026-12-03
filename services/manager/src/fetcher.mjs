// Bounded, SSRF-guarded GET for imports the admin starts by hand. https only (http only to a private LAN
// host when the source allows it); every resolved address is checked inside the socket's lookup, so a
// DNS answer cannot swap in a blocked address after validation; loopback, link-local, multicast and
// reserved ranges are always refused; redirects are re-validated (max 3); size, decompressed size and
// time are capped. No cookies, no credentials in userinfo, nothing logged with its URL.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

function err(code) { const e = new Error(code); e.code = code; return e; }

function v4Parts(a) { return a.split('.').map(Number); }
/** 'private' = RFC1918/ULA (allowed only for LAN sources); 'blocked' = never; null = public. */
export function classifyAddress(address) {
  let a = address;
  if (net.isIPv6(a)) {
    const lower = a.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) a = mapped[1];
    else {
      if (lower === '::' || lower === '::1') return 'blocked';
      if (/^fe[89ab]/.test(lower) || /^ff/.test(lower) || lower.startsWith('2001:db8') || lower.startsWith('64:ff9b') || lower.startsWith('100::')) return 'blocked';
      if (/^f[cd]/.test(lower)) return 'private';
      return null;
    }
  }
  if (!net.isIPv4(a)) return 'blocked';
  const [x, y] = v4Parts(a);
  if (x === 0 || x === 127 || x >= 224 || (x === 169 && y === 254) || (x === 100 && y >= 64 && y <= 127) || (x === 192 && y === 0) || (x === 198 && (y === 18 || y === 19))) return 'blocked';
  if (x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168)) return 'private';
  return null;
}
const allowed = (cls, allowPrivate) => cls === null || (cls === 'private' && allowPrivate);

/** Validates a URL for fetching; returns a URL object or throws a coded error. */
export function checkFetchUrl(raw, { allowPrivate = false } = {}) {
  let u; try { u = new URL(raw); } catch { throw err('URL_INVALID'); }
  if (u.username || u.password) throw err('URL_USERINFO');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && allowPrivate)) throw err('URL_PROTOCOL');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost')) throw err('URL_BLOCKED_HOST');
  if (net.isIP(host)) {
    const cls = classifyAddress(host);
    if (!allowed(cls, allowPrivate)) throw err('URL_BLOCKED_HOST');
    if (u.protocol === 'http:' && cls !== 'private') throw err('URL_PROTOCOL');
  }
  return u;
}

function guardedLookup(allowPrivate, httpOnlyPrivate) {
  return (hostname, options, cb) => {
    dns.lookup(hostname, { all: true }, (e, addrs) => {
      if (e) return cb(e);
      for (const { address } of addrs) {
        const cls = classifyAddress(address);
        if (!allowed(cls, allowPrivate) || (httpOnlyPrivate && cls !== 'private')) return cb(err('URL_BLOCKED_HOST'));
      }
      if (options?.all) cb(null, addrs); else cb(null, addrs[0].address, addrs[0].family);
    });
  };
}

function getOnce(u, { allowPrivate, maxBytes, deadline }) {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === 'https:' ? https : http;
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(err('FETCH_TIMEOUT'));
    const req = mod.request(u, { method: 'GET', lookup: guardedLookup(allowPrivate, u.protocol === 'http:'), headers: { 'user-agent': 'LORI-Manager/0.1', accept: '*/*', 'accept-encoding': 'gzip' }, timeout: remaining });
    const timer = setTimeout(() => req.destroy(err('FETCH_TIMEOUT')), remaining);
    req.on('timeout', () => req.destroy(err('FETCH_TIMEOUT')));
    req.on('error', e => { clearTimeout(timer); reject(e.code && /^(URL_|FETCH_)/.test(e.code) ? e : err('FETCH_FAILED')); });
    req.on('response', res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); clearTimeout(timer); return resolve({ redirect: res.headers.location }); }
      if (res.statusCode !== 200) { res.resume(); clearTimeout(timer); return reject(err(`FETCH_HTTP_${res.statusCode}`)); }
      const declared = Number(res.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBytes) { req.destroy(); clearTimeout(timer); return reject(err('FETCH_TOO_LARGE')); }
      const chunks = []; let size = 0;
      res.on('data', c => { size += c.length; if (size > maxBytes) { req.destroy(err('FETCH_TOO_LARGE')); return; } chunks.push(c); });
      res.on('end', () => { clearTimeout(timer); resolve({ body: Buffer.concat(chunks), encoding: String(res.headers['content-encoding'] ?? '') }); });
      res.on('error', e => { clearTimeout(timer); reject(e.code === 'FETCH_TOO_LARGE' ? e : err('FETCH_FAILED')); });
    });
    req.end();
  });
}

/** Returns the body as UTF-8 text. Gzip (declared or by magic) is inflated with the same byte cap. */
export async function boundedFetchText(raw, { allowPrivate = false, maxBytes = 4 * 1024 * 1024, timeoutMs = 20000, maxRedirects = 3 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let u = checkFetchUrl(raw, { allowPrivate });
  for (let hop = 0; ; hop++) {
    const r = await getOnce(u, { allowPrivate, maxBytes, deadline });
    if (r.redirect) {
      if (hop >= maxRedirects) throw err('FETCH_REDIRECTS');
      let next; try { next = new URL(r.redirect, u); } catch { throw err('URL_INVALID'); }
      if (u.protocol === 'https:' && next.protocol !== 'https:') throw err('URL_PROTOCOL');
      u = checkFetchUrl(next.href, { allowPrivate }); continue;
    }
    let body = r.body;
    if (/gzip/i.test(r.encoding) || (body[0] === 0x1f && body[1] === 0x8b)) {
      try { body = zlib.gunzipSync(body, { maxOutputLength: maxBytes }); } catch (e) { throw err(e.code === 'ERR_BUFFER_TOO_LARGE' ? 'FETCH_TOO_LARGE' : 'FETCH_GZIP'); }
    }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(body); } catch { throw err('FETCH_NOT_UTF8'); }
  }
}
