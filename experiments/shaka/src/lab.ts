// LORI Shaka Lab (feasibility only; separate identity, never merged into LORI TV Dev or production).
// Runs the hardware test plan rows that need no network: MSE/codec support, packaged HLS VOD (fMP4 and
// MPEG-TS), seek, audio tracks, subtitles, a synthetic live window, Back release timing, a soak loop and
// the guard's refusal of off-policy requests. Results are shown on screen and kept on window.__lab for
// CDP collection. Shaka (Apache-2.0) comes from the pinned vendor file; nothing is fetched from the web.
import { createRequestGuard, liveWindow, type RequestKind } from './request-guard';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const shaka: any;
/** Set at build time. null in the offline lab (0.1.0); { origin, path } only in the DEC-24 networked lab (0.2.0). */
declare const __LAB_NET__: { origin: string; path: string } | null;
const NET = typeof __LAB_NET__ === 'undefined' ? null : __LAB_NET__;

interface Row { id: string; status: 'PASS' | 'FAIL' | 'INFO'; detail: Record<string, unknown> }
const rows: Row[] = [];
const out = document.getElementById('results')!, statusEl = document.getElementById('status')!;
const video = document.getElementById('video') as HTMLVideoElement;
const record = (id: string, status: Row['status'], detail: Record<string, unknown>) => {
  rows.push({ id, status, detail });
  const li = document.createElement('li'); li.textContent = `${id} ${status} ${JSON.stringify(detail)}`; li.className = status.toLowerCase(); out.append(li);
  (window as unknown as { __lab: unknown }).__lab = { rows };
};
const say = (t: string) => { statusEl.textContent = t; };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const base = new URL('.', location.href).href;
// Package files are addressed as lori-pkg://pkg/<path>: Shaka resolves relative playlist URIs inside that
// scheme, the guard allows it, and the plugin maps it to the page's own files (same on file:, app: or a
// loopback host harness). Path traversal is normalised away by URL parsing before mapping.
const PKG = 'lori-pkg://pkg/';
const pkg = (p: string) => PKG + p;
const toPackage = (u: string) => { const path = new URL(u).pathname.replace(/^\/+/, ''); return new URL(path, base).href; };

// The guard: package files (lori-pkg) and the synthetic live scheme only. No https origin is
// listed, so ANY web request is refused before it is made (row SH-11 checks this).
// The networked lab lists exactly one origin (the same one as <access> and CSP connect-src) and caps a
// manifest at 1 MiB (DEC-24 row N5).
const guard = createRequestGuard({ origins: NET ? [NET.origin] : [], localSchemes: ['lori-pkg', 'lori-lab'], ...(NET ? { maxBytes: { manifest: 1024 * 1024 } } : {}) });
// Every request that reached fetch() (after the guard): the client-side cross-check for N1/N4 next to the
// server's access log.
const fetched: string[] = [];
const loggedFetch = (u: string, init: RequestInit) => { fetched.push(u.slice(0, 160)); return fetch(u, init); };
const KIND: Record<number, RequestKind> = { 0: 'manifest', 1: 'segment', 2: 'license', 3: 'other', 4: 'timing', 6: 'key' };
let refused: Array<{ uri: string; reason: string }> = [];

