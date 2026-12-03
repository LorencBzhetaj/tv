// Generates the packaged multi-track test clip for LORI TV Dev (P2): 60 s, synthetic only
// (ffmpeg testsrc2 pattern, two sine tones tagged eng/sqi, LORI-written mov_text subtitles).
// No third-party material, so no rights review is needed. Same recipe as S1 H11-2 (which played
// with audio switching on the UE50M70HAUXXH), smaller resolution and bitrate for packaging.
// Usage: node scripts/gen-track-media.mjs  (needs ffmpeg on PATH; prints the SHA-256 to pin)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
const dir = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'media');
fs.mkdirSync(dir, { recursive: true });
const vtt = 'WEBVTT\n\n00:00:02.000 --> 00:00:08.000\nLORI subtitle test one\n\n00:00:15.000 --> 00:00:25.000\nLORI subtitle test two\n\n00:00:40.000 --> 00:00:50.000\nLORI subtitle test three\n';
const subs = path.join(dir, 'lori-tracks-test.vtt'); fs.writeFileSync(subs, vtt);
const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
  '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
  '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-i', subs, '-t', '60',
  '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:s',
  '-c:v', 'libx264', '-profile:v', 'main', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-crf', '32', '-g', '50', '-keyint_min', '50', '-sc_threshold', '0',
  '-c:a', 'aac', '-ac', '2', '-b:a', '48k', '-c:s', 'mov_text', '-bitexact',
  '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=sqi', '-metadata:s:s:0', 'language=eng', '-movflags', '+faststart',
  path.join(dir, 'lori-tracks-test.mp4')];
const r = spawnSync('ffmpeg', args, { encoding: 'utf8' });
if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
fs.rmSync(subs);
const b = fs.readFileSync(path.join(dir, 'lori-tracks-test.mp4'));
console.log(b.length, crypto.createHash('sha256').update(b).digest('hex'));
