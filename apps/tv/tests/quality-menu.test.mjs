// Quality menu (roadmap row 6): variants from a checked HLS master, one choice per height, codecs that
// failed on this TV hidden, the profile cap respected, Auto first. Pure logic; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const { hlsVariants, qualityChoices } = await loadTs('src/player/quality-menu.ts');

const MASTER = ['﻿#EXTM3U', '#EXT-X-VERSION:6',
  '#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,CODECS="hvc1.1.6.L120.90,mp4a.40.2"', 'v1080h.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"', 'v1080.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"', 'v1080b.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2"', '', 'sub/v720.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=800000,CODECS="mp4a.40.2"', 'audio.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=abc,RESOLUTION=640x360', 'bad.m3u8'].join('\n');

test('variants: attributes parsed, relative URLs resolved, malformed entries skipped; media playlists are not masters', () => {
  const v = hlsVariants(MASTER, 'https://cdn.example/film/master.m3u8');
  assert.deepEqual(v.map(x => [x.url.replace('https://cdn.example/film/', ''), x.height, x.bandwidth, x.codecs.join('+')]),
    [['v1080h.m3u8', 1080, 6000000, 'hevc+aac'], ['v1080.m3u8', 1080, 5000000, 'avc+aac'], ['v1080b.m3u8', 1080, 4000000, 'avc+aac'], ['sub/v720.m3u8', 720, 2500000, 'avc+aac'], ['audio.m3u8', null, 800000, 'aac']]);
  assert.equal(hlsVariants('not a playlist', 'https://x.example/'), null);
  assert.deepEqual(hlsVariants('#EXTM3U\n#EXTINF:2,\nseg0.ts', 'https://x.example/'), []);
});

test('choices: Auto first, one per height (best bandwidth), failed codecs hidden, cap respected, nothing to choose → empty', () => {
  const v = hlsVariants(MASTER, 'https://cdn.example/film/master.m3u8');
  assert.deepEqual(qualityChoices(v).map(c => [c.id, c.url?.split('/').pop() ?? null]), [['auto', null], ['1080p', 'v1080h.m3u8'], ['720p', 'v720.m3u8']]);
  assert.deepEqual(qualityChoices(v, { codecs: { hevc: { ok: 0, fail: 2 } } }).map(c => c.url?.split('/').pop() ?? null), [null, 'v1080.m3u8', 'v720.m3u8'], 'HEVC failed on this TV: AVC 1080p offered');
  assert.deepEqual(qualityChoices(v, { capHeight: 720 }), [], 'one height left: no menu');
  assert.deepEqual(qualityChoices([]), []);
});
