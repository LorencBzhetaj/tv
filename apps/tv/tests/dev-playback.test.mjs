import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { createPlayback } from '../src/dev-playback.ts';
import { root } from '../scripts/lib.mjs';

test('explicit play, pause, resume, end and close follow the lifecycle', async () => {
  const states = [];
  let notify;
  let releases = 0;
  const player = createPlayback(report => {
    notify = report;
    return { play: async () => {}, pause() {}, release() { releases++; } };
  }, state => states.push(state));
  assert.deepEqual(states, []);
  await player.play();
  player.pause();
  await player.play();
  notify('ended');
  player.stop();
  assert.deepEqual(states, ['loading', 'playing', 'paused', 'loading', 'playing', 'ended', 'idle']);
  assert.equal(releases, 1);
});

test('a late play completion and stale media error cannot revive a closed session', async () => {
  const states = [];
  let resolve, notify;
  const player = createPlayback(report => {
    notify = report;
    return { play: () => new Promise(done => { resolve = done; }), pause() {}, release() {} };
  }, state => states.push(state));
  const pending = player.play();
  player.stop();
  resolve();
  notify('error');
  await pending;
  assert.deepEqual(states, ['loading', 'idle']);
});

test('an unavailable source reports an error and retry starts with a fresh session', async () => {
  const states = [];
  let opens = 0;
  let releases = 0;
  const player = createPlayback(() => {
    const attempt = ++opens;
    return {
      play: async () => { if (attempt === 1) throw new Error('missing fixture'); },
      pause() {}, release() { releases++; },
    };
  }, state => states.push(state));
  await player.play();
  await player.play();
  assert.deepEqual(states, ['loading', 'error', 'idle', 'loading', 'playing']);
  assert.equal(opens, 2);
  assert.equal(releases, 1);
});

test('Movies opens Details, explicit Play sets the fixed media URL and Samsung Back releases it', async () => {
  let document;
  class Element extends EventTarget {
    children = [];
    append(...items) { this.children.push(...items); }
    replaceChildren() { this.children = []; }
    querySelectorAll(tag) { return this.children.filter(item => item.tag === tag); }
    querySelector(tag) { return this.querySelectorAll(tag)[0]; }
    focus() { document.activeElement = this; }
    setAttribute() {}
    removeAttribute(name) { delete this[name]; }
    async play() { this.playCount = (this.playCount ?? 0) + 1; }
    pause() { this.paused = true; }
    load() { this.reset = true; }
    constructor(tag) { super(); this.tag = tag; }
  }
  const host = new Element('main');
  document = Object.assign(new EventTarget(), {
    querySelector: () => host, createElement: tag => new Element(tag),
  });
  const bundle = await build({
    entryPoints: [root + '/src/dev-movies.ts'], bundle: true, write: false, format: 'iife',
  });
  vm.runInNewContext(bundle.outputFiles[0].text, {
    document, window: new EventTarget(), performance: { now: () => 1000 },
  });
  const [title, , video, status, controls] = host.children;
  assert.equal(title.textContent, 'Movies');
  assert.equal(video.src, undefined);
  controls.children[0].dispatchEvent(new Event('click'));
  assert.equal(title.textContent, 'Test Movie');
  assert.equal(video.src, undefined);
  controls.children[0].dispatchEvent(new Event('click'));
  assert.equal(title.textContent, 'Video Player');
  assert.equal(video.src, './test-movie.mp4');
  assert.equal(video.playCount, 1);
  const back = Object.assign(new Event('keydown', { cancelable: true }), { keyCode: 10009 });
  host.dispatchEvent(back);
  await Promise.resolve();
  assert.equal(back.defaultPrevented, true);
  assert.equal(title.textContent, 'Test Movie');
  assert.equal(video.src, undefined);
  assert.equal(video.paused, true);
  assert.equal(video.reset, true);
  assert.equal(status.textContent, 'idle');
  assert.equal(document.activeElement.textContent, 'Play');
});
