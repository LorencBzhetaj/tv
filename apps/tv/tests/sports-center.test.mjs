// Sports Center: strict feed parsing (never fabricate results), tabs and filters, event → channel mapping
// (broadcaster via merge key, then guide title around the start), Watch only for live/imminent events
// with a playable mapped channel; kids get information only. Host + DOM double.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const S = await loadTs('src/sports/sports.ts');
const ls = await loadTs('src/live/live-service.ts');
const NOW = Date.parse('2026-12-05T18:00:00Z'), M = 60000;
const iso = m => new Date(NOW + m * M).toISOString();

test('feed parsing is strict and bounded; finished without score stays without one; upcoming never carries a score', () => {
  const r = S.parseSportsFeed(JSON.stringify({ provider: 'P', events: [
    { id: 'a', sport: 'Football', competition: 'L', home: 'H<b>', away: 'A', start: iso(0), status: 'live', score: { home: 1, away: 0 }, broadcasters: ['Sport 1 HD'] },
    { id: 'b', sport: 'Football', competition: 'L', home: 'H', away: 'A', start: iso(-200), status: 'finished', score: null },
    { id: 'c', sport: 'Football', competition: 'L', home: 'H', away: 'A', start: iso(60), status: 'upcoming', score: { home: 3, away: 3 } },
    { id: 'a', sport: 'X', home: 'H', away: 'A', start: iso(0), status: 'live' }, { id: '../x', sport: 'X', home: 'H', away: 'A', start: iso(0), status: 'live' },
    { id: 'd', sport: 'X', home: 'H', away: 'A', start: 'nope', status: 'live' }, { id: 'e', sport: 'X', home: 'H', away: 'A', start: iso(0), status: 'won' },
    { id: 'f', sport: 'X', home: 'H', away: 'A', start: iso(0), status: 'live', score: { home: -1, away: 2 } } ] }), 'licensed', NOW);
  assert.ok(r.ok); assert.equal(r.dropped, 4, 'dup id, bad id, bad time, bad status; a bad score only clears the score');
  assert.deepEqual(r.feed.events.map(e => [e.id, e.score]), [['b', null], ['a', { home: 1, away: 0 }], ['f', null], ['c', null]]);
  assert.equal(r.feed.events[1].home, 'Hb', 'markup characters removed');
  assert.equal(S.parseSportsFeed('x', 'licensed', NOW).reason, 'NOT_JSON');
  assert.equal(S.parseSportsFeed('{}', 'licensed', NOW).reason, 'SHAPE');
  assert.equal(S.parseSportsFeed(' '.repeat(S.SPORTS_LIMITS.bytes + 1), 'licensed', NOW).reason, 'TOO_LARGE');
  assert.deepEqual(S.sportsList(r.feed, 'live', null).map(e => e.id), ['a', 'f']);
  assert.deepEqual(S.sportsList(r.feed, 'live', 'Football').map(e => e.id), ['a']);
  assert.equal(S.isStale(r.feed, NOW + 16 * M), true);
});

test('F1 and UFC event cards need competition and timezone, never infer results or a channel', () => {
  const race = { id: 'gp', sport: 'Racing', competition: 'Formula 1', eventTitle: 'Grand Prix', status: 'live',
    start: '2026-12-05T19:00:00+01:00', score: { home: 2, away: 1 } };
  const r = S.parseSportsFeed(JSON.stringify({ events: [race, { ...race, id: 'card', competition: 'UFC', sport: 'MMA', eventTitle: 'Fight Night' },
    { ...race, id: 'bad', competition: '' }, { ...race, id: 'local', start: '2026-12-05T19:00:00' }] }), 'fixture', NOW);
  assert.equal(r.dropped, 2);
  for (const e of r.feed.events) {
    assert.equal(e.startMs, NOW);
    assert.equal(e.score, null);
    assert.ok(e.eventTitle);
    assert.deepEqual(S.mapEventToChannels(e, { channels: () => [{ name: 'Formula 1' }] }), []);
    assert.equal(S.watchTarget(e, [], NOW), null);
  }
});

