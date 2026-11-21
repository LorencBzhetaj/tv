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

  // Policy probe: a violation event is the proof that the page policy blocked the request.
  // no-cors fetch separates policy blocks from missing CORS headers on the remote server.
  function watchViolations() {
    var seen = [];
    function on(e) { seen.push((e.violatedDirective || e.effectiveDirective || '?') + ' ' + String(e.blockedURI || '').slice(0, 80)); }
    document.addEventListener('securitypolicyviolation', on);
    return function stop() { document.removeEventListener('securitypolicyviolation', on); return seen; };
  }
  function probeFetch(url) {
    var stop = watchViolations();
    var started = performance.now();
    return fetch(url, { mode: 'no-cors', cache: 'no-store' }).then(function (r) {
      return 'LOADED ' + r.type;
    }, function (e) { return 'REJECTED ' + errName(e); }).then(function (result) {
      return wait(300).then(function () {
        var v = stop();
        return { result: result, violations: v, ms: Math.round(performance.now() - started) };
      });
    });
  }
  function probeXhr(url) {
    var stop = watchViolations();
    return new Promise(function (resolve) {
      var x = new XMLHttpRequest();
      var done = function (result) { setTimeout(function () { resolve({ result: result, violations: stop() }); }, 300); };
      try {
        x.open('GET', url);
        x.timeout = 8000;
        x.onload = function () { done('STATUS ' + x.status); };
        x.onerror = function () { done('ERROR'); };
        x.ontimeout = function () { done('TIMEOUT'); };
        x.send();
      } catch (e) { done('THROW ' + errName(e)); }
    });
  }
  function probeVideo(url) {
    var stop = watchViolations();
    return new Promise(function (resolve) {
      var v = document.createElement('video');
      v.muted = true;
      v.preload = 'metadata';
      var timer = setTimeout(function () { finish('TIMEOUT'); }, 10000);
      function finish(result) {
        clearTimeout(timer);
        v.removeAttribute('src');
        try { v.load(); } catch (e) { /* Released. */ }
        setTimeout(function () { resolve({ result: result, violations: stop() }); }, 300);
      }
      v.addEventListener('loadedmetadata', function () { finish('METADATA'); });
      v.addEventListener('error', function () { finish('MEDIA_ERROR ' + (v.error ? v.error.code : '?')); });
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

  window.LoriExpProbe = { fetch: probeFetch, xhr: probeXhr, video: probeVideo, wait: wait, errName: errName };
  window.LoriExpAv = { open: open, prepare: prepare, playUntilAdvance: playUntilAdvance, release: release, attempt: attempt,
    state: state, events: function () { return events.slice(); }, raw: av, summary: summary };
})();
