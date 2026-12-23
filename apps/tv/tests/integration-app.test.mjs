// The whole application, from its real entry point (the built Dev stage: index.html, app.js, boot.css), in a real
// Chromium with its real IndexedDB. Nothing of the app is replaced or imported here; keys are pressed as a remote would.
//
// What is simulated, and therefore NOT Samsung evidence: AVPlay (the browser has none, so the app uses its own HTML5
// stand-in, which really decodes the packaged CC0 test clips) and the screensaver call (recorded by a stub).
//
// LORI_APP_STAGE names another stage folder to test, for example a release candidate.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { devStage } from '../scripts/build-dev-stage.mjs';
import { browserName, DOWN, openBrowser, serveStage, sleep } from './browser.mjs';
const stage = process.env.LORI_APP_STAGE ? path.resolve(process.env.LORI_APP_STAGE) : devStage;
const INIT = `window.__saver = []; window.webapis = { appcommon: { AppCommonScreenSaverState: { SCREEN_SAVER_OFF: 0, SCREEN_SAVER_ON: 1 }, setScreenSaver(v, ok) { window.__saver.push(v); setTimeout(ok, 0); } } };`;
const READY = `document.getElementById('boot-status')?.dataset.state === 'ready' && !!document.querySelector('.app-frame')`;
const status = `document.querySelector('#player [role=status]').textContent`, playerOpen = `!document.getElementById('player').hidden`;
const playing = `(v => !!v && !v.paused && v.currentTime > 0.2)(document.querySelector('video'))`;
const kv = (mode, body) => `new Promise((ok, bad) => { const r = indexedDB.open('lori-tv'); r.onerror = () => bad(r.error); r.onsuccess = () => { const db = r.result, tx = db.transaction('kv', '${mode}'), s = tx.objectStore('kv'); let out; ${body}; tx.oncomplete = () => { db.close(); ok(out); }; tx.onerror = () => bad(tx.error); }; })`;
const dbGet = k => kv('readonly', `const q = s.get(${JSON.stringify(k)}); q.onsuccess = () => { out = q.result; }`), dbPut = (k, v) => kv('readwrite', `s.put(${JSON.stringify(v)}, ${JSON.stringify(k)})`), dbKeys = kv('readonly', `const q = s.getAllKeys(); q.onsuccess = () => { out = q.result; }`);
/** Starts the app and waits until it is usable; rejects when it does not become so. */
async function startApp(b, url, ms = 15000) { await b.goto(url); await b.until(READY, ms); await b.until(`!!document.activeElement?.id && document.getElementById('frame-screen').children.length > 0`, ms); }
const go = async (b, screen) => { await b.run(`document.getElementById('frame-nav-${screen}').click()`); await b.until(`document.getElementById('frame-nav-${screen}').getAttribute('aria-current') === 'page'`); await sleep(150); };
/** Presses a button once it is there (a screen is drawn again after the player closes). */
const click = async (b, id) => { await b.until(`!!document.getElementById(${JSON.stringify(id)})`); await b.run(`document.getElementById(${JSON.stringify(id)}).click()`); };
const card = title => `[...document.querySelectorAll('button.card')].find(c => c.querySelector('.card-title')?.textContent === ${JSON.stringify(title)})`;
/** Searches for a title: works with the small test catalog and with a full one, where Movies shows rows. */
const find = async (b, words) => { await go(b, 'search'); await b.run(`(i => { i.value = ${JSON.stringify(words)}; i.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('search-input'))`); };
const openTitle = async (b, title) => { await find(b, title.replace(' [Test]', '')); await b.until(`!!${card(title)}`); await b.run(`${card(title)}.click()`); await b.until(`document.querySelector('.details-title')?.textContent === ${JSON.stringify(title)}`); };
/** A restricted session: search is closed and no screen shows the unrated test titles. */
const closed = async b => { await go(b, 'search'); assert.equal(await b.run(`!!document.getElementById('search-input')`), false); for (const s of ['home', 'movies', 'series']) { await go(b, s); assert.doesNotMatch(await b.run(text), /LORI (Test|Track)/, s); } };
const text = `document.getElementById('frame-content').innerText`;

