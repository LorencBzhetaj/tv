// H1–H11 experiment definitions. Each test returns { expected, observed, verdict, detail }.
// verdict: PASS or FAIL against a stated expectation, OBSERVED when the experiment exists to
// discover unknown platform behavior, SKIP when a precondition is missing, INCONCLUSIVE when a
// policy probe failed for a reason other than a policy block (network, timeout, CORS).
(function () {
  'use strict';
  var C = window.LORI_EXP, P = window.LoriExpProbe, AV = window.LoriExpAv;
  var A = C.urls.a, B = C.urls.b, L = C.lab, LS = C.labTls;
  var ALL = ['narrow', 'wide', 'access'];
  function j(v) { return JSON.stringify(v).slice(0, 500); }
  function blocked(r) { return r.outcome === 'BLOCKED'; }
  function loaded(r) { return r.outcome === 'LOADED'; }
  // Probes run strictly one after another, in the listed order.
  function seq(tasks) {
    var out = [];
    return tasks.reduce(function (p, task) { return p.then(function () { return task().then(function (r) { out.push(r); }); }); }, Promise.resolve())
      .then(function () { return out; });
  }
  // PASS when the expectation holds; INCONCLUSIVE instead of FAIL when any probe could not decide.
  function judge(ok, probes) {
    if (ok) return 'PASS';
    return probes.some(function (r) { return r.outcome === 'INCONCLUSIVE'; }) ? 'INCONCLUSIVE' : 'FAIL';
  }
  function results(probes) { return j(probes.map(function (x) { return x.result; })); }
  function played(r) { return r.prepare && r.prepare.result === 'READY' && (!r.play || r.play.result === 'ADVANCED'); }
  function avRow(r) {
    return (r.open ? r.open.result : '') + ' / ' + (r.prepare ? r.prepare.result : '-') + ' / ' + (r.play ? r.play.result : '-') +
      ' / release ' + (r.release ? r.release.after : '-');
  }
  function stats(values) {
    var v = values.filter(function (x) { return typeof x === 'number'; }).sort(function (a, b) { return a - b; });
    if (!v.length) return 'none';
    var pick = function (q) { return v[Math.min(v.length - 1, Math.floor(q * v.length))]; };
    return 'n=' + v.length + ' min=' + v[0] + ' p50=' + pick(0.5) + ' p95=' + pick(0.95) + ' max=' + v[v.length - 1] + ' ms';
  }
  function needsNarrowing() { return window.LoriExpPolicy.applied().length === 0; }
  var T = [];
  function t(id, title, variants, run) { T.push({ id: id, title: title, variants: variants, run: run }); }

  // ---------- H1: is AVPlay bound by the page CSP and the widget <access> list? ----------
  t('H1-A', 'AVPlay allowed HTTPS origin (control)', ALL, function () {
    return AV.attempt(A, { play: true }).then(function (r) {
      return { expected: 'READY and clock advances', observed: avRow(r), verdict: played(r) ? 'PASS' : 'FAIL', detail: j(r.events) };
    });
  });
  t('H1-B', 'AVPlay HTTPS origin not in narrow lists', ALL, function () {
    return AV.attempt(B, { play: true }).then(function (r) {
      return { expected: C.variant === 'wide' ? 'plays (allowed by package ceiling)' : 'unknown: does CSP/access bind AVPlay?',
        observed: avRow(r), verdict: C.variant === 'wide' ? (played(r) ? 'PASS' : 'FAIL') : 'OBSERVED', detail: j(r.events) };
    });
  });
  t('H1-L', 'AVPlay LAN HTTP not in narrow lists', ALL, function () {
    return AV.attempt(L + '/vod/index.m3u8', { play: true }).then(function (r) {
      return { expected: C.variant === 'wide' ? 'plays' : 'unknown; compare with lab request log', observed: avRow(r),
        verdict: C.variant === 'wide' ? (played(r) ? 'PASS' : 'FAIL') : 'OBSERVED', detail: j(r.events) };
    });
  });
  t('H1-R', 'AVPlay after runtime narrowing (run H2-2 first)', ['wide'], function () {
    if (needsNarrowing()) return { expected: '-', observed: 'narrowing not applied', verdict: 'SKIP' };
    return AV.attempt(B, { play: true }).then(function (r) {
      return { expected: 'unknown: does a runtime meta CSP bind AVPlay?', observed: avRow(r), verdict: 'OBSERVED', detail: j(r.events) };
    });
  });

  // ---------- H2: what a runtime meta CSP can and cannot do ----------
  t('H2-1', 'Ceiling allows A, B and LAN before narrowing', ['wide'], function () {
    if (!needsNarrowing()) return { expected: '-', observed: 'already narrowed; restart the app', verdict: 'SKIP' };
    return seq([function () { return P.fetch(A); }, function () { return P.fetch(B); }, function () { return P.fetch(L + '/ping'); },
      function () { return P.video(B); }]).then(function (r) {
      var ok = loaded(r[0]) && loaded(r[1]) && loaded(r[2]);
      return { expected: 'all three fetches load; no violations', observed: results(r.slice(0, 3)),
        verdict: judge(ok, r.slice(0, 3)), detail: 'video B: ' + r[3].result + ' ' + j(r.map(function (x) { return x.violations; })) };
    });
  });
  t('H2-2', 'Apply runtime narrowing to A + LAN, then probe', ['wide'], function () {
    if (needsNarrowing()) window.LoriExpPolicy.apply(C.narrowTo, 'runtime');
    return seq([function () { return P.fetch(A); }, function () { return P.fetch(B); }, function () { return P.fetch(L + '/ping'); }]).then(function (r) {
      var ok = loaded(r[0]) && blocked(r[1]) && loaded(r[2]);
      return { expected: 'A and LAN load, B blocked with a connect-src violation', observed: results(r),
        verdict: judge(ok, r), detail: j(r[1].violations) };
    });
  });
  t('H2-3', 'Second meta trying to re-allow B', ['wide'], function () {
    if (needsNarrowing()) return { expected: '-', observed: 'run H2-2 first', verdict: 'SKIP' };
    window.LoriExpPolicy.apply([A, B, L], 'loosen-attempt');
    return P.fetch(B).then(function (r) {
      return { expected: 'B still blocked (policies intersect)', observed: r.result, verdict: judge(blocked(r), [r]), detail: j(r.violations) };
    });
  });
  t('H2-4', 'Remove all meta elements, probe B', ['wide'], function () {
    if (needsNarrowing()) return { expected: '-', observed: 'run H2-2 first', verdict: 'SKIP' };
    Array.prototype.forEach.call(document.querySelectorAll('meta[data-lori-exp]'), function (m) { m.parentNode.removeChild(m); });
    return P.fetch(B).then(function (r) {
      return { expected: 'B still blocked (a removed meta policy stays in force)', observed: r.result, verdict: judge(blocked(r), [r]), detail: j(r.violations) };
    });
  });
  t('H2-5', 'XHR and HTML5 video to B after narrowing', ['wide'], function () {
    if (needsNarrowing()) return { expected: '-', observed: 'run H2-2 first', verdict: 'SKIP' };
    return seq([function () { return P.xhr(B); }, function () { return P.video(B); }]).then(function (r) {
      var ok = blocked(r[0]) && blocked(r[1]);
      return { expected: 'both blocked with violations', observed: r[0].result + ' / ' + r[1].result, verdict: judge(ok, r),
        detail: j([r[0].violations, r[1].violations]) };
    });
  });
  t('H2-6', 'Reload with narrowing applied at boot', ['wide'], function () {
    location.replace('index.html?narrow=1');
    return { expected: 'page reloads', observed: 'reloading', verdict: 'OBSERVED' };
  });
  t('H2-7', 'Boot-narrowed page: probe A, B, LAN', ['wide'], function () {
    if (!window.LORI_EXP_BOOT.narrowedAtBoot) return { expected: '-', observed: 'not in boot-narrowed mode; run H2-6', verdict: 'SKIP' };
    return seq([function () { return P.fetch(A); }, function () { return P.fetch(B); }, function () { return P.fetch(L + '/ping'); }]).then(function (r) {
      var ok = loaded(r[0]) && blocked(r[1]) && loaded(r[2]);
      return { expected: 'A and LAN load, B blocked', observed: results(r), verdict: judge(ok, r), detail: j(r[1].violations) };
    });
  });
  t('H2-N1', 'Package policy baseline: A allowed, B blocked', ['narrow'], function () {
    return seq([function () { return P.fetch(A); }, function () { return P.fetch(B); }]).then(function (r) {
      var ok = loaded(r[0]) && blocked(r[1]);
      return { expected: 'A loads, B blocked by config.xml CSP', observed: r[0].result + ' / ' + r[1].result, verdict: judge(ok, r),
        detail: j(r[1].violations) };
    });
  });
  t('H2-N2', 'Meta trying to expand the package policy to B', ['narrow'], function () {
    window.LoriExpPolicy.apply([B], 'expand-attempt');
    return seq([function () { return P.fetch(B); }, function () { return P.fetch(A); }]).then(function (r) {
      return { expected: 'B still blocked (meta cannot expand); A now blocked too (intersection)',
        observed: 'B ' + r[0].result + ' / A ' + r[1].result, verdict: judge(blocked(r[0]), [r[0]]), detail: j([r[0].violations, r[1].violations]) };
    });
  });

  // ---------- H3: widget <access> list versus CSP ----------
  t('H3-1', 'CSP allows B, <access> does not: fetch, XHR, video', ['access', 'narrow', 'wide'], function () {
    return seq([function () { return P.fetch(B); }, function () { return P.xhr(B); }, function () { return P.video(B); }]).then(function (r) {
      return { expected: 'unknown: what <access> blocks on Tizen 10', observed: r.map(function (x) { return x.result; }).join(' / '),
        verdict: 'OBSERVED', detail: j(r.map(function (x) { return x.violations; })) };
    });
  });
  t('H3-2', 'CSP allows LAN, <access> does not: fetch', ['access', 'narrow'], function () {
    return P.fetch(L + '/ping').then(function (r) {
      return { expected: 'unknown; compare with lab request log', observed: r.result, verdict: 'OBSERVED', detail: j(r.violations) };
    });
  });

  // ---------- H4: plain HTTP on the local network ----------
  t('H4-1', 'CORS fetch to LAN HTTP', ['wide'], function () {
    return fetch(L + '/ping', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (text) {
      return { expected: 'ok', observed: text.slice(0, 20), verdict: text === 'ok' ? 'PASS' : 'FAIL' };
    }, function (e) { return { expected: 'ok', observed: 'REJECTED ' + P.errName(e), verdict: 'FAIL' }; });
  });
  t('H4-2', 'AVPlay LAN HTTP HLS', ['wide'], function () {
    return AV.attempt(L + '/vod/index.m3u8', { play: true }).then(function (r) {
      return { expected: 'READY and clock advances', observed: avRow(r), verdict: played(r) ? 'PASS' : 'FAIL', detail: j(r.events) };
    });
  });
  t('H4-3', 'AVPlay LAN HTTP MP4', ['wide'], function () {
    return AV.attempt(L + '/media/test.mp4', { play: true }).then(function (r) {
      return { expected: 'READY and clock advances', observed: avRow(r), verdict: played(r) ? 'PASS' : 'FAIL', detail: j(r.events) };
    });
  });

  // ---------- H5: HTTPS on the LAN with a self-signed certificate ----------
  t('H5-1', 'Fetch LAN HTTPS self-signed', ['wide'], function () {
    return fetch(LS + '/ping', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (text) {
      return { expected: 'unknown (likely certificate rejection)', observed: 'LOADED ' + text.slice(0, 10), verdict: 'OBSERVED' };
    }, function (e) { return { expected: 'unknown (likely certificate rejection)', observed: 'REJECTED ' + P.errName(e), verdict: 'OBSERVED' }; });
  });
  t('H5-2', 'AVPlay LAN HTTPS self-signed', ['wide'], function () {
    return AV.attempt(LS + '/vod/index.m3u8', { play: true }).then(function (r) {
      return { expected: 'unknown (likely error)', observed: avRow(r), verdict: 'OBSERVED', detail: j(r.events) };
    });
  });

  // ---------- H6: release timing ----------
  function releaseLoop(url, rounds, play) {
    var stops = [], closes = [], starts = [], failures = 0, i = 0;
    function one() {
      if (i++ >= rounds) return Promise.resolve();
      return AV.attempt(url, { play: play, advanceMs: 2000 }).then(function (r) {
        if (!played(r)) failures++;
        if (r.prepare) starts.push(r.prepare.ms);
        if (r.release) { stops.push(r.release.stopMs); closes.push(r.release.closeMs); if (r.release.after !== 'NONE') failures++; }
        return P.wait(300).then(one);
      });
    }
    return one().then(function () {
      return { expected: 'every release reaches NONE; record timings', observed: 'stop ' + stats(stops) + ' | close ' + stats(closes),
        verdict: failures ? 'FAIL' : 'PASS', detail: 'prepare ' + stats(starts) + ' | failures ' + failures };
    });
  }
  t('H6-1', 'Release while playing, public HTTPS ×20', ['wide'], function () { return releaseLoop(A, 20, true); });
  t('H6-2', 'Release while playing, LAN HTTP ×20', ['wide'], function () { return releaseLoop(L + '/vod/index.m3u8', 20, true); });
  t('H6-3', 'Release from READY without play, LAN ×20', ['wide'], function () { return releaseLoop(L + '/vod/index.m3u8', 20, false); });

  // ---------- H7: preparation that never settles ----------
  t('H7-1', 'Hung prepare: close after 5 s, then a new session', ['wide'], function () {
    var o = AV.open(L + '/hang/index.m3u8');
    if (o.result !== 'OPENED') return { expected: 'OPENED', observed: o.result, verdict: 'FAIL' };
    return AV.prepare(5000).then(function (pr) {
      var rel = AV.release();
      return P.wait(500).then(function () { return AV.attempt(A, { play: true }); }).then(function (next) {
        var ok = rel.after === 'NONE' && played(next);
        return { expected: 'close reaches NONE and the next session plays', observed: pr.result + ' / release ' + j(rel) + ' / next ' + avRow(next),
          verdict: ok ? 'PASS' : 'FAIL', detail: j(AV.events()) };
      });
    });
  });
  t('H7-2', 'Hung prepare: native give-up time (wait 90 s)', ['wide'], function () {
    var o = AV.open(L + '/hang/index.m3u8');
    if (o.result !== 'OPENED') return { expected: 'OPENED', observed: o.result, verdict: 'FAIL' };
    return AV.prepare(90000).then(function (pr) {
      var rel = AV.release();
      return { expected: 'unknown: does AVPlay fail on its own, and when?', observed: pr.result + ' after ' + pr.ms + ' ms / release ' + j(rel),
        verdict: 'OBSERVED', detail: j(AV.events()) };
    });
  });
  t('H7-3', 'Slow server (25 s), prepare limit 40 s', ['wide'], function () {
    return AV.attempt(L + '/slow/index.m3u8', { play: true, prepareMs: 40000 }).then(function (r) {
      return { expected: 'unknown: READY late, or native timeout', observed: avRow(r) + ' prepare ' + (r.prepare && r.prepare.ms) + ' ms',
        verdict: 'OBSERVED', detail: j(r.events) };
    });
  });

  // ---------- H8: WidgetData secure storage ----------
  var H8_FILE = 'lori-exp-h8';
  function wd() { return window.webapis && window.webapis.widgetdata; }
  function wdCall(name, args) {
    var api = wd();
    if (!api || typeof api[name] !== 'function') return { ok: false, value: 'NO_FUNCTION ' + name };
    try { return { ok: true, value: api[name].apply(api, args) }; } catch (e) { return { ok: false, value: 'THROW ' + P.errName(e) }; }
  }
  t('H8-1', 'WidgetData: API shape', ['storage', 'wide'], function () {
    var api = wd();
    return { expected: 'read, write, remove present', observed: api ? Object.keys(Object.getPrototypeOf(api) || {}).concat(Object.keys(api)).join(',') : 'UNAVAILABLE',
      verdict: api && typeof api.write === 'function' && typeof api.read === 'function' ? 'PASS' : 'FAIL' };
  });
  t('H8-2', 'WidgetData: write marker then read it back', ['storage'], function () {
    var marker = 'h8-' + Date.now();
    var w = wdCall('write', [H8_FILE, marker]);
    var r = wdCall('read', [H8_FILE]);
    return { expected: 'read returns the written marker', observed: 'write ' + j(w) + ' / read ' + j(r),
      verdict: r.ok && r.value === marker ? 'PASS' : 'FAIL', detail: 'Exit the app fully, relaunch, then run H8-3. Marker ' + marker };
  });
  t('H8-3', 'WidgetData: read marker after full restart', ['storage'], function () {
    var r = wdCall('read', [H8_FILE]);
    return { expected: 'the marker from H8-2 survives an app restart', observed: j(r), verdict: r.ok && /^h8-\d+$/.test(String(r.value)) ? 'PASS' : 'FAIL' };
  });
  t('H8-4', 'WidgetData: 20000 and 20001 characters', ['storage'], function () {
    var big = new Array(20001).join('x'), over = big + 'y';
    var a = wdCall('write', [H8_FILE + '-size', big]), ra = wdCall('read', [H8_FILE + '-size']);
    var b = wdCall('write', [H8_FILE + '-size', over]), rb = wdCall('read', [H8_FILE + '-size']);
    wdCall('remove', [H8_FILE + '-size']);
    return { expected: '20000 accepted, 20001 rejected', observed: 'write20000 ' + a.ok + ' len ' + String(ra.value).length + ' / write20001 ' + j(b).slice(0, 80) + ' len ' + String(rb.value).length,
      verdict: a.ok && String(ra.value).length === 20000 && !b.ok ? 'PASS' : 'OBSERVED' };
  });
  t('H8-5', 'WidgetData: read the storage app marker from this app', ['wide'], function () {
    var r = wdCall('read', [H8_FILE]);
    return { expected: 'not readable (app-private storage)', observed: j(r), verdict: !r.ok || !/^h8-/.test(String(r.value)) ? 'PASS' : 'FAIL' };
  });
  t('H8-6', 'WidgetData: remove marker', ['storage'], function () {
    var rm = wdCall('remove', [H8_FILE]), r = wdCall('read', [H8_FILE]);
    return { expected: 'removed; read fails or is empty', observed: 'remove ' + j(rm) + ' / read ' + j(r), verdict: rm.ok && (!r.ok || !r.value) ? 'PASS' : 'OBSERVED' };
  });

  // ---------- H9: Tizen KeyManager ----------
  var H9_NAME = 'lori-exp-h9';
  function km() { return window.tizen && window.tizen.keymanager; }
  function kmGet() {
    var api = km(), out = [];
    [[{ name: H9_NAME }, null], [H9_NAME, null], [{ name: H9_NAME }]].some(function (args) {
      try { out.push({ ok: true, value: api.getData.apply(api, args) }); return true; } catch (e) { out.push({ ok: false, value: 'THROW ' + P.errName(e) }); return false; }
    });
    return out[out.length - 1];
  }
  t('H9-1', 'KeyManager: API shape', ['storage'], function () {
    var api = km();
    var names = api ? ['saveData', 'getData', 'removeData', 'getDataAliasList'].filter(function (n) { return typeof api[n] === 'function'; }) : [];
    return { expected: 'saveData, getData, removeData present', observed: api ? names.join(',') : 'UNAVAILABLE', verdict: names.length >= 3 ? 'PASS' : 'FAIL' };
  });
  t('H9-2', 'KeyManager: save then read', ['storage'], function () {
    var api = km();
    if (!api) return { expected: '-', observed: 'UNAVAILABLE', verdict: 'FAIL' };
    var marker = 'h9-' + Date.now();
    return new Promise(function (resolve) {
      try { api.removeData({ name: H9_NAME }); } catch (e) { /* Absent on first run. */ }
      try {
        api.saveData(H9_NAME, marker, null, function () {
          var r = kmGet();
          resolve({ expected: 'getData returns the saved marker', observed: j(r), verdict: r.ok && String(r.value) === marker ? 'PASS' : 'FAIL',
            detail: 'Exit fully, relaunch, then run H9-3. Marker ' + marker });
        }, function (e) { resolve({ expected: 'saved', observed: 'SAVE_ERROR ' + P.errName(e), verdict: 'FAIL' }); });
      } catch (e) { resolve({ expected: 'saved', observed: 'SAVE_THROW ' + P.errName(e), verdict: 'FAIL' }); }
    });
  });
  t('H9-3', 'KeyManager: read after full restart', ['storage'], function () {
    if (!km()) return { expected: '-', observed: 'UNAVAILABLE', verdict: 'FAIL' };
    var r = kmGet();
    return { expected: 'marker survives restart', observed: j(r), verdict: r.ok && /^h9-\d+$/.test(String(r.value)) ? 'PASS' : 'FAIL' };
  });
  t('H9-4', 'KeyManager: remove', ['storage'], function () {
    var api = km();
    if (!api) return { expected: '-', observed: 'UNAVAILABLE', verdict: 'FAIL' };
    var rm;
    try { api.removeData({ name: H9_NAME }); rm = 'removed'; } catch (e) { rm = 'THROW ' + P.errName(e); }
    return { expected: 'removed; read fails', observed: rm + ' / read ' + j(kmGet()), verdict: rm === 'removed' && !kmGet().ok ? 'PASS' : 'OBSERVED' };
  });

  // ---------- H10: Xtream-style sources ----------
  t('H10-1', 'Credentials in path, HLS', ['wide'], function () {
    return AV.attempt(L + '/live/lori/test-only/index.m3u8', { play: true }).then(function (r) {
      return { expected: 'plays', observed: avRow(r), verdict: played(r) ? 'PASS' : 'FAIL', detail: j(r.events) };
    });
  });
  t('H10-2', 'Credentials in path, continuous MPEG-TS', ['wide'], function () {
    return AV.attempt(L + '/live/lori/test-only/stream.ts', { play: true, prepareMs: 20000 }).then(function (r) {
      return { expected: 'unknown: AVPlay with raw TS over HTTP', observed: avRow(r), verdict: 'OBSERVED', detail: j(r.events) };
    });
  });
  t('H10-3', 'Wrong credentials: error reporting', ['wide'], function () {
    return AV.attempt(L + '/live/lori/wrong/index.m3u8', { play: true }).then(function (r) {
      return { expected: 'controlled error, release reaches NONE', observed: avRow(r), verdict: !played(r) && r.release && r.release.after === 'NONE' ? 'PASS' : 'FAIL',
        detail: j(r.events) };
    });
  });
  t('H10-4', 'Userinfo URL (Basic auth)', ['wide'], function () {
    var url = L.replace('http://', 'http://lori:test-only@') + '/basic/index.m3u8';
    return AV.attempt(url, { play: true }).then(function (r) {
      return { expected: 'unknown: does AVPlay send Basic auth? (see lab log: 200 or 401)', observed: avRow(r), verdict: 'OBSERVED', detail: j(r.events) };
    });
  });
  t('H10-5', 'Credentials in query string', ['wide'], function () {
    return AV.attempt(L + '/xq/index.m3u8?username=lori&password=test-only', { play: true }).then(function (r) {
      return { expected: 'plays (query forwarded)', observed: avRow(r), verdict: played(r) ? 'PASS' : 'FAIL', detail: j(r.events) };
    });
  });

  // ---------- H11: audio and subtitle tracks ----------
  function tracks(url, external) {
    var o = AV.open(url);
    if (o.result !== 'OPENED') return Promise.resolve({ expected: 'OPENED', observed: o.result, verdict: 'FAIL' });
    var p = AV.raw(), notes = [];
    if (external) {
      try {
        var path = tizen.filesystem.toURI('wgt-package/test.srt');
        notes.push('uri ' + path);
        try { p.setExternalSubtitlePath(path); notes.push('external uri ok'); } catch (e) {
          notes.push('external uri ' + P.errName(e));
          try { p.setExternalSubtitlePath(path.replace(/^file:\/\//, '')); notes.push('external path ok'); } catch (e2) { notes.push('external path ' + P.errName(e2)); }
        }
      } catch (e) { notes.push('toURI ' + P.errName(e)); }
    }
    return AV.prepare(15000).then(function (pr) {
      if (pr.result !== 'READY') return { expected: 'READY', observed: pr.result, verdict: 'FAIL', detail: j(AV.release()) };
      var info = [];
      try { info = p.getTotalTrackInfo() || []; } catch (e) { notes.push('trackinfo ' + P.errName(e)); }
      var list = Array.prototype.map.call(info, function (x) { return x.type + '#' + x.index + ' ' + String(x.extra_info || '').slice(0, 60); });
      var audio = Array.prototype.filter.call(info, function (x) { return x.type === 'AUDIO'; });
      var text = Array.prototype.filter.call(info, function (x) { return x.type === 'TEXT' || x.type === 'SUBTITLE'; });
      if (audio.length > 1) { try { p.setSelectTrack('AUDIO', audio[1].index); notes.push('audio→' + audio[1].index); } catch (e) { notes.push('select audio ' + P.errName(e)); } }
      if (text.length) { try { p.setSelectTrack('TEXT', text[0].index); notes.push('text→' + text[0].index); } catch (e) { notes.push('select text ' + P.errName(e)); } }
      try { p.setSilentSubtitle(false); } catch (e) { notes.push('silent ' + P.errName(e)); }
      return AV.playUntilAdvance(6000, 15000).then(function (pl) {
        var current = '';
        try { current = JSON.stringify(p.getCurrentStreamInfo()).slice(0, 200); } catch (e) { current = 'streaminfo ' + P.errName(e); }
        var subs = AV.events().filter(function (e) { return /^subtitle/.test(e); }).length;
        var rel = AV.release();
        return { expected: '2 audio + 1 text track listed; audio switch accepted; subtitle events', observed: list.join(' | ') + ' / play ' + pl.result + ' / subtitle events ' + subs,
          verdict: 'OBSERVED', detail: notes.join('; ') + ' / current ' + current + ' / release ' + rel.after };
      });
    });
  }
  t('H11-1', 'HLS: two audio renditions + WebVTT', ['wide'], function () { return tracks(L + '/tracks/master.m3u8', false); });
  t('H11-2', 'MP4: two audio tracks + text track', ['wide'], function () { return tracks(L + '/tracks/multi.mp4', false); });
  t('H11-3', 'External SRT subtitle on LAN MP4', ['wide'], function () { return tracks(L + '/media/test.mp4', true); });

  window.LoriExpTests = T;
})();
