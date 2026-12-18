// The pre-install security checklist (no credentials, keys, TMDB API host, LAN addresses, relay, sockets,
// WebRTC or network calls in a Dev package) is part of package-dev's automatic check (2026-12-06).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contentProblems, FORBIDDEN_CONTENT } from '../scripts/package-dev.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';

test('each forbidden marker is reported with the entry name; clean text passes', () => {
  for (const [id, needle] of FORBIDDEN_CONTENT) assert.deepEqual(contentProblems([{ name: 'app.js', text: `x${needle}y` }]), [`forbidden ${id} in app.js`]);
  assert.deepEqual(contentProblems([{ name: 'app.js', text: 'const shaka = null; webapis.avplay.open("media/a.mp4")' }]), []);
});

test('the current Dev stage carries none of the forbidden markers', () => {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const entries = walk(devStage).filter(f => /[.](js|html|css|xml|json|txt|srt|vtt)$/.test(f)).map(f => ({ name: path.relative(devStage, f), text: fs.readFileSync(f, 'utf8') }));
  assert.ok(entries.some(e => e.name === 'app.js'));
  assert.deepEqual(contentProblems(entries), []);
});

test('the name "Paul Bearer" in metadata is not a credential; a real header or token next to it still is', () => {
  const at = text => contentProblems([{ name: 'app.js', text }], true);
  assert.deepEqual(at('Paul Bearer comments on the match.'), []);
  assert.deepEqual(at('Paul Bearer comments. Authorization: Bearer abc'), ['forbidden bearer-header in app.js']);
  assert.deepEqual(at('Paul Bearer eyJhbGciOi'), ['forbidden jwt-token in app.js']);
});