const LIVE_START = Date.now();
function installNetworking(player: { getNetworkingEngine(): { registerRequestFilter(f: (type: number, req: { uris: string[] }) => void): void } }): void {
  // Request filter: every URI of every request is checked first; a refusal is a hard error (no fallback URI).
  player.getNetworkingEngine().registerRequestFilter((type, req) => {
    for (const uri of req.uris) {
      const d = guard.check(uri, KIND[type] ?? 'other');
      if (!d.ok) { refused.push({ uri: uri.slice(0, 80), reason: d.reason }); throw new shaka.util.Error(shaka.util.Error.Severity.CRITICAL, shaka.util.Error.Category.NETWORK, shaka.util.Error.Code.REQUEST_FILTER_ERROR, d.reason); }
    }
  });
}
// Scheme plugins: the packaged-file scheme goes through guard.fetchChecked (no credentials, no redirects,
// byte caps); lori-lab: serves the synthetic live playlist from memory.
function plugin(uri: string, request: { headers?: Record<string, string> }, type: number) {
  const ctrl = new AbortController();
  const run = async () => {
    if (uri === 'lori-lab:cross.m3u8') {
      // N4: a playlist whose child is on another origin; the child must be refused before any request.
      const text = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=640x360\nhttps://other.invalid/v/index.m3u8\n';
      return { uri, originalUri: uri, data: new TextEncoder().encode(text).buffer, headers: { 'content-type': 'application/vnd.apple.mpegurl' }, fromCache: false, status: 200 };
    }
    if (uri.startsWith('lori-lab:')) {
      const text = liveWindow({ segments: LIVE_SEGMENTS, init: pkg('hls/fmp4/v1080/init_0.mp4'), durationS: 2, size: 6, startMs: LIVE_START, nowMs: Date.now() });
      return { uri, originalUri: uri, data: new TextEncoder().encode(text).buffer, headers: { 'content-type': 'application/vnd.apple.mpegurl' }, fromCache: false, status: 200 };
    }
    const web = uri.startsWith('https:');
    const r = await guard.fetchChecked(loggedFetch, uri, KIND[type] ?? 'other', { ...(request.headers ? { headers: request.headers } : {}), signal: ctrl.signal, ...(web ? {} : { resolve: toPackage }) });
    if (r.ok && web && (KIND[type] ?? 'other') === 'manifest') lastManifestHeaders = r.headers;
    if (!r.ok) { refused.push({ uri: uri.slice(0, 80), reason: r.reason }); throw new shaka.util.Error(shaka.util.Error.Severity.CRITICAL, shaka.util.Error.Category.NETWORK, shaka.util.Error.Code.BAD_HTTP_STATUS, r.reason); }
    return { uri, originalUri: uri, data: r.data, headers: r.headers, fromCache: false, status: r.status || 200 };
  };
  return new shaka.util.AbortableOperation(run(), () => { ctrl.abort(); return Promise.resolve(); });
}
let lastManifestHeaders: Record<string, string> | null = null;
const LIVE_SEGMENTS = Array.from({ length: 15 }, (_, i) => pkg(`hls/fmp4/v1080/seg${String(i).padStart(3, '0')}.m4s`));

async function newPlayer() {
  const player = new shaka.Player();
  await player.attach(video);
  installNetworking(player);
  player.configure({ streaming: { bufferingGoal: 20, rebufferingGoal: 2, retryParameters: { maxAttempts: 2, timeout: 10000 } }, manifest: { retryParameters: { maxAttempts: 2 } } });
  return player;
}
async function timed<T>(fn: () => Promise<T>): Promise<[T, number]> { const t0 = performance.now(); const v = await fn(); return [v, Math.round(performance.now() - t0)]; }
// Time until playback has advanced 0.2 s from where it started (live starts near the edge, not at 0); at least 1 ms.
const firstFrame = () => new Promise<number>(res => { const t0 = performance.now(), c0 = video.currentTime; const f = () => (video.currentTime > c0 + 0.2 ? res(Math.max(1, Math.round(performance.now() - t0))) : requestAnimationFrame(f)); f(); });
const quality = () => { const q = (video as unknown as { getVideoPlaybackQuality?: () => { droppedVideoFrames: number; totalVideoFrames: number } }).getVideoPlaybackQuality?.(); return q ? { dropped: q.droppedVideoFrames, total: q.totalVideoFrames } : null; };
const memory = () => { const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; return m ? Math.round(m.usedJSHeapSize / 1048576) : null; };