test('an app that cannot start fails this test: a broken script is noticed', { timeout: 30000 }, async () => {
  const site = await serveStage(stage, name => (name === 'app.js' ? Buffer.from('throw new Error("broken on purpose")') : null)), b = await openBrowser({ url: site.url });
  try { await assert.rejects(startApp(b, site.url, 2500), /Not reached/); assert.match(b.problems.join(), /broken on purpose/); } finally { await b.close(); site.close(); fs.rmSync(b.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test(`the application in ${browserName ?? 'a browser'} with its real IndexedDB`, { timeout: 110000 }, async t => {
  let broken = false; const site = await serveStage(stage, name => (broken && name.endsWith('.mp4') ? DOWN : null)); let b = await openBrowser({ url: site.url, init: INIT });
  const step = (name, fn) => t.test(name, { timeout: 40000 }, fn), seen = [];
  try {
    await step('starts: profile known, Home shown, storage kept in IndexedDB', async () => {
      const t0 = Date.now(); await startApp(b, site.url); console.log(`application ready in ${Date.now() - t0} ms (PC, not a TV figure)`);
      assert.equal(await b.run(`document.getElementById('frame-nav-home').getAttribute('aria-current')`), 'page');
      const keys = await b.run(dbKeys); assert.ok(keys.includes('providers/registry/record'), 'the provider registry was committed'); assert.equal(await b.run(`document.querySelector('footer').innerText.includes('this session')`), false);
      assert.deepEqual(b.problems, []);
    });
    await step('catalog and search: a title is found with the on-screen keyboard and opened', async () => {
      await go(b, 'movies'); assert.ok(await b.run(`document.querySelectorAll('button.card').length`) >= 2); await go(b, 'search');
      for (const c of 'track') await b.run(`[...document.querySelectorAll('#search-osk button')].find(k => k.textContent === '${c}').click()`);
      await b.until(`!!${card('LORI Track Test')}`); await b.run(`${card('LORI Track Test')}.click()`); await b.until(`!!document.getElementById('details-primary')`);
      assert.match(await b.run(text), /Synthetic 60-second clip/); assert.equal(await b.run('document.activeElement.id'), 'details-primary');
    });
    await step('plays, hides its controls, shows them on OK; Back hides, Back closes; the screensaver follows', async () => {
      await b.key('Enter'); await b.until(playing); assert.deepEqual(await b.run('window.__saver'), [0]);
      await b.until(`document.getElementById('player').dataset.controls === 'hidden'`, 12000);
      assert.equal(await b.run(`getComputedStyle(document.querySelector('.player-buttons')).opacity`), '0');
      await b.key('Enter'); await b.until(`document.getElementById('player').dataset.controls === 'shown'`); assert.equal(await b.run('document.activeElement.id'), 'player-toggle'); assert.equal(await b.run(playing), true, 'the key only showed the controls');
      await b.key('Enter'); await b.until(`document.querySelector('video').paused`); await b.until('window.__saver.at(-1) === 1'); await sleep(4600);
      assert.equal(await b.run(`document.getElementById('player').dataset.controls`), 'shown', 'paused controls stay'); await b.key('Enter'); await b.until(playing); await b.until('window.__saver.at(-1) === 0');
      await b.key('Escape'); await b.until(`document.getElementById('player').dataset.controls === 'hidden'`); assert.equal(await b.run(playerOpen), true); await sleep(500);
      await b.key('Escape'); await b.until(`!(${playerOpen})`); assert.equal(await b.run('window.__saver.at(-1)'), 1); assert.equal(await b.run(`document.querySelector('video').hasAttribute('src')`), false, 'the player was released');
      const p = await b.run(dbGet('progress/default/' + (await b.run(dbKeys)).find(k => k.startsWith('progress/default/')).slice(17))); assert.equal(p.state, 'started'); assert.ok(p.positionMs > 2000);
    });
    await step('Play, Back and Play again, fast: nothing stays behind', async () => {
      await sleep(500); // Back twice within 450 ms counts as one press (NavigationStack); the step before ended with Back
      for (let i = 0; i < 3; i++) { await b.until(`!!document.getElementById('details-primary')`); await click(b, 'details-primary'); await sleep(i * 60); await b.key('Escape'); await b.until(`!(${playerOpen})`, 3000); await sleep(460); assert.equal(await b.run(`document.querySelector('video').hasAttribute('src')`), false); }
      await click(b, 'details-primary'); await b.until(playing); await b.until(`${status} === ''`); /* the picture moves about 3 s before playback counts as verified */ await click(b, 'player-close'); await b.until(`!(${playerOpen})`);
    });
    await step('a source that cannot play says so and offers another try, which works once the source does', async () => {
      await openTitle(b, 'LORI Test Clip'); // not played yet: Chrome keeps a video it has loaded, good or bad, for the life of the page
      broken = true; await click(b, 'details-primary'); await b.until(`!document.getElementById('player-retry').hidden`); assert.match(await b.run(status), /No source could be played/); assert.equal(await b.run('document.activeElement.id'), 'player-retry');
      broken = false; await b.key('Enter'); await b.until(playing); await b.until(`${status} === ''`); assert.equal(await b.run(`document.getElementById('player-retry').hidden`), true); await click(b, 'player-close'); await b.until(`!(${playerOpen})`);
    });
    await step('series: an episode plays; at its end the next one is offered and plays', async () => {
      await openTitle(b, 'LORI Test Series [Test]'); assert.match(await b.run(text), /S1 E3/); await click(b, 'pubep-1-1'); await b.until(playing);
      assert.match(await b.run(`document.getElementById('player-next').textContent`), /S1 E2/); await b.run(`document.querySelector('video').currentTime = 11.4`);
      await b.until(`/Up next: S1 E2/.test(${status})`, 6000); assert.equal(await b.run('document.activeElement.id'), 'player-next'); await b.until('window.__saver.at(-1) === 1');
      await b.key('Enter'); await b.until(playing); assert.match(await b.run(`document.getElementById('player-title').textContent`), /S1 E2$/); await click(b, 'player-close'); await b.until(`!(${playerOpen})`);
      seen.push(...(await b.run(dbKeys)).filter(k => k.startsWith('progress/')));
    });
    await step('favourites are kept; a second press does not open a title twice', async () => {
      await find(b, 'LORI Test'); await b.until(`!!${card('LORI Test Clip')}`); await b.run(`(c => { c.click(); c.click(); })(${card('LORI Test Clip')})`); await b.until(`!!document.getElementById('details-favorite')`); await click(b, 'details-favorite'); await b.until(`document.getElementById('details-favorite').textContent.startsWith('Remove')`);
      await b.key('Escape'); await b.until(`!document.querySelector('.details')`); await go(b, 'favorites'); assert.equal(await b.run(`!!${card('LORI Test Clip')}`), true);
    });
    await step('a kids profile stays restricted through a reload: no sources, no unrated titles', async () => {
      await go(b, 'profiles'); await b.run(`(i => { i.value = 'Kid'; i.dispatchEvent(new Event('input')); })(document.getElementById('profile-name'))`); await click(b, 'profile-kids'); await click(b, 'profile-add'); await b.until(`!!document.getElementById('profile-1')`); await sleep(200);
      await click(b, 'profile-1'); await b.until(`${dbGet('profiles:active')}.then(x => !!x && x !== 'default')`); await b.goto(site.url); await b.until(READY); await sleep(300);
      await closed(b); await go(b, 'favorites'); assert.equal(await b.run(`document.querySelectorAll('button.card').length`), 0, 'lists are per profile');
      await go(b, 'settings'); assert.equal(await b.run(`!!document.getElementById('settings-sources')`), false);
      await go(b, 'profiles'); await click(b, 'profile-0'); await b.until(`${dbGet('profiles:active')}.then(x => x === 'default')`);
    });
    await step('power cut and restart: progress, favourites and the provider registry are still there', async () => {
      await sleep(300); const before = (await b.run(dbKeys)).length, { profile } = b; await b.close('power'); b = await openBrowser({ url: site.url, init: INIT, profile }); await startApp(b, site.url);
      const keys = await b.run(dbKeys); assert.equal(keys.length, before); for (const k of seen) assert.ok(keys.includes(k)); assert.equal(await b.run(`!!${card('LORI Track Test')}`), true, 'Continue Watching is back'); await go(b, 'favorites'); assert.equal(await b.run(`!!${card('LORI Test Clip')}`), true);
    });
    await step('a registry write cut off half-way repairs itself at the next start', async () => {
      const rec = await b.run(dbGet('providers/registry/record')), floor = await b.run(dbGet('providers/registry/floor')); await b.run(dbPut('providers/registry/floor', { ...floor, hash: `PENDING:${rec.hash}` })); await startApp(b, site.url);
      assert.equal((await b.run(dbGet('providers/registry/floor'))).hash, rec.hash); await go(b, 'settings'); assert.equal(await b.run(`!!document.getElementById('providers-locked')`), false);
    });
    await step('a damaged profile list starts restricted, deletes nothing and recovers', async () => {
      const list = await b.run(dbGet('profiles:list')); await b.run(dbPut('profiles:list', 'damaged')); await startApp(b, site.url); assert.match(await b.run(text), /restricted mode/i); await closed(b);
      assert.equal(await b.run(dbGet('profiles:list')), 'damaged', 'left as found'); await b.run(dbPut('profiles:list', list)); await startApp(b, site.url); await find(b, 'LORI Test'); await b.until(`!!${card('LORI Test Clip')}`);
    });
    await step('no script error and no outside address in the whole run', async () => { assert.deepEqual(b.problems, []); assert.deepEqual(b.requests.filter(u => !u.startsWith(site.url) && !/^(data|blob|about):/.test(u)), []); });
  } finally { await b.close(); site.close(); fs.rmSync(b.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
