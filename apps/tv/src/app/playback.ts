// Playback engine for the integrated app (plan M2): Resolver → Session Controller, with progress
// persistence. DOM-free so it is host-testable with the strict AVPlay mock. Candidates come from discovery
// (package 3, W1: Lane A, attached user libraries and registered providers, asked at once) or, without it, from
// the catalog alone. Every candidate still passes the gate and the media check before AVPlay.
import { createResolver, RESOLVER_BUDGET, type ResolveOutcome, type ResolveStatus } from '../resolver/resolver';
import { gateCandidate, type GateContext } from '../resolver/gate';
import { intelligentRank, measureVideo, codecHints, isDecodeFailure, recordCodecOutcome, type Intelligence, type SourceObservation } from '../resolver/intelligence';
import type { SessionController, SessionEvent } from '../player/session-controller';
import { DEFAULT_RANKING, type Stores, type SourceHealth, type RankingPrefs } from '../storage/stores';
import type { Candidate, HandoffOffer, MediaFormat } from '../providers/contracts';
import { mergeProgress, nextProgress } from '../progress/policy';
import type { WorkKey } from '../identity/work-key';
import type { CatalogService } from './catalog-service';
import { withPreflight, createLiveWatchdog, type MediaPreflight, type PreflightReason } from '../net/media-preflight';

/** Formats with Samsung playback evidence from the 09B (MP4) and 10A (HLS) pilots; TS waits for H10. */
export const PLAYABLE_FORMATS: ReadonlySet<MediaFormat> = new Set<MediaFormat>(['mp4', 'hls']);
export const PROGRESS_SAVE_MS = 30000;
/** Once a source is known, how long the other providers may still answer before ranking (a better version often comes a moment later). */
export const RANK_GRACE_MS = 400;
/** Longest wait for the last progress write when the player closes; the write itself goes on. */
export const SAVE_WAIT_MS = 1000;
/** An end this far before the known length is a broken stream, not a watched title. */
export const EARLY_END_RATIO = 0.9;
/** W8 (Competitive-03 §08): a file reporting less than this share of the title's known length is a placeholder, not the film. */
export const SHORT_MEDIA_RATIO = 0.5;

/** Reason code when the player's length is far below the known runtime; null when fine or unknown. */
export function shortMedia(actualMs: number, expectedMs: number, kind: 'vod' | 'live'): string | null {
  if (kind !== 'vod' || !(expectedMs > 0) || !(actualMs > 0)) return null;
  return actualMs < expectedMs * SHORT_MEDIA_RATIO ? 'short-media' : null;
}

/**
 * Last check before a URL reaches AVPlay. S1 (2026-12-03, H1/H3) showed that AVPlay on Tizen 10
 * ignores the package CSP, `<access>` and runtime narrowing, so this in-app check is the only
 * origin control for media. Packaged relative paths and exact listed URLs (the packaged clip's
 * file URI on the TV) pass; any other absolute URL must be https with a listed origin.
 * Redirects: AVPlay follows HTTP redirects itself (S1 F2-1, Internet Archive 302), so approving an
 * origin also trusts wherever it redirects. Approve only origins whose redirect targets belong to the
 * same rights holder (DEC-29 review). Embedded user:pass is always refused; Lane B query-string
 * credentials are a source-gate concern (M5) and are never logged or persisted (URLs stay in memory).
 */
export function mediaOriginApproved(url: string, approved: ReadonlySet<string>): boolean {
  if (approved.has(url)) return true;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) return !url.startsWith('/') && !url.includes('..') && !url.includes('\\');
  try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password && approved.has(u.origin); } catch { return false; }
}

