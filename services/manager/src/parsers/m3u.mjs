// User M3U playlist parser, ported from apps/tv/src/live/user-m3u.ts (Lane B) for the Manager. The input
// is UNTRUSTED: hard byte/entry/line limits, a wall-clock budget, control characters rejected, directives
// ignored (never executed), URLs limited to https (or http to a private LAN host the user allowed) and
// userinfo credentials refused. Bad entries are skipped one by one with a reason.

export const M3U_LIMITS = Object.freeze({ bytes: 4 * 1024 * 1024, entries: 5000, lineChars: 4096, nameChars: 128, groupChars: 64, skippedReported: 500, timeMs: 2000 });

const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;

export function streamUrl(raw, allowPrivateHttp) {
  let u; try { u = new URL(String(raw).trim()); } catch { return null; }
  if (u.username || u.password || u.hash) return null;
  if (u.protocol === 'https:') return u.href;
  if (u.protocol === 'http:' && allowPrivateHttp && PRIVATE.test(u.hostname)) return u.href;
  return null;
}

function attr(line, name, max) {
  const m = new RegExp(`\\s${name}="([^"]{0,${max * 2}})"`).exec(line);
  const v = m?.[1]?.trim(); return v ? v.slice(0, max) : null;
}

/** @returns {{ok:true, channels, skipped, skippedTotal, truncated} | {ok:false, reason}} */
export function parseM3u(text, { allowPrivateHttp = false, limits = M3U_LIMITS, now = Date.now } = {}) {
  if (typeof text !== 'string') return { ok: false, reason: 'NOT_M3U' };
  if (text.length > limits.bytes) return { ok: false, reason: 'TOO_LARGE' };
  const deadline = now() + limits.timeMs;
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/);
  if (!/^#EXTM3U\b/.test(lines[0] ?? '')) return { ok: false, reason: 'NOT_M3U' };
  const channels = [], skipped = [], keys = new Set();
  let pending = null, truncated = false, skippedTotal = 0;
  const skip = (line, reason) => { skippedTotal++; if (skipped.length < limits.skippedReported) skipped.push({ line, reason }); };
  for (let i = 1; i < lines.length; i++) {
    if ((i & 1023) === 0 && now() > deadline) return { ok: false, reason: 'TIMEOUT' };
    const line = lines[i].trim();
    if (!line) continue;
    if (line.length > limits.lineChars || CONTROL.test(line)) { skip(i + 1, 'LINE'); if (!line.startsWith('#')) pending = null; continue; }
    if (line.startsWith('#EXTINF')) {
      if (pending) skip(pending.line, 'NO_URL');
      const comma = line.lastIndexOf(',');
      const name = (comma >= 0 ? line.slice(comma + 1) : '').replace(/[<>"']/g, '').trim().slice(0, limits.nameChars);
      const tvgId = attr(line, 'tvg-id', 80);
      const group = attr(line, 'group-title', limits.groupChars);
      pending = { line: i + 1, name: name || (attr(line, 'tvg-name', limits.nameChars) ?? '').replace(/[<>"']/g, ''),
        group: group ? group.replace(/[<>"']/g, '') || null : null, logo: attr(line, 'tvg-logo', 512),
        tvgId: tvgId && /^[\w.~@-]+$/.test(tvgId) ? tvgId : null };
      continue;
    }
    if (line.startsWith('#')) continue; // #EXTVLCOPT, #EXTGRP, #KODIPROP…: ignored, never executed.
    if (!pending) { skip(i + 1, 'NO_URL'); continue; }
    const entry = pending; pending = null;
    if (!entry.name) { skip(entry.line, 'NAME'); continue; }
    const url = streamUrl(line, allowPrivateHttp);
    if (!url) { skip(entry.line, 'URL'); continue; }
    const key = (entry.tvgId ?? `${entry.group ?? ''}/${entry.name}`).toLowerCase();
    if (keys.has(key)) { skip(entry.line, 'DUPLICATE'); continue; }
    if (channels.length >= limits.entries) { truncated = true; break; }
    keys.add(key);
    const logo = entry.logo && streamUrl(entry.logo, false);
    channels.push({ key, name: entry.name, group: entry.group, logo: logo && !new URL(logo).search ? logo : null, tvgId: entry.tvgId, url });
  }
  if (pending) skip(pending.line, 'NO_URL');
  if (!channels.length) return { ok: false, reason: 'EMPTY' };
  return { ok: true, channels, skipped, skippedTotal, truncated };
}