async function vod(id: string, manifest: string): Promise<void> {
  const player = await newPlayer();
  try {
    const [, loadMs] = await timed(() => player.load(pkg(manifest)));
    await video.play().catch(() => undefined);
    const ff = await Promise.race([firstFrame(), wait(8000).then(() => -1)]);
    await wait(4000);
    const stats = player.getStats();
    const tracks = player.getVariantTracks().map((t: { height: number; bandwidth: number }) => `${t.height}p@${Math.round(t.bandwidth / 1000)}k`);
    // Shaka 5 replaced getAudioLanguages with getAudioTracks.
    const audio: string[] = [...new Set<string>((player.getAudioTracks ? player.getAudioTracks() : []).map((t: { language: string }) => t.language))];
    record(id, ff > 0 ? 'PASS' : 'FAIL', { loadMs, firstFrameMs: ff, height: stats.height, tracks, audio, q: quality(), mem: memory() });
    // Seek forward and back.
    const [, seekMs] = await timed(async () => { video.currentTime = 30; await new Promise(r => video.addEventListener('seeked', r, { once: true })); });
    await wait(1500);
    record(`${id}-seek`, video.currentTime >= 30 ? 'PASS' : 'FAIL', { seekMs, at: Math.round(video.currentTime * 10) / 10 });
    if (audio.length > 1) { const at = player.getAudioTracks().find((t: { language: string }) => t.language === audio[1]); if (at) player.selectAudioTrack(at); await wait(1500); record(`${id}-audio`, player.getVariantTracks().some((t: { active: boolean; language: string }) => t.active && t.language === audio[1]) ? 'PASS' : 'FAIL', { to: audio[1] }); }
    const text = player.getTextTracks();
    if (text.length) { player.selectTextTrack(text[0]); player.setTextTrackVisibility(true); await wait(1000); record(`${id}-subs`, player.isTextTrackVisible() ? 'PASS' : 'FAIL', { lang: text[0].language }); }
  } catch (e) { record(id, 'FAIL', { error: String((e as { code?: number })?.code ?? e) }); }
  finally { const [, ms] = await timed(() => player.destroy()); record(`${id}-release`, ms < 1000 ? 'PASS' : 'FAIL', { releaseMs: ms }); }
}

async function live(): Promise<void> {
  const player = await newPlayer();
  try {
    const [, loadMs] = await timed(() => player.load('lori-lab:live.m3u8'));
    await video.play().catch(() => undefined);
    const ff = await Promise.race([firstFrame(), wait(10000).then(() => -1)]);
    const t0 = video.currentTime; await wait(20000);
    record('SH-07-live', ff > 0 && video.currentTime - t0 > 15 && player.isLive() ? 'PASS' : 'FAIL', { loadMs, firstFrameMs: ff, advancedS: Math.round(video.currentTime - t0), isLive: player.isLive(), q: quality() });
  } catch (e) { record('SH-07-live', 'FAIL', { error: String((e as { code?: number })?.code ?? e) }); }
  finally { await player.destroy(); }
}

async function guardRow(): Promise<void> {
  refused = [];
  const player = await newPlayer();
  let error: unknown = null;
  try { await player.load('https://unapproved.invalid/master.m3u8'); } catch (e) { error = e; }
  await player.destroy();
  record('SH-11-guard', error && refused.some(r => r.reason === 'ORIGIN') ? 'PASS' : 'FAIL', { refused, code: (error as { code?: number })?.code ?? null });
}

async function soak(minutes: number): Promise<void> {
  const end = Date.now() + minutes * 60000; let cycles = 0, fails = 0; const mem0 = memory();
  while (Date.now() < end) {
    const player = await newPlayer();
    try { await player.load(pkg('hls/fmp4/master.m3u8')); await video.play().catch(() => undefined); await wait(5000); if (video.currentTime < 1) fails++; } catch { fails++; }
    await player.destroy(); cycles++;
  }
  record('SH-10-soak', fails === 0 ? 'PASS' : 'FAIL', { minutes, cycles, fails, memStart: mem0, memEnd: memory() });
}