export function createPlaybackEngine(o: {
  controller: SessionController; catalog: CatalogService; stores: Stores; profileId: () => string;
  /** Approved media origins and exact packaged URLs for this build (empty: relative packaged paths only). */
  mediaOrigins?: ReadonlySet<string>;
  /** DEC-24: required for any remote URL (redirects, HLS children, revocation). Absent: remote URLs are refused. */
  preflight?: MediaPreflight | null;
  /** A live stream broke policy after it started (watchdog); the player has been released. */
  onPolicyStop?: (reason: PreflightReason) => void;
  /** Network state; without it an outage looks like failed sources and offline recovery never starts. */
  isOnline?: () => boolean;
  /** Lane B (the user's own sources): state per source id. Absent: every user source is refused. */
  userSource?: GateContext['userSource']; credentialAvailable?: GateContext['credentialAvailable'];
  /** Asks the user's source, at Play time, how a candidate can be played (B6a). Absent: candidates are used as they are. */
  resolveSource?: (c: Candidate, x: { signal: AbortSignal; audioIndex?: number | undefined }) => Promise<Candidate>;
  /** W6 kill switch (signed control and the owner's switch). Absent: every user add-on candidate is refused. */
  userAddonsAllowed?: () => boolean;
  /** W1: every source at once, within a time limit. Absent: the catalog's candidates only. */
  discover?: (k: WorkKey) => Promise<Candidate[]>;
  beginDiscovery?: (k: WorkKey) => import('../providers/discovery').DiscoveryRun;
  /** W7: official-app offers shown after every source failed (secondary, never automatic). */
  offers?: (k: WorkKey) => Promise<HandoffOffer[]>;
  nowMs?: () => number;
  /** Monotonic clock for the playback deadline. Default: performance.now, or `nowMs` when a test sets that. */
  clock?: () => number;
  onStatus?: (s: ResolveStatus) => void; onEvent?: (e: SessionEvent) => void;
}) {
  const mediaOrigins = o.mediaOrigins ?? new Set<string>();
  let epoch = 0;
  const clock = o.clock ?? o.nowMs ?? (() => (typeof performance === 'undefined' ? Date.now() : performance.now()));
  /** The previous session's Stop+Close. A new session waits for it, so two never share the player. */
  let cleanup: Promise<'released' | 'stuck'> = Promise.resolve('released');
  let request: AbortController | null = null;
  const opener = withPreflight(o.controller, o.preflight ?? null, () => epoch);
  const watchdog = o.preflight ? createLiveWatchdog({ preflight: o.preflight, onViolation: r => { void o.controller.release().then(() => o.onPolicyStop?.(r)); } }) : null;
  const remote = (u: string) => { try { const p = new URL(u).protocol; return p !== 'file:' && p !== 'blob:' && p !== 'data:'; } catch { return false; } };
  const nowMs = o.nowMs ?? (() => Date.now());
  const iso = () => new Date(nowMs()).toISOString();
  let current: { workKey: WorkKey; profile: string; ended: boolean; sourceId: string | null; positionMs: number; durationMs: number; savedAt: number } | null = null;
  let writes = Promise.resolve();
  /** The stream the user's server prepared for the title on screen; freed when it is no longer played. */
  let prepared: Candidate | null = null;
  const free = () => { const p = prepared; prepared = null; try { p?.release?.(); } catch { /* The server ends it by itself. */ } };
  /** Another audio track picked for a converted stream: the same file is asked for again with it. */
  let audioWish: { key: WorkKey; source: string; index: number } | null = null;
  const gateCtx: GateContext = {
    laneA: id => o.catalog.laneA(id), userSource: o.userSource ?? (() => null), credentialAvailable: o.credentialAvailable ?? (() => false),
    get userAddonsAllowed() { return o.userAddonsAllowed?.() ?? false; },
    revoked: { urls: new Set(), stableIds: new Set() }, countryAlpha3: null, formats: PLAYABLE_FORMATS,
  };
  let healthCache = new Map<string, SourceHealth>();
  let rankingPrefs: RankingPrefs = DEFAULT_RANKING;
  let intel: Intelligence = { observations: new Map(), codecs: {}, lastGood: null };
  let lastAliases = new Map<string, string[]>();
  let discovery: import('../providers/discovery').DiscoveryRun | undefined;
  let first: Candidate[] = [];
  async function prepare(k: WorkKey, list: Candidate[], mine: number) {
    const ids = list.map(c => c.stableSourceId);
    const health = await Promise.all(ids.map(async id => [id, await o.stores.health.get(id).catch(() => undefined)] as const));
    const learning = await loadIntel(k, ids);
    if (mine !== epoch) return false;
    healthCache = new Map(health.filter((x): x is readonly [string, SourceHealth] => !!x[1]));
    intel = learning;
    return true;
  }
  const resolver = createResolver({
    // Health and learning are loaded for exactly the candidates found, before ranking.
    collect: async workKey => {
      const k = workKey as WorkKey, mine = epoch;
      let list: Candidate[];
      try {
        discovery = o.beginDiscovery?.(k);
        const run = discovery;
        if (run) { list = await run.ready; if (list.length && mine === epoch && run.within) list = await run.within(RANK_GRACE_MS); }
        else list = o.discover ? await o.discover(k) : o.catalog.candidates(k);
      } catch { list = o.catalog.candidates(k); }
      // Back during discovery (it waits for providers): nothing may open afterwards.
      if (mine !== epoch) return [];
      first = list;
      return await prepare(k, list, mine) ? list : [];
    },
    ...(o.beginDiscovery ? { remaining: async (key: string) => {
      const run = discovery, mine = epoch;
      if (!run) return [];
      const { candidates } = await run.complete;
      if (mine !== epoch || run !== discovery) return [];
      discovery = undefined;
      const extra = candidates.filter(c => !first.some(a => a.stableSourceId === c.stableSourceId || a.url === c.url));
      return extra.length && await prepare(key as WorkKey, [...first, ...extra], mine) ? extra : [];
    } } : {}),
    // Lane A needs the build's origin list; Lane B needs the user's own approval of that source (in gateCandidate).
    gate: c => (c.lane === 'user' || mediaOriginApproved(c.url, mediaOrigins) ? gateCandidate(c, gateCtx) : { ok: false, reason: 'MEDIA_ORIGIN_NOT_APPROVED' }),
    // Only the per-profile quality cap is user-settable so far (M7); source order and labels stay neutral.
    rank: list => {
      const r = intelligentRank(list, { prefs: { ...DEFAULT_RANKING, qualityCap: rankingPrefs.qualityCap },
        health: healthCache, nowMs: nowMs(), preferredAudio: [], individualEvidence: new Set(), providerPriority: new Map() }, intel);
      lastAliases = r.aliases;
      const wished = r.ranked.find(c => c.workKey === audioWish?.key && c.stableSourceId === audioWish.source);
      return wished ? [wished, ...r.ranked.filter(c => c !== wished)] : r.ranked;
    },
    ...(o.resolveSource ? { refresh: async (c: Candidate, x: { signal: AbortSignal }) => {
      const mine = epoch;
      free();
      const got = await o.resolveSource!(c, { signal: x.signal, audioIndex: audioWish?.key === c.workKey && audioWish.source === c.stableSourceId ? audioWish.index : undefined });
      if (mine !== epoch || x.signal.aborted) { got.release?.(); return null; }
      return prepared = got;
    } } : {}),
    observe: (c, result) => { void learn(c, result); },
    ...(o.offers ? { offers: (k: string) => o.offers!(k as WorkKey) } : {}),
    verifyStarted: c => shortMedia(o.controller.durationMs?.() ?? 0, expectedMinutes(c.workKey) * 60000, c.kind),
    controller: opener, health: o.stores.health, now: nowMs, clock, ...(o.isOnline ? { isOnline: o.isOnline } : {}),
    onStatus: s => { if (s.type === 'playing' && current) current.sourceId = s.stableSourceId; o.onStatus?.(s); },
  });

  /** Known length of a film, or of an episode from its series' open season; 0 when unknown. */
  function expectedMinutes(k: WorkKey): number {
    const m = /^e:tmdb:(\d+):(\d+):(\d+)$/.exec(k);
    if (!m) return o.catalog.extras?.(k)?.runtimeMin ?? 0;
    return o.catalog.extras?.(`s:tmdb:${m[1]}` as WorkKey)?.seasons.find(s => s.number === +m[2]!)?.episodes.find(e => e.number === +m[3]!)?.runtimeMin ?? 0;
  }

  // Source learning: measured quality and codec outcome per start, last good source per profile and title.
  async function learn(c: { stableSourceId: string; name: string; groupLabel: string | null; workKey: WorkKey }, result: { ok: true } | { ok: false; failure: import('../player/session-controller').FailureClass; code: string }): Promise<void> {
    try {
      if (result.ok) {
        const m = measureVideo(o.controller.videoTrack?.() ?? []);
        const codecs = m?.codec ? [m.codec] : codecHints(c);
        if (m) await o.stores.learning.observe({ stableSourceId: c.stableSourceId, height: m.height, codec: m.codec, bitrateKbps: m.bitrateKbps, at: iso() } satisfies SourceObservation);
        if (codecs.length) await o.stores.learning.putCodecs(recordCodecOutcome(await o.stores.learning.codecs(), codecs, true));
        await o.stores.learning.setLastGood(o.profileId(), c.workKey, c.stableSourceId);
      } else if (isDecodeFailure(result.failure, result.code)) {
        const known = (await o.stores.learning.observation(c.stableSourceId))?.codec;
        const codecs = known ? [known] : codecHints(c);
        if (codecs.length) await o.stores.learning.putCodecs(recordCodecOutcome(await o.stores.learning.codecs(), codecs, false));
      }
    } catch { /* Learning is best effort. */ }
  }

  async function save(ended = false): Promise<void> {
    const c = current;
    if (!c) return;
    // A stream that stops far from the known end keeps its place; it is not marked as watched.
    c.ended ||= ended && !(c.durationMs > 0 && c.positionMs < c.durationMs * EARLY_END_RATIO);
    if (!(c.durationMs > 0)) return;
    const fresh = nextProgress(c.workKey, c.positionMs, c.durationMs, c.ended, iso(), c.sourceId);
    c.savedAt = nowMs();
    if (!fresh) return;
    writes = writes.then(async () => {
      const prev = await o.stores.progress.get(c.profile, c.workKey);
      const record = mergeProgress(prev, fresh);
      if (record) await o.stores.progress.put(c.profile, record);
    }).catch(() => undefined);
    return writes;
  }
  o.controller.onEvent(e => {
    if (current && e.type === 'position') {
      current.positionMs = e.ms; current.durationMs = e.durationMs;
      if (nowMs() - current.savedAt >= PROGRESS_SAVE_MS) void save();
    }
    if (current && e.type === 'ended') void save(true);
    o.onEvent?.(e);
  });

  async function loadIntel(workKey: WorkKey, ids: string[]): Promise<Intelligence> {
    try {
      const obs = await Promise.all(ids.map(async id => [id, await o.stores.learning.observation(id)] as const));
      return { observations: new Map(obs.filter((x): x is readonly [string, SourceObservation] => !!x[1])), codecs: await o.stores.learning.codecs(), lastGood: await o.stores.learning.lastGood(o.profileId(), workKey) };
    } catch { return { observations: new Map(), codecs: {}, lastGood: null }; }
  }

  // Back can arrive while play() is still in its async preparation (stores, learning): stop() bumps the
  // epoch so a cancelled play never starts the player afterwards, and a start that raced past is released.
  const cancelled = (): ResolveOutcome => ({ kind: 'unavailable', message: 'CANCELLED', reasons: [], offers: [] });
  /** Ends what is running and frees the player. Synchronous up to the native Stop+Close, so no late answer can act. */
  function halt(): Promise<'released' | 'stuck'> {
    epoch++;
    request?.abort(); request = null;
    discovery?.cancel(); discovery = undefined; first = [];
    watchdog?.stop();
    resolver.end();
    const stream = prepared; prepared = null;
    const saving = save();
    current = null;
    const before = cleanup;
    cleanup = before.catch(() => undefined).then(() => o.controller.release()).then(async r => {
      try { stream?.release?.(); } catch { /* The server ends it by itself. */ }
      let id: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([saving, new Promise<void>(done => { id = setTimeout(done, SAVE_WAIT_MS); })]); clearTimeout(id);
      return r;
    }).catch(() => 'stuck' as const);
    return cleanup;
  }
  const idle = () => { const s = o.controller.state(); return s === 'idle' || s === 'ended'; };
  return {
    /** The one deadline of a Play press, on the monotonic clock: discovery, checks, preparation and every fallback fit in it. */
    deadline: () => clock() + RESOLVER_BUDGET.totalMs,
    remaining: (until: number) => Math.max(0, until - clock()),
    async play(workKey: WorkKey, startMs: number, until = clock() + RESOLVER_BUDGET.totalMs): Promise<ResolveOutcome> {
      // A newer Play replaces the one in progress and waits for the player to be free again.
      if (request || !idle() || prepared) void halt();
      if (audioWish?.key !== workKey) audioWish = null;
      const my = ++epoch;
      const ctl = request = new AbortController();
      const freed = await cleanup;
      if (my !== epoch) return cancelled();
      if (freed === 'stuck' && !idle()) { request = null; return { kind: 'unavailable', message: 'PLAYER_STUCK', reasons: [], offers: [] }; }
      rankingPrefs = await o.stores.ranking.get(o.profileId()).catch(() => DEFAULT_RANKING);
      if (my !== epoch) return cancelled();
      current = { workKey, profile: o.profileId(), ended: false, sourceId: null, positionMs: startMs, durationMs: 0, savedAt: nowMs() };
      // The parts keep the deadline themselves; this last guard covers a part that never answers at all (a hung store, a platform call).
      let guard: ReturnType<typeof setTimeout> | undefined;
      const overdue = new Promise<'overdue'>(resolve => { guard = setTimeout(() => resolve('overdue'), Math.max(0, until - clock()) + 250); });
      const outcome = await Promise.race([resolver.resolve({ workKey, kind: 'vod', startPositionMs: startMs > 0 ? startMs : null, until }), overdue]);
      clearTimeout(guard);
      if (my !== epoch || ctl.signal.aborted) return cancelled();
      if (outcome === 'overdue') { void halt(); return { kind: 'unavailable', message: 'TIMED_OUT', reasons: [{ stableSourceId: null, name: '', code: 'DEADLINE_GUARD' }], offers: [] }; }
      if (outcome.kind !== 'playing') { current = null; request = null; free(); discovery?.cancel(); discovery = undefined; resolver.end(); }
      return outcome;
    },
    /** Live channel (M4): same final media gate as VOD; no resolver fallback, no progress. */
    async playLive(c: { id: string; url: string }, until = clock() + RESOLVER_BUDGET.totalMs): Promise<{ ok: true } | { ok: false; reason: string }> {
      if (!mediaOriginApproved(c.url, mediaOrigins)) return { ok: false, reason: 'MEDIA_ORIGIN_NOT_APPROVED' };
      if (until - clock() <= 0) return { ok: false, reason: 'TIMED_OUT' };
      current = null;
      watchdog?.stop();
      const my = epoch, ctl = request = new AbortController();
      await cleanup;
      if (my !== epoch) return { ok: false, reason: 'CANCELLED' };
      const r = await opener.start({ stableSourceId: `live:${c.id}`, url: c.url, kind: 'live', startPositionMs: null, limitMs: until - clock(), signal: ctl.signal });
      if (my !== epoch) return { ok: false, reason: 'CANCELLED' };
      if (r.ok && watchdog && remote(c.url)) watchdog.start(c.url);
      return r.ok ? { ok: true } : { ok: false, reason: r.failure };
    },
    /** Release barrier: progress is saved, then the player must reach NONE before the UI leaves. */
    stop: (): Promise<'released' | 'stuck'> => { audioWish = null; return halt(); },
    togglePause: () => (o.controller.state() === 'paused' ? o.controller.resume() : o.controller.pause()),
    seekBy: (ms: number) => o.controller.seekBy(ms),
    tracks: () => { const t = o.controller.tracks(), a = prepared?.audioChoices; return a && a.length > 1 ? { ...t, audio: a } : t; },
    /** 'restart': this stream has no other track inside. The choice is kept, and playing the title again uses it. */
    selectAudio(i: number): boolean | 'restart' {
      const p = prepared;
      if (!p?.audioChoices || p.audioChoices.length < 2) return o.controller.selectAudio(i);
      if (!p.audioChoices.some(a => a.index === i)) return false;
      if (p.audioChoices[0]!.index === i) return true;
      audioWish = { key: p.workKey, source: p.stableSourceId, index: i }; return 'restart';
    },
    selectSubtitle: (i: number | 'off') => o.controller.selectSubtitle(i),
    state: () => o.controller.state(),
    playing: () => current?.workKey ?? null,
    /** Last known position of the current title (offline recovery resumes near it). */
    positionMs: () => current?.positionMs ?? 0,
    /** Upstream aliases folded in the last ranking (diagnostics). */
    aliases: () => lastAliases,
  };
}
export type PlaybackEngine = ReturnType<typeof createPlaybackEngine>;
