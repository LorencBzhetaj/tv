// node p2.mjs <port> <test>...  — P2 checks inside the LORI TV Dev page on the TV (web inspector).
// Remote keys are synthesized as KeyboardEvents with Tizen key codes; native state comes from webapis.avplay.
import { execFileSync } from 'node:child_process';
const [port, ...tests] = process.argv.slice(2);
const prelude = `
const H = window.__p2 || (window.__p2 = (() => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = id => document.getElementById(id);
  const nat = () => { try { const a = webapis.avplay; return { state: a.getState(), t: a.getCurrentTime() }; } catch (e) { return { state: 'ERR', err: e && e.name }; } };
  const key = async (key, keyCode, wait = 300) => {
    const target = document.activeElement || document.body;
    for (const type of ['keydown', 'keyup']) { const ev = new KeyboardEvent(type, { key, bubbles: true, cancelable: true }); Object.defineProperty(ev, 'keyCode', { get: () => keyCode }); target.dispatchEvent(ev); }
    await sleep(wait);
  };
  const K = { up: ['ArrowUp', 38], down: ['ArrowDown', 40], left: ['ArrowLeft', 37], right: ['ArrowRight', 39], ok: ['Enter', 13], back: ['XF86Back', 10009] };
  const press = async (name, n = 1, wait = 300) => { for (let i = 0; i < n; i++) await key(K[name][0], K[name][1], wait); };
  const waitFor = async (fn, ms = 20000, step = 100) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return { ok: true, ms: Math.round(performance.now() - t0) }; await sleep(step); } return { ok: false, ms }; };
  const focus = () => document.activeElement && document.activeElement.id;
  const heading = () => { const h = document.querySelector('#frame-screen h1, #frame-screen h2'); return h && h.textContent; };
  const cards = prefix => [...document.querySelectorAll('[id^="' + prefix + '"]')].map(n => n.id + ':' + (n.children[1] ? n.children[1].textContent : n.textContent));
  const cardFor = (prefix, title) => [...document.querySelectorAll('[id^="' + prefix + '"]')].find(n => n.textContent.includes(title));
  const go = async s => { $('frame-nav-' + s).click(); await sleep(400); await waitFor(() => document.querySelector('#frame-screen [id]'), 3000, 50); if (!window.__lazyRows) window.__loriBench?.buildAll?.(); };
  // B5 builds Movies and Series rows as the focus comes near; content checks need them all. Timing tools set window.__lazyRows.
  const playerOpen = () => !$('player').hidden;
  const pstatus = () => { const s = document.querySelector('.player-status'); return s && s.textContent; };
  const openDetails = async title => { await go('movies'); const c = cardFor('grid-movies-', title); if (!c) return false; c.focus(); await press('ok'); const w = await waitFor(() => $('details-primary') || $('details-watchlist'), 5000, 50); await sleep(150); return w.ok; };
  const mem = () => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
  return { sleep, $, nat, key, press, waitFor, focus, heading, cards, cardFor, go, playerOpen, pstatus, openDetails, mem };
})());
`;
const T = {
  boot: `return { ready: H.$('boot-status').dataset.state, avplay: !!(window.webapis && webapis.avplay), surface: H.$('player').querySelector('.player-surface').tagName, footer: document.querySelector('footer').innerText, focus: H.focus(), rails: [...document.querySelectorAll('#frame-screen h2')].map(h => h.textContent), mem: H.mem() };`,
  remote: `
    await H.go('home'); const seq = [H.focus()];
    for (const k of ['right', 'left', 'down', 'up', 'up', 'right', 'left', 'down']) { await H.press(k); seq.push(k + '>' + H.focus()); }
    return { seq };`,
  screens: `
    const out = {};
    for (const s of ['movies', 'series', 'search', 'watchlist', 'settings', 'home']) { await H.go(s); out[s] = { heading: H.heading(), focus: H.focus(), items: H.cards(s === 'home' ? 'rail-' : 'grid-' + s + '-').slice(0, 6) }; }
    return out;`,
  detailsWatchlist: `
    const r = {}; r.details = await H.openDetails('LORI Track Test');
    r.primary = H.$('details-primary') && H.$('details-primary').textContent; r.focusOnOpen = H.focus();
    const wl = H.$('details-watchlist'); r.wlBefore = wl && wl.textContent; wl.focus(); await H.press('ok'); await H.sleep(500); r.wlAfter = H.$('details-watchlist').textContent;
    const meta = H.cardFor('grid-movies-', 'Night of the Living Dead');
    await H.press('back'); await H.sleep(500); r.afterBack = { heading: H.heading(), focus: H.focus() };
    await H.go('watchlist'); r.watchlist = H.cards('grid-watchlist-');
    await H.openDetails('Night of the Living Dead'); r.metadataOnly = { primary: !!H.$('details-primary'), sources: !!H.$('details-sources'), text: (H.$('frame-screen').innerText || '').slice(0, 160) };
    await H.press('back'); await H.sleep(400);
    return r;`,
  search: `
    await H.go('search'); const input = H.$('search-input'); input.focus();
    const typed = async q => { input.value = q; input.dispatchEvent(new Event('input', { bubbles: true })); await H.sleep(900); return [...document.querySelectorAll('#frame-screen [id^="result-"], #frame-screen [id^="grid-search"], #frame-screen .card')].map(n => n.id + ':' + n.textContent.slice(0, 60)).slice(0, 8); };
    const r = { track: await typed('track'), night: await typed('night'), none: await typed('zzzz') };
    await typed('track'); H.$('search-input').focus(); await H.key('Select', 65376, 600); r.afterDone = H.focus();
    r.recent = [...document.querySelectorAll('[id^="recent-"]')].map(n => n.textContent);
    return r;`,
  settings: `
    await H.go('settings'); const sel = [...document.querySelectorAll('select')].map(s => s.id + '=' + s.value);
    const loc = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'sq'));
    loc.value = 'sq'; loc.dispatchEvent(new Event('change', { bubbles: true })); await H.sleep(500);
    const sq = { heading: H.heading(), nav: H.$('frame-nav-movies').textContent };
    loc.value = 'en'; loc.dispatchEvent(new Event('change', { bubbles: true })); await H.sleep(500);
    return { selects: sel, sq, en: { heading: H.heading(), nav: H.$('frame-nav-movies').textContent } };`,
  play: `
    const r = {}; await H.openDetails('LORI Track Test'); H.$('details-primary').focus(); const t0 = performance.now(); await H.press('ok', 1, 50);
    r.start = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 1000, 20000); r.native = H.nat(); r.focus = H.focus();
    r.enabled = await H.waitFor(() => !H.$('player-audio').disabled && !H.$('player-subtitles').disabled, 15000);
    const info = () => { try { return webapis.avplay.getCurrentStreamInfo().map(s => s.type + ':' + (JSON.parse(s.extra_info).language ?? JSON.parse(s.extra_info).track_lang ?? '')); } catch (e) { return 'ERR ' + e.name; } };
    r.audioLabel = H.$('player-audio').textContent; r.subLabel = H.$('player-subtitles').textContent; r.streamsBefore = info();
    H.$('player-audio').focus(); await H.press('ok'); await H.sleep(1500); r.audioAfter = H.$('player-audio').textContent; r.streamsAfter = info();
    H.$('player-subtitles').focus(); await H.press('ok'); r.subAfter = H.$('player-subtitles').textContent;
    r.caption = await H.waitFor(() => H.$('player-caption').textContent, 20000); r.captionText = H.$('player-caption').textContent; r.captionAt = H.nat().t;
    H.$('player-toggle').focus(); await H.press('ok'); await H.sleep(300); const p1 = H.nat(); await H.sleep(2000); const p2 = H.nat(); r.pause = { p1, p2, label: H.$('player-toggle').textContent };
    await H.press('ok'); await H.sleep(1500); r.resumed = H.nat();
    const before = H.nat().t; H.$('player-forward10').focus(); await H.press('ok'); await H.sleep(1500); r.fwd10 = { before, after: H.nat().t };
    const b2 = H.nat().t; H.$('player-back10').focus(); await H.press('ok'); await H.sleep(1500); r.back10 = { before: b2, after: H.nat().t };
    r.mem = H.mem(); return r;`,
  backRelease: `
    const r = { openBefore: H.playerOpen(), nativeBefore: H.nat() }; const t0 = performance.now();
    await H.press('back', 1, 0);
    r.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); r.native = H.nat(); r.focus = H.focus(); r.primary = H.$('details-primary') && H.$('details-primary').textContent;
    return r;`,
  continueRail: `
    await H.go('home'); return { rails: [...document.querySelectorAll('#frame-screen h2')].map(h => h.textContent), cw: H.cards('rail-continue-'), focus: H.focus(), footer: document.querySelector('footer').innerText };`,
  resumePlay: `
    const r = {}; await H.openDetails('LORI Track Test'); r.primary = H.$('details-primary').textContent; H.$('details-primary').focus(); await H.press('ok', 1, 50);
    r.start = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0, 20000); await H.sleep(800); r.native = H.nat();
    await H.press('back', 1, 0); r.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); r.after = H.nat(); return r;`,
  backDuringPrepare: `
    const r = []; for (let i = 0; i < 5; i++) {
      await H.openDetails(i % 2 ? 'LORI Test Clip' : 'LORI Track Test'); H.$('details-primary').focus(); await H.press('ok', 1, 0); await H.sleep(i * 150);
      const atBack = H.nat().state; await H.press('back', 1, 0); const c = await H.waitFor(() => !H.playerOpen(), 10000, 20);
      await H.sleep(300); r.push({ delay: i * 150, atBack, closed: c.ok, ms: c.ms, native: H.nat().state, focus: H.focus() }); await H.press('back'); }
    return r;`,
  cancel30: `
    const delays = [0, 20, 50, 100, 150, 200, 300, 400, 500, 600, 700, 800, 1000, 1200, 1500]; const out = { cycles: [], leaks: 0, notNone: 0 };
    for (let i = 0; i < 30; i++) {
      const d = delays[i % delays.length]; await H.openDetails(i % 2 ? 'LORI Test Clip' : 'LORI Track Test'); H.$('details-primary').focus();
      await H.press('ok', 1, 0); await H.sleep(d); const atBack = H.nat().state; await H.press('back', 1, 0);
      const c = await H.waitFor(() => !H.playerOpen(), 10000, 20); const seen = new Set(); let maxT = 0;
      for (let k = 0; k < 20; k++) { await H.sleep(100); const n = H.nat(); seen.add(n.state); if (n.state === 'PLAYING' || n.state === 'READY') maxT = Math.max(maxT, n.t || 0); }
      const fin = H.nat().state; const leak = seen.has('PLAYING') || seen.has('READY') || seen.has('PAUSED'); if (leak) out.leaks++; if (fin !== 'NONE') out.notNone++;
      out.cycles.push(d + 'ms:' + atBack + '>' + [...seen].join('/') + (c.ok ? '' : ' OPEN') + (leak ? ' LEAK t=' + maxT : '')); await H.press('back');
    }
    await H.openDetails('LORI Test Clip'); H.$('details-primary').focus(); await H.press('ok', 1, 0);
    out.after = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 15000, 50); await H.sleep(500);
    await H.press('back', 1, 0); await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(300); out.afterNative = H.nat().state; await H.press('back'); return out;`,
  cycles: `
    const n = Number(window.__cycles || 30), out = { n, ok: 0, fail: [], startMs: [], closeMs: [], mem0: H.mem() };
    for (let i = 0; i < n; i++) {
      await H.openDetails('LORI Test Clip'); H.$('details-primary').focus(); await H.press('ok', 1, 0);
      const s = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 15000, 50);
      await H.sleep(500); await H.press('back', 1, 0); const c = await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(200);
      if (s.ok && c.ok && H.nat().state === 'NONE') { out.ok++; out.startMs.push(s.ms); out.closeMs.push(c.ms); } else out.fail.push({ i, s, c, native: H.nat().state, status: H.pstatus() });
      await H.press('back');
    }
    const p = a => { const s = [...a].sort((x, y) => x - y); return s.length ? { p50: s[Math.floor(s.length / 2)], p95: s[Math.min(s.length - 1, Math.floor(s.length * 0.95))], max: s[s.length - 1] } : null; };
    return { ...out, start: p(out.startMs), close: p(out.closeMs), startMs: undefined, closeMs: undefined, mem1: H.mem() };`,
  soakStart: `
    if (window.__soak && window.__soak.running) return 'already running';
    const S = window.__soak = { running: true, started: new Date().toISOString(), plays: 0, ended: 0, failures: [], mem: [H.mem()], lastNative: null };
    (async () => {
      const until = Date.now() + Number(window.__soakMs || 3600000);
      while (Date.now() < until && S.running) {
        await H.openDetails('LORI Track Test'); const p = H.$('details-primary'); if (!p) { S.failures.push({ at: Date.now(), why: 'no-primary' }); await H.sleep(2000); continue; }
        p.focus(); await H.press('ok', 1, 0); S.plays++;
        const s = await H.waitFor(() => H.nat().state === 'PLAYING', 20000, 200); if (!s.ok) S.failures.push({ at: Date.now(), why: 'no-start', status: H.pstatus(), native: H.nat().state });
        const e = await H.waitFor(() => !H.playerOpen(), 90000, 500); if (e.ok) S.ended++; else { S.failures.push({ at: Date.now(), why: 'no-end', native: H.nat() }); await H.press('back', 1, 0); await H.waitFor(() => !H.playerOpen(), 10000); }
        S.lastNative = H.nat().state; if (S.plays % 10 === 0) S.mem.push(H.mem()); await H.press('back'); await H.sleep(500);
      }
      S.running = false; S.finished = new Date().toISOString(); S.mem.push(H.mem());
    })();
    return 'started';`,
  trackDebug: `
    const a = webapis.avplay; await H.openDetails('LORI Track Test'); H.$('details-primary').click(); const log = [];
    for (let i = 0; i < 40; i++) { await H.sleep(200); let n; try { n = a.getTotalTrackInfo().length; } catch (e) { n = 'ERR ' + e.name; } log.push(a.getState() + '/' + n + '/' + H.$('player-audio').textContent); if (a.getState() === 'PLAYING' && a.getCurrentTime() > 1500) break; }
    const info = a.getTotalTrackInfo().map(t => t.type + '#' + t.index + ' ' + String(t.extra_info).slice(0, 50));
    return { log, info, audioBtn: H.$('player-audio').textContent, subBtn: H.$('player-subtitles').textContent, disabled: [H.$('player-audio').disabled, H.$('player-subtitles').disabled] };`,
  subDebug: `
    const a = webapis.avplay;
    if (!a.__wrapped) { a.__wrapped = true; const sl = a.setListener.bind(a), st = a.setSelectTrack.bind(a), ss = a.setSilentSubtitle.bind(a);
      a.setListener = l => sl(Object.assign({}, l, { onsubtitlechange: (...x) => { (window.__sublog = window.__sublog || []).push(Math.round(a.getCurrentTime()) + ' ' + JSON.stringify(x).slice(0, 120)); l.onsubtitlechange && l.onsubtitlechange(...x); } }));
      a.setSelectTrack = (t, i) => { (window.__sublog = window.__sublog || []).push('select ' + t + ' ' + i); return st(t, i); };
      a.setSilentSubtitle = s => { (window.__sublog = window.__sublog || []).push('silent ' + s); return ss(s); }; }
    window.__sublog = [];
    await H.openDetails('LORI Track Test'); H.$('details-primary').click();
    await H.waitFor(() => !H.$('player-subtitles').disabled, 20000);
    const t0 = a.getCurrentTime(); H.$('player-subtitles').click(); await H.sleep(200);
    H.$('player-audio').click(); await H.sleep(1500);
    let streams; try { streams = a.getCurrentStreamInfo().map(s => s.type + ':' + s.extra_info.slice(0, 40)); } catch (e) { streams = 'ERR ' + e.name; }
    const cap = await H.waitFor(() => H.$('player-caption').textContent, 22000);
    return { t0, sub: H.$('player-subtitles').textContent, audio: H.$('player-audio').textContent, streams, cap, caption: H.$('player-caption').textContent, t1: a.getCurrentTime(), log: window.__sublog };`,
  extSub: `
    const a = webapis.avplay, log = [], uri = tizen.filesystem.toURI('wgt-package/media/lori-tracks-test.mp4'), srt = tizen.filesystem.toURI('wgt-package/media/lori-tracks-test.srt');
    const path = decodeURIComponent(srt.replace(/^file:\\/\\//, ''));
    try { a.close(); } catch (e) {}
    a.open(uri);
    a.setListener({ onsubtitlechange: (...x) => log.push(Math.round(a.getCurrentTime()) + ' ' + JSON.stringify(x).slice(0, 100)), onerror: e => log.push('error ' + e) });
    let ext; try { a.setExternalSubtitlePath(path); ext = 'ok'; } catch (e) { ext = 'ERR ' + e.name; }
    a.setDisplayRect(0, 0, 1920, 1080);
    await new Promise((ok, no) => a.prepareAsync(ok, no));
    a.play(); await H.sleep(12000);
    let tracks; try { tracks = a.getTotalTrackInfo().map(t => t.type + '#' + t.index); } catch (e) { tracks = e.name; }
    a.stop(); a.close();
    return { uri, path, ext, tracks, log, state: a.getState() };`,
  okDebug: `
    const c = H.$('grid-movies-0'); c.focus(); const before = H.focus();
    await H.press('ok', 1, 800); const a1 = { focus: H.focus(), details: !!H.$('details-primary') };
    if (!a1.details) { c.click(); await H.sleep(800); }
    return { before, a1, afterClick: { focus: H.focus(), details: !!H.$('details-primary') }, nav: H.$('frame-screen').dataset };`,
  wedge: `
    const r = { htmlPlayer: document.documentElement.dataset.player, framePlayer: (document.querySelector('[data-player]') || {}).dataset, inert: [...document.querySelectorAll('[inert]')].map(n => n.id || n.className), playerHidden: H.$('player').hidden };
    const t0 = performance.now(); r.idb = await Promise.race([new Promise(ok => { const q = indexedDB.open('lori-tv'); q.onsuccess = () => { const tx = q.result.transaction(['kv'], 'readonly'); const g = tx.objectStore('kv').count(); g.onsuccess = () => { q.result.close(); ok('count ' + g.result + ' in ' + Math.round(performance.now() - t0) + ' ms'); }; }; q.onerror = () => ok('open error'); q.onblocked = () => ok('blocked'); }), H.sleep(3000).then(() => 'TIMEOUT')]);
    H.$('frame-nav-home').click(); await H.sleep(1500); r.afterHome = { focus: H.focus(), ids: [...document.querySelectorAll('#frame-screen [id]')].map(n => n.id).slice(0, 5) };
    return r;`,
  roundTrips: `
    let ok = 0; for (let i = 0; i < 40; i++) { if (await H.openDetails('LORI Test Clip') && H.$('details-primary')) ok++; }
    await H.press('back'); await H.sleep(500);
    return { ok, of: 40, afterBack: H.focus() };`,
  sleepBtn: `
    const b = H.$('player-sleep'); if (!b) return 'no sleep button'; b.focus(); const seen = [b.textContent];
    for (let i = 0; i < 4; i++) { await H.press('ok', 1, 200); seen.push(b.textContent); }
    return { seen, playerOpen: H.playerOpen(), native: H.nat().state };`,
  // Same steps as cycles, run inside the page with NO inspector session attached (start it, disconnect, read
  // later with detachedStatus): separates in-app slowdown from anything the attached harness session causes.
  detachedCycles: `
    if (window.__dsoak && window.__dsoak.running) return 'already running';
    const S = window.__dsoak = { running: true, started: Date.now(), rows: [], fails: 0 };
    (async () => {
      const until = Date.now() + Number(window.__soakMs || 2400000);
      while (Date.now() < until && S.running) {
        await H.openDetails('LORI Test Clip'); H.$('details-primary').focus(); await H.press('ok', 1, 0);
        const s = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 15000, 50);
        await H.sleep(500); await H.press('back', 1, 0); const c = await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(200);
        if (s.ok && c.ok && H.nat().state === 'NONE') S.rows.push([Math.round((Date.now() - S.started) / 1000), s.ms, c.ms]); else S.fails++;
        await H.press('back');
      }
      S.running = false;
    })();
    return 'started';`,
  // Phase split per cycle (M1): press→native open, open→playing>500 ms, back→native close, native close→overlay hidden.
  phaseCycles: `
    if (window.__psoak && window.__psoak.running) return 'already running';
    const A = webapis.avplay, P = window.__psoak = { running: true, started: Date.now(), rows: [], fails: 0, ts: {} };
    if (!A.__phase) { const o = A.open, c = A.close; A.open = function (...x) { window.__psoak.ts.open = performance.now(); return o.apply(A, x); }; A.close = function (...x) { window.__psoak.ts.close = performance.now(); return c.apply(A, x); }; A.__phase = 1; }
    (async () => {
      const until = Date.now() + Number(window.__soakMs || 1200000);
      while (Date.now() < until && P.running) {
        await H.openDetails('LORI Test Clip'); H.$('details-primary').focus(); P.ts = {};
        const t0 = performance.now(); await H.press('ok', 1, 0);
        const s = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 15000, 20); const t1 = performance.now();
        await H.sleep(500); const t2 = performance.now(); await H.press('back', 1, 0);
        const c = await H.waitFor(() => !H.playerOpen(), 10000, 10); const t3 = performance.now();
        if (s.ok && c.ok && P.ts.open && P.ts.close) P.rows.push([Math.round((Date.now() - P.started) / 1000), Math.round(P.ts.open - t0), Math.round(t1 - P.ts.open), Math.round(P.ts.close - t2), Math.round(t3 - P.ts.close)]); else P.fails++;
        await H.sleep(200); await H.press('back');
      }
      P.running = false;
    })();
    return 'started';`,
  // Online soak (package 2): real Blender titles in turn, 90 s each with one seek. Row: [s, title 0/1, start ms, media ms advanced
  // in 70 s of playback, close ms, heap MB, native opens, 1 if the film ended]. Failures keep a reason in P.errors.
  onlineCycles: `
    if (window.__psoak && window.__psoak.running) return 'already running';
    const A = webapis.avplay, P = window.__psoak = { running: true, started: Date.now(), rows: [], fails: 0, errors: [], opens: 0 };
    if (!A.__count) { const o = A.open; A.open = function (...x) { window.__psoak.opens++; return o.apply(A, x); }; A.__count = 1; }
    (async () => {
      const until = Date.now() + Number(window.__soakMs || 1200000), titles = ['Elephants Dream', 'Tears of Steel', 'Big Buck Bunny', 'Sprite Fright']; /* Sintel stays out: its 1080p recovery is checked after the soak */
      for (const e of ['offline', 'online']) window.addEventListener(e, () => P.errors.push([Math.round((Date.now() - P.started) / 1000), e]));
      for (let i = 0; Date.now() < until && P.running; i++) {
        const at = Math.round((Date.now() - P.started) / 1000), err = why => { P.fails++; P.errors.push([at, i % titles.length, why, H.pstatus(), H.nat().state]); };
        try {
          await H.openDetails(titles[i % titles.length]); H.$('details-primary').focus(); P.opens = 0;
          const t0 = performance.now(); await H.press('ok', 1, 0);
          const s = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 60000, 50), startMs = Math.round(performance.now() - t0);
          if (!s.ok) err('start'); else {
            await H.waitFor(() => !H.$('player-forward10').disabled, 20000, 50); await H.sleep(12000); H.$('player-forward10').focus(); await H.press('ok', 1, 5000);
            let adv = 0, last = H.nat().t; const p0 = performance.now(); while (performance.now() - p0 < 70000 && H.playerOpen()) { await H.sleep(1000); const t = H.nat().t; if (t > last && t - last < 3000) adv += t - last; last = t; }
            const ended = !H.playerOpen(), c0 = performance.now(); if (!ended) await H.press('back', 1, 0); const c = await H.waitFor(() => !H.playerOpen(), 15000, 10);
            if (!c.ok) err('close'); else P.rows.push([at, i % titles.length, startMs, Math.round(adv), Math.round(performance.now() - c0), H.mem(), P.opens, ended ? 1 : 0]);
            if (!ended && adv < 60000) err('stalled ' + Math.round(adv));
          }
          if (H.playerOpen()) { await H.press('back', 1, 0); await H.waitFor(() => !H.playerOpen(), 15000, 50); }
        } catch (e) { err('throw ' + (e && e.message)); }
        await H.sleep(500); await H.press('back');
      }
      P.running = false;
    })();
    return 'started';`,
  // Step split inside press→open (M1): overlay shown, IndexedDB transactions, last tx→open gap, promise micro-bench.
  stepCycles: `
    if (window.__psoak && window.__psoak.running) return 'already running';
    const A = webapis.avplay, P = window.__psoak = { running: true, started: Date.now(), rows: [], fails: 0, ts: {}, tx: [] };
    if (!A.__phase) { const o = A.open, c = A.close; A.open = function (...x) { window.__psoak.ts.open = performance.now(); return o.apply(A, x); }; A.close = function (...x) { window.__psoak.ts.close = performance.now(); return c.apply(A, x); }; A.__phase = 1; }
    if (!IDBDatabase.prototype.__step) { const t = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (...x) { const tx = t.apply(this, x), s0 = performance.now(); tx.addEventListener('complete', () => { const Q = window.__psoak; if (Q) Q.tx.push([s0, performance.now(), tx.__key || '?', String(x[1] || 'readonly')[4]]); }); return tx; }; for (const m of ['get', 'put', 'getAllKeys', 'delete']) { const f = IDBObjectStore.prototype[m]; IDBObjectStore.prototype[m] = function (...y) { try { this.transaction.__key = m === 'getAllKeys' ? '*keys' : String(y[m === 'put' ? 1 : 0]).replace(/[0-9a-f]{8,}/g, '#').slice(0, 40); } catch (e) {} return f.apply(this, y); }; } IDBDatabase.prototype.__step = 1; }
    const player = document.getElementById('player');
    new MutationObserver(() => { if (!player.hidden && !P.ts.shown) P.ts.shown = performance.now(); }).observe(player, { attributes: true, attributeFilter: ['hidden'] });
    const bench = async () => { const b0 = performance.now(); for (let i = 0; i < 5000; i++) await null; return performance.now() - b0; };
    (async () => {
      const until = Date.now() + Number(window.__soakMs || 1200000);
      while (Date.now() < until && P.running) {
        await H.openDetails('LORI Test Clip'); H.$('details-primary').focus();
        const mb = await bench();
        P.ts = {}; P.tx = [];
        const t0 = performance.now(); await H.press('ok', 1, 0);
        const s = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 15000, 20); const t1 = performance.now();
        const open = P.ts.open, pre = P.tx.filter(x => x[0] >= t0 && x[1] <= (open || t1));
        const last = pre.length ? Math.max(...pre.map(x => x[1])) : null, first = pre.length ? Math.min(...pre.map(x => x[0])) : null;
        await H.sleep(500); const t2 = performance.now(); await H.press('back', 1, 0);
        const c = await H.waitFor(() => !H.playerOpen(), 10000, 10); const t3 = performance.now();
        const r = x => (x == null ? null : Math.round(x));
        if (s.ok && c.ok && open && P.ts.close) P.rows.push([Math.round((Date.now() - P.started) / 1000), r(open - t0), r(t1 - open), r(P.ts.close - t2), r(t3 - P.ts.close),
          r(P.ts.shown ? P.ts.shown - t0 : null), r(first === null ? null : first - t0), r(last === null ? null : open - last), pre.length, r(pre.reduce((a, x) => a + x[1] - x[0], 0)), r(pre.reduce((a, x) => Math.max(a, x[1] - x[0]), 0)), r(mb), pre.map(x => [x[2], x[3], r(x[0] - t0), r(x[1] - x[0])])]); else P.fails++;
        await H.sleep(200); await H.press('back');
      }
      P.running = false;
    })();
    return 'started';`,
  phaseStatus: `const P = window.__psoak; if (!P) return null; const med = a => { const x = [...a].sort((p, q) => p - q); return x[x.length >> 1]; };
    const end = P.rows.length ? P.rows[P.rows.length - 1][0] : 0;
    const w = (a, b) => { const r = P.rows.filter(x => x[0] >= a && x[0] < b); return r.length ? { n: r.length, pressToOpen: med(r.map(x => x[1])), openToPlay: med(r.map(x => x[2])), backToClose: med(r.map(x => x[3])), closeToHidden: med(r.map(x => x[4])) } : null; };
    return { running: P.running, cycles: P.rows.length, fails: P.fails, first5min: w(0, 300), mid: w(end / 2 - 150, end / 2 + 150), last5min: w(end - 300, end + 1), elapsedS: end };`,
  detachedStatus: `const S = window.__dsoak; if (!S) return null; const med = a => { const x = [...a].sort((p, q) => p - q); return x[x.length >> 1]; };
    const win = (a, b) => S.rows.filter(r => r[0] >= a && r[0] < b); const w = (a, b) => { const r = win(a, b); return r.length ? { n: r.length, start: med(r.map(x => x[1])), close: med(r.map(x => x[2])) } : null; };
    const end = S.rows.length ? S.rows[S.rows.length - 1][0] : 0;
    return { running: S.running, cycles: S.rows.length, fails: S.fails, first5min: w(0, 300), mid: w(end / 2 - 150, end / 2 + 150), last5min: w(end - 300, end + 1), elapsedS: end };`,
  soakStatus:`const S = window.__soak; return S ? { ...S, failures: S.failures.slice(-5), failureCount: S.failures.length } : null;`,
};
for (const name of tests) {
  const [id, arg] = name.split('=');
  const body = T[id]; if (!body) { console.log(`--- ${id}: unknown`); continue; }
  const set = arg ? (id === 'cycles' ? `window.__cycles=${Number(arg)};` : (id === 'soakStart' || id === 'detachedCycles' || id === 'phaseCycles' || id === 'onlineCycles' || id === 'stepCycles') ? `window.__soakMs=${Number(arg)};` : '') : '';
  const expr = `(async () => { ${prelude} ${set} try { ${body} } catch (e) { return 'THROW ' + (e && (e.stack || e.message || e)); } })()`;
  const out = execFileSync('node', ['cdp.mjs', port, expr], { encoding: 'utf8', maxBuffer: 1 << 24 });
  console.log(`--- ${id}\n${out.trim()}`);
}
