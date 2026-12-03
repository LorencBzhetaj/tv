// Xtream Codes player_api responses (get_live_categories, get_live_streams), UNTRUSTED. Only ids, names,
// groups, EPG ids and https logos are kept. Stream URLs are never built here: an Xtream stream URL embeds
// the account credentials, so the catalog stores only `xtream:<stream_id>` and the TV builds the URL from
// its own credential store.

export const XTREAM_LIMITS = Object.freeze({ bytes: 8 * 1024 * 1024, streams: 5000, categories: 1000, nameChars: 128, groupChars: 64 });
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069<>"']/g;
const text = (v, max) => typeof v === 'string' || typeof v === 'number' ? String(v).replace(CONTROL, '').trim().slice(0, max) : '';

function parseJson(raw) {
  if (typeof raw !== 'string') return null;
  if (raw.length > XTREAM_LIMITS.bytes) return 'TOO_LARGE';
  try { return JSON.parse(raw); } catch { return null; }
}

export function parseXtream(categoriesRaw, streamsRaw) {
  const cats = parseJson(categoriesRaw), streams = parseJson(streamsRaw);
  if (cats === 'TOO_LARGE' || streams === 'TOO_LARGE') return { ok: false, reason: 'TOO_LARGE' };
  if (!Array.isArray(streams)) return { ok: false, reason: 'NOT_XTREAM' };
  const groups = new Map();
  for (const c of Array.isArray(cats) ? cats.slice(0, XTREAM_LIMITS.categories) : []) {
    const id = text(c?.category_id, 16), name = text(c?.category_name, XTREAM_LIMITS.groupChars);
    if (/^\d{1,12}$/.test(id) && name) groups.set(id, name);
  }
  const channels = [], skipped = [], keys = new Set();
  let truncated = false, skippedTotal = 0;
  const skip = (line, reason) => { skippedTotal++; if (skipped.length < 500) skipped.push({ line, reason }); };
  for (let i = 0; i < streams.length; i++) {
    const s = streams[i];
    const id = text(s?.stream_id, 16), name = text(s?.name, XTREAM_LIMITS.nameChars);
    if (!/^\d{1,12}$/.test(id)) { skip(i + 1, 'ID'); continue; }
    if (!name) { skip(i + 1, 'NAME'); continue; }
    const key = `xtream:${id}`;
    if (keys.has(key)) { skip(i + 1, 'DUPLICATE'); continue; }
    if (channels.length >= XTREAM_LIMITS.streams) { truncated = true; break; }
    keys.add(key);
    const epg = typeof s?.epg_channel_id === 'string' ? s.epg_channel_id.trim() : ''; // validated raw, never "cleaned" into a different id
    let logo = null; try { const u = new URL(text(s?.stream_icon, 512)); if (u.protocol === 'https:' && !u.username && !u.password && !u.search) logo = u.href; } catch {}
    const num = Number(s?.num);
    channels.push({ key, name, group: groups.get(text(s?.category_id, 16)) ?? null, logo, tvgId: /^[\w.~@-]{1,80}$/.test(epg) ? epg : null,
      number: Number.isSafeInteger(num) && num > 0 && num < 100000 ? num : null, url: key });
  }
  if (!channels.length) return { ok: false, reason: 'EMPTY' };
  return { ok: true, channels, skipped, skippedTotal, truncated };
}
