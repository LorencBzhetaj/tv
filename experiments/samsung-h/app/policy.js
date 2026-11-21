// Runtime CSP helper for H2. A <meta http-equiv="Content-Security-Policy"> can only add a policy:
// the browser enforces every policy, so the effective rule is the intersection. This file never
// tries to relax anything; the tests check that relaxing really is impossible.
(function () {
  'use strict';
  var applied = [];
  function list(origins) {
    return origins.filter(function (o) { return /^https?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(o); }).join(' ');
  }
  function apply(origins, label) {
    var allowed = list(origins) || "'none'";
    var policy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'self'; " +
      'connect-src ' + allowed + '; media-src ' + allowed + "; base-uri 'none'; form-action 'none'";
    var meta = document.createElement('meta');
    meta.setAttribute('http-equiv', 'Content-Security-Policy');
    meta.setAttribute('content', policy);
    meta.setAttribute('data-lori-exp', label);
    (document.head || document.documentElement).appendChild(meta);
    applied.push({ label: label, policy: policy });
    if (window.LORI_EXP_BOOT) window.LORI_EXP_BOOT.metaCount = applied.length;
    return meta;
  }
  window.LoriExpPolicy = { apply: apply, applied: function () { return applied.slice(); } };
})();
