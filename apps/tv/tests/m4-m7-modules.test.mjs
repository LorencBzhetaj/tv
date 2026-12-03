// M4–M7 host modules: XMLTV guide, zapping, sleep timer, stream health, PIN, profiles, Xtream.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
const x = await loadTs('src/live/xmltv.ts');
const z = await loadTs('src/live/zapping.ts');
const st = await loadTs('src/live/sleep-timer.ts');
const sh = await loadTs('src/live/stream-health.ts');
const pin = await loadTs('src/profiles/pin.ts');
const pr = await loadTs('src/profiles/profiles.ts');
const xt = await loadTs('src/providers/xtream.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const { sha256Text } = await loadTs('src/util/sha256.ts');
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

const NOW = Date.parse('2026-03-29T00:30:00Z'); // the night of the EU DST change
const guide = `<?xml version="1.0"?><tv>
<channel id="c1"><display-name>One &amp; Only</display-name></channel><channel id="c2"><display-name>Two</display-name></channel>
<programme channel="c1" start="20260329003000 +0100" stop="20260329033000 +0200"><title>Across DST</title><desc>&lt;b&gt;x</desc></programme>
<programme channel="c1" start="20260329010000 +0000" stop="20260329020000 +0000"><title>Overlaps</title></programme>
<programme channel="c1" start="20260329020000" stop="20260329030000"><title>No offset</title></programme>
<programme channel="c2" start="20260329010000 Z" stop="20260329003000 Z"><title>Backwards</title></programme>
<programme channel="c9" start="20260329010000 +0000" stop="20260329020000 +0000"><title>Unknown</title></programme>
<programme channel="c2" start="20260405010000 +0000" stop="20260405020000 +0000"><title>Beyond 48h</title></programme>
<programme channel="c2" start="20260329010000 +0000" stop="20260329020000 +0000"><title><![CDATA[Next]]></title></programme>
</tv>`;

test('XMLTV: UTC conversion across DST, ambiguous/backwards/overlap/unknown quarantined, 48 h window', () => {
  assert.equal(x.parseXmltvTime('20260329003000 +0100'), Date.parse('2026-03-28T23:30:00Z'));
  assert.equal(x.parseXmltvTime('20260329020000'), 'NO_OFFSET');
  assert.equal(x.parseXmltvTime('20260231020000 +0000'), 'BAD_TIME');
  const r = x.parseXmltv(guide, NOW);
  assert.equal(r.ok, true);
  assert.deepEqual(r.channels, [{ id: 'c1', name: 'One & Only' }, { id: 'c2', name: 'Two' }]);
  assert.deepEqual(r.programmes.map(p => p.title).sort(), ['Across DST', 'Next']);
  assert.equal(r.programmes.find(p => p.title === 'Across DST').stopMs - r.programmes.find(p => p.title === 'Across DST').startMs, 2 * 3600000, 'real duration across the DST jump');
  assert.equal(r.programmes.find(p => p.title === 'Across DST').description, '<b>x', 'escaped text stays literal text (rendered with textContent, never as HTML)');
  assert.deepEqual(r.quarantined.map(q => q.reason).sort(), ['NO_OFFSET', 'OVERLAP', 'STOP_BEFORE_START', 'UNKNOWN_CHANNEL']);
  const nn = x.nowNext(r.programmes, 'c2', Date.parse('2026-03-29T00:45:00Z'));
  assert.equal(nn.now, null); assert.equal(nn.next.title, 'Next');
});

test('XMLTV: hostile input is refused or bounded', () => {
  assert.deepEqual(x.parseXmltv('x'.repeat(x.XMLTV_LIMITS.bytes + 1), NOW), { ok: false, reason: 'TOO_LARGE' });
  assert.deepEqual(x.parseXmltv('<!DOCTYPE tv [<!ENTITY a "b">]><tv></tv>', NOW), { ok: false, reason: 'NOT_XMLTV' });
  assert.deepEqual(x.parseXmltv('<html></html>', NOW), { ok: false, reason: 'NOT_XMLTV' });
  const long = `<tv><channel id="c"><display-name>${'A'.repeat(5000)}&#0;&#xD800;&#65;</display-name></channel></tv>`;
  const r = x.parseXmltv(long, NOW);
  assert.equal(r.channels[0].name.length, x.XMLTV_LIMITS.text);
  const many = '<tv>' + Array.from({ length: x.XMLTV_LIMITS.channels + 5 }, (_, i) => `<channel id="c${i}"></channel>`).join('') + '</tv>';
  const m = x.parseXmltv(many, NOW);
  assert.equal(m.truncated, true); assert.equal(m.channels.length, x.XMLTV_LIMITS.channels);
  const progs = '<tv><channel id="c"></channel>' + '<programme channel="c" start="20260329010000 +0000" stop="20260329010100 +0000"></programme>'.repeat(x.XMLTV_LIMITS.programmes + 5) + '</tv>';
  assert.ok(progs.length < x.XMLTV_LIMITS.bytes); assert.equal(x.parseXmltv(progs, NOW).truncated, true);
});

test('zapping: 20 rapid CH+ open exactly one channel (the last); restricted skipped; ends wrap; last-channel toggle', async () => {
  const clock = fakeClock(); const opened = []; let inFlight = 0, maxInFlight = 0;
  const channels = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `C${i}` }));
  const zap = z.createZapper({ channels: () => channels, eligible: id => id !== 'c3', scheduler: clock,
    open: async id => { inFlight++; maxInFlight = Math.max(maxInFlight, inFlight); opened.push(id); await Promise.resolve(); inFlight--; } });
  await zap.watch('c0'); assert.deepEqual(opened, ['c0']);
  for (let i = 0; i < 20; i++) { zap.step(1); await clock.advance(100); }
  assert.deepEqual(opened, ['c0'], 'nothing opens while presses keep coming');
  await clock.advance(400); await flush();
  // 20 steps from c0 over 9 eligible others (c3 skipped) with wrap: index (20 mod 9) → c2? compute
  const eligible = channels.map(c => c.id).filter(id => id !== 'c3');
  const expected = eligible[(eligible.indexOf('c0') + 20) % eligible.length];
  assert.deepEqual(opened, ['c0', expected]); assert.equal(maxInFlight, 1);
  await zap.toggleLast(); assert.equal(zap.current(), 'c0');
  zap.step(-1); await clock.advance(400); await flush(); assert.equal(zap.current(), 'c9', 'wraps at the start');
  const end = z.createZapper({ channels: () => channels, eligible: () => true, scheduler: clock, open: async () => {}, wrap: false });
  await end.watch('c9'); assert.equal(end.step(1), null, 'no wrap: stays at the end');
});

