// Dual-engine selection (DEC-24): AVPlay unless Shaka is enabled AND the request is guarded HLS that MSE can
// play; per-device learning moves a failing engine down; engine fallback never bypasses a policy refusal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const E = await loadTs('src/player/engine-select.ts');
const CAP = { shakaEnabled: true, mse: true, codecs: { avc: true, hevc: true, aac: true, ac3: false, eac3: false }, tsTransmuxOk: true };
const REQ = { url: 'https://media.example/a/master.m3u8', format: 'hls', kind: 'vod', codecs: ['avc', 'aac'], drm: false, guardApproved: true };
const pick = (r = {}, c = {}, s) => E.selectEngine({ ...REQ, ...r }, { ...CAP, ...c }, s);

test('default today: Shaka disabled → AVPlay for everything', () => {
  assert.deepEqual(pick({}, { shakaEnabled: false }), { engine: 'avplay', fallback: null, reason: 'SHAKA_DISABLED' });
});

test('Shaka for guarded HLS; AVPlay for MP4, DRM, unguarded origins, unproven TS and codecs MSE lacks', () => {
  assert.deepEqual(pick(), { engine: 'shaka', fallback: 'avplay', reason: 'GUARDED_HLS' });
  assert.equal(pick({ format: 'mp4' }).reason, 'PROGRESSIVE_MP4');
  assert.equal(pick({ drm: true }).reason, 'DRM');
  assert.equal(pick({ guardApproved: false }).reason, 'ORIGIN_NOT_ON_GUARD');
  assert.equal(pick({ format: 'ts' }, { tsTransmuxOk: false }).reason, 'TS_TRANSMUX_UNPROVEN');
  assert.equal(pick({ format: 'ts' }).engine, 'shaka');
  assert.equal(pick({ codecs: ['avc', 'eac3'] }).reason, 'CODEC_EAC3_NO_MSE');
  assert.equal(pick({}, { mse: false }).reason, 'NO_MSE');
});

test('device learning: two Shaka failures for HLS → AVPlay first (Shaka as fallback); a success restores Shaka', () => {
  let s = {};
  s = E.recordEngineOutcome(s, 'shaka', 'hls', false); assert.equal(pick({}, {}, s).engine, 'shaka');
  s = E.recordEngineOutcome(s, 'shaka', 'hls', false); assert.deepEqual(pick({}, {}, s), { engine: 'avplay', fallback: 'shaka', reason: 'SHAKA_FAILED_ON_DEVICE' });
  s = E.recordEngineOutcome(s, 'shaka', 'hls', true); assert.equal(pick({}, {}, s).engine, 'shaka');
  const bothBad = E.recordEngineOutcome(E.recordEngineOutcome(E.recordEngineOutcome(E.recordEngineOutcome({}, 'shaka', 'hls', false), 'shaka', 'hls', false), 'avplay', 'hls', false), 'avplay', 'hls', false);
  assert.deepEqual(pick({}, {}, bothBad), { engine: 'shaka', fallback: null, reason: 'GUARDED_HLS' });
});

test('engine fallback only for engine faults, never for policy refusals', () => {
  assert.equal(E.engineFallbackAllowed('NATIVE_ERROR', 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT'), true);
  assert.equal(E.engineFallbackAllowed('NO_CLOCK_ADVANCE', ''), true);
  assert.equal(E.engineFallbackAllowed('NATIVE_ERROR', 'shaka:3016'), true);
  for (const [f, c] of [['OPEN_FAILED', 'MEDIA_ORIGIN_NOT_APPROVED'], ['NATIVE_ERROR', 'REQUEST_FILTER_ERROR'], ['OPEN_FAILED', 'HTTP_403'], ['OPEN_FAILED', 'REVOKED'], ['OPEN_FAILED', 'network']])
    assert.equal(E.engineFallbackAllowed(f, c), false, `${f} ${c}`);
});
