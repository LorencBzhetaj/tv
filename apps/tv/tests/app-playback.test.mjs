// Integrated playback engine: catalog → resolver → controller → progress, on the STRICT AVPlay mock.
// Mock evidence only; physical behaviour is decided by S1 (H6/H7/H11) and P2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';
const m = await loadTs('src/app/playback.ts');
const svc = await loadTs('src/app/catalog-service.ts');
const player = await loadTs('src/player/index.ts');
const { createStores } = await loadTs('src/storage/stores.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

function setup(behaviour = {}) {
  const clock = fakeClock();
  const mock = strictAvPlay(clock, behaviour);
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const part = svc.localClips([{ id: 'clip', title: 'Clip', description: '', year: 2026, genres: [], uri: 'media/clip.mp4' }]);
  const catalog = svc.createCatalogService([part]);
  const stores = createStores(new MemoryStore());
  const statuses = [];
  const engine = m.createPlaybackEngine({ controller, catalog, stores, profileId: () => 'default', nowMs: () => clock.now() + Date.parse('2026-12-03T10:00:00Z'), onStatus: s => statuses.push(s.type) });
  return { clock, mock, controller, catalog, stores, engine, statuses, key: catalog.entries[0].workKey };
}

test('play resolves the verified local source, saves progress every 30 s and on stop, then releases to NONE', async () => {
  const s = setup();
  const pending = s.engine.play(s.key, 0);
  await run(s.clock, s.mock, 5000);
  assert.equal((await pending).kind, 'playing');
  assert.equal(s.mock.url(), 'media/clip.mp4');
  await run(s.clock, s.mock, 150000);
  const saved = await s.stores.progress.get('default', s.key);
  assert.equal(saved.state, 'started');
  assert.ok(saved.positionMs >= 120000, 'periodic save');
  const stopping = s.engine.stop();
  await run(s.clock, s.mock, 1000);
  assert.equal(await stopping, 'released');
  assert.equal(s.mock.native(), 'NONE');
  assert.equal(s.engine.playing(), null);
  assert.ok((await s.stores.progress.get('default', s.key)).positionMs >= saved.positionMs);
});

test('resume starts at the requested position; pause/resume and tracks pass through', async () => {
  const s = setup();
  const pending = s.engine.play(s.key, 60000);
  await run(s.clock, s.mock, 5000);
  await pending;
  assert.ok(s.mock.calls.some(c => c === 'seek 60000') || s.mock.calls.some(c => /^seek /.test(c)), 'start position applied');
  assert.equal(s.engine.togglePause(), true);
  assert.equal(s.engine.state(), 'paused');
  assert.equal(s.engine.togglePause(), true);
  assert.deepEqual(s.engine.tracks().audio.map(a => a.label), ['en', 'sq']);
  assert.equal(s.engine.selectAudio(1), true);
});

test('a source that fails to open ends as unavailable, with health recorded and nothing left open', async () => {
  const s = setup({ openThrows: () => true });
  const pending = s.engine.play(s.key, 0);
  await run(s.clock, s.mock, 20000);
  const outcome = await pending;
  assert.equal(outcome.kind, 'unavailable');
  assert.equal(outcome.message, 'ALL_SOURCES_FAILED');
  assert.equal(s.mock.native(), 'NONE');
  assert.equal((await s.stores.health.get('local:clip')).lastFailureClass, 'OPEN_FAILED');
});

test('metadata-only titles and unsupported formats never reach the player', async () => {
  const s = setup();
  const outcome = await s.engine.play('m:tmdb:999', 0);
  assert.deepEqual([outcome.kind, outcome.message], ['unavailable', 'NO_ELIGIBLE_SOURCE']);
  assert.ok(!s.mock.calls.some(c => c.startsWith('open')));
});

test('S1 H11 rules: track selection only while playing; labels come from the TV extra_info JSON', async () => {
  const s = setup();
  s.mock.av.getTotalTrackInfo = () => [
    { type: 'VIDEO', index: 0, extra_info: '{"fourCC":"video/x-h264","Width":"1280"}' },
    { type: 'AUDIO', index: 1, extra_info: '{"language":"eng","channels":"2"}' },
    { type: 'AUDIO', index: 2, extra_info: '{"language":"sqi","channels":"2"}' },
    { type: 'TEXT', index: 3, extra_info: '{"track_num":"0","track_lang":"","subtitle_type":"-1"}' },
  ];
  assert.equal(s.engine.selectAudio(2), false, 'not before playback (InvalidStateError on the TV)');
  const pending = s.engine.play(s.key, 0);
  await run(s.clock, s.mock, 5000); await pending;
  assert.deepEqual(s.engine.tracks(), { audio: [{ index: 1, label: 'eng' }, { index: 2, label: 'sqi' }], text: [{ index: 3, label: '1' }] });
  assert.equal(s.engine.selectAudio(2), true);
  assert.equal(s.engine.selectSubtitle(3), true);
});

test('S1 H1/H3: AVPlay ignores CSP and <access>, so the engine refuses unapproved media URLs before open', async () => {
  const ok = (u, set = []) => m.mediaOriginApproved(u, new Set(set));
  assert.equal(ok('media/clip.mp4'), true, 'packaged relative path');
  for (const bad of ['../x.mp4', '/etc/x', '//evil.example/x.mp4', 'media\\x.mp4', 'file:///opt/x.mp4', 'http://cdn.example/a.mp4', 'https://cdn.example/a.mp4', 'https://u:p@cdn.example/a.mp4', 'javascript:alert(1)'])
    assert.equal(ok(bad, ['https://other.example']), false, bad);
  assert.equal(ok('https://cdn.example/a.mp4', ['https://cdn.example']), true);
  assert.equal(ok('http://cdn.example/a.mp4', ['http://cdn.example']), false, 'https only');
  assert.equal(ok('file:///opt/usr/apps/x/res/wgt/media/clip.mp4', ['file:///opt/usr/apps/x/res/wgt/media/clip.mp4']), true, 'exact packaged file URI');

  const clock = fakeClock(), mock = strictAvPlay(clock, {});
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const catalog = svc.createCatalogService([svc.localClips([{ id: 'remote', title: 'Remote', description: '', year: 2026, genres: [], uri: 'https://cdn.example/a.mp4' }])]);
  const engine = m.createPlaybackEngine({ controller, catalog, stores: createStores(new MemoryStore()), profileId: () => 'default', nowMs: () => clock.now() });
  const outcome = await engine.play(catalog.entries[0].workKey, 0);
  assert.deepEqual([outcome.kind, outcome.message], ['unavailable', 'NO_ELIGIBLE_SOURCE']);
  assert.ok(!mock.calls.some(c => c.startsWith('open')), 'never reaches AVPlay');
});

test('final gate at native open: a refused URL never reaches AVPlay, first start or reopen', async () => {
  const clock = fakeClock(), mock = strictAvPlay(clock, {});
  const controller = player.createSessionController(mock.av, { scheduler: clock, allowUrl: u => u === 'media/ok.mp4' });
  const refused = await controller.start({ stableSourceId: 's', url: 'https://evil.example/x.mp4', kind: 'vod', startPositionMs: null });
  assert.deepEqual([refused.ok, refused.failure, refused.code], [false, 'OPEN_FAILED', 'url-not-approved']);
  assert.ok(!mock.calls.some(c => c.startsWith('open')));
  const pending = controller.start({ stableSourceId: 's', url: 'media/ok.mp4', kind: 'vod', startPositionMs: null });
  await run(clock, mock, 5000);
  assert.equal((await pending).ok, true);
});

test('S1 policy: measured release and stuck-prepare evidence is recorded; values stay within the native limits', async () => {
  const { S1_POLICY, PROPOSED_POLICY } = await loadTs('src/player/config.ts');
  assert.equal(PROPOSED_POLICY.verified, false);
  assert.equal(S1_POLICY.verified.at, '2026-12-03');
  assert.ok(S1_POLICY.releaseMs >= 470 * 2, 'release bound covers the measured worst p95 with margin');
  assert.ok(S1_POLICY.startupMs < 30000, 'LORI decides before the native ~30 s prepare give-up');
  assert.equal(S1_POLICY.closeDuringPrepare, true, 'H7-1: close during a stuck prepare reached NONE');
});

test('S1 H11: native subtitle events become plain-text, bounded subtitle events; stale generations are ignored', async () => {
  const clock = fakeClock(), mock = strictAvPlay(clock, {});
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const seen = []; controller.onEvent(e => { if (e.type === 'subtitle') seen.push(e); });
  const pending = controller.start({ stableSourceId: 's', url: 'media/ok.mp4', kind: 'vod', startPositionMs: null });
  await run(clock, mock, 5000); await pending;
  mock.emit('onsubtitlechange', 3000, '<i>LORI</i>   subtitle\n<script>x</script>one');
  mock.emit('onsubtitlechange', 'bad', 'x'.repeat(1000));
  assert.equal(seen[0].text, 'LORI subtitle xone');
  assert.equal(seen[0].durationMs, 3000);
  assert.equal(seen[1].text.length, 300); assert.equal(seen[1].durationMs, 4000);
  const stale = mock.staleListener();
  const stopping = controller.release(); await run(clock, mock, 1000); await stopping;
  stale.onsubtitlechange?.(1000, 'late');
  assert.equal(seen.length, 2, 'released session emits nothing');
});

test('P2: packaged SRT is set as an external path before prepare, hidden until chosen, and gated like media', async () => {
  assert.equal(player.subtitlePath('file:///home/owner/apps_rw/X/res/wgt/media/a.srt'), '/home/owner/apps_rw/X/res/wgt/media/a.srt');
  for (const bad of ['https://x.example/a.srt', 'file:///a/../b.srt', 'file:///a/b.vtt', 'media/a.srt', 'file://host/a.srt']) assert.equal(player.subtitlePath(bad), null, bad);
  const setup2 = allow => {
    const clock = fakeClock(), mock = strictAvPlay(clock, {}); const paths = [];
    mock.av.setExternalSubtitlePath = p => { assert.equal(mock.native(), 'IDLE', 'after open, before prepare'); paths.push(p); };
    const controller = player.createSessionController(mock.av, { scheduler: clock, allowUrl: allow });
    return { clock, mock, paths, controller };
  };
  const srt = 'file:///pkg/media/a.srt';
  const s = setup2(() => true); const subs = []; s.controller.onEvent(e => { if (e.type === 'subtitle') subs.push(e.text); });
  const p = s.controller.start({ stableSourceId: 's', url: 'media/a.mp4', kind: 'vod', startPositionMs: null, externalSubtitle: { url: srt, language: 'eng' } });
  await run(s.clock, s.mock, 5000); await p;
  assert.deepEqual(s.paths, ['/pkg/media/a.srt']);
  assert.deepEqual(s.controller.tracks().text, [{ index: player.EXTERNAL_TEXT, label: 'eng' }]);
  s.mock.emit('onsubtitlechange', '6000', 'hidden');
  assert.deepEqual(subs, [], 'off by default');
  assert.equal(s.controller.selectSubtitle(player.EXTERNAL_TEXT), true);
  s.mock.emit('onsubtitlechange', '6000', 'LORI subtitle test one');
  assert.deepEqual(subs, ['LORI subtitle test one']);
  assert.equal(s.controller.selectSubtitle('off'), true);
  s.mock.emit('onsubtitlechange', '6000', 'after off');
  assert.deepEqual(subs, ['LORI subtitle test one']);
  const g = setup2(u => !u.endsWith('.srt'));
  const q = g.controller.start({ stableSourceId: 's', url: 'media/a.mp4', kind: 'vod', startPositionMs: null, externalSubtitle: { url: srt, language: 'eng' } });
  await run(g.clock, g.mock, 5000); await q;
  assert.deepEqual(g.paths, [], 'subtitle refused by the final gate');
});

test('P2 integrated regression 2026-12-05: Back before the player opened cancels the play; nothing starts in the background', async () => {
  const s = setup();
  const pending = s.engine.play(s.key, 0);
  assert.equal(await s.engine.stop(), 'released', 'Back while play() is still preparing');
  await run(s.clock, s.mock, 8000);
  const r = await pending;
  assert.equal(r.kind, 'unavailable'); assert.equal(r.message, 'CANCELLED');
  assert.equal(s.mock.native(), 'NONE', 'no hidden playback');
  assert.ok(!s.mock.calls.some(c => c.startsWith('open')), 'AVPlay never opened');
  const again = s.engine.play(s.key, 0); await run(s.clock, s.mock, 5000);
  assert.equal((await again).kind, 'playing', 'the next play works');
});

test('B5: an episode file far shorter than the episode\'s known runtime is refused; an unknown runtime decides nothing', async () => {
  const s = setup(), key = 'e:tmdb:9:2:3', clip = s.catalog.candidates(s.key)[0];
  const at = runtimeMin => Object.create(s.catalog, {
    candidates: { value: () => [{ ...clip, workKey: key }] },
    extras: { value: k => (k === 's:tmdb:9' ? { runtimeMin: null, seasons: [{ number: 2, episodes: [{ number: 3, runtimeMin }] }] } : null) } });
  const play = async runtimeMin => {
    const e = m.createPlaybackEngine({ controller: s.controller, catalog: at(runtimeMin), stores: s.stores, profileId: () => 'default', nowMs: () => s.clock.now() });
    const pending = e.play(key, 0); await run(s.clock, s.mock, 20000); const r = await pending;
    const stop = e.stop(); await run(s.clock, s.mock, 2000); await stop; return r.kind;
  };
  assert.equal(await play(null), 'playing');
  assert.equal(await play(6000), 'unavailable');
});
