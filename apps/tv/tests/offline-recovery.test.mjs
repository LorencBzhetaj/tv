// Offline recovery through the REAL player view, playback engine and resolver (DEC-24 N8b), with a scripted
// player and network. Host evidence only: the Wi-Fi-loss run on the UE50M70HAUXXH is recorded separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { boot } from './dom-helper.mjs';
import { loadTs } from './ts-load.mjs';
import { root } from '../scripts/lib.mjs';

const { buildStaticAddon } = await loadTs('src/publisher/static-addon.ts');
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const seed = JSON.parse(await fs.readFile(new URL('../publisher/seeds/lori-open.seed.json', import.meta.url), 'utf8'));
const files = Object.fromEntries(buildStaticAddon(seed, { policySequence: 1, generatedAt: '2026-12-09T00:00:00Z', userAddonsAllowed: false, includePending: false, sha256: sha,
  sign: p => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + sha(p) }) }).files);

const HARNESS = `
import { createPlayerView } from './src/app/player-view';
import { loadBundledCatalog, createCatalogService } from './src/app/catalog-service';
import { createStores } from './src/storage/stores';
import { MemoryStore } from './src/storage/kv';
import { sha256Text } from './src/util/sha256';
const w = window; globalThis.AbortController = w.AbortController;
(async () => {
  const approved = new Set(['https://download.blender.org']);
  const loaded = await loadBundledCatalog({ files: JSON.parse(w.files) }, { allowTestSignature: true, approvedMediaOrigins: approved, sha256: sha256Text });
  const catalog = createCatalogService([loaded.part]);
  const parent = document.createElement('div'); document.body.append(parent);
  const stores = createStores(new MemoryStore());
  const view = createPlayerView({ parent, focus: { push: () => true, pop() {}, focus() {}, register() {}, define() {} }, locale: () => 'en',
    services: { catalog, stores, profileId: () => 'default', mediaApproved: approved }, covering() {}, closed() {},
    host: { controller: w.controller, surface: document.createElement('div'), network: w.net, preflight: { check: async url => ({ ok: true, url, kind: 'file', checkedUris: 1 }) } } });
  w.ready({ view, stores, entry: catalog.entries.find(e => e.title === 'Elephants Dream'), catalog });
})().catch(w.failed);`;
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-offline-'));
const bundle = path.join(dir, 'h.js');
await build({ stdin: { contents: HARNESS, resolveDir: root, loader: 'ts' }, outfile: bundle, bundle: true, format: 'iife', platform: 'browser', target: 'chrome130' });
test.after(() => fs.rm(dir, { recursive: true, force: true }));

async function setup(online = true) {
  const listeners = new Set(), starts = [];
  let state = 'idle', onEvent = [];
  const s = { text: [], picked: [], starts, online, emit: e => onEvent.forEach(l => l(e)), up() { s.online = true; for (const l of [...listeners]) l(); }, waiting: () => listeners.size, result: () => ({ ok: true, generation: 1 }) };
  const controller = { start: async r => { starts.push({ url: r.url, at: r.startPositionMs }); const out = s.result(r); state = out.ok ? 'playing' : 'idle'; return out; },
    selectSubtitle: i => { s.picked.push(i); return true; }, release: async () => { state = 'idle'; return 'released'; }, onEvent: l => { onEvent.push(l); return () => {}; }, state: () => state, tracks: () => ({ audio: [], text: s.text }), notifyNetwork() {} };
  const net = { isOnline: () => s.online, onOnline: l => { listeners.add(l); return () => listeners.delete(l); } };
  const ready = new Promise((ok, bad) => { s.window = { controller, net, files: JSON.stringify(files), AbortController, ready: ok, failed: bad }; });
  s.app = await boot(undefined, bundle, { window: s.window });
  Object.assign(s, await ready);
  s.status = () => { const find = n => (n.getAttribute?.('role') === 'status' ? n : n.children.map(find).find(Boolean)); return find(s.app.get('player'))?.textContent ?? ''; };
  return s;
}
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await new Promise(r => setTimeout(r, 20)); } return false; };
const WAITING = /retry when it is back/;

test('started offline: no source is tried or penalised; playback starts once after the network returns', async () => {
  const s = await setup(false);
  void s.view.play(s.entry, s.entry.workKey, 0);
  assert.ok(await until(() => WAITING.test(s.status())), s.status());
  assert.equal(s.starts.length, 0, 'no request while offline');
  s.up();
  assert.ok(await until(() => s.starts.length === 1)); await until(() => s.status() === '');
  assert.equal(s.starts.length, 1); assert.equal(s.waiting(), 0);
});

