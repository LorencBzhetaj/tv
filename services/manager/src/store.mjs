// Manager domain store. Three JSON documents in the outside-repo data directory:
//   sources.json  public source descriptors (no URL, no credential: only a redacted display form)
//   secrets.json  source URLs/credentials and per-channel stream references; never sent to the browser,
//                 never exported, never logged
//   catalog.json  categories, channels, guide (EPG) channels, media metadata, publication settings
// Each write is atomic and writes are serialised. Changing a source's URL, credentials or origins clears
// its authorization, so a new endpoint is never exported under an old rights decision.
import { validateRules, EMPTY_RULES } from './rules.mjs';
import crypto from 'node:crypto';
import path from 'node:path';
import { readJson, writeJsonAtomic } from './fsutil.mjs';
import { checkFetchUrl } from './fetcher.mjs';
import * as v from './validate.mjs';
import { InputError } from './validate.mjs';
// Shared with the TV (one merge key everywhere): Node 24 loads the TypeScript module with type stripping.
import { mergeChannels, mergeKey, manualMerge, manualUnmerge, MERGE_LIMITS } from '../../../apps/tv/src/live/channel-merge.ts';

export const SOURCE_KINDS = Object.freeze(['m3u-url', 'm3u-file', 'xmltv-url', 'xmltv-file', 'xtream', 'direct']);
export const LIVE_KINDS = new Set(['m3u-url', 'm3u-file', 'xtream']);
export const GUIDE_KINDS = new Set(['xmltv-url', 'xmltv-file']);
export const URL_KINDS = new Set(['m3u-url', 'xmltv-url']);
const LIMITS = Object.freeze({ sources: 100, categories: 500, media: 5000, origins: 20, mediaSources: 10, genres: 10, episodes: 2000, merges: 5000 });

const newId = prefix => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
const stableId = (prefix, ...parts) => `${prefix}_${crypto.createHash('sha256').update(parts.join('\n'), 'utf8').digest('hex').slice(0, 16)}`;
const notFound = what => new InputError(`${what}_NOT_FOUND`, 404);

export const DEFAULT_SETTINGS = Object.freeze({ addonId: 'lori-manager', name: 'LORI Manager', version: '0.1.0', description: 'Media the owner authorized in LORI Manager.' });

function displayUrl(href) { const u = new URL(href); return `${u.protocol}//${u.host}/…`; }

/** Strings that must never appear in an export, a log line or an API response. */
export function secretValues(secrets) {
  const out = [];
  const addUrl = href => {
    out.push(href);
    try { const u = new URL(href); for (const val of u.searchParams.values()) if (val.length >= 8) out.push(val); if (u.search.length > 1) out.push(u.search); } catch {}
  };
  for (const s of Object.values(secrets.sources)) {
    if (s.url) addUrl(s.url);
    if (s.username) out.push(s.username);
    if (s.password) out.push(s.password);
  }
  for (const ref of Object.values(secrets.streams)) if (!ref.startsWith('xtream:')) addUrl(ref);
  return out;
}

