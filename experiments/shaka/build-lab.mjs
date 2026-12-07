// Stages the LORI Shaka Lab (unsigned). Offline 0.1.0 → Build/stage: no internet privilege, no <access>. DEC-24 networked 0.2.0 → Build/stage-net: one HTTPS origin only (owner approval before signing/installing);
// media is packaged CC0 test video generated locally with ffmpeg (testsrc2 + sine).
// Refuses to stage unless vendor/shaka-player.compiled.js matches vendor.lock.json (download is a
// separate, user-approved step). Signing and installation are NOT done here and need their own approval.
//   node experiments/shaka/build-lab.mjs [--skip-media]
//   node experiments/shaka/build-lab.mjs --net https://origin --path /x/index.m3u8   (DEC-24 0.2.0 → Build/stage-net)
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const outOffline = path.join(here, 'Build', 'stage');
const outNet = path.join(here, 'Build', 'stage-net');
export const LAB_ID = Object.freeze({ app: 'LoriShk001.LORIShakaLab', pkg: 'LoriShk001', name: 'LORI Shaka Lab' });
/**
 * DEC-24 networked lab (0.2.0, owner approval required before signing or installing): exactly one HTTPS
 * origin on every layer. Refuses anything but https, the default port, no path/userinfo/query on the origin,
 * and a plain absolute media path. Returns the exact manifest pieces so they can be reviewed and tested.
 */
export function netPolicy(origin, mediaPath) {
  let u; try { u = new URL(origin); } catch { throw new Error('NET_ORIGIN'); }
  if (u.protocol !== 'https:' || u.origin !== origin || u.port || u.username || u.password || /[*]/.test(origin)) throw new Error('NET_ORIGIN');
  if (typeof mediaPath !== 'string' || !/^\/[A-Za-z0-9._~\/-]+\.m3u8$/.test(mediaPath) || mediaPath.includes('..') || mediaPath.includes('//')) throw new Error('NET_PATH');
  return {
    origin, path: mediaPath, version: '0.2.0',
    privileges: ['http://tizen.org/privilege/internet'],
    access: `<access origin="${origin}" subdomains="false"/>`,
    csp: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self' blob:; connect-src 'self' ${origin}; base-uri 'none'; form-action 'none'`,
  };
}
export const LAB_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'none'";

