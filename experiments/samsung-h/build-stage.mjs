// Builds the five unsigned Samsung experiment stages (H1–H11 plus the Final-Spec-03 S1 tests
// F1/F2/A1/K1/S1/L1) into the OS temp directory. No signing, packaging, installation or network
// access happens here.
//
//   node experiments/samsung-h/build-stage.mjs --lab http://<pc-lan-ip>:8090 --lab-tls https://<pc-lan-ip>:8443 [--allow-eden-resume]
//
// --allow-eden-resume enables L1-5 (undocumented Samsung operation). Use it only after explicit approval.
//
// The lab address is a private home-network address. It is written only into the temporary
// stages, never into the repository.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const lab = arg('--lab'), labTls = arg('--lab-tls');
const privateHost = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
function labOrigin(value, scheme) {
  let u;
  try { u = new URL(value); } catch { throw new Error(`Invalid lab URL: ${value}`); }
  if (u.protocol !== scheme + ':' || !privateHost.test(u.hostname) || u.pathname !== '/' || u.search || u.username) {
    throw new Error(`Lab URL must be ${scheme}://<private IPv4>:<port>: ${value}`);
  }
  return u.origin;
}
const L = labOrigin(lab, 'http'), LS = labOrigin(labTls, 'https');

const A = 'https://hls-test.onlinemenu.al';
const urls = {
  a: `${A}/phase10a/v1/index.m3u8`, // Already-published Phase 10A test feed; read only.
  b: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_4x3/gear1/prog_index.m3u8', // R8 reference.
};
const base = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'self'; base-uri 'none'; form-action 'none'";
const variants = {
  narrow: { pkg: 'LoriXpN001', app: 'LORIExpNarrow', title: 'LORI Exp H Narrow',
    csp: `${base}; connect-src ${A}; media-src ${A}`, access: [[A, false]], privileges: ['internet'] },
  access: { pkg: 'LoriXpX001', app: 'LORIExpAccess', title: 'LORI Exp H Access',
    csp: `${base}; connect-src https: http:; media-src https: http:`, access: [[A, false]], privileges: ['internet'] },
  wide: { pkg: 'LoriXpW001', app: 'LORIExpWide', title: 'LORI Exp H Wide',
    csp: `${base}; connect-src https: http:; media-src https: http:`, access: [['*', true]],
    privileges: ['internet', 'filesystem.read'], samsung: ['widgetdata'], extra: ['test.srt'] },
  storage: { pkg: 'LoriXpS001', app: 'LORIExpStorage', title: 'LORI Exp H Storage',
    csp: `${base}; connect-src 'none'; media-src 'none'`, access: [], privileges: ['keymanager'], samsung: ['widgetdata'] },
  // HW-L1 handoff: no network at all, only the two application privileges handoff needs.
  launch: { pkg: 'LoriXpL001', app: 'LORIExpLaunch', title: 'LORI Exp H Launch',
    csp: `${base}; connect-src 'none'; media-src 'none'`, access: [], privileges: ['application.launch', 'application.info'] },
};
// Public, read-only test media and data for F1/F2/A1 (Final-Spec-03 HW-F1, HW-F2, HW-A1).
const publicMedia = {
  blenderMov: 'https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov',
  blenderMov2: 'https://download.blender.org/ED/elephantsdream-720-h264-st-aac.mov',
  blenderMkv: 'https://download.blender.org/durian/movies/Sintel.2010.1080p.mkv',
  archiveRedirect: 'https://archive.org/download/Night.Of.The.Living.Dead_1080p/NightOfTheLivingDead.mp4',
  nasaMp4: 'https://images-assets.nasa.gov/video/KSC-19850101-MH-NAS01-0001-Apollo_11_Buzz_Aldrin_Experts-B_2141/KSC-19850101-MH-NAS01-0001-Apollo_11_Buzz_Aldrin_Experts-B_2141~small.mp4',
};
const pagesJson = 'https://iptv-org.github.io/api/languages.json';
const allowEdenResume = process.argv.includes('--allow-eden-resume');
// Public-domain title (1968); used only by L1-5 when explicitly enabled.
const plexActionData = JSON.stringify({ assetId: 'https://watch.plex.tv/movie/night-of-the-living-dead-1968' });
const reserved = ['O12p0Tvvrb', 'k5qDkEn7ez', 'AvP09LoriT', 'HsA10LoriX', 'HsB10LoriX', 'c3Wvtu8t9D'];
for (const v of Object.values(variants)) {
  if (!/^[A-Za-z0-9]{10}$/.test(v.pkg) || reserved.includes(v.pkg)) throw new Error(`Unsafe package id ${v.pkg}`);
}

