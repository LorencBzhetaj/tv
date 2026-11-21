// First script on every experiment page. It runs before the harness so that a boot-time
// runtime CSP (H2) is in place before any test code can make a request.
(function () {
  'use strict';
  var C = window.LORI_EXP;
  window.LORI_EXP_BOOT = { narrowedAtBoot: false, metaCount: 0 };
  if (!C || !/[?&]narrow=1(?:&|$)/.test(location.search) || !C.narrowTo || !C.narrowTo.length) return;
  window.LoriExpPolicy.apply(C.narrowTo, 'boot');
  window.LORI_EXP_BOOT.narrowedAtBoot = true;
})();
