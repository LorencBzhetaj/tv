// Two-step imports: run → validation preview (kept server-side, 10 min) → commit or discard. Uploaded
// files and fetched bodies are untrusted input and go through the bounded parsers. Fetching over the
// network requires the source to be enabled and authorized, and happens only when the admin asks.
// Reports carry counts, codes, line numbers and names only: never a stream URL or a credential.
import { applyRules } from './rules.mjs';
import crypto from 'node:crypto';
import { parseM3u, M3U_LIMITS } from './parsers/m3u.mjs';
import { parseXmltv, XMLTV_LIMITS } from './parsers/xmltv.mjs';
import { parseXtream, XTREAM_LIMITS } from './parsers/xtream.mjs';
import { boundedFetchText } from './fetcher.mjs';
import { InputError } from './validate.mjs';

const TTL = 10 * 60_000, MAX_PREVIEWS = 10;

export function createImports(store, { fetchText = boundedFetchText, now = Date.now } = {}) {
  const previews = new Map();
  const sweep = () => { for (const [k, p] of previews) if (now() - p.at > TTL) previews.delete(k); while (previews.size > MAX_PREVIEWS) previews.delete(previews.keys().next().value); };

  async function load(s, body) {
    if (s.kind.endsWith('-file')) {
      const max = s.kind.startsWith('m3u') ? M3U_LIMITS.bytes : XMLTV_LIMITS.bytes;
      if (typeof body?.text !== 'string' || !body.text) throw new InputError('FILE_REQUIRED');
      if (body.text.length > max) throw new InputError('TOO_LARGE', 413);
      return { text: body.text };
    }
    if (!s.authorized) throw new InputError('SOURCE_NOT_AUTHORIZED', 409);
    const ep = store.endpointOf(s.id); if (!ep) throw new InputError('CREDENTIALS_REQUIRED', 409);
    const opts = { allowPrivate: s.allowPrivateHttp };
    try {
      if (s.kind === 'xtream') {
        const api = action => { const u = new URL('/player_api.php', ep.server); u.searchParams.set('username', ep.username); u.searchParams.set('password', ep.password); u.searchParams.set('action', action); return u.href; };
        const [categories, streams] = [await fetchText(api('get_live_categories'), { ...opts, maxBytes: 1024 * 1024 }), await fetchText(api('get_live_streams'), { ...opts, maxBytes: XTREAM_LIMITS.bytes })];
        return { categories, streams };
      }
      return { text: await fetchText(ep.url, { ...opts, maxBytes: s.kind.startsWith('m3u') ? M3U_LIMITS.bytes : XMLTV_LIMITS.bytes, timeoutMs: 30000 }) };
    } catch (e) {
      // Fetch errors are reported by code only; the message could otherwise carry the URL.
      throw new InputError(typeof e?.code === 'string' && /^(URL_|FETCH_)/.test(e.code) ? e.code : 'FETCH_FAILED', 502);
    }
  }

  function parse(s, input) {
    if (s.kind === 'xtream') return parseXtream(input.categories, input.streams);
    if (s.kind.startsWith('m3u')) return parseM3u(input.text, { allowPrivateHttp: s.allowPrivateHttp });
    return parseXmltv(input.text);
  }

  function reportOf(s, r) {
    if (!r.ok) return { ok: false, code: r.reason };
    if (s.kind.startsWith('xmltv')) return { ok: true, kind: 'guide', guideChannels: r.channels.length, programmes: r.programmes, truncated: r.truncated,
      quarantined: r.quarantined.slice(0, 50), quarantineCounts: r.quarantineCounts, range: r.range,
      emptyChannels: r.channels.filter(c => !c.programmes).length, sample: r.channels.slice(0, 20).map(c => ({ id: c.id, name: c.name, programmes: c.programmes })) };
    const groups = new Set(r.channels.map(c => c.group).filter(Boolean));
    return { ok: true, kind: 'live', channels: r.channels.length, groups: groups.size, withTvgId: r.channels.filter(c => c.tvgId).length, truncated: r.truncated,
      skippedTotal: r.skippedTotal, skipped: r.skipped.slice(0, 50), sample: r.channels.slice(0, 20).map(c => ({ name: c.name, group: c.group, tvgId: c.tvgId })) };
  }

  return {
    async run(sourceId, body) {
      const s = store.source(sourceId); if (!s) throw new InputError('SOURCE_NOT_FOUND', 404);
      if (s.kind === 'direct') throw new InputError('KIND_NO_IMPORT');
      if (!s.enabled) throw new InputError('SOURCE_DISABLED', 409);
      let report, parsed;
      try {
        parsed = parse(s, await load(s, body));
        let ruleCounts = null;
        if (parsed.ok && !s.kind.startsWith('xmltv') && s.rules) { const r = applyRules(parsed.channels, s.rules); parsed = { ...parsed, channels: r.channels }; ruleCounts = r.counts; }
        report = reportOf(s, parsed);
        if (ruleCounts && report.ok) report.rules = ruleCounts;
      }
      catch (e) { if (e instanceof InputError && e.status !== 502) throw e; report = { ok: false, code: e.code ?? 'IMPORT_FAILED' }; }
      if (!report.ok) { await store.recordImport(s.id, { ok: false, code: report.code }); return { report }; }
      sweep();
      const id = `imp_${crypto.randomBytes(6).toString('hex')}`;
      previews.set(id, { at: now(), sourceId: s.id, parsed, report });
      return { previewId: id, report };
    },
    async commit(id) {
      sweep();
      const p = previews.get(id); if (!p) throw new InputError('PREVIEW_NOT_FOUND', 404);
      previews.delete(id);
      const s = store.source(p.sourceId); if (!s) throw new InputError('SOURCE_NOT_FOUND', 404);
      const result = s.kind.startsWith('xmltv') ? await store.commitGuide(s.id, p.parsed) : await store.commitLive(s.id, p.parsed);
      const counts = p.report.kind === 'guide' ? { guideChannels: p.report.guideChannels, programmes: p.report.programmes } : { channels: p.report.channels, skipped: p.report.skippedTotal };
      await store.recordImport(s.id, { ok: true, ...counts });
      return { sourceId: s.id, ...result };
    },
    discard(id) { return previews.delete(id); },
    get size() { return previews.size; },
  };
}