// ---- DEC-24 networked rows (lab 0.2.0 only). Each is callable from the inspector: __lab.net.<row>().
const onlyOrigin = () => NET ? fetched.every(u => u.startsWith('lori-pkg') || u.startsWith('file:') || new URL(u).origin === NET.origin) : false;
async function n1(id = 'N1-https-hls'): Promise<void> {
  if (!NET) return;
  refused = []; fetched.length = 0; lastManifestHeaders = null;
  const player = await newPlayer();
  try {
    const [, loadMs] = await timed(() => player.load(NET.origin + NET.path));
    await video.play().catch(() => undefined);
    const ff = await Promise.race([firstFrame(), wait(8000).then(() => -1)]);
    await wait(3000);
    record(id, ff > 0 && loadMs + ff < 3000 && onlyOrigin() ? 'PASS' : 'FAIL', { loadMs, firstFrameMs: ff, requests: fetched.length, onlyOrigin: onlyOrigin(), refused, height: player.getStats().height, mem: memory() });
  } catch (e) { record(id, 'FAIL', { error: String((e as { code?: number })?.code ?? e), refused, requests: fetched.slice(0, 5), onlyOrigin: onlyOrigin() }); }
  finally { await player.destroy(); }
  // N2: what the origin sends for CORS (absent = Shaka cannot read it; recorded, never worked around).
  const h = lastManifestHeaders as Record<string, string> | null;
  record('N2-cors', h && h['access-control-allow-origin'] ? 'PASS' : 'INFO', { allowOrigin: h?.['access-control-allow-origin'] ?? null, manifestRead: !!h });
}
async function n4(): Promise<void> {
  refused = []; fetched.length = 0;
  const player = await newPlayer(); let error: unknown = null;
  try { await player.load('lori-lab:cross.m3u8'); } catch (e) { error = e; }
  await player.destroy();
  const leaked = fetched.filter(u => u.includes('other.invalid'));
  record('N4-cross-origin-child', error && refused.some(r => r.reason === 'ORIGIN') && !leaked.length ? 'PASS' : 'FAIL', { refused, leaked, code: (error as { code?: number })?.code ?? null });
}
async function n6(): Promise<void> {
  // Defence in depth: a direct fetch outside the guard must still be blocked by the package CSP.
  let outcome = 'fetched';
  try { await fetch('https://example.org/', { credentials: 'omit', cache: 'no-store' }); } catch (e) { outcome = String((e as Error)?.name ?? e); }
  record('N6-csp-bypass', outcome !== 'fetched' ? 'PASS' : 'FAIL', { outcome });
}
async function n7(minutes: number): Promise<void> {
  if (!NET) return;
  const end = Date.now() + minutes * 60000; let cycles = 0, fails = 0; const mem0 = memory(); refused = []; fetched.length = 0;
  while (Date.now() < end) {
    const player = await newPlayer();
    try { await player.load(NET.origin + NET.path); await video.play().catch(() => undefined); await wait(5000); if (video.currentTime < 1) fails++; } catch { fails++; }
    await player.destroy(); cycles++;
    if (fetched.length > 5000) fetched.splice(0, fetched.length - 5000);
  }
  const growth = (memory() ?? 0) - (mem0 ?? 0);
  record('N7-net-soak', fails === 0 && growth < 20 && onlyOrigin() ? 'PASS' : 'FAIL', { minutes, cycles, fails, memStart: mem0, memEnd: memory(), onlyOrigin: onlyOrigin(), refused: refused.length });
}
async function n9(): Promise<void> {
  if (!NET) return;
  guard.revoke(NET.origin); refused = []; fetched.length = 0;
  const player = await newPlayer(); let error: unknown = null;
  try { await player.load(NET.origin + NET.path); } catch (e) { error = e; }
  await player.destroy();
  record('N9-revoked', error && refused.some(r => r.reason === 'ORIGIN') && fetched.length === 0 ? 'PASS' : 'FAIL', { refused, requests: fetched.length });
}
/** N3/N5 when the owner provides test objects: one guarded request, the refusal reason recorded. */
async function probe(url: string, kind: RequestKind = 'manifest'): Promise<{ ok: boolean; reason?: string; bytes?: number }> {
  const r = await guard.fetchChecked(loggedFetch, url, kind);
  return r.ok ? { ok: true, bytes: r.data.byteLength } : { ok: false, reason: r.reason };
}
/** N8: plays the networked stream for the given seconds while the owner interrupts the connection. */
async function n8(seconds: number): Promise<void> {
  if (!NET) return;
  refused = []; fetched.length = 0; const errors: string[] = [];
  const player = await newPlayer();
  player.addEventListener?.('error', (e: { detail?: { code?: number } }) => errors.push(String(e.detail?.code ?? 'error')));
  try { await player.load(NET.origin + NET.path); await video.play().catch(() => undefined); } catch (e) { errors.push(String((e as { code?: number })?.code ?? e)); }
  const t0 = video.currentTime; await wait(seconds * 1000); const advanced = Math.round(video.currentTime - t0);
  await player.destroy();
  record('N8-network-loss', onlyOrigin() ? 'INFO' : 'FAIL', { seconds, advancedS: advanced, errors, onlyOrigin: onlyOrigin(), refused: refused.length });
}