/** config.xml for the offline lab (np = null: no privilege, no <access>) or the DEC-24 networked lab (one origin). */
export function labConfigXml(np) {
  const csp = np ? np.csp : LAB_CSP;
  const net = np ? np.privileges.map(p => `  <tizen:privilege name="${p}"/>
`).join('') + `  ${np.access}
` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="urn:lori-tv:shaka-lab" version="${np ? np.version : '0.1.0'}" viewmodes="maximized">
  <name>${LAB_ID.name}</name>
  <icon src="icon.png"/>
  <content src="index.html"/>
  <tizen:content-security-policy>${csp}</tizen:content-security-policy>
  <tizen:setting screen-orientation="landscape" background-support="disable" hwkey-event="enable"/>
  <tizen:application id="${LAB_ID.app}" package="${LAB_ID.pkg}" required_version="6.0"/>
  <tizen:profile name="tv-samsung"/>
${net}</widget>
`;
}
export function checkVendor(dir = here) {
  const lock = JSON.parse(fss.readFileSync(path.join(dir, 'vendor.lock.json'), 'utf8'));
  if (!/^[0-9a-f]{64}$/.test(lock.sha256 ?? '') || !lock.version) return { ok: false, reason: 'VENDOR_NOT_APPROVED' };
  const file = path.join(dir, lock.file);
  if (!fss.existsSync(file)) return { ok: false, reason: 'VENDOR_MISSING' };
  const got = crypto.createHash('sha256').update(fss.readFileSync(file)).digest('hex');
  if (got !== lock.sha256) return { ok: false, reason: 'VENDOR_HASH_MISMATCH' };
  const notices = lock.notices ?? [];
  if (!notices.length || notices.some(n => !fss.existsSync(path.join(dir, n)))) return { ok: false, reason: 'VENDOR_NOTICES_MISSING' };
  return { ok: true, file, version: lock.version, notices };
}

function ffmpeg(args, cwd) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr || r.error}`);
}
const SRC = ['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '40'];
const H264 = ['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '50', '-keyint_min', '50', '-sc_threshold', '0', '-c:a', 'aac', '-b:a', '128k'];
export async function makeMedia(dir) {
  const fm = path.join(dir, 'hls', 'fmp4'), ts = path.join(dir, 'hls', 'ts');
  await fs.mkdir(fm, { recursive: true }); await fs.mkdir(path.join(ts, 'v1080'), { recursive: true });
  for (const v of ['v1080', 'v540']) await fs.mkdir(path.join(fm, v), { recursive: true });
  // fMP4 HLS, two variants (1080p 4 Mb/s, 540p 1.2 Mb/s), 2 s segments: SH-02, seek, ABR list, live window.
  ffmpeg([...SRC, '-filter_complex', '[0:v]split=2[a][b];[b]scale=960:540[b2]', '-map', '[a]', '-map', '1:a', '-map', '[b2]', '-map', '1:a', ...H264,
    '-b:v:0', '4000k', '-b:v:1', '1200k', '-f', 'hls', '-hls_time', '2', '-hls_playlist_type', 'vod', '-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', 'init.mp4', // ffmpeg writes init_<n>.mp4 per variant
   
    '-hls_segment_filename', 'v%v/seg%03d.m4s', '-master_pl_name', 'master.m3u8', '-var_stream_map', 'v:0,a:0,name:1080 v:1,a:1,name:540', 'v%v/index.m3u8'], fm);
  // MPEG-TS HLS, one 1080p variant: SH-05 (Shaka transmuxes TS to fMP4 for MSE).
  ffmpeg([...SRC, ...H264, '-b:v', '4000k', '-f', 'hls', '-hls_time', '2', '-hls_playlist_type', 'vod', '-hls_segment_type', 'mpegts',
    '-hls_segment_filename', 'v1080/seg%03d.ts', '-master_pl_name', 'master.m3u8', '-var_stream_map', 'v:0,a:0,name:1080', 'v%v/index.m3u8'], ts);
}

export async function stageLab({ skipMedia = false, net = null } = {}) {
  const v = checkVendor();
  if (!v.ok) return v;
  const np = net ? netPolicy(net.origin, net.path) : null;
  const out = np ? outNet : outOffline;
  const csp = np ? np.csp : LAB_CSP;
  // --skip-media keeps already generated fixtures (hls/); everything else is rebuilt.
  await fs.mkdir(out, { recursive: true });
  for (const e of await fs.readdir(out)) if (!(skipMedia && e === 'hls')) await fs.rm(path.join(out, e), { recursive: true, force: true });
  const { build } = createRequire(path.join(repo, 'apps/tv/package.json'))('esbuild');
  await build({ entryPoints: [path.join(here, 'src/lab.ts')], outfile: path.join(out, 'lab.js'), bundle: true, platform: 'browser', format: 'iife', target: 'chrome100', define: { __LAB_NET__: JSON.stringify(np ? { origin: np.origin, path: np.path } : null) } });
  await fs.copyFile(v.file, path.join(out, 'shaka-player.compiled.js'));
  // Apache-2.0: ship the licence and notices with the binary.
  for (const n of v.notices) { const to = path.join(out, 'licenses', path.relative(path.join(here, 'vendor'), path.join(here, n))); await fs.mkdir(path.dirname(to), { recursive: true }); await fs.copyFile(path.join(here, n), to); }
  await fs.copyFile(path.join(here, 'lab.css'), path.join(out, 'lab.css'));
  await fs.copyFile(path.join(repo, 'apps/tv/assets/icon.png'), path.join(out, 'icon.png'));
  await fs.writeFile(path.join(out, 'index.html'), (await fs.readFile(path.join(here, 'index.html'), 'utf8')).replace('%CSP%', csp));
  await fs.writeFile(path.join(out, 'config.xml'), labConfigXml(np));
  if (!skipMedia) await makeMedia(out);
  return { ok: true, out, version: v.version, net: np };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const net = arg('--net') ? { origin: arg('--net'), path: arg('--path') } : null;
  const r = await stageLab({ skipMedia: process.argv.includes('--skip-media'), net });
  if (!r.ok) { console.error(`Refused: ${r.reason}. The Shaka download needs explicit approval; see experiments/shaka/README.md.`); process.exit(2); }
  console.log(`Staged ${LAB_ID.app} ${r.net ? '0.2.0 NETWORKED (' + r.net.origin + ')' : '0.1.0 offline'} (Shaka ${r.version}) at ${r.out}`);
}