test('midstream outage (the N8b case): waits, then resumes near the last position without burning the other sources', async () => {
  const s = await setup();
  void s.view.play(s.entry, s.entry.workKey, 0);
  assert.ok(await until(() => s.starts.length === 1));
  await new Promise(r => setTimeout(r, 50));
  s.emit({ type: 'position', ms: 120000, durationMs: 658000, generation: 1 });
  s.online = false;
  s.emit({ type: 'failed', failure: 'STALL', code: 'x', positionMs: 120000, generation: 1 });
  assert.ok(await until(() => WAITING.test(s.status())), s.status());
  await new Promise(r => setTimeout(r, 500));
  assert.equal(s.starts.length, 1, 'no retry while offline');
  s.up();
  assert.ok(await until(() => s.starts.length === 2));
  assert.equal(s.starts[1].at, 110000, 'resumes 10 s before the failure');
  assert.equal(s.starts[1].url, s.starts[0].url, 'an outage is not the source\'s fault');
});

test('online midstream failure still falls back to the next source at once', async () => {
  const s = await setup();
  void s.view.play(s.entry, s.entry.workKey, 0);
  assert.ok(await until(() => s.starts.length === 1)); await new Promise(r => setTimeout(r, 50));
  s.emit({ type: 'failed', failure: 'NATIVE_ERROR', code: 'x', positionMs: 60000, generation: 1 });
  assert.ok(await until(() => s.starts.length === 2, 1000));
  assert.notEqual(s.starts[1].url, s.starts[0].url);
});

test('Back during the wait cancels it: the player closes and nothing starts later', async () => {
  const s = await setup(false);
  void s.view.play(s.entry, s.entry.workKey, 0);
  assert.ok(await until(() => WAITING.test(s.status())));
  s.view.back();
  assert.ok(await until(() => !s.view.isOpen())); assert.equal(s.waiting(), 0);
  s.up(); await new Promise(r => setTimeout(r, 2800));
  assert.equal(s.starts.length, 0);
});

test('a source change keeps the chosen subtitle language, or shows Off when the new source lacks it', async () => {
  const s = await setup(), btn = () => s.app.get('player-subtitles');
  s.text = [{ index: -1, label: 'en' }, { index: -2, label: 'de' }];
  await s.view.play(s.entry, s.entry.workKey, 0);
  btn().fire('click'); btn().fire('click'); assert.match(btn().textContent, /de$/); assert.deepEqual(s.picked, [-1, -2]);
  // The stream dies midstream; the next source lists the languages in another order.
  s.text = [{ index: -1, label: 'de' }, { index: -2, label: 'en' }];
  s.emit({ type: 'failed', failure: 'STALLED', code: 'x', positionMs: 60000, generation: 1 });
  assert.equal(await until(() => s.starts.length === 2), true); assert.equal(await until(() => s.picked.length === 3), true);
  assert.equal(s.picked[2], -1); assert.match(btn().textContent, /de$/);
  s.text = []; s.emit({ type: 'failed', failure: 'STALLED', code: 'x', positionMs: 90000, generation: 1 });
  assert.equal(await until(() => s.starts.length === 3), true); assert.equal(await until(() => /Off$/.test(btn().textContent)), true);
});

test('a short drop that the TV still reports as online: no server answers, so LORI retries instead of giving up (TV soak 2026-12-10)', async () => {
  const s = await setup(); const down = { ok: false, failure: 'OPEN_FAILED', code: 'preflight:NETWORK' }; let outage = true;
  s.result = () => (outage ? down : { ok: true, generation: 1 });
  void s.view.play(s.entry, s.entry.workKey, 0);
  assert.ok(await until(() => WAITING.test(s.status())), s.status());
  const first = s.starts.length; assert.equal(first, 3, 'each source once'); outage = false;
  assert.ok(await until(() => s.starts.length === first + 1)); assert.ok(await until(() => s.status() === ''));
  assert.equal(s.starts.at(-1).url, s.starts[0].url, 'the best source again');
  assert.equal((await s.stores.health.get(s.catalog.candidates(s.entry.workKey)[0].stableSourceId))?.failures?.length ?? 0, 0, 'no penalty for an outage');
});

test('a permanent outage still ends: bounded retries, then a message', async () => {
  const s = await setup(); s.result = () => ({ ok: false, failure: 'OPEN_FAILED', code: 'preflight:NETWORK' });
  void s.view.play(s.entry, s.entry.workKey, 0);
  assert.ok(await until(() => s.status() === 'The network is unavailable.', 25000), s.status());
  assert.equal(s.starts.length, 12, 'three sources, one try and three retries');
});