export async function createStore(dataDir, { now = Date.now } = {}) {
  const files = { sources: path.join(dataDir, 'sources.json'), secrets: path.join(dataDir, 'secrets.json'), catalog: path.join(dataDir, 'catalog.json') };
  const state = {
    sources: (await readJson(files.sources, { v: 1, sources: [] })).sources,
    secrets: await readJson(files.secrets, { v: 1, sources: {}, streams: {} }),
    catalog: await readJson(files.catalog, { v: 1, categories: [], channels: [], guideChannels: [], media: [], settings: { ...DEFAULT_SETTINGS } }),
  };
  let queue = Promise.resolve();
  const persist = (...which) => {
    const p = queue.then(async () => {
      for (const w of which) await writeJsonAtomic(files[w], w === 'sources' ? { v: 1, sources: state.sources } : state[w]);
    });
    queue = p.catch(() => {});
    return p;
  };
  const iso = () => new Date(now()).toISOString();
  const source = id => state.sources.find(s => s.id === id) ?? null;
  const mustSource = id => source(id) ?? (() => { throw notFound('SOURCE'); })();

  function publicSource(s) {
    const counts = { channels: state.catalog.channels.filter(c => c.sourceId === s.id).length,
      guideChannels: state.catalog.guideChannels.filter(c => c.sourceId === s.id).length,
      media: state.catalog.media.filter(m => m.sourceId === s.id).length };
    return { ...s, hasCredentials: !!state.secrets.sources[s.id], counts, exportable: exportable(s) };
  }
  const merges = () => { const m = state.catalog.merges; return m && Array.isArray(m.merges) && Array.isArray(m.unmerged) ? m : { merges: [], unmerged: [] }; };
  const exportable = s => !!(s && s.enabled && s.authorized && s.authorizationNote);

  /** Validates kind-specific endpoint fields; returns { secret, display, origins } or null when absent on edit. */
  function endpoint(kind, body, allowPrivateHttp, existing) {
    if (URL_KINDS.has(kind)) {
      if (body.url === undefined && existing) return null;
      const raw = v.text(body.url, 'URL', { min: 1, max: 2048 });
      try { checkFetchUrl(raw, { allowPrivate: allowPrivateHttp }); } catch (e) { throw new InputError(e.code); }
      return { secret: { url: new URL(raw).href }, display: displayUrl(raw) };
    }
    if (kind === 'xtream') {
      if (body.server === undefined && body.username === undefined && body.password === undefined && existing) return null;
      const prev = existing ?? {};
      const serverRaw = body.server === undefined ? prev.server : v.text(body.server, 'SERVER', { min: 1, max: 512 });
      let server; try { const u = checkFetchUrl(serverRaw, { allowPrivate: allowPrivateHttp }); if (u.pathname !== '/' || u.search) throw new InputError('SERVER_INVALID'); server = u.origin; }
      catch (e) { throw new InputError(e instanceof InputError ? e.code : 'SERVER_INVALID'); }
      const username = body.username ? v.secret(body.username, 'USERNAME') : prev.username;
      const password = body.password ? v.secret(body.password, 'PASSWORD') : prev.password;
      if (!username || !password) throw new InputError('CREDENTIALS_REQUIRED');
      return { secret: { server, username, password }, display: `${new URL(server).host} · account ••••` };
    }
    return null;
  }

  function origins(body, existing) {
    if (body.origins === undefined) { if (existing) return existing; throw new InputError('ORIGINS_REQUIRED'); }
    if (!Array.isArray(body.origins) || !body.origins.length || body.origins.length > LIMITS.origins) throw new InputError('ORIGINS_INVALID');
    return [...new Set(body.origins.map(o => v.httpsOrigin(o, 'ORIGINS')))].sort();
  }

  const api = {
    state, files,
    secretValues: () => secretValues(state.secrets),
    /** Catalog revision snapshot (categories, channels, guide channels, media, settings, merges): no secrets live here. */
    catalogSnapshot: () => JSON.parse(JSON.stringify(state.catalog)),
    /** Restore a catalog snapshot (revisions / rollback). Shape-checked; secrets and sources are untouched, so
     *  channels or media of a deleted source simply stay out of the next export (SOURCE_MISSING). */
    checkSnapshot(snap) {
      const arrays = ['categories', 'channels', 'guideChannels', 'media'];
      if (!snap || typeof snap !== 'object' || snap.v !== 1 || arrays.some(k => !Array.isArray(snap[k])) || !snap.settings || typeof snap.settings !== 'object') throw new InputError('SNAPSHOT_INVALID');
      if (snap.channels.length > 50000 || snap.media.length > 20000 || snap.categories.length > 500 || snap.guideChannels.length > 50000) throw new InputError('SNAPSHOT_TOO_LARGE');
      for (const k of arrays) for (const x of snap[k]) if (!x || typeof x !== 'object' || typeof x.id !== 'string') throw new InputError('SNAPSHOT_INVALID');
      return snap;
    },
    async restoreCatalog(snap) {
      api.checkSnapshot(snap);
      state.catalog = JSON.parse(JSON.stringify(snap));
      await persist('catalog');
      return { categories: snap.categories.length, channels: snap.channels.length, media: snap.media.length };
    },
    exportable,
    listSources: () => state.sources.map(publicSource),
    getSource: id => publicSource(mustSource(id)),
    source,

    async createSource(body) {
      v.obj(body);
      if (state.sources.length >= LIMITS.sources) throw new InputError('SOURCE_LIMIT');
      const kind = v.oneOf(body.kind, 'KIND', SOURCE_KINDS);
      const allowPrivateHttp = body.allowPrivateHttp === undefined ? false : v.bool(body.allowPrivateHttp, 'ALLOW_PRIVATE_HTTP');
      const s = { id: newId('src'), kind, name: v.text(body.name, 'NAME', { min: 1, max: 80 }), enabled: true, allowPrivateHttp,
        authorized: false, authorizationNote: '', authorizedAt: null, display: kind.endsWith('-file') ? 'file upload' : null,
        origins: kind === 'direct' ? origins(body, null) : [], rules: LIVE_KINDS.has(kind) && body.rules !== undefined ? validateRules(body.rules) : { ...EMPTY_RULES }, createdAt: iso(), updatedAt: iso(), lastImport: null };
      const ep = endpoint(kind, body, allowPrivateHttp, null);
      if ((URL_KINDS.has(kind) || kind === 'xtream') && !ep) throw new InputError('URL_REQUIRED');
      if (ep) { state.secrets.sources[s.id] = ep.secret; s.display = ep.display; }
      if (kind === 'direct') s.display = s.origins.map(o => new URL(o).host).join(', ');
      state.sources.push(s);
      await persist('secrets', 'sources');
      if (body.authorized === true) await api.authorize(s.id, { authorized: true, note: body.authorizationNote });
      return publicSource(s);
    },

    async updateSource(id, body) {
      v.obj(body);
      const s = mustSource(id);
      const changes = [];
      if (body.name !== undefined) s.name = v.text(body.name, 'NAME', { min: 1, max: 80 });
      if (body.allowPrivateHttp !== undefined) { const a = v.bool(body.allowPrivateHttp, 'ALLOW_PRIVATE_HTTP'); if (a !== s.allowPrivateHttp) changes.push('allowPrivateHttp'); s.allowPrivateHttp = a; }
      const ep = endpoint(s.kind, body, s.allowPrivateHttp, state.secrets.sources[s.id]);
      if (ep) { state.secrets.sources[s.id] = ep.secret; s.display = ep.display; changes.push('endpoint'); }
      if (s.kind === 'direct' && body.origins !== undefined) {
        const o = origins(body, s.origins);
        if (state.catalog.media.some(m => m.sourceId === s.id && m.sources.some(x => !o.includes(new URL(x.url).origin)))) throw new InputError('ORIGINS_IN_USE');
        if (JSON.stringify(o) !== JSON.stringify(s.origins)) { s.origins = o; s.display = o.map(x => new URL(x).host).join(', '); changes.push('origins'); }
      }
      // Import rules change names and groups only (never the endpoint): no re-authorization; they apply at the next import.
      if (body.rules !== undefined) { if (!LIVE_KINDS.has(s.kind)) throw new InputError('KIND_NO_RULES'); s.rules = validateRules(body.rules); }
      const authReset = changes.length > 0 && s.authorized;
      if (authReset) { s.authorized = false; s.authorizedAt = null; }
      s.updatedAt = iso();
      await persist('secrets', 'sources');
      return { source: publicSource(s), authReset, changes };
    },

    async setEnabled(id, enabled) { const s = mustSource(id); s.enabled = v.bool(enabled, 'ENABLED'); s.updatedAt = iso(); await persist('sources'); return publicSource(s); },

    async authorize(id, body) {
      v.obj(body);
      const s = mustSource(id);
      const authorized = v.bool(body.authorized, 'AUTHORIZED');
      const note = v.text(body.note, 'NOTE', { min: authorized ? 3 : 0, max: 500 });
      s.authorized = authorized; s.authorizationNote = authorized ? note : (note || s.authorizationNote);
      s.authorizedAt = authorized ? iso() : null; s.updatedAt = iso();
      await persist('sources');
      return publicSource(s);
    },

    async deleteSource(id) {
      const s = mustSource(id);
      const c = state.catalog;
      const removed = { channels: 0, guideChannels: 0, media: 0 };
      c.channels = c.channels.filter(ch => { if (ch.sourceId !== id) return true; delete state.secrets.streams[ch.id]; removed.channels++; return false; });
      c.guideChannels = c.guideChannels.filter(g => g.sourceId !== id || (removed.guideChannels++, false));
      c.media = c.media.filter(m => m.sourceId !== id || (removed.media++, false));
      delete state.secrets.sources[id];
      state.sources = state.sources.filter(x => x !== s);
      await persist('secrets', 'catalog', 'sources');
      return removed;
    },

    /** Returns the secret endpoint of a source for the import fetcher. Never leaves the server process. */
    endpointOf: id => state.secrets.sources[id] ?? null,

    async recordImport(id, summary) { const s = mustSource(id); s.lastImport = { at: iso(), ...summary }; await persist('sources'); },

    /** Applies a validated live (M3U/Xtream) import: stable ids per source+key; manual edits survive. */
    async commitLive(id, parsed) {
      const s = mustSource(id); if (!LIVE_KINDS.has(s.kind)) throw new InputError('KIND_MISMATCH');
      const c = state.catalog;
      const before = new Map(c.channels.filter(ch => ch.sourceId === id).map(ch => [ch.id, ch]));
      const next = [];
      let added = 0, updated = 0, categoriesCreated = 0;
      for (const p of parsed.channels) {
        const cid = stableId('ch', id, p.key);
        const prev = before.get(cid);
        let categoryId = prev?.categoryId ?? null;
        if (!prev && p.group) {
          let cat = c.categories.find(x => x.kind === 'live' && x.names.en.toLowerCase() === p.group.toLowerCase());
          if (!cat && c.categories.length < LIMITS.categories) { cat = { id: newId('cat'), kind: 'live', names: { en: p.group, sq: p.group }, order: c.categories.length + 1 }; c.categories.push(cat); categoriesCreated++; }
          categoryId = cat?.id ?? null;
        }
        next.push({ id: cid, sourceId: id, key: p.key, name: p.name, group: p.group, categoryId, logo: p.logo, tvgId: p.tvgId,
          epgId: prev?.epgId ?? null, number: prev?.number ?? p.number ?? null, enabled: prev?.enabled ?? true });
        state.secrets.streams[cid] = p.url;
        prev ? updated++ : added++;
        before.delete(cid);
      }
      for (const gone of before.keys()) delete state.secrets.streams[gone];
      c.channels = c.channels.filter(ch => ch.sourceId !== id).concat(next);
      await persist('secrets', 'catalog');
      return { added, updated, removed: before.size, categoriesCreated };
    },

    async commitGuide(id, parsed) {
      const s = mustSource(id); if (!GUIDE_KINDS.has(s.kind)) throw new InputError('KIND_MISMATCH');
      const c = state.catalog;
      const prev = c.guideChannels.filter(g => g.sourceId === id).length;
      c.guideChannels = c.guideChannels.filter(g => g.sourceId !== id)
        .concat(parsed.channels.map(g => ({ id: g.id, name: g.name, sourceId: id, programmes: g.programmes })));
      await persist('catalog');
      return { guideChannels: parsed.channels.length, previous: prev };
    },

    listChannels: () => state.catalog.channels.map(ch => ({ ...ch, source: source(ch.sourceId)?.name ?? null, exportable: exportable(source(ch.sourceId)) && ch.enabled })),
    async updateChannel(id, body) {
      v.obj(body);
      const ch = state.catalog.channels.find(x => x.id === id) ?? (() => { throw notFound('CHANNEL'); })();
      if (body.name !== undefined) ch.name = v.text(body.name, 'NAME', { min: 1, max: 128 });
      if (body.number !== undefined) ch.number = v.int(body.number, 'NUMBER', { min: 1, max: 99999, optional: true });
      if (body.enabled !== undefined) ch.enabled = v.bool(body.enabled, 'ENABLED');
      if (body.categoryId !== undefined) {
        if (body.categoryId === null || body.categoryId === '') ch.categoryId = null;
        else { const cat = state.catalog.categories.find(x => x.id === body.categoryId && x.kind === 'live'); if (!cat) throw new InputError('CATEGORY_INVALID'); ch.categoryId = cat.id; }
      }
      if (body.epgId !== undefined) ch.epgId = api.checkEpgId(body.epgId);
      await persist('catalog');
      return ch;
    },

    checkEpgId(epgId) {
      if (epgId === null || epgId === '') return null;
      if (typeof epgId !== 'string' || !state.catalog.guideChannels.some(g => g.id === epgId)) throw new InputError('EPG_ID_UNKNOWN');
      return epgId;
    },

    /** Mapping suggestions: an exact tvg-id match, else a unique normalised-name match. Ambiguity is shown, never applied. */
    epgView() {
      const guide = state.catalog.guideChannels;
      const norm = s => mergeKey(s);
      const byId = new Map(guide.map(g => [g.id, g]));
      const byName = new Map();
      for (const g of guide) { const k = norm(g.name); if (!k) continue; byName.set(k, [...(byName.get(k) ?? []), g.id]); }
      const rows = state.catalog.channels.map(ch => {
        let suggestion = null, candidates = [];
        if (ch.tvgId && byId.has(ch.tvgId)) suggestion = ch.tvgId;
        else { candidates = byName.get(norm(ch.name)) ?? []; if (candidates.length === 1) suggestion = candidates[0]; }
        return { id: ch.id, name: ch.name, source: source(ch.sourceId)?.name ?? null, tvgId: ch.tvgId, epgId: ch.epgId,
          epgMissing: !!ch.epgId && !byId.has(ch.epgId), suggestion: suggestion !== ch.epgId ? suggestion : null, ambiguous: candidates.length > 1 ? candidates.slice(0, 5) : [] };
      });
      return { guideChannels: guide.map(g => ({ id: g.id, name: g.name, source: source(g.sourceId)?.name ?? null, programmes: g.programmes })), channels: rows };
    },

    async mapEpg(body) {
      v.obj(body);
      if (!Array.isArray(body.mappings) || body.mappings.length > 5000) throw new InputError('MAPPINGS_INVALID');
      const byId = new Map(state.catalog.channels.map(c => [c.id, c]));
      const planned = body.mappings.map(m => { const ch = byId.get(m?.channelId); if (!ch) throw new InputError('CHANNEL_NOT_FOUND', 404); return [ch, api.checkEpgId(m.epgId)]; });
      for (const [ch, epg] of planned) ch.epgId = epg;
      await persist('catalog');
      return { mapped: planned.length };
    },

    /**
     * Channel variant groups (shared merge key, research 02): automatic duplicates plus the owner's manual
     * merges and unmerges. Automatic groups are suggestions shown in Manager; manual decisions are stored
     * and exported with the lineup, and automatic runs never change them.
     */
    channelGroups() {
      const m = merges();
      const list = state.catalog.channels.map(ch => ({ id: ch.id, name: ch.name, group: ch.categoryId ?? ch.group ?? null }));
      const byId = new Map(state.catalog.channels.map(ch => [ch.id, ch]));
      return mergeChannels(list, { manual: { merges: m.merges, unmerged: new Set(m.unmerged) } }).filter(g => g.members.length > 1 || m.unmerged.includes(g.head))
        .map(g => ({ canonicalId: g.canonicalId, head: g.head, manual: g.manual, members: g.members.map(id => ({ id, name: byId.get(id)?.name ?? id, source: source(byId.get(id)?.sourceId)?.name ?? null })) }));
    },
    async mergeChannelGroup(body) {
      v.obj(body);
      const known = new Set(state.catalog.channels.map(c => c.id));
      const head = v.text(body.head, 'HEAD', { min: 1, max: 80 });
      if (!known.has(head)) throw notFound('CHANNEL');
      if (!Array.isArray(body.members) || !body.members.length || body.members.length >= MERGE_LIMITS.members) throw new InputError('MEMBERS_INVALID');
      const members = [...new Set(body.members.map(x => v.text(x, 'MEMBER', { min: 1, max: 80 })))].filter(id => id !== head);
      if (!members.length || members.some(id => !known.has(id))) throw new InputError('MEMBERS_INVALID');
      const m = merges();
      if (m.merges.length >= LIMITS.merges) throw new InputError('MERGE_LIMIT');
      const next = manualMerge({ merges: m.merges, unmerged: new Set(m.unmerged) }, head, members);
      state.catalog.merges = { merges: next.merges.filter(x => x.members.length), unmerged: [...next.unmerged] };
      await persist('catalog');
      return { head, members };
    },
    async unmergeChannelGroup(body) {
      v.obj(body);
      const head = v.text(body.head, 'HEAD', { min: 1, max: 80 });
      const group = api.channelGroups().find(g => g.head === head);
      if (!group) throw notFound('GROUP');
      const only = body.only === undefined || body.only === null ? undefined : v.text(body.only, 'ONLY', { min: 1, max: 80 });
      if (only !== undefined && !group.members.some(x => x.id === only)) throw new InputError('ONLY_INVALID');
      const m = merges();
      const next = manualUnmerge({ merges: m.merges, unmerged: new Set(m.unmerged) }, { canonicalId: group.canonicalId, head, members: group.members.map(x => x.id), key: '', manual: group.manual }, only);
      state.catalog.merges = { merges: next.merges, unmerged: [...next.unmerged].slice(0, LIMITS.merges) };
      await persist('catalog');
      return { head, only: only ?? null };
    },
    /** Clears a channel's unmerge decision so automatic merging applies again. */
    async resetUnmerge(id) {
      const m = merges(); state.catalog.merges = { merges: m.merges, unmerged: m.unmerged.filter(x => x !== id) };
      await persist('catalog'); return { id };
    },
    merges: () => merges(),

    listCategories: () => state.catalog.categories.map(c => ({ ...c, count: c.kind === 'live' ? state.catalog.channels.filter(x => x.categoryId === c.id).length : state.catalog.media.filter(m => m.categoryIds?.includes(c.id)).length })),
    async saveCategory(id, body) {
      v.obj(body);
      const c = state.catalog;
      let cat = id ? c.categories.find(x => x.id === id) ?? (() => { throw notFound('CATEGORY'); })() : null;
      if (!cat) { if (c.categories.length >= LIMITS.categories) throw new InputError('CATEGORY_LIMIT'); cat = { id: newId('cat'), kind: v.oneOf(body.kind, 'KIND', ['live', 'movie', 'series']), names: { en: '', sq: '' }, order: c.categories.length + 1 }; c.categories.push(cat); }
      const en = v.text(body.names?.en ?? cat.names.en, 'NAME_EN', { min: 1, max: 64 });
      cat.names = { en, sq: v.text(body.names?.sq ?? cat.names.sq, 'NAME_SQ', { max: 64 }) || en };
      if (body.order !== undefined) cat.order = v.int(body.order, 'ORDER', { min: 1, max: 9999 });
      await persist('catalog');
      return cat;
    },
    async deleteCategory(id) {
      const c = state.catalog;
      if (!c.categories.some(x => x.id === id)) throw notFound('CATEGORY');
      c.categories = c.categories.filter(x => x.id !== id);
      let cleared = 0;
      for (const ch of c.channels) if (ch.categoryId === id) { ch.categoryId = null; cleared++; }
      for (const m of c.media) if (m.categoryIds?.includes(id)) { m.categoryIds = m.categoryIds.filter(x => x !== id); cleared++; }
      await persist('catalog');
      return { cleared };
    },

    listMedia: () => state.catalog.media.map(m => ({ ...m, source: source(m.sourceId)?.name ?? null, exportable: exportable(source(m.sourceId)) })),
    async saveMedia(id, body) {
      v.obj(body);
      const c = state.catalog;
      const existing = id ? c.media.find(x => x.id === id) ?? (() => { throw notFound('MEDIA'); })() : null;
      if (!existing && c.media.length >= LIMITS.media) throw new InputError('MEDIA_LIMIT');
      const sourceId = body.sourceId ?? existing?.sourceId;
      const s = source(sourceId);
      if (!s || s.kind !== 'direct') throw new InputError('SOURCE_INVALID');
      const type = v.oneOf(body.type ?? existing?.type, 'TYPE', ['movie', 'series']);
      if (body.sources !== undefined && (!Array.isArray(body.sources) || body.sources.length > LIMITS.mediaSources)) throw new InputError('SOURCES_INVALID');
      const mediaSources = list => list.map(x => {
        const url = v.httpsUrl(x?.url, 'SOURCE_URL');
        if (!s.origins.includes(new URL(url).origin)) throw new InputError('SOURCE_URL_ORIGIN');
        return { url, quality: v.text(x?.quality, 'QUALITY', { max: 16, optional: true }) };
      });
      const sources = mediaSources(body.sources ?? existing?.sources ?? []);
      // Series: episodes with their own direct sources (same origin rule). Season 0 = specials.
      const rawEpisodes = type === 'series' ? (body.episodes ?? existing?.episodes ?? []) : [];
      if (!Array.isArray(rawEpisodes) || rawEpisodes.length > LIMITS.episodes) throw new InputError('EPISODES_INVALID');
      const episodes = rawEpisodes.map(e => {
        v.obj(e);
        if (e.sources !== undefined && (!Array.isArray(e.sources) || e.sources.length > LIMITS.mediaSources)) throw new InputError('SOURCES_INVALID');
        return { season: v.int(e.season, 'SEASON', { min: 0, max: 200 }), episode: v.int(e.episode, 'EPISODE', { min: 1, max: 5000 }),
          title: v.text(e.title ?? '', 'EPISODE_TITLE', { max: 200 }), sources: mediaSources(e.sources ?? []) };
      }).sort((a, b) => a.season - b.season || a.episode - b.episode);
      if (new Set(episodes.map(e => `${e.season}x${e.episode}`)).size !== episodes.length) throw new InputError('EPISODE_DUPLICATE');
      const genres = body.genres ?? existing?.genres ?? [];
      if (!Array.isArray(genres) || genres.length > LIMITS.genres) throw new InputError('GENRES_INVALID');
      const categoryIds = body.categoryIds ?? existing?.categoryIds ?? [];
      if (!Array.isArray(categoryIds) || categoryIds.some(cid => !c.categories.some(k => k.id === cid && k.kind === type))) throw new InputError('CATEGORY_INVALID');
      const pick = (k, f) => body[k] !== undefined ? f(body[k]) : existing ? existing[k] : f(undefined);
      const m = {
        id: existing?.id ?? newId('med'), sourceId: s.id, type,
        providerRecordId: pick('providerRecordId', x => v.text(x, 'RECORD_ID', { min: 1, max: 81, pattern: /^[A-Za-z0-9][A-Za-z0-9._~-]{0,80}$/ })),
        title: pick('title', x => v.text(x, 'TITLE', { min: 1, max: 200 })),
        year: pick('year', x => v.int(x, 'YEAR', { min: 1888, max: 2100, optional: true })),
        description: pick('description', x => v.text(x, 'DESCRIPTION', { max: 2000 })),
        genres: genres.map(g => v.text(g, 'GENRE', { min: 1, max: 40 })),
        poster: pick('poster', x => v.httpsUrl(x, 'POSTER', { optional: true })),
        tmdb: pick('tmdb', x => v.int(x, 'TMDB', { min: 1, max: 99999999, optional: true })),
        imdb: pick('imdb', x => v.text(x, 'IMDB', { optional: true, max: 12, pattern: /^tt\d{5,10}$/ })),
        license: pick('license', x => v.text(x, 'LICENSE', { max: 200 })),
        categoryIds: [...new Set(categoryIds)], sources, ...(type === 'series' ? { episodes } : {}), updatedAt: iso(),
      };
      if (c.media.some(x => x.id !== m.id && x.sourceId === m.sourceId && x.providerRecordId === m.providerRecordId)) throw new InputError('RECORD_ID_DUPLICATE');
      if (existing) Object.assign(existing, m); else c.media.push(m);
      await persist('catalog');
      return m;
    },
    async deleteMedia(id) {
      if (!state.catalog.media.some(m => m.id === id)) throw notFound('MEDIA');
      state.catalog.media = state.catalog.media.filter(m => m.id !== id);
      await persist('catalog');
    },

    settings: () => state.catalog.settings,
    async saveSettings(body) {
      v.obj(body);
      const s = state.catalog.settings;
      state.catalog.settings = {
        addonId: body.addonId !== undefined ? v.text(body.addonId, 'ADDON_ID', { min: 3, max: 64, pattern: /^[a-z0-9][a-z0-9.-]{2,63}$/ }) : s.addonId,
        name: body.name !== undefined ? v.text(body.name, 'ADDON_NAME', { min: 1, max: 80 }) : s.name,
        version: body.version !== undefined ? v.text(body.version, 'VERSION', { min: 5, max: 20, pattern: /^\d+\.\d+\.\d+$/ }) : s.version,
        description: body.description !== undefined ? v.text(body.description, 'ADDON_DESCRIPTION', { max: 300 }) : s.description,
      };
      await persist('catalog');
      return state.catalog.settings;
    },

    dashboard() {
      const c = state.catalog;
      return { sources: state.sources.length, authorized: state.sources.filter(exportable).length, unauthorized: state.sources.filter(s => !s.authorized).length,
        channels: c.channels.length, mapped: c.channels.filter(x => x.epgId).length, guideChannels: c.guideChannels.length,
        categories: c.categories.length, media: c.media.length,
        failedImports: state.sources.filter(s => s.lastImport && !s.lastImport.ok).map(s => ({ id: s.id, name: s.name, code: s.lastImport.code ?? null })) };
    },
  };
  return api;
}
