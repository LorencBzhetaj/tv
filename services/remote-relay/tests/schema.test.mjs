import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCommand, validateResults, isWorkKey, normalizeCode, cleanText } from '../src/schema.mjs';
import { createRateLimiter } from '../src/rate-limit.mjs';

test('nav, playback, search and send commands are accepted only in their exact shape', () => {
  for (const key of ['up', 'down', 'left', 'right', 'ok', 'back', 'home']) assert.deepEqual(validateCommand({ type: 'nav', key }).msg, { type: 'nav', key });
  for (const action of ['play', 'pause', 'stop', 'ch+', 'ch-']) assert.equal(validateCommand({ type: 'playback', action }).ok, true);
  assert.deepEqual(validateCommand({ type: 'playback', action: 'seek', seconds: -10 }).msg, { type: 'playback', action: 'seek', seconds: -10 });
  assert.deepEqual(validateCommand({ type: 'search', query: '  Big Buck  ' }).msg, { type: 'search', query: 'Big Buck' });
  assert.deepEqual(validateCommand({ type: 'send', workKey: 'm:tmdb:10378' }).msg, { type: 'send', workKey: 'm:tmdb:10378' });
  const bad = [
    null, [], 'nav', 42, {}, { type: 'nav' }, { type: 'nav', key: 'UP' }, { type: 'nav', key: 'menu' }, { type: 'nav', key: 'up', extra: 1 },
    { type: 'playback', action: 'rewind' }, { type: 'playback', action: 'seek' }, { type: 'playback', action: 'seek', seconds: 0 },
    { type: 'playback', action: 'seek', seconds: 1.5 }, { type: 'playback', action: 'seek', seconds: 3601 }, { type: 'playback', action: 'play', seconds: 5 },
    { type: 'search', query: '' }, { type: 'search', query: '   ' }, { type: 'search', query: 'a'.repeat(81) }, { type: 'search', query: 'a\nb' },
    { type: 'search', query: 'x' + String.fromCharCode(0x202e) + 'y' }, { type: 'search', query: 5 },
    { type: 'send', workKey: 'https://evil.example/video.mp4' }, { type: 'send', workKey: 'm:tmdb:0' }, { type: 'send', url: 'https://x' },
    { type: 'send', workKey: 'm:tmdb:1', url: 'https://x' }, { type: 'launch', app: 'x' }, { type: 'cast', url: 'https://x' },
    JSON.parse('{"type":"nav","key":"up","__proto__":{"x":1}}'),
  ];
  for (const b of bad) assert.equal(validateCommand(b).ok, false, JSON.stringify(b));
});

test('WorkKey validation follows the TV identity rules and never admits URLs', () => {
  for (const k of ['m:tmdb:1', 's:tmdb:99', 'e:tmdb:5:0:1', 'c:lori:news', 'c:user:src1:ch-1', 'm:p:lori-local:lori-test-clip']) assert.equal(isWorkKey(k), true, k);
  for (const k of ['', 'x:tmdb:1', 'm:tmdb:01', 'e:tmdb:5:1:0', 'm:p:__proto__:x', 'https://a.b/c', 'c:a', 'm:p:a/b:c', 'c:user:a', 'm:p:a:b:c', 'k'.repeat(201)]) assert.equal(isWorkKey(k), false, k);
});

test('search results carry titles only and are bounded', () => {
  const item = { workKey: 'm:tmdb:1', title: 'A', year: 2001, kind: 'movie' };
  assert.equal(validateResults({ sessionId: 's', query: 'a', items: [item] }).ok, true);
  assert.equal(validateResults({ sessionId: 's', query: 'a', items: Array(21).fill(item) }).ok, false);
  assert.equal(validateResults({ sessionId: 's', query: 'a', items: [{ ...item, poster: 'https://x' }] }).ok, false);
  assert.equal(validateResults({ sessionId: 's', query: 'a', items: [{ ...item, year: 'x' }] }).ok, false);
});

test('pairing codes normalise case, spaces and dashes; ambiguous symbols are refused', () => {
  assert.equal(normalizeCode('abcd-2345'), 'ABCD2345');
  assert.equal(normalizeCode(' AB CD 23 45 '), 'ABCD2345');
  for (const c of ['ABCD0345', 'ABCDI345', 'ABC2345', 'ABCD23456', 12345678, 'A'.repeat(30)]) assert.equal(normalizeCode(c), null);
  assert.equal(cleanText('Pixel 9', 40), 'Pixel 9');
  assert.equal(cleanText('\u0007bell', 40), null);
});

test('rate limiter refills over time and bounds its key table', () => {
  let t = 0;
  const l = createRateLimiter({ capacity: 2, refillPerSecond: 1, now: () => t, maxKeys: 3 });
  assert.equal(l.take('a'), 0); assert.equal(l.take('a'), 0); assert.ok(l.take('a') > 0);
  t += 1000; assert.equal(l.take('a'), 0);
  for (const k of ['b', 'c', 'd', 'e']) l.take(k);
  assert.equal(l.size, 3);
});

test('open (direct WorkKey navigation) and add-source (TV-confirmed) commands: exact shapes, no userinfo, origin-only Xtream server', () => {
  assert.deepEqual(validateCommand({ type: 'open', workKey: 'm:tmdb:603' }).msg, { type: 'open', workKey: 'm:tmdb:603' });
  assert.equal(validateCommand({ type: 'open', workKey: 'https://x.example/' }).ok, false);
  assert.equal(validateCommand({ type: 'open', workKey: 'm:tmdb:603', extra: 1 }).ok, false);
  assert.deepEqual(validateCommand({ type: 'add-source', kind: 'm3u', name: ' My list ', url: 'https://lists.example/a.m3u?k=1' }).msg, { type: 'add-source', kind: 'm3u', name: 'My list', url: 'https://lists.example/a.m3u?k=1' });
  assert.deepEqual(validateCommand({ type: 'add-source', kind: 'xtream', name: 'IPTV', server: 'https://iptv.example', username: 'u', password: 'p w!' }).msg,
    { type: 'add-source', kind: 'xtream', name: 'IPTV', server: 'https://iptv.example', username: 'u', password: 'p w!' });
  for (const bad of [
    { type: 'add-source', kind: 'm3u', name: 'X', url: 'https://u:p@lists.example/a.m3u' },
    { type: 'add-source', kind: 'm3u', name: 'X', url: 'javascript:alert(1)' },
    { type: 'add-source', kind: 'm3u', name: 'X', url: 'https://lists.example/a.m3u#frag' },
    { type: 'add-source', kind: 'm3u', name: 'X', url: 'https://lists.example/' + 'a'.repeat(2100) },
    { type: 'add-source', kind: 'm3u', name: '', url: 'https://lists.example/a.m3u' },
    { type: 'add-source', kind: 'xtream', name: 'X', server: 'https://iptv.example/player_api.php', username: 'u', password: 'p' },
    { type: 'add-source', kind: 'xtream', name: 'X', server: 'https://iptv.example', username: 'u', password: 'a‮b' },
    { type: 'add-source', kind: 'xtream', name: 'X', server: 'https://iptv.example', username: 'u', password: 'x'.repeat(129) },
    { type: 'add-source', kind: 'xtream', name: 'X', server: 'https://iptv.example', username: 'u' },
    { type: 'add-source', kind: 'jellyfin', name: 'X', url: 'https://a.example' },
  ]) assert.equal(validateCommand(bad).ok, false, JSON.stringify(bad).slice(0, 80));
});