export async function runAll(o: { soakMinutes?: number } = {}): Promise<Row[]> {
  rows.length = 0; out.replaceChildren();
  shaka.polyfill.installAll();
  shaka.net.NetworkingEngine.registerScheme('lori-pkg', plugin, shaka.net.NetworkingEngine.PluginPriority.APPLICATION);
  shaka.net.NetworkingEngine.registerScheme('lori-lab', plugin, shaka.net.NetworkingEngine.PluginPriority.APPLICATION);
  // https goes through the same guarded plugin (Shaka's own HTTP plugin is replaced), so the guard sees every request.
  shaka.net.NetworkingEngine.registerScheme('https', plugin, shaka.net.NetworkingEngine.PluginPriority.APPLICATION);
  const ms = typeof MediaSource !== 'undefined' ? MediaSource : null;
  const types = ['video/mp4; codecs="avc1.640028"', 'video/mp4; codecs="avc1.4d401f"', 'video/mp4; codecs="hvc1.1.6.L120.90"', 'audio/mp4; codecs="mp4a.40.2"', 'video/mp2t; codecs="avc1.640028, mp4a.40.2"'];
  record('SH-01-mse', ms && shaka.Player.isBrowserSupported() ? 'PASS' : 'FAIL', { shaka: shaka.Player.version, mse: !!ms, support: Object.fromEntries(types.map(t => [t, !!ms?.isTypeSupported(t)])), ua: navigator.userAgent.slice(0, 120) });
  if (!ms) return rows;
  say('SH-02 fMP4 HLS VOD'); await vod('SH-02-fmp4', 'hls/fmp4/master.m3u8');
  say('SH-05 MPEG-TS HLS VOD (transmux)'); await vod('SH-05-ts', 'hls/ts/master.m3u8');
  say('SH-07 synthetic live'); await live();
  say('SH-11 guard'); await guardRow();
  if (o.soakMinutes) { say(`SH-10 soak ${o.soakMinutes} min`); await soak(o.soakMinutes); }
  if (NET) { say('DEC-24 N1/N2'); await n1(); say('N4'); await n4(); say('N6'); await n6(); }
  say('Done'); return rows;
}
(window as unknown as { __runLab: typeof runAll }).__runLab = runAll;
// Inspector hooks for the networked rows (N7 soak, N8 owner-timed loss, N9 revoke, N3/N5 probes). Absent offline.
if (NET) (window as unknown as { __labNet: unknown }).__labNet = { origin: NET.origin, n1, n4, n6, n7, n8, n9, probe, requests: () => fetched.slice(), refused: () => refused.slice() };
document.getElementById('run')?.addEventListener('click', () => { void runAll(); });
document.getElementById('soak')?.addEventListener('click', () => { void runAll({ soakMinutes: 30 }); });
document.addEventListener('keydown', e => {
  if (e.keyCode === 37 || e.keyCode === 39) { const b = [...document.querySelectorAll('button')]; const i = b.indexOf(document.activeElement as HTMLButtonElement); b[Math.max(0, Math.min(b.length - 1, i + (e.keyCode === 39 ? 1 : -1)))]?.focus(); e.preventDefault(); }
  if (e.keyCode === 10009) { try { (window as unknown as { tizen?: { application: { getCurrentApplication(): { exit(): void } } } }).tizen?.application.getCurrentApplication().exit(); } catch { /* not Tizen */ } } });
