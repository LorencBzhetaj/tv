// node reg2.mjs <port> <test>...  — integrated regression scenarios added 2026-12-05 (reuses the p2.mjs helpers).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [port, ...tests] = process.argv.slice(2);
const src = fs.readFileSync(new URL('./p2.mjs', import.meta.url), 'utf8');
const prelude = src.slice(src.indexOf('const prelude = `') + 17, src.indexOf('`;\nconst T'));
const extra = `
const X = window.__x || (window.__x = {
  ids: p => [...document.querySelectorAll('[id^="' + p + '"]')].map(n => n.id),
  txt: id => { const n = document.getElementById(id); return n ? n.textContent.replace(/\\s+/g, ' ').trim().slice(0, 140) : null; },
  status: () => (document.getElementById('frame-status') || {}).textContent || '',
  click: async (id, wait = 500) => { const n = document.getElementById(id); if (!n) return false; n.focus(); n.click(); await H.sleep(wait); return true; },
  typeSearch: async q => { const i = document.getElementById('search-input'); if (!i) return false; i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); await H.sleep(900); return true; },
});`;
const T = {
  live: `
    await H.go('live'); const ch = X.ids('live-ch-'); const rows = ch.slice(0, 6).map(X.txt);
    const first = document.querySelector('[id^="live-ch-"]:not(.unavailable)'); first.focus(); const t0 = performance.now(); await H.press('ok', 1, 50);
    const start = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0, 20000); await H.sleep(1500);
    const s1 = H.pstatus(); await H.key('ChannelUp', 427, 200); const zap = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0, 20000); await H.sleep(800);
    const s2 = H.pstatus(); await H.press('back', 1, 0); const closed = await H.waitFor(() => !H.playerOpen(), 10000, 20);
    return { channels: ch.length, rows, start, statusAfterOpen: s1, zap, statusAfterZap: s2, closed, native: H.nat().state, focus: H.focus() };`,
  guide: `
    await H.go('guide'); const cells = X.ids('guide-'); const sample = cells.slice(0, 4).map(X.txt);
    return { cells: cells.length, sample, focus: H.focus(), mem: H.mem() };`,
  sports: `
    await H.go('sports'); await X.click('sports-tab-live', 600); const note = [...document.querySelectorAll('#frame-screen p')].map(p => p.textContent).find(t => /Test data/.test(t)) || null;
    const tabs = X.ids('sports-tab-'), filters = X.ids('sports-filter-'), live = X.ids('sports-ev-').map(X.txt);
    const r = { note, tabs, filters, live, focus: H.focus() };
    const watch = document.querySelector('[id^="sports-ev-"]'); watch.focus(); await H.press('ok', 1, 50);
    r.watch = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0, 20000); r.watchStatus = H.pstatus();
    await H.press('back', 1, 0); r.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(500);
    const blocked = X.ids('sports-ev-')[1]; if (blocked) { await X.click(blocked, 800); r.blockedStatus = X.status(); r.blockedOpen = H.playerOpen(); if (H.playerOpen()) { await H.press('back', 1, 0); await H.waitFor(() => !H.playerOpen(), 10000, 20); } }
    await X.click('sports-tab-upcoming', 600); r.upcoming = X.ids('sports-ev-').map(X.txt); await X.click(X.ids('sports-ev-')[0], 600); r.upcomingStatus = H.playerOpen() ? 'PLAYER (starts within 15 min)' : X.status(); if (H.playerOpen()) { await H.press('back', 1, 0); await H.waitFor(() => !H.playerOpen(), 10000, 20); }
    await X.click('sports-tab-results', 600); r.results = X.ids('sports-ev-').map(X.txt);
    r.native = H.nat().state; return r;`,
  epgSearch: `
    await H.go('guide'); const title = (X.txt(X.ids('guide-')[0]) || '').replace(/^[0-9:–-]+/, '').split(' ').slice(0, 2).join(' ');
    await H.go('search'); await X.typeSearch(title); const ontv = X.ids('ontv-').map(X.txt);
    const r = { query: title, ontv };
    const first = X.ids('ontv-')[0]; if (first) { await X.click(first, 800); r.afterOk = { playerOpen: H.playerOpen(), status: X.status() };
      if (H.playerOpen()) { r.play = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0, 20000); await H.press('back', 1, 0); r.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); } }
    return r;`,
  wtw: `
    const r = { opened: await H.openDetails('Where to Watch') }; await H.sleep(300);
    r.heading = [...document.querySelectorAll('.where-to-watch h2')].map(h => h.textContent); r.chips = X.ids('wtw-').map(X.txt);
    r.attribution = (document.querySelector('.where-to-watch .attribution') || {}).textContent || null;
    r.primary = X.txt('details-primary'); r.availability = [...document.querySelectorAll('#frame-screen p')].map(p => p.textContent).find(t => /not available|Information only/i.test(t)) || null;
    const nf = X.ids('wtw-').find(id => /LORI Test Stream/.test(X.txt(id))); await X.click(nf, 1500); r.notInstalled = X.status(); r.hidden = document.hidden;
    return r;`,
  rails: `
    await H.go('movies'); const heads = [...document.querySelectorAll('#frame-screen h2, #frame-screen h3')].map(h => h.textContent);
    const svc = X.ids('svc-movies-').map(X.txt); await H.go('series'); const svcS = X.ids('svc-series-').map(X.txt);
    const attribution = [...document.querySelectorAll('#frame-screen .attribution')].map(p => p.textContent)[0] || null;
    return { movieHeadings: heads.slice(0, 8), movieServiceCards: svc, seriesServiceCards: svcS, attribution };`,
  searchBack: `
    await H.go('search'); const r = { focus0: H.focus() }; await X.typeSearch('Track');
    r.results = X.ids('result-').map(X.txt); const res = X.ids('result-')[0]; document.getElementById(res).focus(); await H.press('ok', 1, 800);
    r.details = !!H.$('details-primary'); await H.press('back', 1, 900);
    r.afterBack = { query: (H.$('search-input') || {}).value, focus: H.focus(), results: X.ids('result-').length };
    await H.press('back', 1, 600); r.afterSecondBack = { heading: H.heading(), focus: H.focus() };
    return r;`,
  settingsNav: `
    await H.go('settings'); const order = []; for (let i = 0; i < 5; i++) { order.push(H.focus()); await H.press('down', 1, 250); }
    for (let i = 0; i < 5; i++) await H.press('up', 1, 200);
    const mirror = (document.querySelector('section.mirroring') || {}).innerText || null;
    return { order, top: H.focus(), mirror: mirror && mirror.slice(0, 300) };`,
  mirrorLaunch: `
    localStorage.removeItem('lori-test-vis'); document.addEventListener('visibilitychange', () => { const l = JSON.parse(localStorage.getItem('lori-test-vis') || '[]'); l.push([document.visibilityState, new Date().toISOString()]); localStorage.setItem('lori-test-vis', JSON.stringify(l)); });
    await H.go('settings'); const b = H.$('settings-mirror'); setTimeout(() => b.click(), 300); return { button: b && b.textContent };`,
  visLog: `return JSON.parse(localStorage.getItem('lori-test-vis') || '[]');`,
  profiles: `
    const r = {}; await H.go('profiles'); r.before = X.ids('profile-').filter(i => /^profile-\\d$/.test(i)).map(X.txt);
    H.$('profile-name').value = 'KidsTest'; await X.click('profile-kids', 200); await X.click('profile-add', 900); r.added = X.status();
    H.$('pin-new').value = '4826'; H.$('pin-repeat').value = '4826'; await X.click('pin-save', 900); r.pinSaved = X.status();
    const kidsBtn = X.ids('profile-').find(i => /^profile-\\d$/.test(i) && /KidsTest/.test(X.txt(i))); await X.click(kidsBtn, 1500); r.switched = X.status();
    r.kidsNote = [...document.querySelectorAll('.kids-note')].map(p => p.textContent)[0] || null;
    await H.go('search'); r.kidsSearch = { osk: X.ids('osk-').length, input: !!H.$('search-input') };
    await H.go('apps'); r.kidsApps = [...document.querySelectorAll('#frame-screen p')].map(p => p.textContent)[0] || null;
    await H.go('sports'); r.kidsSports = X.ids('sports-ev-').length;
    await H.go('movies'); r.kidsMovies = X.ids('grid-movies-').length;
    await H.go('profiles'); await X.click('profile-0', 900); r.gate = !!H.$('pin-gate-input');
    H.$('pin-gate-input').value = '0000'; await X.click('pin-gate-ok', 900); r.wrongPin = X.status(); r.stillGate = !!H.$('pin-gate-input');
    H.$('pin-gate-input').value = '4826'; await X.click('pin-gate-ok', 1500); r.unlocked = X.status();
    await H.go('profiles'); const rm = X.ids('profile-remove-')[0]; if (rm) { await X.click(rm, 300); await X.click(rm, 900); if (H.$('pin-gate-input')) { H.$('pin-gate-input').value = '4826'; await X.click('pin-gate-ok', 900); } r.removed = X.status(); }
    if (H.$('pin-current')) { H.$('pin-current').value = '4826'; await X.click('pin-clear', 900); r.pinCleared = X.status(); }
    r.after = X.ids('profile-').filter(i => /^profile-\\d$/.test(i)).map(X.txt); return r;`,
  perf: `
    const st = { lt: [], gaps: [] }; const po = new PerformanceObserver(l => l.getEntries().forEach(e => st.lt.push(Math.round(e.duration)))); po.observe({ entryTypes: ['longtask'] });
    let last = performance.now(), on = true; const raf = n => { if (n - last > 50) st.gaps.push(Math.round(n - last)); last = n; if (on) requestAnimationFrame(raf); }; requestAnimationFrame(raf);
    const m0 = H.mem(), screens = ['home', 'live', 'guide', 'sports', 'movies', 'series', 'search', 'watchlist', 'settings'], t = {};
    for (let round = 0; round < 3; round++) for (const s of screens) { const t0 = performance.now(); await H.go(s); (t[s] = t[s] || []).push(Math.round(performance.now() - t0 - 400)); }
    await H.go('movies'); const moves = []; for (let i = 0; i < 60; i++) { const t0 = performance.now(); await H.press(i % 20 < 10 ? 'right' : 'left', 1, 0); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); moves.push(Math.round(performance.now() - t0)); }
    on = false; po.disconnect(); moves.sort((a, b) => a - b); const lt = st.lt.sort((a, b) => b - a);
    return { screenMs: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.max(...v)])), focusMove: { p50: moves[30], p95: moves[57], max: moves[59] }, longTasks: { n: lt.length, worst: lt.slice(0, 5) }, frameGapsOver50: st.gaps.length, memStart: m0, memEnd: H.mem() };`,
  // Hand-offs background LORI and drop the inspector: the click fires after the reply; read 'visLog' after launch.sh.
  trailer: `
    const v = window.__variant || 'A'; localStorage.removeItem('lori-test-vis'); document.addEventListener('visibilitychange', () => { const l = JSON.parse(localStorage.getItem('lori-test-vis') || '[]'); l.push([document.visibilityState, new Date().toISOString()]); localStorage.setItem('lori-test-vis', JSON.stringify(l)); });
    await H.go('movies'); const c = [...document.querySelectorAll('[id^="grid-movies-"]')].find(n => /12 Angry Men/.test(n.textContent)); c.focus(); await H.press('ok', 1, 1200);
    const b = H.$('details-trailer-' + v); setTimeout(() => b.click(), 300); return { variant: v, buttons: X.ids('details-trailer') };`,
  sportsAll: `
    await H.go('sports'); const out = {};
    for (const tab of X.ids('sports-tab-')) { await X.click(tab, 600); out[tab] = [];
      for (const id of X.ids('sports-ev-')) { const before = X.txt(id); await X.click(id, 900); const open = H.playerOpen();
        out[tab].push({ id, text: before, open, status: open ? 'PLAYER ' + H.pstatus() : X.status() });
        if (open) { await H.press('back', 1, 0); await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(500); await H.go('sports'); await X.click(tab, 600); } } }
    out.native = H.nat().state; return out;`,
  catalogOrder: `
    const out = {}; for (const s of ['movies', 'series']) { await H.go(s); const all = X.ids('grid-' + s + '-').map(X.txt); const titles = all.filter(t => t.includes('Not available')); /* playable entries come first by design; the order rule is for information-only fixtures */
      const firstTest = titles.findIndex(t => t.includes('[Test]')); const lastReal = titles.map(t => t.includes('[Test]')).lastIndexOf(false);
      out[s] = { count: all.length, infoOnly: titles.length, first5: all.slice(0, 5), firstTest, lastReal, testAfterReal: firstTest === -1 || firstTest > lastReal }; }
    return out;`,
  multiWatch: `
    await H.go('live'); const r = { hintBefore: !!document.querySelector('.mw-hint') };
    for (const i of [0, 1, 2]) { if (!/selected/.test(H.$('live-pin-' + i).className)) { await X.click('live-pin-' + i, 900); } }
    r.status = X.status(); r.tiles = X.ids('mw-tile-').map(X.txt); r.focusAfterPin = H.focus();
    await X.click('mw-tile-2', 600); r.blocked = { status: X.status(), open: H.playerOpen() };
    const t0 = performance.now(); await X.click('mw-tile-1', 50);
    r.start = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0, 20000); r.startMs = Math.round(performance.now() - t0); await H.sleep(1200);
    r.title1 = (H.$('player').querySelector('h1,h2,.player-title') || {}).textContent;
    await H.key('ChannelUp', 427, 100); r.zap = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0 && /^1 /.test((H.$('player').querySelector('h1,h2,.player-title') || {}).textContent || ''), 20000); await H.sleep(1000);
    r.title2 = (H.$('player').querySelector('h1,h2,.player-title') || {}).textContent; r.native2 = H.nat().state;
    await H.key('ChannelUp', 427, 100); await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0 && /^2 /.test((H.$('player').querySelector('h1,h2,.player-title') || {}).textContent || ''), 20000); await H.sleep(800);
    r.title3 = (H.$('player').querySelector('h1,h2,.player-title') || {}).textContent;
    await H.press('back', 1, 0); r.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(400); r.native = H.nat().state;
    await H.go('home'); await H.go('live'); r.active = X.ids('mw-tile-').filter(id => H.$(id).className.split(' ').includes('active')).map(X.txt);
    r.mem = H.mem(); return r;`,
  multiWatchCleanup: `
    await H.go('live'); for (const i of [0, 1, 2]) { if (/selected/.test(H.$('live-pin-' + i).className)) await X.click('live-pin-' + i, 900); }
    return { tiles: X.ids('mw-tile-').length, hint: !!document.querySelector('.mw-hint') };`,
  // 2026-12-06: series from publications, signed lineup, engine router (AVPlay only, Shaka absent).
  series: `
    const openSeries = async () => { await H.go('series'); const c = H.cardFor('grid-series-', 'LORI Test Series'); if (!c) return false; c.focus(); await H.press('ok', 1, 900); return !!H.$('pubep-1-1'); };
    const ptitle = () => (H.$('player').querySelector('h1,h2,.player-title') || {}).textContent;
    const r = { opened: await openSeries() }; r.primary = X.txt('details-primary'); r.rowsBefore = X.ids('pubep-').map(X.txt); r.eps = [];
    for (const id of ['pubep-1-1', 'pubep-1-2', 'pubep-1-3']) { if (!H.$(id)) await openSeries(); const t0 = performance.now(); await X.click(id, 50);
      const st = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 20000); const e = { id, start: st, startMs: Math.round(performance.now() - t0) }; await H.sleep(2500);
      e.title = ptitle(); e.native = H.nat(); try { e.durationMs = webapis.avplay.getDuration(); } catch (x) { e.durationMs = null; }
      e.videos = [...document.querySelectorAll('video')].map(v => ({ src: !!(v.currentSrc || v.src), paused: v.paused })); e.shaka = typeof window.shaka;
      await H.press('back', 1, 0); e.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(600); e.nativeAfter = H.nat().state; e.screenAfter = H.$('pubep-1-1') ? 'details' : H.heading(); r.eps.push(e); }
    if (!H.$('pubep-1-1')) await openSeries(); r.rowsAfter = X.ids('pubep-').map(X.txt); r.primaryAfter = X.txt('details-primary'); r.mem = H.mem(); return r;`,
  // Rewatch (owner decision 2026-12-07, fix 0ee18ac): finish an episode, then replay it partway; the row keeps "Watched" beside
  // the resume point. Uses the 60 s E2: the resume point is position − 10 s, so a 12 s clip never shows one before it completes.
  rewatch: `
    const ep = 'pubep-1-2';
    const openSeries = async () => { await H.go('series'); const c = H.cardFor('grid-series-', 'LORI Test Series'); if (!c) return false; c.focus(); await H.press('ok', 1, 900); return !!H.$(ep); };
    const playEp = async () => { if (!H.$(ep)) await openSeries(); await X.click(ep, 50); return H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 20000); };
    const fwd = async () => { await H.waitFor(() => H.$('player-forward10') && !H.$('player-forward10').disabled, 5000, 50); if (!H.playerOpen()) return; H.$('player-forward10').focus(); await H.press('ok', 1, 500); };
    const r = {}; await openSeries(); r.before = X.txt(ep);
    r.finish = { start: await playEp() }; for (let i = 0; i < 8 && H.playerOpen(); i++) await fwd();
    r.finish.ended = await H.waitFor(() => !H.playerOpen(), 15000, 50); await H.sleep(900);
    if (!H.$(ep)) await openSeries(); r.afterFinish = X.txt(ep);
    r.replay = { start: await playEp() }; await fwd(); await fwd(); await H.sleep(1500); r.replay.at = H.nat().t;
    await H.press('back', 1, 0); r.replay.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(900);
    if (!H.$(ep)) await openSeries(); r.afterReplay = X.txt(ep);
    r.pass = /Watched/.test(r.afterFinish || '') && /Watched/.test(r.afterReplay || '') && /Continue|Vazhdo/.test(r.afterReplay || '');
    return r;`,
  // Failure path on the TV: the first native open throws once; the player reports it, closes on Back, and the next play works.
  failOnce: `
    const A = webapis.avplay, open = A.open; let thrown = 0;
    A.open = function (...x) { if (!thrown++) throw Object.assign(new Error('PLAYER_ERROR_INVALID_URI'), { name: 'PLAYER_ERROR_INVALID_URI' }); return open.apply(A, x); };
    const r = {};
    try {
      await H.openDetails('LORI Test Clip'); H.$('details-primary').focus(); await H.press('ok', 1, 0);
      await H.waitFor(() => /fail|not available|unavailable|dështo/i.test(H.pstatus() || ''), 8000, 50); r.status = H.pstatus(); r.native = H.nat().state; r.open = H.playerOpen();
      await H.press('back', 1, 0); r.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(500);
      H.$('details-primary').focus(); await H.press('ok', 1, 0); r.retry = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 15000, 50);
      await H.press('back', 1, 0); r.retryClosed = await H.waitFor(() => !H.playerOpen(), 10000, 20);
    } finally { A.open = open; }
    r.pass = !!r.status && r.native === 'NONE' && r.closed.ok && r.retry.ok && r.retryClosed.ok;
    return r;`,
  seriesProgress: `
    const openSeries = async () => { await H.go('series'); const c = H.cardFor('grid-series-', 'LORI Test Series'); if (!c) return false; c.focus(); await H.press('ok', 1, 900); return !!H.$('pubep-1-1'); };
    const playEp = async id => { if (!H.$(id)) await openSeries(); await X.click(id, 50); return H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 20000); };
    const close = async () => { await H.press('back', 1, 0); const c = await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(800); return c; };
    const r = {}; await openSeries();
    r.ep1 = { start: await playEp('pubep-1-1') }; await H.sleep(5000); const dur = webapis.avplay.getDuration(); r.ep1.durationMs = dur; r.ep1.stateBeforeSeek = H.nat();
    H.$('player-forward10').focus(); await H.press('ok', 1, 300); r.ep1.afterSeek = H.nat();
    r.ep1.endedAndClosed = await H.waitFor(() => !H.playerOpen(), 15000, 50); r.ep1.endStatus = X.status(); await H.sleep(800); r.ep1.native = H.nat().state;
    if (H.playerOpen()) r.ep1.closed = await close();
    r.ep2 = { start: await playEp('pubep-1-2') }; await H.sleep(5000); for (let i = 0; i < 2; i++) { H.$('player-forward10').focus(); await H.press('ok', 1, 1200); }
    r.ep2.at = H.nat().t; r.ep2.durationMs = webapis.avplay.getDuration(); r.ep2.closed = await close();
    if (!H.$('pubep-1-1')) await openSeries(); r.rows = X.ids('pubep-').map(X.txt); r.primary = X.txt('details-primary');
    await H.go('home'); r.continueRail = H.cards('rail-continue-'); r.rails = [...document.querySelectorAll('#frame-screen h2')].map(h => h.textContent);
    const cw = [...document.querySelectorAll('[id^="rail-continue-"]')].find(n => n.textContent.includes('LORI Test Series'));
    if (cw) { cw.focus(); await H.press('ok', 1, 1000); r.fromRail = { primary: X.txt('details-primary') }; H.$('details-primary').focus(); await H.press('ok', 1, 50);
      r.fromRail.start = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0, 20000); await H.sleep(800);
      r.fromRail.resumedAt = H.nat().t; r.fromRail.open = H.playerOpen(); r.fromRail.status = H.pstatus(); r.fromRail.frameStatus = X.status(); try { r.fromRail.durationMs = webapis.avplay.getDuration(); } catch (x) {} r.fromRail.title = (H.$('player').querySelector('h1,h2,.player-title') || {}).textContent; r.fromRail.closed = await close(); }
    return r;`,
  seriesAfterRelaunch: `
    await H.go('home'); const r = { continueRail: H.cards('rail-continue-') }; await H.go('series'); const c = H.cardFor('grid-series-', 'LORI Test Series'); c.focus(); await H.press('ok', 1, 900);
    r.rows = X.ids('pubep-').map(X.txt); r.primary = X.txt('details-primary'); r.footer = document.querySelector('footer').innerText; return r;`,
  lineup: `
    await H.go('settings'); await X.click('settings-sources', 800); const r = { row: X.txt('source-lineup'), sources: X.ids('source-').map(X.txt) };
    await H.go('live'); r.channels = X.ids('live-ch-').map(X.txt); return r;`,
  engine: `
    const r = { shakaGlobal: typeof window.shaka, mediaSource: typeof MediaSource, videosIdle: [...document.querySelectorAll('video')].map(v => ({ src: !!(v.currentSrc || v.src), paused: v.paused })), avplayIdle: H.nat().state };
    await H.openDetails('LORI Track Test'); H.$('details-primary').focus(); await H.press('ok', 1, 50);
    r.start = await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 500, 20000); await H.sleep(1500);
    r.duringPlay = { avplay: H.nat(), videos: [...document.querySelectorAll('video')].map(v => ({ src: !!(v.currentSrc || v.src), paused: v.paused, readyState: v.readyState })), surface: H.$('player').querySelector('.player-surface').tagName, shaka: typeof window.shaka };
    await H.press('back', 1, 0); r.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); await H.sleep(500); r.afterClose = H.nat().state; return r;`,
  seekReady: `
    await H.openDetails('LORI Track Test'); H.$('details-primary').focus(); await H.press('ok', 1, 0); await H.sleep(150);
    const r = { disabledAtStart: H.$('player-forward10').disabled, stateAtStart: H.nat().state };
    r.enabled = await H.waitFor(() => !H.$('player-forward10').disabled, 15000, 50); r.nativeWhenEnabled = H.nat();
    const before = H.nat().t; H.$('player-forward10').focus(); await H.press('ok', 1, 1500); r.seek = { before, after: H.nat().t };
    await H.press('back', 1, 0); r.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); return r;`,
  miniProbe: `
    await H.openDetails('LORI Test Clip'); H.$('details-primary').focus(); await H.press('ok', 1, 50);
    await H.waitFor(() => H.nat().state === 'PLAYING' && H.nat().t > 0, 20000); await H.sleep(1500);
    const a = webapis.avplay, out = { before: H.nat() }; const tryRect = r => { try { a.setDisplayRect(...r); return 'ok'; } catch (e) { return e && e.name; } };
    out.mini = tryRect([1376, 762, 480, 270]); await H.sleep(4000); out.duringMini = H.nat();
    out.full = tryRect([0, 0, 1920, 1080]); await H.sleep(2000); out.afterFull = H.nat();
    await H.press('back', 1, 0); out.closed = await H.waitFor(() => !H.playerOpen(), 10000, 20); out.native = H.nat().state; return out;`,
};
for (const name of tests) {
  const [id, arg] = name.split('=');
  const body = T[id]; if (!body) { console.log(`--- ${id}: unknown`); continue; }
  const set = arg ? `window.__variant=${JSON.stringify(arg)};` : '';
  const expr = `(async () => { ${prelude} ${extra} ${set} try { ${body} } catch (e) { return 'THROW ' + (e && (e.stack || e.message || e)); } })()`;
  const out = execFileSync('node', ['cdp.mjs', port, expr], { encoding: 'utf8', maxBuffer: 1 << 24 });
  console.log(`--- ${name}\n${out.trim()}`);
}
