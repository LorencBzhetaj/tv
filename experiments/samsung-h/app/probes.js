// Measurement helpers: network policy probes and a single-owner AVPlay wrapper with timings.
(function () {
  'use strict';
  var C = window.LORI_EXP;

  function errName(e) {
    if (e === undefined || e === null) return 'none';
    if (typeof e === 'string') return e.slice(0, 80);
    return String(e.name || e.message || e).slice(0, 80);
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // ---------- Policy probes ----------
  // One page-wide log of policy violations. A probe counts only events whose blocked URL is
  // its own URL (or its origin, when the engine reports the origin only), and probes run one
  // at a time through a queue, so a block on one URL is never charged to another probe.
  // Outcome: LOADED (request completed, no matching violation), BLOCKED (a matching violation
  // was observed), INCONCLUSIVE (network failure, timeout or CORS rejection without one).
  var SETTLE_MS = 300;
  var violations = [];
  document.addEventListener('securitypolicyviolation', function (e) {
    violations.push({ uri: String(e.blockedURI || ''), directive: String(e.violatedDirective || e.effectiveDirective || '?') });
  });
  function originOf(u) { try { return new URL(u).origin; } catch (e) { return ''; } }
  // The harness's own result uploads are never evidence for a probe.
  function isResultUpload(uri) { return !!C.lab && uri.indexOf(C.lab + '/results/') === 0; }
  function matches(uri, url) {
    if (!uri || isResultUpload(uri)) return false;
    if (uri.split('#')[0] === url.split('#')[0]) return true;
    var origin = originOf(url);
    return origin !== '' && uri === origin;
  }
  var queue = Promise.resolve();
  var active = 0;
  function serial(task) {
    var run = queue.then(function () { active++; return task(); });
    queue = run.then(function () { active--; }, function () { active--; });
    return run;
  }
  function idle() { return queue.then(function () {}); }
  function classify(url, from, status, detail) {
    var own = violations.slice(from).filter(function (v) { return matches(v.uri, url); })
      .map(function (v) { return v.directive + ' ' + v.uri.slice(0, 80); });
    var outcome = own.length ? 'BLOCKED' : status === 'ok' ? 'LOADED' : 'INCONCLUSIVE';
    return { outcome: outcome, result: outcome + ' (' + detail + ')', violations: own };
  }
  function limit() { return C.probeTimeoutMs || 8000; }
  // Runs one request with a deadline. settle(status, detail) receives 'ok' or 'fail'.
  function probe(url, start) {
    return serial(function () {
      var from = violations.length, started = performance.now();
      return new Promise(function (resolve) {
        var done = false;
        var timer = setTimeout(function () { finish('fail', 'timeout'); }, limit());
        function finish(status, detail) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          setTimeout(function () {
            var c = classify(url, from, status, detail);
            c.ms = Math.round(performance.now() - started);
            resolve(c);
          }, SETTLE_MS);
        }
        try { start(finish); } catch (e) { finish('fail', 'threw ' + errName(e)); }
      });
    });
  }
  // no-cors separates policy blocks from missing CORS headers on the remote server.
  function probeFetch(url) {
    return probe(url, function (finish) {
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      setTimeout(function () { if (controller) controller.abort(); }, limit());
      fetch(url, { mode: 'no-cors', cache: 'no-store', signal: controller ? controller.signal : undefined })
        .then(function (r) { finish('ok', 'response ' + r.type); }, function (e) { finish('fail', 'rejected ' + errName(e)); });
    });
  }
  function probeXhr(url) {
    return probe(url, function (finish) {
      var x = new XMLHttpRequest();
      x.open('GET', url);
      x.timeout = limit();
      x.onload = function () { finish('ok', 'status ' + x.status); };
      x.onerror = function () { finish('fail', 'error'); };
      x.ontimeout = function () { finish('fail', 'timeout'); };
      x.send();
    });
  }
  function probeVideo(url) {
    var v;
    return probe(url, function (finish) {
      v = document.createElement('video');
      v.muted = true;
      v.preload = 'metadata';
      function release(status, detail) {
        v.removeAttribute('src');
        try { v.load(); } catch (e) { /* Released. */ }
        finish(status, detail);
      }
      v.addEventListener('loadedmetadata', function () { release('ok', 'metadata'); });
      v.addEventListener('error', function () { release('fail', 'media error ' + (v.error ? v.error.code : '?')); });
      v.src = url;
    });
  }

  // ---------- AVPlay: one owner, explicit timings ----------
  var surface = document.getElementById('surface');
  function av() { return window.webapis && window.webapis.avplay; }
  function state() { try { return av().getState(); } catch (e) { return 'UNAVAILABLE'; } }
  var events = [];
  function rect() {
    var r = surface.getBoundingClientRect();
    return [r.left * 1920 / innerWidth, r.top * 1080 / innerHeight, r.width * 1920 / innerWidth, r.height * 1080 / innerHeight].map(Math.round);
  }
  function open(url, extraListener) {
    var p = av();
    if (!p) return { result: 'NO_AVPLAY' };
    if (state() !== 'NONE') return { result: 'NOT_NONE ' + state() };
    events = [];
    var t = performance.now();
    try { p.open(url); } catch (e) { return { result: 'OPEN_THROW ' + errName(e), openMs: Math.round(performance.now() - t) }; }
    var listener = {
      onbufferingstart: function () { events.push('bufferingstart'); },
      onbufferingcomplete: function () { events.push('bufferingcomplete'); },
      onstreamcompleted: function () { events.push('completed'); },
      onerror: function (e) { events.push('error ' + errName(e)); },
      onerrormsg: function (e, msg) { events.push('errormsg ' + errName(e) + ' ' + String(msg || '').slice(0, 60)); },
      oncurrentplaytime: function () {},
      onsubtitlechange: function (duration, text) { events.push('subtitle ' + String(text || '').slice(0, 30)); }
    };
    if (extraListener) Object.keys(extraListener).forEach(function (k) { listener[k] = extraListener[k]; });
    try { p.setListener(listener); p.setDisplayRect.apply(p, rect()); } catch (e) { events.push('setup ' + errName(e)); }
    return { result: 'OPENED', openMs: Math.round(performance.now() - t) };
  }
  // Resolves READY, PREPARE_ERROR or PREPARE_TIMEOUT. On timeout the native call is still pending.
  function prepare(ms) {
    var p = av();
    var t = performance.now();
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () { if (!settled) { settled = true; resolve({ result: 'PREPARE_TIMEOUT', ms: ms }); } }, ms);
      try {
        p.prepareAsync(function () {
          if (settled) { events.push('late ready'); return; }
          settled = true; clearTimeout(timer);
          resolve({ result: 'READY', ms: Math.round(performance.now() - t) });
        }, function (e) {
          if (settled) { events.push('late prepare error ' + errName(e)); return; }
          settled = true; clearTimeout(timer);
          resolve({ result: 'PREPARE_ERROR ' + errName(e), ms: Math.round(performance.now() - t) });
        });
      } catch (e) { settled = true; clearTimeout(timer); resolve({ result: 'PREPARE_THROW ' + errName(e), ms: 0 }); }
    });
  }
  // Plays until the clock advances by advanceMs, or gives up after limitMs.
  function playUntilAdvance(advanceMs, limitMs) {
    var p = av();
    try { p.play(); } catch (e) { return Promise.resolve({ result: 'PLAY_THROW ' + errName(e) }); }
    var start = null, t = performance.now();
    return new Promise(function (resolve) {
      (function tick() {
        var now = 0;
        try { now = p.getCurrentTime(); } catch (e) { /* Reported below. */ }
        if (start === null && now > 0) start = now;
        if (start !== null && now - start >= advanceMs) return resolve({ result: 'ADVANCED', ms: Math.round(performance.now() - t) });
        if (performance.now() - t > limitMs) return resolve({ result: 'NO_ADVANCE', ms: Math.round(performance.now() - t), at: now });
        setTimeout(tick, 250);
      })();
    });
  }
  // Stop then Close with individual timings; never throws.
  function release() {
    var p = av();
    var outcome = { before: state() };
    if (!p || outcome.before === 'NONE' || outcome.before === 'UNAVAILABLE') { outcome.after = outcome.before; return outcome; }
    var t = performance.now();
    if (['READY', 'PLAYING', 'PAUSED'].indexOf(outcome.before) >= 0) {
      try { p.stop(); } catch (e) { outcome.stopError = errName(e); }
    }
    outcome.stopMs = Math.round(performance.now() - t);
    t = performance.now();
    try { p.close(); } catch (e) { outcome.closeError = errName(e); }
    outcome.closeMs = Math.round(performance.now() - t);
    outcome.after = state();
    return outcome;
  }
  function summary(r) { return JSON.stringify(r).slice(0, 400); }

  // Full attempt used by many tests: open, prepare, optional play check, release.
  function attempt(url, options) {
    options = options || {};
    var o = open(url);
    if (o.result !== 'OPENED') return Promise.resolve({ open: o, release: release(), events: events.slice() });
    return prepare(options.prepareMs || 15000).then(function (pr) {
      var next = pr.result === 'READY' && options.play ? playUntilAdvance(options.advanceMs || 2000, options.playLimitMs || 10000) : Promise.resolve(null);
      return next.then(function (pl) { return { open: o, prepare: pr, play: pl, events: events.slice(), release: options.keep ? null : release() }; });
    });
  }

  window.LoriExpProbe = { fetch: probeFetch, xhr: probeXhr, video: probeVideo, wait: wait, errName: errName, idle: idle,
    active: function () { return active; }, violations: function () { return violations.slice(); } };
  window.LoriExpAv = { open: open, prepare: prepare, playUntilAdvance: playUntilAdvance, release: release, attempt: attempt,
    state: state, events: function () { return events.slice(); }, raw: av, summary: summary };
})();
