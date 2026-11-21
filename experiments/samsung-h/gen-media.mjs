// Generates synthetic test media for the lab server with the local ffmpeg. No copyrighted
// material: test patterns and sine tones only.
//
//   node experiments/samsung-h/gen-media.mjs --out <empty directory>
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const i = process.argv.indexOf('--out');
const out = i > 0 ? path.resolve(process.argv[i + 1]) : null;
if (!out) throw new Error('--out <directory> is required');
if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error('--out must be empty or missing');
for (const d of ['vod', 'media', 'tracks']) fs.mkdirSync(path.join(out, d), { recursive: true });

const video = ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30'];
const tone = f => ['-f', 'lavfi', '-i', `sine=frequency=${f}:sample_rate=48000`];
const h264 = ['-c:v', 'libx264', '-profile:v', 'main', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '60', '-keyint_min', '60', '-sc_threshold', '0'];
const aac = ['-c:a', 'aac', '-ac', '2', '-b:a', '96k'];
const results = [];
function ffmpeg(label, cwd, args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { cwd, encoding: 'utf8' });
  results.push({ label, status: r.status, error: (r.stderr || '').trim().slice(0, 400) || null });
  return r.status === 0;
}

const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nLORI subtitle test one\n\n00:00:06.000 --> 00:00:10.000\nLORI subtitle test two\n\n00:00:12.000 --> 00:00:18.000\nLORI subtitle test three\n';
fs.writeFileSync(path.join(out, 'tracks', 'subs.vtt'), vtt);

ffmpeg('vod hls 20 s', path.join(out, 'vod'), [...video, ...tone(440), '-t', '20', ...h264, ...aac,
  '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod', '-hls_segment_filename', 'segment-%03d.ts', 'index.m3u8']);
ffmpeg('mp4 20 s', path.join(out, 'media'), [...video, ...tone(440), '-t', '20', ...h264, ...aac, '-movflags', '+faststart', 'test.mp4']);
ffmpeg('mpeg-ts 60 s', path.join(out, 'media'), [...video, ...tone(440), '-t', '60', ...h264, ...aac, '-f', 'mpegts', 'test.ts']);
ffmpeg('mp4 two audio + text', path.join(out, 'tracks'), [...video, ...tone(440), ...tone(660), '-i', 'subs.vtt', '-t', '20',
  '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:s', ...h264, ...aac, '-c:s', 'mov_text',
  '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=sqi', '-metadata:s:s:0', 'language=eng', '-movflags', '+faststart', 'multi.mp4']);
const hlsTracks = ffmpeg('hls two audio renditions + webvtt', path.join(out, 'tracks'), [...video, ...tone(440), ...tone(660), '-i', 'subs.vtt', '-t', '20',
  '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:s', ...h264, ...aac, '-c:s', 'webvtt',
  '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=sqi', '-metadata:s:s:0', 'language=eng',
  '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod', '-master_pl_name', 'master.m3u8',
  '-var_stream_map', 'v:0,agroup:aud,sgroup:subs a:0,agroup:aud,language:eng,name:en,default:yes a:1,agroup:aud,language:sqi,name:sq s:0,sgroup:subs,language:eng,name:subs',
  '-hls_segment_filename', 'stream_%v_%03d.ts', 'stream_%v.m3u8']);
if (!hlsTracks) {
  ffmpeg('hls two audio renditions (no subtitles fallback)', path.join(out, 'tracks'), [...video, ...tone(440), ...tone(660), '-t', '20',
    '-map', '0:v', '-map', '1:a', '-map', '2:a', ...h264, ...aac, '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=sqi',
    '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod', '-master_pl_name', 'master.m3u8',
    '-var_stream_map', 'v:0,agroup:aud a:0,agroup:aud,language:eng,name:en,default:yes a:1,agroup:aud,language:sqi,name:sq',
    '-hls_segment_filename', 'stream_%v_%03d.ts', 'stream_%v.m3u8']);
  // This ffmpeg build cannot group WebVTT into the HLS output, so the subtitle rendition is
  // written directly: one 20 s WebVTT segment aligned to the default MPEG-TS start (1.4 s).
  const dir = path.join(out, 'tracks');
  fs.writeFileSync(path.join(dir, 'subs_000.vtt'), vtt.replace('WEBVTT\n', 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:126000,LOCAL:00:00:00.000\n'));
  fs.writeFileSync(path.join(dir, 'subs.m3u8'), '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:20\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:20.000,\nsubs_000.vtt\n#EXT-X-ENDLIST\n');
  const master = fs.readFileSync(path.join(dir, 'master.m3u8'), 'utf8')
    .replace('#EXT-X-STREAM-INF:', '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",DEFAULT=NO,AUTOSELECT=YES,LANGUAGE="eng",URI="subs.m3u8"\n#EXT-X-STREAM-INF:')
    .replace(/AUDIO="([^"]+)"/, 'AUDIO="$1",SUBTITLES="subs"');
  fs.writeFileSync(path.join(dir, 'master.m3u8'), master);
  results.push({ label: 'hls webvtt rendition written directly', status: master.includes('SUBTITLES="subs"') ? 0 : 1, error: null });
}
fs.writeFileSync(path.join(out, 'generation.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
process.exitCode = results.every(r => r.status === 0 || r.label.includes('webvtt')) ? 0 : 1;
