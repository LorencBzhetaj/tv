// Host checks for the Final-Spec-03 S1 additions (F1/F2/A1/K1/S1/L1) and the five-stage build.
// Stages are built unsigned into an isolated temp directory; nothing is signed, installed or served.
//   node --test experiments/samsung-h/tests/s1-additions.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(here, '..', 'app');
const builder = path.join(here, '..', 'build-stage.mjs');
const LAB = 'http://192.168.0.10:8090', LAB_TLS = 'https://192.168.0.10:8443';

function build(extra = []) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-s1-test-'));
  const env = { ...process.env, TMP: tmp, TEMP: tmp, TMPDIR: tmp };
  const out = execFileSync(process.execPath, [builder, '--lab', LAB, '--lab-tls', LAB_TLS, ...extra], { env, encoding: 'utf8' });
  return { tmp, stages: JSON.parse(out) };
}
function configOf(stage) {
  const text = fs.readFileSync(path.join(stage, 'config.js'), 'utf8');
  return JSON.parse(text.replace(/^window\.LORI_EXP = /, '').replace(/;\s*$/, ''));
}

test('five stages build with distinct safe identities and the expected launch policy', () => {
  const { tmp, stages } = build();
  try {
    assert.deepEqual(stages.map(s => s.variant), ['narrow', 'access', 'wide', 'storage', 'launch']);
    const ids = stages.map(s => s.application);
    assert.equal(new Set(ids).size, 5);
    for (const id of ids) assert.doesNotMatch(id, /^(O12p0Tvvrb|k5qDkEn7ez|AvP09LoriT|HsA10LoriX|HsB10LoriX|c3Wvtu8t9D)\./);
    const launch = stages.find(s => s.variant === 'launch');
    assert.equal(launch.application, 'LoriXpL001.LORIExpLaunch');
    assert.deepEqual(launch.privileges, ['application.launch', 'application.info']);
    assert.deepEqual(launch.access, []);
    assert.match(launch.csp, /connect-src 'none'; media-src 'none'/);
    const xml = fs.readFileSync(path.join(launch.stage, 'config.xml'), 'utf8');
    assert.match(xml, /privilege\/application\.launch/);
    assert.doesNotMatch(xml, /privilege\/internet/);
    for (const s of stages) {
      const c = configOf(s.stage);
      assert.equal(c.allowEdenResume, false, `${s.variant} must not enable eden_resume by default`);
      assert.match(c.publicMedia.archiveRedirect, /^https:\/\/archive\.org\/download\//);
      assert.match(c.pagesJson, /^https:\/\/[a-z0-9-]+\.github\.io\//);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('--allow-eden-resume enables L1-5 only in the launch stage', () => {
  const { tmp, stages } = build(['--allow-eden-resume']);
  try {
    for (const s of stages) assert.equal(configOf(s.stage).allowEdenResume, s.variant === 'launch', s.variant);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// ---------- VM runs of the new test definitions ----------
function fakeIndexedDB() {
  const dbs = new Map();
  const later = fn => setTimeout(fn, 1);
  return {
    open(name) {
      const req = {};
      later(() => {
        let created = false;
        if (!dbs.has(name)) { dbs.set(name, new Map()); created = true; }
        const stores = dbs.get(name);
        const db = {
          createObjectStore(s) { stores.set(s, new Map()); },
          transaction(s) {
            const data = stores.get(s);
            const tx = { objectStore: () => ({
              put(v, k) { data.set(k, v); },
              get(k) { const g = {}; later(() => { g.result = data.get(k); g.onsuccess?.(); }); return g; },
            }) };
            setTimeout(() => tx.oncomplete?.(), 5);
            return tx;
          },
          close() {},
        };
        req.result = db;
        if (created) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
    deleteDatabase(name) { const req = {}; later(() => { dbs.delete(name); req.onsuccess?.(); }); return req; },
  };
}
function element() {
  const listeners = {};
  const el = { listeners, children: [], style: {}, textContent: '', value: '', parentNode: null,
    setAttribute() {}, removeAttribute() {}, focus() { doc.activeElement = el; }, blur() {}, scrollIntoView() {},
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    insertBefore(c) { this.children.unshift(c); c.parentNode = this; return c; },
    removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; },
    addEventListener(t, f) { (listeners[t] ??= []).push(f); },
    removeEventListener(t, f) { listeners[t] = (listeners[t] ?? []).filter(x => x !== f); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) };
  return el;
}
let doc;
function load(variant, extra = {}) {
  const ids = {};
  doc = { activeElement: null, head: element(), documentElement: element(), addEventListener() {}, removeEventListener() {},
    getElementById: id => (ids[id] ??= element()), querySelectorAll: () => [], createElement: () => element() };
  const window = { document: doc, URL, performance: { now: () => Date.now() }, setTimeout, clearTimeout, AbortController,
    innerWidth: 1920, innerHeight: 1080, navigator: {}, location: { search: '', replace() {} }, addEventListener() {},
    fetch: () => Promise.reject(new TypeError('no network in tests')), indexedDB: fakeIndexedDB(),
    Promise, JSON, Object, Array, String, Number, Math, Date, ...extra };
  window.window = window;
  window.LORI_EXP = { variant, title: 'test', urls: { a: 'https://a.example/x.m3u8', b: 'https://b.example/x.m3u8' }, lab: LAB,
    labTls: LAB_TLS, narrowTo: ['https://a.example', LAB], publicMedia: { nasaMp4: 'https://n.example/x.mp4' },
    pagesJson: 'https://p.github.io/x.json', allowEdenResume: false, plexActionData: '{}' };
  const context = vm.createContext(window);
  for (const file of ['policy.js', 'boot.js', 'probes.js', 'tests.js']) vm.runInContext(fs.readFileSync(path.join(app, file), 'utf8'), context, { filename: file });
  const run = id => window.LoriExpTests.find(t => t.id === id).run();
  return { window, run, tests: window.LoriExpTests };
}

test('new test definitions exist with the intended variants', () => {
  const { tests } = load('wide');
  // Copy VM-realm arrays into host arrays so deepEqual compares values, not prototypes.
  const byId = Object.fromEntries(tests.map(t => [t.id, [...t.variants]]));
  for (const id of ['F1-1', 'F1-2', 'F1-3', 'F2-1', 'F2-2', 'A1-1', 'A1-2']) assert.deepEqual(byId[id], ['wide'], id);
  assert.deepEqual(byId['K1-1'], ['wide', 'storage']);
  for (const id of ['S1-1', 'S1-2', 'S1-3', 'S1-4']) assert.deepEqual(byId[id], ['storage'], id);
  for (const id of ['L1-1', 'L1-2', 'L1-3', 'L1-4', 'L1-5']) assert.deepEqual(byId[id], ['launch'], id);
  assert.equal(tests.filter(t => t.variants.includes('launch')).length, 5, 'the launch stage shows only L1 tests');
});

test('unconfigured media is SKIP, not a fake result', async () => {
  const { run } = load('wide');
  assert.equal((await run('F1-1')).verdict, 'SKIP');
});

test('IndexedDB marker is written, read back, survives a reload of the definitions, and is deleted', async () => {
  const shared = fakeIndexedDB();
  const first = load('storage', { indexedDB: shared });
  assert.equal((await first.run('S1-1')).verdict, 'PASS');
  const second = load('storage', { indexedDB: shared });
  assert.equal((await second.run('S1-2')).verdict, 'PASS');
  assert.equal((await second.run('S1-4')).verdict, 'PASS');
  assert.equal((await second.run('S1-2')).verdict, 'FAIL', 'after delete the marker must be gone');
});

test('IME Done (65376) ends K1 with PASS; Back ends it without PASS', async () => {
  const a = load('wide');
  const pending = a.run('K1-1');
  const input = doc.activeElement;
  for (const code of [72, 73, 65376]) for (const f of input.listeners.keydown) f({ keyCode: code, key: String(code), preventDefault() {}, stopPropagation() {} });
  const r = await pending;
  assert.equal(r.verdict, 'PASS');
  assert.match(r.observed, /65376/);
  const b = load('wide');
  const pendingB = b.run('K1-1');
  for (const f of doc.activeElement.listeners.keydown) f({ keyCode: 10009, key: 'Back', preventDefault() {}, stopPropagation() {} });
  assert.equal((await pendingB).verdict, 'OBSERVED');
});

test('handoff: list, launch and the gated eden_resume payload', async () => {
  const launched = [];
  const tizen = { application: {
    getAppsInfo: ok => ok([{ id: 'a.tubi', name: 'Tubi' }, { id: 'b.plex', name: 'Plex' }, { id: 'c.other', name: 'Other' }]),
    launch: (id, ok) => { launched.push(id); ok(); },
    launchAppControl: () => { throw new Error('must not be called'); },
  } };
  const { run } = load('launch', { tizen });
  assert.equal((await run('L1-2')).verdict, 'SKIP', 'launch before listing is skipped');
  const list = await run('L1-1');
  assert.match(list.detail, /a\.tubi/);
  assert.equal((await run('L1-2')).verdict, 'PASS');
  assert.equal((await run('L1-4')).verdict, 'SKIP', 'Samsung TV Plus not installed in this fake');
  assert.deepEqual(launched, ['a.tubi']);
  assert.equal((await run('L1-5')).verdict, 'SKIP', 'eden_resume stays disabled without explicit approval');
});
