import test from 'node:test';
import assert from 'node:assert/strict';
import { parseM3u, M3U_LIMITS, streamUrl } from '../src/parsers/m3u.mjs';
import { parseXmltv, parseXmltvTime, decodeText, XMLTV_LIMITS } from '../src/parsers/xmltv.mjs';
import { parseXtream } from '../src/parsers/xtream.mjs';
import { classifyAddress, checkFetchUrl, boundedFetchText } from '../src/fetcher.mjs';

const ext = (name, attrs = '') => `#EXTINF:-1${attrs},${name}`;

test('m3u: real-world attributes, skipped entries with reasons, directives ignored', () => {
  const text = ['#EXTM3U x-tvg-url="https://g.example/epg.xml"',
    ext('News HD', ' tvg-id="news.al" group-title="News" tvg-logo="https://img.example/n.png"'), '#EXTVLCOPT:http-user-agent=evil', 'https://cdn.example/news.m3u8',
    ext('No URL'), ext('Plain http', ' group-title="X"'), 'http://cdn.example/a.ts',
    ext('Creds'), 'https://user:pw@cdn.example/b.ts',
    ext('Dup', ' tvg-id="news.al"'), 'https://cdn.example/dup.m3u8',
    ext('<script>alert(1)</script>', ' group-title="<b>G</b>"'), 'https://cdn.example/x.m3u8',
    ext('JS'), 'javascript:alert(1)',
    'https://orphan.example/z.ts', ''].join('\r\n');
  const r = parseM3u(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.channels.map(c => c.name), ['News HD', 'scriptalert(1)/script']);
  assert.equal(r.channels[0].tvgId, 'news.al'); assert.equal(r.channels[0].group, 'News'); assert.equal(r.channels[0].logo, 'https://img.example/n.png');
  assert.equal(r.channels[1].group, 'bG/b');
  const reasons = r.skipped.map(s => s.reason).sort();
  assert.deepEqual(reasons, ['DUPLICATE', 'NO_URL', 'NO_URL', 'URL', 'URL', 'URL']);
  assert.equal(r.skippedTotal, 6);
});

test('m3u: hostile and oversized inputs are bounded', () => {
  assert.deepEqual(parseM3u('x'.repeat(M3U_LIMITS.bytes + 1)), { ok: false, reason: 'TOO_LARGE' });
  assert.deepEqual(parseM3u('<html>'), { ok: false, reason: 'NOT_M3U' });
  assert.deepEqual(parseM3u(42), { ok: false, reason: 'NOT_M3U' });
  assert.deepEqual(parseM3u('#EXTM3U\n'), { ok: false, reason: 'EMPTY' });
  const ctl = parseM3u(['#EXTM3U', ext('A\u0007B'), 'https://a.example/1', ext('Bidi\u202eevil'), 'https://a.example/2', ext('ok'), 'https://a.example/3'].join('\n'));
  assert.deepEqual(ctl.channels.map(c => c.name), ['ok']);
  const long = parseM3u(['#EXTM3U', ext('x'.repeat(5000)), 'https://a.example/1', ext('y'), 'https://a.example/2'].join('\n'));
  assert.deepEqual(long.channels.map(c => c.name), ['y']); assert.equal(long.skipped[0].reason, 'LINE');
  const many = ['#EXTM3U']; for (let i = 0; i < 30; i++) many.push(ext(`c${i}`), `https://a.example/${i}`);
  const capped = parseM3u(many.join('\n'), { limits: { ...M3U_LIMITS, entries: 10 } });
  assert.equal(capped.channels.length, 10); assert.equal(capped.truncated, true);
  const lots = ['#EXTM3U']; for (let i = 0; i < 1500; i++) lots.push('#c');
  let t = 0; assert.deepEqual(parseM3u(lots.join('\n'), { now: () => (t += 3000) }), { ok: false, reason: 'TIMEOUT' });
  const big = ['#EXTM3U']; for (let i = 0; i < 5000; i++) big.push(ext(`n${i}`, ` tvg-id="id${i}" group-title="g${i % 20}"`), `https://cdn${i % 7}.example/s/${i}.m3u8`);
  const started = performance.now(); const ok = parseM3u(big.join('\n'));
  assert.equal(ok.channels.length, 5000); assert.ok(performance.now() - started < 1500);
});

test('m3u: stream URL policy (https; http only to a private LAN host when allowed; never loopback or userinfo)', () => {
  assert.equal(streamUrl('https://a.example/x.m3u8?token=1', false), 'https://a.example/x.m3u8?token=1');
  assert.equal(streamUrl('http://192.168.1.5:8000/x', false), null);
  assert.equal(streamUrl('http://192.168.1.5:8000/x', true), 'http://192.168.1.5:8000/x');
  assert.equal(streamUrl('http://127.0.0.1/x', true), null);
  assert.equal(streamUrl('http://8.8.8.8/x', true), null);
  assert.equal(streamUrl('https://u:p@a.example/x', true), null);
  assert.equal(streamUrl('file:///etc/passwd', true), null);
  assert.equal(streamUrl('data:text/html,x', true), null);
});

