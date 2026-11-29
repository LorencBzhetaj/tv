// Deterministic checks of the H2 policy-probe harness. The real app files run in a VM against a
// scripted browser: each URL is set to load, be blocked by policy, fail on the network, or hang.
//   node --test experiments/samsung-h/tests/h2-harness.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const A = 'https://a.example/x.m3u8', B = 'https://b.example/x.m3u8', LAB = 'http://192.0.2.10:8090';

function element() {
  const listeners = {};
  return { listeners, children: [], style: {}, textContent: '', hidden: false,
    appendChild(c) { this.children.push(c); return c; }, insertBefore(c) { this.children.unshift(c); return c; },
    setAttribute() {}, removeAttribute() {}, load() {}, focus() {}, scrollIntoView() {},
    addEventListener(t, f) { (listeners[t] ??= []).push(f); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }) };
}

// net maps a URL (or origin) to: 'ok', 'block', 'block-origin', 'fail', 'hang'; optional delay.
function browser(variant, net, options = {}) {
  const docListeners = {};
  const log = [];
  const now = () => Number(process.hrtime.bigint() / 1000n) / 1000;
  const rule = url => net[url] ?? net[new URL(url).origin] ?? 'ok';
  const violate = (uri, directive) => setTimeout(() => (docListeners.securitypolicyviolation ?? []).forEach(f => f({ blockedURI: uri, violatedDirective: directive })), 2);
  function behave(url, kind, success, failure, signal) {
    const entry = { url, kind, start: now(), end: null };
    log.push(entry);
    const r = rule(url), delay = options.delay ?? 20;
    const settle = fn => { entry.end = now(); fn(); };
    if (r === 'hang') {
      signal?.addEventListener('abort', () => settle(() => failure(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
      return;
    }
    setTimeout(() => {
      if (r === 'block' || r === 'block-origin') { violate(r === 'block' ? url : new URL(url).origin, kind === 'video' ? 'media-src' : 'connect-src'); settle(() => failure(new TypeError('Failed to fetch'))); }
      else if (r === 'fail') settle(() => failure(new TypeError('Failed to fetch')));
      else settle(success);
    }, delay);
  }
  const document = {
    head: element(), documentElement: element(),
    addEventListener(t, f) { (docListeners[t] ??= []).push(f); },
    removeEventListener(t, f) { docListeners[t] = (docListeners[t] ?? []).filter(x => x !== f); },
    getElementById: (() => { const ids = {}; return id => (ids[id] ??= element()); })(),
    querySelectorAll: () => [],
    createElement(tag) {
      const el = element();
      if (tag === 'video') {
        Object.defineProperty(el, 'src', { set(url) {
          behave(url, 'video', () => el.listeners.loadedmetadata?.forEach(f => f()), () => { el.error = { code: 4 }; el.listeners.error?.forEach(f => f()); });
        } });
      }
      return el;
    },
  };
  function XMLHttpRequest() {}
  XMLHttpRequest.prototype.open = function (method, url) { this.url = url; };
  XMLHttpRequest.prototype.send = function () {
    behave(this.url, 'xhr', () => { this.status = 200; this.onload?.(); }, () => this.onerror?.());
  };
  const fetch = (url, init = {}) => new Promise((resolve, reject) =>
    behave(url, init.method === 'POST' ? 'upload' : 'fetch', () => resolve({ type: 'opaque' }), reject, init.signal));
  const window = { document, fetch, XMLHttpRequest, AbortController, URL, performance: { now }, setTimeout, clearTimeout,
    innerWidth: 1920, innerHeight: 1080, navigator: { userAgent: 'node-test' }, location: { search: '', replace() {} },
    addEventListener() {}, Promise, JSON, Object, Array, String, Number, Math, Date };
  window.window = window;
  window.LORI_EXP = { variant, title: 'test', urls: { a: A, b: B }, lab: LAB, labTls: 'https://192.0.2.10:8443',
    narrowTo: ['https://a.example', LAB], probeTimeoutMs: options.timeoutMs };
  const context = vm.createContext(window);
  for (const file of ['policy.js', 'boot.js', 'probes.js', 'tests.js', ...(options.harness ? ['harness.js'] : [])]) {
    vm.runInContext(fs.readFileSync(path.join(app, file), 'utf8'), context, { filename: file });
  }
  const run = id => window.LoriExpTests.find(t => t.id === id).run();
  return { window, log, run, probe: window.LoriExpProbe, policy: window.LoriExpPolicy };
}

test('a violation is charged only to the probe whose URL was blocked', async () => {
  const b = browser('wide', { [B]: 'block' });
  const r = await b.run('H2-2');
  assert.equal(r.verdict, 'PASS', r.observed);
  assert.match(r.observed, /LOADED.*BLOCKED.*LOADED/);
  const a = await b.probe.fetch(A);
  assert.equal(a.outcome, 'LOADED');
  assert.equal(a.violations.length, 0, JSON.stringify(a.violations));
});

test('an origin-only blockedURI is attributed by origin, not to other origins', async () => {
  const b = browser('narrow', { 'https://b.example': 'block-origin' });
  const r = await b.run('H2-N1');
  assert.equal(r.verdict, 'PASS', r.observed);
  assert.equal((await b.probe.fetch('https://b.example/other.m3u8')).outcome, 'BLOCKED');
  assert.equal((await b.probe.fetch(A)).outcome, 'LOADED');
});

test('probes run strictly one after another, even when started together', async () => {
  const b = browser('wide', {}, { delay: 40 });
  const results = await Promise.all([b.probe.fetch(A), b.probe.fetch(B), b.probe.fetch(LAB + '/ping'), b.probe.xhr(B), b.probe.video(B)]);
  assert.deepEqual(results.map(r => r.outcome), ['LOADED', 'LOADED', 'LOADED', 'LOADED', 'LOADED']);
  assert.deepEqual(b.log.map(e => e.url), [A, B, LAB + '/ping', B, B]);
  for (let i = 1; i < b.log.length; i++) assert.ok(b.log[i].start >= b.log[i - 1].end, `probe ${i} started before probe ${i - 1} settled`);
});

test('a genuine policy block yields BLOCKED and the expected H2 passes', async () => {
  const b = browser('wide', { [B]: 'block' });
  await b.run('H2-2');
  for (const id of ['H2-3', 'H2-4', 'H2-5']) assert.equal((await b.run(id)).verdict, 'PASS', id);
  const n = browser('narrow', { [B]: 'block', [A]: 'block' });
  assert.equal((await n.run('H2-N2')).verdict, 'PASS');
});

test('a network failure without a violation is INCONCLUSIVE, never BLOCKED or PASS', async () => {
  const b = browser('wide', { [B]: 'fail' });
  const r = await b.probe.fetch(B);
  assert.equal(r.outcome, 'INCONCLUSIVE');
  assert.equal(r.violations.length, 0, JSON.stringify(r.violations));
  for (const id of ['H2-2', 'H2-3', 'H2-4', 'H2-5']) assert.equal((await b.run(id)).verdict, 'INCONCLUSIVE', id);
  const n = browser('narrow', { [B]: 'fail' });
  assert.equal((await n.run('H2-N1')).verdict, 'INCONCLUSIVE');
  assert.equal((await n.run('H2-N2')).verdict, 'INCONCLUSIVE');
});

test('an unblocked request where a block was expected still FAILS', async () => {
  const b = browser('wide', {});
  assert.equal((await b.run('H2-2')).verdict, 'FAIL');
  assert.equal((await b.run('H2-3')).verdict, 'FAIL');
});

test('timeouts and CORS failures are INCONCLUSIVE', async () => {
  const b = browser('wide', { [B]: 'hang' }, { timeoutMs: 60 });
  const r = await b.probe.fetch(B);
  assert.equal(r.outcome, 'INCONCLUSIVE');
  assert.match(r.result, /timeout|AbortError/);
  const c = browser('wide', { [B]: 'fail' });
  assert.equal((await c.probe.xhr(B)).outcome, 'INCONCLUSIVE');
  assert.equal((await c.probe.video(B)).outcome, 'INCONCLUSIVE');
});

test('result uploads wait for probes and never count as probe evidence', async () => {
  const b = browser('narrow', { [LAB + '/results/narrow']: 'block' }, { harness: true, delay: 60 });
  const probing = b.probe.fetch(LAB + '/ping');
  b.window.LoriExpRecord('X', { verdict: 'OBSERVED', expected: '-', observed: '-' });
  const first = await probing;
  await b.window.LoriExpUploads();
  const upload = b.log.find(e => e.kind === 'upload');
  const ping = b.log.find(e => e.url === LAB + '/ping');
  assert.ok(upload, 'upload was sent');
  assert.ok(upload.start >= ping.end, 'upload started before the probe finished');
  assert.equal(first.outcome, 'LOADED');
  const second = await b.probe.fetch(LAB + '/ping');
  assert.equal(second.outcome, 'LOADED');
  assert.equal(second.violations.length, 0, JSON.stringify(second.violations));
  assert.ok(b.probe.violations().some(v => v.uri === LAB + '/results/narrow'), 'the upload violation was observed but ignored');
});
