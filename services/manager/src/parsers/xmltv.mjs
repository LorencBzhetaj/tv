// XMLTV guide validator for the Manager, ported from apps/tv/src/live/xmltv.ts. The input is UNTRUSTED:
// no DOM, no DTD/entity declarations, only the five XML entities and numeric references, hard size/count/
// length limits and a wall-clock budget. Unlike the TV parser it scans with indexOf rather than lazy
// regexes, so unclosed tags cannot make it quadratic. The Manager keeps the guide's channel list (for
// EPG mapping) and a validation report; programmes are counted and checked, not stored.

export const XMLTV_LIMITS = Object.freeze({ bytes: 16 * 1024 * 1024, channels: 5000, programmes: 200000, text: 512, tagChars: 4096, maxProgrammeMs: 24 * 3600 * 1000, quarantineReported: 200, timeMs: 5000 });

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function decodeText(raw, max = XMLTV_LIMITS.text) {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-z]{2,4});/g, (m, e) => {
      if (e[0] === '#') { const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ''; }
      return ENTITIES[e] ?? m;
    })
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}
function attr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag);
  return m ? decodeText(m[2] ?? m[3] ?? '') : null;
}
function child(body, name) {
  const open = body.indexOf(`<${name}`); if (open < 0) return '';
  const gt = body.indexOf('>', open); const close = body.indexOf(`</${name}>`, gt);
  return gt < 0 || close < 0 ? '' : decodeText(body.slice(gt + 1, close));
}

/** "YYYYMMDDhhmmss +hhmm" → UTC ms. A missing offset is ambiguous and returns 'NO_OFFSET'. */
export function parseXmltvTime(raw) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*(?:([+-])(\d{2})(\d{2})|(Z|UTC|GMT))?$/.exec(String(raw).trim());
  if (!m) return 'BAD_TIME';
  const [, y, mo, d, h, mi, s, sign, oh, om, z] = m;
  if (!sign && !z) return 'NO_OFFSET';
  const local = Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s ?? 0));
  const check = new Date(local);
  if (check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d || +h > 23 || +mi > 59 || +(s ?? 0) > 59) return 'BAD_TIME';
  if (z) return local;
  if (+oh > 14 || +om > 59) return 'BAD_TIME';
  return local - (+oh * 60 + +om) * 60000 * (sign === '-' ? -1 : 1);
}

/** Yields {tag, body} for each <name ...>...</name> element, linearly; stops at the first unclosed one. */
function* elements(text, name, tagChars) {
  const open = `<${name}`, close = `</${name}>`;
  let at = 0;
  for (;;) {
    let i = text.indexOf(open, at); if (i < 0) return;
    const after = text[i + open.length];
    if (after !== ' ' && after !== '>' && after !== '\t' && after !== '\n' && after !== '\r' && after !== '/') { at = i + open.length; continue; }
    const gt = text.indexOf('>', i); if (gt < 0) return;
    if (gt - i > tagChars) { yield { tag: null, body: '' }; at = gt + 1; continue; }
    const tag = text.slice(i + open.length, gt);
    if (tag.endsWith('/')) { yield { tag, body: '' }; at = gt + 1; continue; }
    const end = text.indexOf(close, gt); if (end < 0) return;
    yield { tag, body: text.slice(gt + 1, end) };
    at = end + close.length;
  }
}

export function parseXmltv(text, { limits = XMLTV_LIMITS, now = Date.now } = {}) {
  if (typeof text !== 'string') return { ok: false, reason: 'NOT_XMLTV' };
  if (text.length > limits.bytes) return { ok: false, reason: 'TOO_LARGE' };
  if (!/<tv[\s>]/.test(text) || /<!DOCTYPE[^>]*\[/i.test(text) || /<!ENTITY/i.test(text)) return { ok: false, reason: 'NOT_XMLTV' };
  const deadline = now() + limits.timeMs;
  const channels = [], seen = new Set(), quarantined = [], reasons = {};
  let truncated = false, n = 0;
  const q = (reason, channelId, raw = '') => { reasons[reason] = (reasons[reason] ?? 0) + 1; if (quarantined.length < limits.quarantineReported) quarantined.push({ reason, channelId: String(channelId).slice(0, 64), raw: String(raw).slice(0, 60) }); };
  for (const { tag, body } of elements(text, 'channel', limits.tagChars)) {
    if ((++n & 255) === 0 && now() > deadline) return { ok: false, reason: 'TIMEOUT' };
    if (tag === null) { q('TAG_TOO_LONG', ''); continue; }
    if (channels.length >= limits.channels) { truncated = true; break; }
    const id = attr(tag, 'id');
    if (!id || id.length > 128) { q('BAD_CHANNEL_ID', id ?? ''); continue; }
    if (seen.has(id)) { q('DUPLICATE_CHANNEL', id); continue; }
    seen.add(id); channels.push({ id, name: child(body, 'display-name') || id, programmes: 0 });
  }
  const byId = new Map(channels.map(c => [c.id, c]));
  const lastStop = new Map();
  let programmes = 0, accepted = 0, minStart = Infinity, maxStop = -Infinity;
  for (const { tag } of elements(text, 'programme', limits.tagChars)) {
    if ((++n & 255) === 0 && now() > deadline) return { ok: false, reason: 'TIMEOUT' };
    if (++programmes > limits.programmes) { truncated = true; q('LIMIT', ''); break; }
    if (tag === null) { q('TAG_TOO_LONG', ''); continue; }
    const channelId = attr(tag, 'channel') ?? '', startRaw = attr(tag, 'start') ?? '', stopRaw = attr(tag, 'stop') ?? '';
    const ch = byId.get(channelId);
    if (!ch) { q('UNKNOWN_CHANNEL', channelId); continue; }
    const start = parseXmltvTime(startRaw), stop = parseXmltvTime(stopRaw);
    if (start === 'NO_OFFSET' || stop === 'NO_OFFSET') { q('NO_OFFSET', channelId, startRaw); continue; }
    if (start === 'BAD_TIME' || stop === 'BAD_TIME') { q('BAD_TIME', channelId, startRaw); continue; }
    if (stop <= start) { q('STOP_BEFORE_START', channelId, startRaw); continue; }
    if (stop - start > limits.maxProgrammeMs) { q('TOO_LONG', channelId, startRaw); continue; }
    // Input order is usually per channel and chronological; an earlier start than the last stop overlaps.
    if (start < (lastStop.get(channelId) ?? -Infinity)) { q('OVERLAP', channelId, startRaw); continue; }
    lastStop.set(channelId, stop); ch.programmes++; accepted++;
    if (start < minStart) minStart = start; if (stop > maxStop) maxStop = stop;
  }
  return { ok: true, channels, programmes: accepted, quarantined, quarantineCounts: reasons, truncated,
    range: accepted ? { from: new Date(minStart).toISOString(), to: new Date(maxStop).toISOString() } : null };
}