const guide = (channels, programmes) => `<?xml version="1.0"?><tv>${channels}${programmes}</tv>`;
test('xmltv: channels, offsets, quarantine reasons, entity decoding', () => {
  const xml = guide(
    '<channel id="news.al"><display-name>News &amp; More <b>HD</b></display-name></channel><channel id="sport.al"><display-name><![CDATA[Sport]]></display-name></channel><channel id="news.al"/>',
    '<programme channel="news.al" start="20261204180000 +0100" stop="20261204190000 +0100"><title>A</title></programme>' +
    '<programme channel="news.al" start="20261204183000 +0100" stop="20261204200000 +0100"><title>Overlap</title></programme>' +
    '<programme channel="news.al" start="20261204200000" stop="20261204210000"><title>No offset</title></programme>' +
    '<programme channel="sport.al" start="20261204200000 +0000" stop="20261204190000 +0000"/>' +
    '<programme channel="sport.al" start="20261304200000 +0000" stop="20261304210000 +0000"/>' +
    '<programme channel="sport.al" start="20261204000000 Z" stop="20261206000000 Z"/>' +
    '<programme channel="ghost" start="20261204200000 +0000" stop="20261204210000 +0000"/>' +
    '<programme channel="sport.al" start="20261204200000 +0000" stop="20261204210000 +0000"/>');
  const r = parseXmltv(xml);
  assert.equal(r.ok, true);
  assert.deepEqual(r.channels.map(c => [c.id, c.name, c.programmes]), [['news.al', 'News & More HD', 1], ['sport.al', 'Sport', 1]]);
  assert.equal(r.programmes, 2);
  assert.deepEqual(r.quarantineCounts, { DUPLICATE_CHANNEL: 1, OVERLAP: 1, NO_OFFSET: 1, STOP_BEFORE_START: 1, BAD_TIME: 1, TOO_LONG: 1, UNKNOWN_CHANNEL: 1 });
  assert.equal(r.range.from, '2026-12-04T17:00:00.000Z');
  assert.equal(parseXmltvTime('20261204180000 +0130'), Date.UTC(2026, 11, 4, 16, 30));
  assert.equal(parseXmltvTime('20260230120000 +0000'), 'BAD_TIME');
  assert.equal(decodeText('&#0;&#xD800;&#x1F600;&lt;x&gt;'), '😀x', 'angle brackets from entities are stripped too');
});

test('xmltv: DTD/entity bombs, oversize, unclosed tags and huge inputs are refused or bounded', () => {
  const bomb = '<?xml version="1.0"?><!DOCTYPE tv [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;">]><tv><channel id="x"><display-name>&b;</display-name></channel></tv>';
  assert.deepEqual(parseXmltv(bomb), { ok: false, reason: 'NOT_XMLTV' });
  assert.deepEqual(parseXmltv('<tv><!ENTITY x "y"></tv>'), { ok: false, reason: 'NOT_XMLTV' });
  assert.deepEqual(parseXmltv('<html></html>'), { ok: false, reason: 'NOT_XMLTV' });
  assert.deepEqual(parseXmltv('x'.repeat(XMLTV_LIMITS.bytes + 1)), { ok: false, reason: 'TOO_LARGE' });
  // 2 MB of unclosed <channel and <programme openings: linear scan, no catastrophic backtracking.
  const unclosed = '<tv>' + '<channel id="a">'.repeat(60000) + '<programme channel="a" start="1">'.repeat(30000);
  let started = performance.now(); const u = parseXmltv(unclosed);
  assert.equal(u.ok, true); assert.equal(u.channels.length, 0); assert.ok(performance.now() - started < 1000, `took ${performance.now() - started} ms`);
  const longTag = parseXmltv(`<tv><channel id="${'x'.repeat(5000)}"></channel><channel id="ok"></channel></tv>`);
  assert.deepEqual(longTag.channels.map(c => c.id), ['ok']); assert.equal(longTag.quarantineCounts.TAG_TOO_LONG, 1);
  const chans = []; for (let i = 0; i < 40; i++) chans.push(`<channel id="c${i}"/>`);
  const capped = parseXmltv(guide(chans.join(''), ''), { limits: { ...XMLTV_LIMITS, channels: 10 } });
  assert.equal(capped.channels.length, 10); assert.equal(capped.truncated, true);
  const progs = []; for (let i = 0; i < 50; i++) progs.push(`<programme channel="c0" start="202612041${String(i).padStart(3, '0')}00 +0000" stop="202612041${String(i).padStart(3, '0')}30 +0000"/>`);
  const pc = parseXmltv(guide('<channel id="c0"/>', progs.join('')), { limits: { ...XMLTV_LIMITS, programmes: 20 } });
  assert.equal(pc.truncated, true); assert.equal(pc.quarantineCounts.LIMIT, 1);
  let t = 0; const slow = parseXmltv(guide(chans.join('').repeat(30), ''), { now: () => (t += 10000) });
  assert.deepEqual(slow, { ok: false, reason: 'TIMEOUT' });
  const big = []; for (let i = 0; i < 2000; i++) big.push(`<channel id="ch${i}"><display-name>Ch ${i}</display-name></channel>`);
  const bp = []; for (let i = 0; i < 2000; i++) for (let h = 0; h < 24; h++) bp.push(`<programme channel="ch${i}" start="20261204${String(h).padStart(2, '0')}0000 +0000" stop="20261204${String(h).padStart(2, '0')}5900 +0000"><title>P</title></programme>`);
  started = performance.now(); const b = parseXmltv(guide(big.join(''), bp.join('')));
  assert.equal(b.programmes, 48000); assert.ok(performance.now() - started < 3000, `took ${performance.now() - started} ms`);
});

