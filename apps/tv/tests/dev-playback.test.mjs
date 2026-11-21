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

for (const mode of ['desktop', 'native', 'native-missing']) {
test(`Movies development playback and recovery in ${mode} mode`, async () => {
  const native = mode !== 'desktop';
  let document;
  class Element extends EventTarget {
    children = [];
    append(...items) { this.children.push(...items); }
    replaceChildren() { this.children = []; }
    querySelectorAll(tag) { return this.children.filter(item => item.tag === tag); }
    querySelector(tag) { return this.querySelectorAll(tag)[0]; }
    focus() { document.activeElement = this; }
    contains(element) { return this.children.includes(element); }
    setAttribute() {}
    removeAttribute(name) { delete this[name]; }
    async play() { this.playCount = (this.playCount ?? 0) + 1; }
    pause() { this.paused = true; }
    load() { this.reset = true; }
    constructor(tag) { super(); this.tag = tag; }
  }
  const host = new Element('main');
  host.getAttribute = name => name === 'data-avplay' && native ? 'required' : null;
  document = Object.assign(new EventTarget(), {
    querySelector: () => host, createElement: tag => new Element(tag),
  });
  const bundle = await build({
    entryPoints: [root + '/src/dev-movies.ts'], bundle: true, write: false, format: 'iife',
  });
  let state = 'NONE', ready, failed, listener, seekDone, opens = 0, time = 4000;
  const seeks = [];
  const window = Object.assign(new EventTarget(), {innerWidth:1920, innerHeight:1080});
  if (mode === 'native') Object.assign(window, {
    tizen: {filesystem: {pathExists: () => true, isFile: () => true, toURI: () => 'file:///fixture/test-movie.mp4'}},
    webapis: {avplay: {
      getState: () => state,
      open(uri) { assert.equal(state, 'NONE'); assert.equal(uri, 'file:///fixture/test-movie.mp4'); state = 'IDLE'; opens++; },
      setListener(value) { listener = value; },
      setDisplayRect() {},
      setDisplayMethod() {},
      prepareAsync(ok, fail) {
        assert.equal(state, 'IDLE');
        ready = () => { state = 'READY'; ok(); };
        failed = () => fail({name:'InvalidAccessError'});
      },
      play() { assert.ok(['READY', 'PAUSED'].includes(state)); state = 'PLAYING'; },
      pause() { assert.equal(state, 'PLAYING'); state = 'PAUSED'; },
      getDuration: () => 12000,
      getCurrentTime: () => time,
      seekTo(target, done) {
        assert.ok(['PLAYING', 'PAUSED'].includes(state));
        assert.equal(seekDone, undefined);
        seeks.push(target);
        seekDone = () => { seekDone = undefined; time = target; done(); };
      },
      stop() { assert.ok(['READY', 'PLAYING', 'PAUSED'].includes(state)); state = 'IDLE'; },
      close() { assert.equal(state, 'IDLE'); state = 'NONE'; },
    }},
  });
  Element.prototype.getBoundingClientRect = () => ({left:0, top:0, width:640, height:360});
  vm.runInNewContext(bundle.outputFiles[0].text, {
    document, window, HTMLObjectElement: Element, performance: { now: () => 1000 },
    setTimeout, clearTimeout, queueMicrotask,
  });
  const [title, , video, status, controls] = host.children;
  assert.equal(title.textContent, 'Movies');
  assert.equal(video.src, undefined);
  controls.children[0].dispatchEvent(new Event('click'));
  assert.equal(title.textContent, 'Test Movie');
  assert.equal(video.src, undefined);
  if (mode === 'native-missing') {
    assert.match(host.children[1].textContent, /API unavailable/);
    assert.equal(controls.children[0].textContent, 'Back to Movies');
    return;
  }
  controls.children[0].dispatchEvent(new Event('click'));
  assert.equal(title.textContent, 'Video Player');
  if (native) {
    const tick = () => new Promise(resolve => setImmediate(resolve));
    const visible = hidden => { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')); };
    visible(true);
    ready();
    await tick();
    assert.equal(state, 'NONE');
    assert.equal(title.textContent, 'Test Movie');
    document.activeElement = null;
    visible(false);
    assert.equal(document.activeElement.textContent, 'Play');
    controls.children[0].dispatchEvent(new Event('click'));
    failed();
    await tick();
    assert.match(status.textContent, /prepare: InvalidAccessError/);
    controls.children[0].dispatchEvent(new Event('click'));
    await tick();
    ready();
    await tick();
    assert.equal(state, 'PLAYING');
    const oldListener = listener;
    listener.onstreamcompleted();
    await tick();
    assert.equal(state, 'NONE');
    assert.equal(title.textContent, 'Test Movie');
    controls.children[0].dispatchEvent(new Event('click'));
    ready();
    await tick();
    oldListener.onerror('PLAYER_ERROR_UNKNOWN');
    assert.equal(status.textContent, 'playing');
    assert.equal(opens, 4);
    const press = key => window.dispatchEvent(Object.assign(new Event('keydown', {cancelable:true}), {key}));
    press('ArrowRight');
    press('ArrowRight');
    assert.equal(document.activeElement.textContent, 'Seek Backward 3s');
    document.activeElement.dispatchEvent(new Event('click'));
    document.activeElement.dispatchEvent(new Event('click'));
    assert.deepEqual(seeks, [1000]);
    seekDone();
    await tick();
    assert.equal(host.children[5].textContent, '0:01 / 0:12');
    controls.children.find(item => item.textContent === 'Pause').dispatchEvent(new Event('click'));
    assert.equal(state, 'PAUSED');
    press('ArrowRight');
    assert.equal(document.activeElement.textContent, 'Seek Forward 3s');
    document.activeElement.dispatchEvent(new Event('click'));
    assert.deepEqual(seeks, [1000, 4000]);
    controls.children[0].dispatchEvent(new Event('click'));
    await tick();
    assert.equal(status.textContent, 'paused');
    document.activeElement = null;
    const back = Object.assign(new Event('keydown', {cancelable:true}), {keyCode:10009});
    window.dispatchEvent(back);
    await tick();
    assert.equal(back.defaultPrevented, true);
    assert.equal(state, 'PAUSED');
    seekDone();
    await tick();
    assert.equal(state, 'NONE');
    assert.equal(document.activeElement.textContent, 'Play');
    controls.children.find(item => item.textContent === 'Test offline error').dispatchEvent(new Event('click'));
    await tick();
    assert.equal(title.textContent, 'Test Movie');
    assert.match(host.children[1].textContent, /Offline error test/);
    assert.equal(document.activeElement.textContent, 'Play');
    assert.equal(opens, 4, 'error recovery does not open AVPlay or restart');
    document.activeElement.dispatchEvent(new Event('click'));
    ready();
    await tick();
    assert.equal(state, 'PLAYING');
    assert.equal(opens, 5);
    visible(true);
    await tick();
    assert.equal(state, 'NONE');
    return;
  }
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
}
