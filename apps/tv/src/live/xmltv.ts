// XMLTV guide parser (M4, FINAL-ARCHITECTURE M12; AC-LIVE-4, T03-03). The input is UNTRUSTED: no DOM,
// no entity expansion beyond the five XML entities and numeric references, hard size/count/length
// limits, and times accepted only with an explicit UTC offset. Anything ambiguous is quarantined,
// not guessed. Output is a 48 h window in UTC; display converts to the TV's timezone.

export interface GuideChannel { id: string; name: string }
export interface GuideProgramme { channelId: string; startMs: number; stopMs: number; title: string; description: string }
export interface Quarantined { reason: 'NO_OFFSET' | 'BAD_TIME' | 'STOP_BEFORE_START' | 'OVERLAP' | 'UNKNOWN_CHANNEL' | 'TOO_LONG' | 'LIMIT'; channelId: string; raw: string }
export interface GuideResult { ok: true; channels: GuideChannel[]; programmes: GuideProgramme[]; quarantined: Quarantined[]; truncated: boolean }
export type GuideParse = GuideResult | { ok: false; reason: 'TOO_LARGE' | 'NOT_XMLTV' };

export const XMLTV_LIMITS = Object.freeze({
  bytes: 2 * 1024 * 1024, channels: 2000, programmes: 20000, text: 512, windowMs: 48 * 3600 * 1000, maxProgrammeMs: 24 * 3600 * 1000,
});

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decode(raw: string): string {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-z]{2,4});/g, (m, e: string) => {
      if (e[0] === '#') { const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ''; }
      return ENTITIES[e] ?? m;
    })
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, XMLTV_LIMITS.text);
}
function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag);
  return m ? decode(m[2] ?? m[3] ?? '') : null;
}
function child(body: string, name: string): string {
  const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(body);
  return m ? decode(m[1]!) : '';
}

/** "YYYYMMDDhhmmss +hhmm" → UTC ms. A missing offset is ambiguous and returns 'NO_OFFSET'. */
export function parseXmltvTime(raw: string): number | 'NO_OFFSET' | 'BAD_TIME' {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*(?:([+-])(\d{2})(\d{2})|(Z|UTC|GMT))?$/.exec(raw.trim());
  if (!m) return 'BAD_TIME';
  const [, y, mo, d, h, mi, s, sign, oh, om, z] = m;
  if (!sign && !z) return 'NO_OFFSET';
  const local = Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +(s ?? 0));
  const check = new Date(local);
  if (check.getUTCMonth() !== +mo! - 1 || check.getUTCDate() !== +d! || +h! > 23 || +mi! > 59 || +(s ?? 0) > 59) return 'BAD_TIME';
  if (z) return local;
  if (+oh! > 14 || +om! > 59) return 'BAD_TIME';
  const offset = (+oh! * 60 + +om!) * 60000 * (sign === '-' ? -1 : 1);
  return local - offset;
}

export function parseXmltv(text: string, nowMs: number, knownChannels?: ReadonlySet<string>): GuideParse {
  if (typeof text !== 'string' || text.length > XMLTV_LIMITS.bytes) return { ok: false, reason: 'TOO_LARGE' };
  if (!/<tv[\s>]/.test(text) || /<!DOCTYPE[^>]*\[/i.test(text) || /<!ENTITY/i.test(text)) return { ok: false, reason: 'NOT_XMLTV' };
  const channels: GuideChannel[] = [], seen = new Set<string>(), quarantined: Quarantined[] = [];
  let truncated = false;
  for (const m of text.matchAll(/<channel\b([^>]*)>([\s\S]*?)<\/channel>/g)) {
    if (channels.length >= XMLTV_LIMITS.channels) { truncated = true; break; }
    const id = attr(m[1]!, 'id');
    if (!id || seen.has(id)) continue;
    seen.add(id); channels.push({ id, name: child(m[2]!, 'display-name') || id });
  }
  const allowed = knownChannels ?? seen, from = nowMs - 3 * 3600 * 1000, until = nowMs + XMLTV_LIMITS.windowMs;
  const byChannel = new Map<string, GuideProgramme[]>();
  let count = 0;
  for (const m of text.matchAll(/<programme\b([^>]*)>([\s\S]*?)<\/programme>/g)) {
    if (++count > XMLTV_LIMITS.programmes) { truncated = true; quarantined.push({ reason: 'LIMIT', channelId: '', raw: '' }); break; }
    const channelId = attr(m[1]!, 'channel') ?? '', startRaw = attr(m[1]!, 'start') ?? '', stopRaw = attr(m[1]!, 'stop') ?? '';
    const q = (reason: Quarantined['reason']) => { if (quarantined.length < 200) quarantined.push({ reason, channelId: channelId.slice(0, 64), raw: `${startRaw.slice(0, 24)}–${stopRaw.slice(0, 24)}` }); };
    if (!allowed.has(channelId)) { q('UNKNOWN_CHANNEL'); continue; }
    const start = parseXmltvTime(startRaw), stop = parseXmltvTime(stopRaw);
    if (start === 'NO_OFFSET' || stop === 'NO_OFFSET') { q('NO_OFFSET'); continue; }
    if (start === 'BAD_TIME' || stop === 'BAD_TIME') { q('BAD_TIME'); continue; }
    if (stop <= start) { q('STOP_BEFORE_START'); continue; }
    if (stop - start > XMLTV_LIMITS.maxProgrammeMs) { q('TOO_LONG'); continue; }
    if (stop <= from || start >= until) continue;
    const list = byChannel.get(channelId) ?? []; byChannel.set(channelId, list);
    list.push({ channelId, startMs: start, stopMs: stop, title: child(m[2]!, 'title') || '—', description: child(m[2]!, 'desc') });
  }
  const programmes: GuideProgramme[] = [];
  for (const [channelId, list] of byChannel) {
    list.sort((a, b) => a.startMs - b.startMs || a.stopMs - b.stopMs);
    let lastStop = -Infinity;
    for (const p of list) {
      if (p.startMs < lastStop) { if (quarantined.length < 200) quarantined.push({ reason: 'OVERLAP', channelId, raw: new Date(p.startMs).toISOString() }); continue; }
      programmes.push(p); lastStop = p.stopMs;
    }
  }
  return { ok: true, channels, programmes, quarantined, truncated };
}

/** Now/Next for one channel at `nowMs` (programmes already validated and sorted per channel). */
/** Largest guide time offset the owner may set per source (a provider whose guide is in the wrong time zone). */
export const GUIDE_OFFSET_MAX_MIN = 14 * 60;
/** Moves every programme by `minutes` (package 3, W4). Out-of-range or non-integer offsets leave the guide unchanged. */
export function shiftGuide(guide: GuideResult, minutes: number): GuideResult {
  if (!Number.isInteger(minutes) || minutes === 0 || Math.abs(minutes) > GUIDE_OFFSET_MAX_MIN) return guide;
  const d = minutes * 60000;
  return { ...guide, programmes: guide.programmes.map(p => ({ ...p, startMs: p.startMs + d, stopMs: p.stopMs + d })) };
}

export function nowNext(programmes: readonly GuideProgramme[], channelId: string, nowMs: number): { now: GuideProgramme | null; next: GuideProgramme | null } {
  const list = programmes.filter(p => p.channelId === channelId).sort((a, b) => a.startMs - b.startMs);
  const now = list.find(p => p.startMs <= nowMs && nowMs < p.stopMs) ?? null;
  const next = list.find(p => p.startMs >= (now ? now.stopMs : nowMs)) ?? null;
  return { now, next };
}