test('xtream: hostile JSON, ids, names, logos; stream URLs are never built', () => {
  assert.deepEqual(parseXtream('[]', '{"a":1}'), { ok: false, reason: 'NOT_XTREAM' });
  assert.deepEqual(parseXtream('[]', 'not json'), { ok: false, reason: 'NOT_XTREAM' });
  assert.deepEqual(parseXtream('[]', '[]'), { ok: false, reason: 'EMPTY' });
  const r = parseXtream(JSON.stringify([{ category_id: '7', category_name: 'Sport <b>' }, { category_id: 'x', category_name: 'bad' }]), JSON.stringify([
    { stream_id: 101, name: 'Sport 1', category_id: '7', epg_channel_id: 'sport1.al', stream_icon: 'https://img.example/s.png', num: 5 },
    { stream_id: '102', name: '<img src=x onerror=alert(1)>', category_id: '9', stream_icon: 'javascript:alert(1)', epg_channel_id: '"><x' },
    { stream_id: '../../etc', name: 'Traversal' }, { stream_id: 101, name: 'Dup' }, { stream_id: 103 }, null, 'str',
    { stream_id: 104, name: 'Logo creds', stream_icon: 'https://u:p@img.example/a.png', num: -3 }]));
  assert.equal(r.ok, true);
  assert.deepEqual(r.channels.map(c => [c.key, c.name, c.group, c.tvgId, c.logo, c.number, c.url]), [
    ['xtream:101', 'Sport 1', 'Sport b', 'sport1.al', 'https://img.example/s.png', 5, 'xtream:101'],
    ['xtream:102', 'img src=x onerror=alert(1)', null, null, null, null, 'xtream:102'],
    ['xtream:104', 'Logo creds', null, null, null, null, 'xtream:104']]);
  assert.deepEqual(r.skipped.map(s => s.reason), ['ID', 'DUPLICATE', 'NAME', 'ID', 'ID']);
});

test('fetcher: SSRF guard refuses loopback, link-local, metadata, private (unless allowed) and userinfo, before connecting', async () => {
  for (const a of ['127.0.0.1', '0.0.0.0', '169.254.169.254', '224.0.0.1', '100.64.0.1', '::1', 'fe80::1', '::ffff:127.0.0.1']) assert.equal(classifyAddress(a), 'blocked', a);
  for (const a of ['10.0.0.1', '172.16.0.1', '192.168.1.1', 'fd00::1']) assert.equal(classifyAddress(a), 'private', a);
  for (const a of ['8.8.8.8', '2a00:1450::1']) assert.equal(classifyAddress(a), null, a);
  const refused = (u, opts, code) => assert.throws(() => checkFetchUrl(u, opts), e => e.code === code, u);
  refused('https://localhost/x', {}, 'URL_BLOCKED_HOST');
  refused('https://127.0.0.1/x', {}, 'URL_BLOCKED_HOST');
  refused('https://0x7f000001/x', {}, 'URL_BLOCKED_HOST');
  refused('https://[::1]/x', {}, 'URL_BLOCKED_HOST');
  refused('https://169.254.169.254/latest/meta-data', { allowPrivate: true }, 'URL_BLOCKED_HOST');
  refused('https://192.168.1.2/x', {}, 'URL_BLOCKED_HOST');
  refused('http://example.com/x', {}, 'URL_PROTOCOL');
  refused('http://8.8.8.8/x', { allowPrivate: true }, 'URL_PROTOCOL');
  refused('https://u:p@example.com/x', {}, 'URL_USERINFO');
  refused('file:///C:/Windows/win.ini', {}, 'URL_PROTOCOL');
  refused('not a url', {}, 'URL_INVALID');
  assert.equal(checkFetchUrl('http://192.168.1.2:8080/x', { allowPrivate: true }).host, '192.168.1.2:8080');
  await assert.rejects(boundedFetchText('https://127.0.0.1:1/x'), e => e.code === 'URL_BLOCKED_HOST');
  await assert.rejects(boundedFetchText('https://localhost/x'), e => e.code === 'URL_BLOCKED_HOST');
});
