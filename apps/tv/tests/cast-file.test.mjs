// LORI Cast Gallery/Local File (preparation, no transport): offer parsing, TV decision, MP4/MOV signature and bounded receive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const C = await loadTs('src/cast/cast-file.ts');
const ftyp = (extra = 20) => { const b = new Uint8Array(12 + extra); b.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]); return b; };

test('offer parse: strict keys, name reduced to its base (never a path), size, MIME and duration checked', () => {
  const r = C.parseCastFileOffer({ type: 'cast-file', name: '/storage/emulated/0/DCIM/clip.mp4', size: 5000, mime: 'video/mp4' });
  assert.ok(r.ok); assert.deepEqual(r.offer, { name: 'clip.mp4', size: 5000, mime: 'video/mp4', durationS: null });
  assert.equal(C.parseCastFileOffer({ type: 'cast-file', name: 'C:\\Users\\me\\a.mov', size: 1, mime: 'video/quicktime', durationS: 9.6 }).offer.durationS, 10);
  assert.equal(C.parseCastFileOffer({ type: 'cast-file', name: 'a.mp4', size: 1, mime: 'video/webm' }).reason, 'MIME');
  assert.equal(C.parseCastFileOffer({ type: 'cast-file', name: 'dir/', size: 1, mime: 'video/mp4' }).reason, 'NAME');
  assert.equal(C.parseCastFileOffer({ type: 'cast-file', name: '..', size: 1, mime: 'video/mp4' }).reason, 'NAME');
  assert.equal(C.parseCastFileOffer({ type: 'cast-file', name: 'a.mp4', size: -1, mime: 'video/mp4' }).reason, 'SIZE');
  assert.equal(C.parseCastFileOffer({ type: 'cast-file', name: 'a.mp4', size: 1, mime: 'video/mp4', url: 'x' }).reason, 'SHAPE');
  assert.equal(C.parseCastFileOffer({ type: 'cast-file', name: 'a.mp4', size: 1, mime: 'video/mp4', durationS: -3 }).reason, 'DURATION');
});

test('decision: paired, adult profile, idle TV and within limits → on-screen confirmation; otherwise a clear refusal', () => {
  const offer = { name: 'clip.mp4', size: 312 * 1024 * 1024, mime: 'video/mp4', durationS: 60 };
  const ctx = { paired: true, phoneName: 'Pixel', kids: false, busy: false };
  assert.deepEqual(C.castFileDecision(offer, ctx), { kind: 'confirm', name: 'clip.mp4', sizeLabel: '312 MB', from: 'Pixel' });
  assert.equal(C.castFileDecision(offer, { ...ctx, paired: false }).reason, 'NOT_PAIRED');
  assert.equal(C.castFileDecision(offer, { ...ctx, kids: true }).reason, 'KIDS_PROFILE');
  assert.equal(C.castFileDecision(offer, { ...ctx, busy: true }).reason, 'BUSY');
  assert.equal(C.castFileDecision({ ...offer, size: C.CAST_FILE_LIMITS.bytes + 1 }, ctx).reason, 'TOO_LARGE');
  assert.equal(C.castFileDecision(offer, { ...ctx, maxBytes: 100 * 1024 * 1024 }).reason, 'TOO_LARGE', 'a lower TV limit (after F4) wins');
  assert.equal(C.castFileDecision({ ...offer, durationS: 4 * 3600 }, ctx).reason, 'TOO_LONG');
  assert.equal(C.sizeLabel(1536 * 1024 * 1024), '1.5 GB'); assert.equal(C.sizeLabel(10), '1 KB');
});

test('receive budget: signature first, never beyond the declared size, drop forgets everything', () => {
  assert.equal(C.isMp4Family(ftyp()), true);
  assert.equal(C.isMp4Family(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])), false, 'Matroska refused');
  const offer = { name: 'a.mp4', size: 64, mime: 'video/mp4', durationS: null };
  const b = C.createReceiveBudget(offer);
  assert.equal(b.accept(ftyp()), 'ok'); assert.equal(b.received, 32);
  assert.equal(b.accept(new Uint8Array(32)), 'complete'); assert.equal(b.state, 'complete'); assert.equal(b.progress, 1);
  b.drop(); assert.equal(b.state, 'dropped'); assert.equal(b.received, 0); assert.equal(b.accept(ftyp()), 'refused');
  const bad = C.createReceiveBudget(offer); assert.equal(bad.accept(new Uint8Array(16)), 'refused'); assert.equal(bad.failure, 'SIGNATURE');
  const over = C.createReceiveBudget(offer); over.accept(ftyp()); assert.equal(over.accept(new Uint8Array(40)), 'refused'); assert.equal(over.failure, 'OVER_DECLARED_SIZE');
});
