// LORI Cast Gallery/Local File (preparation): relay shapes for the one-file offer and WebRTC signalling.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCommand, MAX_CAST_FILE_BYTES, MAX_SIGNAL } from '../src/schema.mjs';

test('cast-file offer: exact keys, base name only, bounded size, video MIME only, optional bounded duration', () => {
  const ok = validateCommand({ type: 'cast-file', name: ' clip.mp4 ', size: 312 * 1024 * 1024, mime: 'video/mp4' });
  assert.ok(ok.ok); assert.deepEqual({ ...ok.msg }, { type: 'cast-file', name: 'clip.mp4', size: 312 * 1024 * 1024, mime: 'video/mp4' });
  assert.ok(validateCommand({ type: 'cast-file', name: 'IMG_0001.MOV', size: 10, mime: 'video/quicktime', durationS: 12.5 }).ok);
  for (const bad of [
    { type: 'cast-file', name: 'a/b.mp4', size: 10, mime: 'video/mp4' },
    { type: 'cast-file', name: 'C:\\x\\b.mp4', size: 10, mime: 'video/mp4' },
    { type: 'cast-file', name: 'x.mp4', size: 0, mime: 'video/mp4' },
    { type: 'cast-file', name: 'x.mp4', size: MAX_CAST_FILE_BYTES + 1, mime: 'video/mp4' },
    { type: 'cast-file', name: 'x.mp4', size: 1.5, mime: 'video/mp4' },
    { type: 'cast-file', name: 'x.mkv', size: 10, mime: 'video/x-matroska' },
    { type: 'cast-file', name: 'x.mp4', size: 10, mime: 'video/mp4', durationS: 4 * 3600 },
    { type: 'cast-file', name: 'x.mp4', size: 10, mime: 'video/mp4', path: '/sdcard/x.mp4' },
    { type: 'cast-file', name: 'a\u202eb.mp4', size: 10, mime: 'video/mp4' },
    { type: 'cast-file', name: 'x'.repeat(81), size: 10, mime: 'video/mp4' },
  ]) assert.equal(validateCommand(bad).ok, false, JSON.stringify(bad).slice(0, 80));
});

test('cast-file-signal: SDP offer and ICE only, bounded, no control characters', () => {
  assert.ok(validateCommand({ type: 'cast-file-signal', kind: 'sdp-offer', data: 'v=0\r\no=- 1 2 IN IP4 0.0.0.0\r\n' }).ok);
  assert.ok(validateCommand({ type: 'cast-file-signal', kind: 'ice', data: '{"candidate":"candidate:1 1 udp 1 abc.local 5000 typ host"}' }).ok);
  assert.equal(validateCommand({ type: 'cast-file-signal', kind: 'sdp-answer', data: 'x' }).ok, false, 'answers come from the TV, not the phone');
  assert.equal(validateCommand({ type: 'cast-file-signal', kind: 'ice', data: 'x'.repeat(MAX_SIGNAL + 1) }).ok, false);
  assert.equal(validateCommand({ type: 'cast-file-signal', kind: 'ice', data: 'a\u0000b' }).ok, false);
  assert.equal(validateCommand({ type: 'cast-file-signal', kind: 'ice', data: '' }).ok, false);
  assert.equal(validateCommand({ type: 'cast-file-signal', kind: 'ice', data: 'x', extra: 1 }).ok, false);
});
