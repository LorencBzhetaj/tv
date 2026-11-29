// Experiment harness: test buttons, D-pad navigation, result rows and result export.
// Results are shown on screen (photograph them) and, when the page policy allows it, posted to
// the lab server. Nothing here is LORI TV production code.
(function () {
  'use strict';
  var C = window.LORI_EXP;
  var list = document.getElementById('tests');
  var out = document.getElementById('results');
  var head = document.getElementById('head');
  var results = [];
  var busy = false;

  function device() {
    var d = { userAgent: navigator.userAgent.slice(0, 200) };
    try { d.model = webapis.productinfo.getModel(); } catch (e) { d.model = 'unavailable'; }
    try { d.firmware = webapis.productinfo.getFirmware(); } catch (e) { d.firmware = 'unavailable'; }
    return d;
  }

  function show(row) {
    var line = document.createElement('div');
    line.className = 'row ' + row.verdict.toLowerCase();
    line.textContent = row.id + ' · ' + row.verdict + ' · expected: ' + row.expected + ' · observed: ' + row.observed +
      (row.detail ? ' · ' + row.detail : '');
    out.insertBefore(line, out.firstChild);
  }

  // Uploads wait until no policy probe is running, and probes ignore violations for
  // /results/, so a blocked upload can never be counted as probe evidence.
  var uploading = Promise.resolve();
  function post() {
    if (!C.lab) return uploading;
    var body = JSON.stringify({ variant: C.variant, at: new Date().toISOString(), boot: window.LORI_EXP_BOOT,
      policies: window.LoriExpPolicy.applied(), device: device(), results: results });
    uploading = uploading.then(function () { return window.LoriExpProbe.idle(); }).then(function () {
      return fetch(C.lab + '/results/' + C.variant, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain' } })
        .then(function () {}, function () { /* Blocked by policy in some variants: the screen is the record. */ });
    }).catch(function () { /* fetch threw synchronously; same as above. */ });
    return uploading;
  }

  function record(id, row) {
    var entry = { id: id, at: new Date().toISOString(), expected: String(row.expected || ''), observed: String(row.observed || ''),
      verdict: row.verdict || 'OBSERVED', detail: row.detail ? String(row.detail).slice(0, 600) : '' };
    results.push(entry);
    show(entry);
    post();
  }

  function button(test) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = test.id + ' ' + test.title;
    b.addEventListener('click', function () {
      if (busy) return;
      busy = true;
      head.textContent = 'Running ' + test.id + '…';
      Promise.resolve().then(function () { return test.run(); }).then(function (row) {
        record(test.id, row || { verdict: 'OBSERVED', observed: 'no result' });
      }, function (error) {
        record(test.id, { verdict: 'ERROR', expected: '-', observed: (error && error.name) || String(error) });
      }).then(function () {
        busy = false;
        head.textContent = C.title + ' · ' + C.variant + (window.LORI_EXP_BOOT.narrowedAtBoot ? ' · narrowed at boot' : '');
      });
    });
    list.appendChild(b);
    return b;
  }

  var buttons = window.LoriExpTests.filter(function (t) { return t.variants.indexOf(C.variant) >= 0; }).map(button);
  head.textContent = C.title + ' · ' + C.variant + (window.LORI_EXP_BOOT.narrowedAtBoot ? ' · narrowed at boot' : '');
  if (buttons[0]) buttons[0].focus();

  var lastBack = 0;
  document.addEventListener('keydown', function (e) {
    // K1-1 owns keys while its text field has focus; it ends itself on Done, Back or timeout.
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    var i = buttons.indexOf(document.activeElement);
    if (e.keyCode === 38 || e.keyCode === 40) {
      e.preventDefault();
      var next = i < 0 ? 0 : (i + (e.keyCode === 40 ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next].focus();
      buttons[next].scrollIntoView({ block: 'nearest' });
    } else if (e.keyCode === 10009) {
      e.preventDefault();
      var now = Date.now();
      if (now - lastBack < 1500) {
        window.LoriExpAv.release();
        try { tizen.application.getCurrentApplication().exit(); } catch (err) { head.textContent = 'Use Samsung Home to exit.'; }
      } else {
        lastBack = now;
        head.textContent = 'Press Back again to exit.';
      }
    }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) window.LoriExpAv.release(); });
  window.addEventListener('pagehide', function () { window.LoriExpAv.release(); });
  window.LoriExpRecord = record;
  window.LoriExpUploads = function () { return uploading; };
})();