const escape = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const appFiles = ['policy.js', 'boot.js', 'probes.js', 'tests.js', 'harness.js', 'style.css'];
const srt = '1\n00:00:01,000 --> 00:00:05,000\nLORI external subtitle test\n\n2\n00:00:06,000 --> 00:00:10,000\nSecond line\n';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const summary = [];

for (const [name, v] of Object.entries(variants)) {
  const out = await fs.mkdtemp(path.join(os.tmpdir(), `lori-exp-h-${name}-`));
  for (const f of appFiles) await fs.copyFile(path.join(here, 'app', f), path.join(out, f));
  await fs.copyFile(path.join(repo, 'apps/tv/assets/icon.png'), path.join(out, 'icon.png'));
  if (v.extra?.includes('test.srt')) await fs.writeFile(path.join(out, 'test.srt'), srt);
  const config = { variant: name, title: v.title, urls, lab: L, labTls: LS, narrowTo: [A, L], publicMedia, pagesJson,
    allowEdenResume: name === 'launch' && allowEdenResume, plexActionData };
  await fs.writeFile(path.join(out, 'config.js'), `window.LORI_EXP = ${JSON.stringify(config, null, 2)};\n`);
  await fs.writeFile(path.join(out, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=1920, height=1080">
<title>${v.title}</title><link rel="stylesheet" href="style.css">
<script src="config.js"></script>
<script src="$WEBAPIS/webapis/webapis.js"></script>
<script src="policy.js"></script>
<script src="boot.js"></script>
</head><body>
<div id="head"></div><div id="tests"></div><object id="surface" type="application/avplayer"></object><div id="results"></div>
<script src="probes.js"></script><script src="tests.js"></script><script src="harness.js"></script>
</body></html>
`);
  const access = v.access.map(([o, sub]) => `  <access origin="${o}" subdomains="${sub}"/>`).join('\n');
  const privileges = [...v.privileges.map(p => `http://tizen.org/privilege/${p}`), ...(v.samsung ?? []).map(p => `http://developer.samsung.com/privilege/${p}`)]
    .map(p => `  <tizen:privilege name="${p}"/>`).join('\n');
  await fs.writeFile(path.join(out, 'config.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets"
  id="urn:lori-tv:exp-h-${name}" version="0.1.0" viewmodes="maximized">
  <name>${v.title}</name>
  <icon src="icon.png"/>
  <content src="index.html"/>
  <tizen:content-security-policy>${escape(v.csp)}</tizen:content-security-policy>
  <tizen:setting screen-orientation="landscape" background-support="disable" hwkey-event="enable"/>
  <tizen:application id="${v.pkg}.${v.app}" package="${v.pkg}" required_version="10.0"/>
  <tizen:profile name="tv-samsung"/>
${access}
${privileges}
</widget>
`);
  const files = ['index.html', 'config.js', ...appFiles, 'icon.png', ...(v.extra ?? [])];
  await fs.writeFile(path.join(out, 'tizen_web_project.yaml'), `project_type: web_app
profile: tv-samsung
api_version: "10.0"
build_type: Debug
output_name: ${v.app}
output_path: ""
opt: false
signing_profile: "LORI_TV_Development"
trust_anchor: []
files:
${files.map(f => `  - ${f}`).join('\n')}
excludes:
  - .tizen-rds
  - .tizen-rds/*
  - Debug/*
  - Release/*
  - Test/*
  - Build/*
  - .sign/*
  - tizen_web_project.yaml
deps: []
`);
  const hashes = {};
  for (const f of [...files, 'config.xml']) hashes[f] = sha(await fs.readFile(path.join(out, f)));
  summary.push({ variant: name, stage: out, application: `${v.pkg}.${v.app}`, csp: v.csp,
    access: v.access.map(([o, s]) => `${o}${s ? ' +subdomains' : ''}`), privileges: [...v.privileges, ...(v.samsung ?? []).map(p => 'samsung:' + p)], hashes });
}
console.log(JSON.stringify(summary, null, 2));
