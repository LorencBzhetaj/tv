// User-lane (Lane B) M3U playlists (M4/M5; T03-01). Real playlists carry group-title, tvg-logo,
// tvg-name, missing tvg-id and player directives, so unlike the strict Lane A importer
// (content/live-m3u.ts) this parser skips bad entries one by one and reports why. It stays bounded
// and treats everything as untrusted: hard size/entry/line limits, control characters rejected,
// URLs limited to https (or http on a private LAN host the user approved), credentials in userinfo
// refused, and nothing here is ever logged with its URL (use providers/xtream.ts redact()).

export const USER_M3U_LIMITS = Object.freeze({ bytes: 4 * 1024 * 1024, entries: 5000, lineChars: 4096, nameChars: 128, groupChars: 64 });
export interface UserChannel { key: string; name: string; group: string | null; logo: string | null; tvgId: string | null; url: string }
export interface SkippedEntry { line: number; reason: 'NO_URL' | 'URL' | 'NAME' | 'DUPLICATE' | 'LINE' }
export type UserM3uResult = { ok: true; channels: UserChannel[]; skipped: SkippedEntry[]; truncated: boolean } | { ok: false; reason: 'TOO_LARGE' | 'NOT_M3U' | 'EMPTY' };

const PRIVATE = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/;

export function userStreamUrl(raw: string, allowPrivateHttp: boolean): string | null {
  let u: URL; try { u = new URL(raw.trim()); } catch { return null; }
  if (u.username || u.password || u.hash) return null;
  if (u.protocol === 'https:') return u.href;
  if (u.protocol === 'http:' && allowPrivateHttp && PRIVATE.test(u.hostname)) return u.href;
  return null;
}
function attr(line: string, name: string, max: number): string | null {
  const m = new RegExp(`\\s${name}="([^"]{0,${max * 2}})"`).exec(line);
  const v = m?.[1]?.trim(); return v ? v.slice(0, max) : null;
}

export function parseUserM3u(text: string, o: { allowPrivateHttp: boolean }): UserM3uResult {
  if (typeof text !== 'string' || text.length > USER_M3U_LIMITS.bytes) return { ok: false, reason: 'TOO_LARGE' };
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  if (!/^#EXTM3U\b/.test(lines[0] ?? '')) return { ok: false, reason: 'NOT_M3U' };
  const channels: UserChannel[] = [], skipped: SkippedEntry[] = [], keys = new Set<string>();
  let pending: { line: number; name: string; group: string | null; logo: string | null; tvgId: string | null } | null = null, truncated = false;
  const skip = (line: number, reason: SkippedEntry['reason']) => { if (skipped.length < 500) skipped.push({ line, reason }); };
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line) continue;
    if (line.length > USER_M3U_LIMITS.lineChars || CONTROL.test(line)) { skip(i + 1, 'LINE'); if (!line.startsWith('#')) pending = null; continue; }
    if (line.startsWith('#EXTINF')) {
      if (pending) skip(pending.line, 'NO_URL');
      const comma = line.lastIndexOf(','), name = (comma >= 0 ? line.slice(comma + 1) : '').replace(/[<>]/g, '').trim().slice(0, USER_M3U_LIMITS.nameChars);
      const tvgId = attr(line, 'tvg-id', 80);
      pending = { line: i + 1, name: name || attr(line, 'tvg-name', USER_M3U_LIMITS.nameChars) || '', group: attr(line, 'group-title', USER_M3U_LIMITS.groupChars), logo: attr(line, 'tvg-logo', 512), tvgId: tvgId && /^[\w.~-]+$/.test(tvgId) ? tvgId : null };
      continue;
    }
    if (line.startsWith('#')) continue; // #EXTVLCOPT, #EXTGRP, #KODIPROP…: ignored, never executed.
    if (!pending) { skip(i + 1, 'NO_URL'); continue; }
    const entry = pending; pending = null;
    if (!entry.name) { skip(entry.line, 'NAME'); continue; }
    const url = userStreamUrl(line, o.allowPrivateHttp);
    if (!url) { skip(entry.line, 'URL'); continue; }
    const key = entry.tvgId ?? `${entry.group ?? ''}/${entry.name}`.toLowerCase();
    if (keys.has(key)) { skip(entry.line, 'DUPLICATE'); continue; }
    if (channels.length >= USER_M3U_LIMITS.entries) { truncated = true; break; }
    keys.add(key);
    const logo = entry.logo && userStreamUrl(entry.logo, false);
    channels.push({ key, name: entry.name, group: entry.group, logo: logo ?? null, tvgId: entry.tvgId, url });
  }
  if (pending) skip(pending.line, 'NO_URL');
  if (!channels.length) return { ok: false, reason: 'EMPTY' };
  return { ok: true, channels, skipped, truncated };
}