test('football guide uses folded whole names and Vllaznia alias without granting playback', () => {
  const e = { sport: 'Football', home: 'Vllaznia Shkodër', away: 'Tirana', broadcasters: [], startMs: NOW, status: 'live' };
  const guide = title => S.mapEventToChannels(e, { channels: () => [{ id: 'one', name: 'Sport', playable: false }], schedule: () => [{ title }] });
  assert.equal(guide('Vllaznia vs Tiranax').length, 0);
  const m = guide('Live: Vllaznia – Tirana');
  assert.equal(m.length, 1);
  assert.equal(S.watchTarget(e, m, NOW), null);
});

test('event → channel: broadcaster by merge key, then guide title with both teams; Watch only when live/imminent and playable', () => {
  const CH = [{ id: 's1', name: 'Sport 1 HD', url: 'https://ok.test/s1', group: 'Sport', tvgId: null }, { id: 's2', name: 'Sport 2', url: 'https://blocked.test/s2', group: 'Sport', tvgId: 'sport2.x' },
    { id: 'n', name: 'News', url: 'https://ok.test/n', group: 'News', tvgId: 'news.x' }];
  const g = { ok: true, channels: [{ id: 'news.x', name: 'News' }, { id: 'sport2.x', name: 'Sport 2' }], quarantined: [], truncated: false,
    programmes: [{ channelId: 'news.x', startMs: NOW - 5 * M, stopMs: NOW + 100 * M, title: 'Live: Tirana v Durrës', description: '' }] };
  const live = ls.createLiveService({ channels: CH, guides: [{ id: 'g', priority: 1, guide: g }], playable: u => u.startsWith('https://ok.test/'), origin: 'user', nowMs: NOW });
  const ev = { id: 'x', sport: 'Football', competition: 'L', home: 'Tirana', away: 'Durrës', startMs: NOW, status: 'live', score: null, broadcasters: ['SPORT 1', 'Sport 2'] };
  const m = S.mapEventToChannels(ev, live);
  assert.deepEqual(m.map(x => [x.channelId, x.method, x.playable]), [['s1', 'broadcaster', true], ['n', 'guide', true], ['s2', 'broadcaster', false]]);
  assert.equal(S.watchTarget(ev, m, NOW).channelId, 's1');
  assert.equal(S.watchTarget({ ...ev, status: 'upcoming', startMs: NOW + 60 * M }, m, NOW), null, 'too early');
  assert.equal(S.watchTarget({ ...ev, status: 'upcoming', startMs: NOW + 10 * M }, m, NOW).channelId, 's1', 'about to start');
  assert.equal(S.watchTarget({ ...ev, status: 'finished' }, m, NOW), null);
  assert.equal(S.watchTarget(ev, m.filter(x => !x.playable), NOW), null, 'no playable channel → information only');
  assert.deepEqual(S.mapEventToChannels(ev, null), []);
});

test('Sports screen (dev app, test fixture): tabs, mapped channels, Watch opens the playable channel; blocked one is information only', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setTimeout(r, 0)); };
  await settle();
  const nav = app.get('frame-nav-sports'); assert.ok(nav && !nav.disabled, 'Sports enabled in the dev app');
  nav.fire('click'); await settle();
  assert.ok(app.get('sports-tab-live') && app.get('sports-tab-upcoming') && app.get('sports-tab-results'));
  const text = id => { const n = app.get(id); return n ? [n.textContent ?? '', ...(n.querySelectorAll('span') ?? []).map(s => s.textContent)].join(' ') : ''; };
  assert.match(text('sports-ev-0'), /Tirana Test – Durrës Demo/); assert.match(text('sports-ev-0'), /LORI Test 1/);
  assert.match(text('sports-ev-1'), /Shkodër Sample/);
  app.get('sports-ev-1').fire('click'); await settle();
  assert.match(app.get('frame-status').textContent, /not available|nuk/i, 'live event on a blocked channel: "not available", not "not live yet" (TV regression 2026-12-05)');
  app.get('sports-tab-results').fire('click'); await settle();
  assert.match(text('sports-ev-1'), /Result n\/a|Pa rezultat/, 'finished without score is not invented');
  app.get('sports-ev-0').fire('click'); await settle();
  assert.match(app.get('frame-status').textContent, /ended|përfunduar/i, 'finished event: "ended", not "not live yet" (TV regression 2026-12-05, second pass)');
});