test('sleep timer: options only, expiry stops playback once, cancel/extend, nothing persisted', async () => {
  const clock = fakeClock(); let stops = 0; const ticks = [];
  const t = st.createSleepTimer({ scheduler: clock, onExpire: () => { stops++; }, onTick: ms => ticks.push(ms), tickMs: 60000 });
  assert.throws(() => t.start(45), /SLEEP_OPTION/);
  t.start(30); assert.equal(t.remainingMs(), 30 * 60000);
  await clock.advance(29 * 60000); assert.equal(t.remainingMs(), 60000); assert.equal(stops, 0);
  t.extend(30); await clock.advance(30 * 60000); await flush(); assert.equal(stops, 0, 'extended');
  await clock.advance(60000); await flush(); assert.equal(stops, 1); assert.equal(t.active(), false);
  t.start(60); t.cancel(); await clock.advance(3 * 3600000); await flush(); assert.equal(stops, 1);
  assert.ok(ticks.length > 0);
  const src = (await import('node:fs')).readFileSync(new URL('../src/live/sleep-timer.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /localStorage|indexedDB|kv\.|put\(/, 'memory-only: cannot survive a restart');
});

test('stream health follows controller events, ignores stale generations, keeps no URLs', () => {
  const seen = []; const h = sh.createStreamHealth(s => seen.push(s.status));
  h.observe({ type: 'state', state: 'opening', generation: 1 });
  h.observe({ type: 'state', state: 'playing', generation: 1 });
  h.buffering(true); h.buffering(false);
  h.observe({ type: 'recovering', reason: 'STALL', attempt: 1, generation: 2 });
  h.observe({ type: 'state', state: 'playing', generation: 1 });
  h.observe({ type: 'recovered', generation: 2 });
  h.observe({ type: 'failed', failure: 'NATIVE_ERROR', code: 'x', positionMs: 0, generation: 3 });
  assert.deepEqual(seen, ['connecting', 'playing', 'buffering', 'playing', 'recovering', 'playing', 'failed']);
  assert.deepEqual(Object.keys(h.snapshot()).sort(), ['attempt', 'failures', 'lastFailure', 'recoveries', 'status']);
});

test('PIN: hashed with salt, lockout escalates and survives restart, change needs the current PIN', async () => {
  const kv = new MemoryStore(); let now = 0, n = 0;
  const mk = () => pin.createPinService({ kv, sha256: sha256Text, now: () => now, random: () => `salt${n++}` });
  const p = mk();
  assert.deepEqual(await p.verify('1234'), { ok: false, reason: 'NO_PIN' });
  assert.equal((await p.set('12a4')).reason, 'INVALID');
  assert.deepEqual(await p.set('1234'), { ok: true });
  assert.ok(!JSON.stringify(await kv.get('pin:record')).includes('1234'), 'PIN never stored');
  assert.equal((await p.set('9999', '0000')).ok, false, 'change needs current PIN');
  for (let i = 0; i < 3; i++) assert.equal((await p.verify('0000')).reason, 'WRONG', 'the failed change above already counted once');
  const locked = await mk().verify('0000');
  assert.deepEqual([locked.reason, locked.retryAfterMs], ['LOCKED', 60000]);
  assert.equal((await mk().verify('1234')).reason, 'LOCKED', 'even the right PIN waits; restart keeps the lock');
  now += 60001; assert.deepEqual(await mk().verify('1234'), { ok: true });
  for (let i = 0; i < 5; i++) await p.verify('0000');
  assert.equal((await p.verify('1234')).retryAfterMs, 120000, 'second lockout doubles');
});

test('profiles: isolation by id, kids fail closed, profile escape needs the PIN, default kept', async () => {
  const kv = new MemoryStore(); let id = 0;
  const p = pr.createProfiles({ kv, now: () => '2026-12-03T00:00:00Z', newId: () => `p${++id}` });
  assert.equal((await p.active()).id, 'default');
  const kid = await p.create(' Kid<b> ', true); assert.equal(kid.name, 'Kidb');
  assert.equal(await p.switchTo(kid.id, false, true), 'ok');
  assert.equal(await p.switchTo('default', false, true), 'PIN_REQUIRED');
  assert.equal(await p.switchTo('default', true, true), 'ok');
  assert.equal(await p.remove('default'), false);
  for (let i = 0; i < 10; i++) await p.create(`n${i}`, false);
  assert.equal((await p.list()).length, pr.PROFILE_LIMITS.max);
  const cert = { a: 'PG-13', b: 'g', c: null };
  assert.deepEqual(['a', 'b', 'c'].filter(k => pr.kidsVisible({ workKey: k }, w => cert[w])), ['b']);
});

test('Xtream: server and URL rules from S1 H10; credentials never shown', () => {
  assert.deepEqual(xt.xtreamServer('https://iptv.example:8443/', false), { origin: 'https://iptv.example:8443' });
  assert.equal(xt.xtreamServer('http://iptv.example', true).error, 'HTTPS_REQUIRED');
  assert.deepEqual(xt.xtreamServer('http://192.168.1.20:8080', true), { origin: 'http://192.168.1.20:8080' });
  assert.equal(xt.xtreamServer('http://192.168.1.20:8080', false).error, 'HTTPS_REQUIRED');
  assert.equal(xt.xtreamServer('https://u:p@iptv.example', false).error, 'CREDENTIALS_IN_URL');
  assert.equal(xt.xtreamServer('https://iptv.example/get.php?username=a', false).error, 'PATH_NOT_ALLOWED');
  const s = { origin: 'https://iptv.example' };
  const url = xt.xtreamStreamUrl(s, { username: 'alice', password: 's3cret' }, 'live', '1001', 'm3u8');
  assert.equal(url, 'https://iptv.example/live/alice/s3cret/1001.m3u8');
  assert.equal(xt.xtreamStreamUrl(s, { username: 'a/../b', password: 'x' }, 'live', '1', 'ts').error, 'CREDENTIAL_CHARSET');
  assert.equal(xt.xtreamStreamUrl(s, { username: 'a', password: 'x' }, 'live', '1;rm', 'ts').error, 'STREAM_ID');
  assert.equal(xt.redact(url), 'https://iptv.example/live/***/***/1001.m3u8');
  assert.equal(xt.redact('https://u:p@h.example/x?username=a&password=b&q=1'), 'https://h.example/x?username=***&password=***&q=1');
});

test('user M3U (Lane B): tolerant of real attributes, skips bad entries, bounded (T03-01)', async () => {
  const m = await loadTs('src/live/user-m3u.ts');
  const text = '﻿#EXTM3U x-tvg-url="https://epg.example/g.xml"\r\n' +
    '#EXTINF:-1 tvg-id="one.al" tvg-logo="https://img.example/1.png" group-title="News",One <b>HD</b>\n#EXTVLCOPT:http-user-agent=X\nhttps://cdn.example/1.m3u8\n' +
    '#EXTINF:-1 group-title="Sport",Two\nhttp://192.168.1.5:8080/live/2.ts\n' +
    '#EXTINF:-1,No URL\n#EXTINF:-1,Bad scheme\nftp://x.example/a\n' +
    '#EXTINF:-1,Creds\nhttps://u:p@cdn.example/a\n#EXTINF:-1 tvg-id="one.al",Dup\nhttps://cdn.example/dup\n' +
    'https://orphan.example/x\n#EXTINF:-1,Ctl\nhttps://cdn.example/\u0007\n#EXTINF:-1 tvg-logo="javascript:alert(1)",Logo\nhttps://cdn.example/l.m3u8\n';
  const r = m.parseUserM3u(text, { allowPrivateHttp: true });
  assert.equal(r.ok, true);
  assert.deepEqual(r.channels.map(c => [c.name, c.group, c.tvgId, c.logo]), [['One bHD/b', 'News', 'one.al', 'https://img.example/1.png'], ['Two', 'Sport', null, null], ['Logo', null, null, null]]);
  assert.deepEqual(r.skipped.map(s => s.reason).sort(), ['DUPLICATE', 'LINE', 'NO_URL', 'NO_URL', 'URL', 'URL']);
  assert.equal(m.parseUserM3u(text, { allowPrivateHttp: false }).channels.some(c => c.url.startsWith('http:')), false, 'LAN http needs approval');
  assert.deepEqual(m.parseUserM3u('<html>', { allowPrivateHttp: false }), { ok: false, reason: 'NOT_M3U' });
  assert.deepEqual(m.parseUserM3u('#EXTM3U\n', { allowPrivateHttp: false }), { ok: false, reason: 'EMPTY' });
  assert.deepEqual(m.parseUserM3u('#EXTM3U\n' + 'x'.repeat(m.USER_M3U_LIMITS.bytes), { allowPrivateHttp: false }), { ok: false, reason: 'TOO_LARGE' });
  const big = '#EXTM3U\n' + Array.from({ length: m.USER_M3U_LIMITS.entries + 3 }, (_, i) => `#EXTINF:-1,C${i}\nhttps://cdn.example/${i}`).join('\n');
  const b = m.parseUserM3u(big, { allowPrivateHttp: false });
  assert.equal(b.channels.length, m.USER_M3U_LIMITS.entries); assert.equal(b.truncated, true);
});

test('profile service (ADR-006): PIN gates kids escape and profile removal, lockout persists, clear requires the PIN', async () => {
  const ps = await loadTs('src/profiles/profile-service.ts');
  const kv = new MemoryStore(); let t = 1000, n = 0;
  const svc = await ps.createProfileService({ kv, sha256: sha256Text, now: () => t, randomId: () => `id${++n}`, randomSalt: () => 'salt' + n });
  const kid = await svc.create('Kid', true), adult = await svc.create('Adult', false);
  assert.equal(await svc.switchTo(kid.id), 'ok');
  assert.equal(await svc.switchTo(adult.id), 'ok', 'no PIN set: not locked (screen says so)');
  assert.equal((await svc.setPin('2468')).ok, true);
  assert.equal(await svc.switchTo(kid.id), 'ok'); assert.equal(svc.activeId(), kid.id);
  assert.equal(await svc.switchTo(adult.id), 'PIN_REQUIRED');
  for (let i = 0; i < 4; i++) assert.equal((await svc.switchTo(adult.id, '0000')).pin.reason, 'WRONG');
  assert.equal((await svc.switchTo(adult.id, '0000')).pin.reason, 'LOCKED');
  assert.equal((await svc.switchTo(adult.id, '2468')).pin.reason, 'LOCKED', 'locked even with the right PIN');
  const again = await ps.createProfileService({ kv, sha256: sha256Text, now: () => t, randomId: () => 'x', randomSalt: () => 's' });
  assert.equal((await again.switchTo(adult.id, '2468')).pin.reason, 'LOCKED', 'lockout survives a restart');
  t += 61000;
  assert.equal(await again.switchTo(adult.id, '2468'), 'ok'); assert.equal(again.activeId(), adult.id);
  assert.equal(await again.remove(kid.id), 'PIN_REQUIRED');
  assert.equal(await again.remove(kid.id, '2468'), 'ok');
  assert.equal((await again.clearPin('1111')).reason, 'WRONG');
  assert.equal((await again.clearPin('2468')).ok, true); assert.equal(again.pinSet(), false);
  assert.ok(!JSON.stringify(await kv.get('pin:record') ?? '').includes('2468'), 'PIN never stored');
});
