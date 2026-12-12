// LORI TV Dev staging (plan M1): the integrated app under a separate development identity. Unsigned
// stage only: no packaging, signing, install or launch. Production (Build/package) is untouched.
//   node scripts/build-dev-stage.mjs            build Build/dev and verify it
//   node scripts/build-dev-stage.mjs --serve    also serve it on 127.0.0.1:4176 for browser checks
//   node scripts/build-dev-stage.mjs --tmdb [dir] also package TMDB metadata + artwork published outside the repo
//                                               (default %USERPROFILE%.loricatalog-out	mdb). Metadata only; the TV
//                                               never contacts TMDB, images are served from the package.
// Network: CSP connect-src 'none'; media-src 'self' (packaged clip only); no <access>, no internet
// privilege. Remote media origins are added only after per-item rights approval (DEC-29).
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { root, sha, inventory } from './lib.mjs';
import { parseNetProfile, devNetworkConfig, accessXml } from './net-profile.mjs';

export const devStage = path.join(root, 'Build', 'dev');
export const DEV_ID = 'LoriDv0001.LORITVDev';
export const DEV_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'self'; media-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'";
// User decision 2026-12-03 (ARCHITECTURE_DECISIONS "Dev-identity privileges"): dev identity only; no internet.
export const DEV_PRIVILEGES = ['http://tizen.org/privilege/filesystem.read', 'http://tizen.org/privilege/tv.inputdevice', 'http://tizen.org/privilege/application.launch', 'http://tizen.org/privilege/application.info', 'http://tizen.org/privilege/keymanager'];
export const devFiles = ['app.js', 'assets/icon.png', 'boot.css', 'config.xml', 'index.html', 'media/LICENSE.txt', 'media/TRACKS-LICENSE.txt', 'media/lori-test-clip.mp4', 'media/lori-tracks-test.mp4', 'media/lori-tracks-test.srt'];
/** Synthetic multi-track clip (scripts/gen-track-media.mjs): eng/sqi audio + eng mov_text, 60 s, CC0. */
export const TRACKS_SHA = '17ca45fad546801c6bc7968ec769f76cc96b0a3ce1412280698a630ac6b6b8c5';
const CLIP_SHA = 'c32fcd38d73e657a11c7192b3964633e8fe6ce1e1fc09aa00e176550544eaa75';
/** Fixed so the bundled catalog (and app.js) is reproducible. */
const GENERATED_AT = '2026-12-03T00:00:00.000Z';

/** Default Dev seed: metadata-only archive items. A networked build names its reviewed seed (--seed). */
export const DEFAULT_SEED = path.join(root, 'publisher/seeds/lori-archive.seed.json');
async function bundledCatalog(seedFile = DEFAULT_SEED, userAddonsAllowed = false) {
  const lib = await build({ entryPoints: [path.join(root, 'src/publisher/static-addon.ts')], bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false });
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-dev-publisher-'));
  try {
    const file = path.join(tmp, 'p.mjs'); await fs.writeFile(file, lib.outputFiles[0].contents);
    const { buildStaticAddon } = await import(pathToFileURL(file).href);
    const seed = JSON.parse(await fs.readFile(seedFile, 'utf8'));
    const hash = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
    // TEST-ONLY signature: accepted by the development identity only; production trust rejects it.
    const result = buildStaticAddon(seed, { policySequence: 1, generatedAt: GENERATED_AT, userAddonsAllowed, includePending: false, sha256: hash,
      sign: payload => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + hash(payload) }) });
    return Object.fromEntries(result.files);
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
}

/** Dev lineup publication (Manager format), TEST-ONLY signature: proves verify → anti-rollback → join on the TV. Metadata only, no URL. */
async function bundledLineup() {
  const lib = await build({ entryPoints: [path.join(root, 'src/live/lineup.ts')], bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false });
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-dev-lineup-'));
  try {
    const file = path.join(tmp, 'l.mjs'); await fs.writeFile(file, lib.outputFiles[0].contents);
    const { buildLineupPublication } = await import(pathToFileURL(file).href);
    const text = await fs.readFile(path.join(root, 'publisher/lineups/dev-lineup.json'), 'utf8');
    const hash = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
    return Object.fromEntries(buildLineupPublication(text, { sequence: 1, generatedAt: GENERATED_AT, sha256: hash, sign: p => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + hash(p) }) }));
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
}

/** LORI Remote relay origin for a dev build (env LORI_REMOTE_RELAY); empty by default. Only https, or
 *  plain http on loopback. It does NOT open the network gate: CSP stays connect-src 'none' (DEC-24). */
export function remoteRelayOrigin(value = process.env.LORI_REMOTE_RELAY ?? '') {
  if (!value) return '';
  const u = new URL(value);
  const loopback = u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  if (u.origin !== value || (u.protocol !== 'https:' && !loopback)) throw new Error('LORI_REMOTE_RELAY must be an https origin or a loopback http origin.');
  return value;
}

/** Package-local TMDB artwork names (as written by the publisher). */
export const TMDB_IMAGE = /^media\/tmdb\/w[0-9]{2,4}-[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$/;
/** Official TMDB logo (API Terms §3), packaged only together with TMDB data. */
const TMDB_LOGO = 'media/tmdb/logo.svg';
/** Record of the network profile used by the current stage (absent = offline Dev policy). */
export const netProfileRecord = path.join(root, 'Build', 'dev-net-profile.json');
const devNet = profile => devNetworkConfig(profile ? parseNetProfile(profile) : null, { csp: DEV_CSP, privileges: DEV_PRIVILEGES });
export const DEFAULT_TMDB_DIR = path.join(os.homedir(), '.lori', 'catalog-out', 'tmdb');

export async function buildDevStage(o = {}) {
  const outputRoot = path.join(root, 'Build');
  await fs.mkdir(outputRoot, { recursive: true });
  if (await fs.realpath(outputRoot) !== outputRoot || path.relative(root, devStage) !== path.join('Build', 'dev')) throw new Error('Unsafe dev output path.');
  try { if (await fs.realpath(devStage) !== devStage) throw new Error('Dev staging must not be a link.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const clip = await fs.readFile(path.resolve(root, '../../LORITVDiagnostic/media/video-test.mp4'));
  if (sha(clip) !== CLIP_SHA) throw new Error('Unexpected test clip SHA-256');
  const net = devNet(o.netProfile ?? null);
  // Package 3, W6: user add-ons stay off unless this Dev build is made with --allow-user-addons (the signed control's switch).
  // --provider-fixtures (SIMULATED providers inside the app) needs add-ons allowed by the control to exercise them.
  const catalog = await bundledCatalog(o.seed ?? DEFAULT_SEED, o.userAddons === true || o.providerFixtures === true);
  const lineup = await bundledLineup();
  let tmdb = null, tmdbImages = [];
  if (o.tmdbDir) {
    tmdb = JSON.parse(await fs.readFile(path.join(o.tmdbDir, 'tmdb.json'), 'utf8'));
    const refs = new Set((tmdb.works ?? []).flatMap(w => [w.posterUrl, w.backdropUrl]).filter(u => typeof u === 'string' && TMDB_IMAGE.test(u)));
    tmdbImages = [...refs].sort();
  }
  // Built beside the stage, then swapped in: readers (parallel tests) never see a half-written stage.
  const next = `${devStage}.next`;
  await fs.rm(next, { recursive: true, force: true });
  await fs.mkdir(path.join(next, 'assets'), { recursive: true }); await fs.mkdir(path.join(next, 'media'));
  await build({ entryPoints: [path.join(root, 'src', 'main-dev.ts')], outfile: path.join(next, 'app.js'), bundle: true, format: 'iife', platform: 'browser', target: 'chrome130', minify: true, sourcemap: false, legalComments: 'none',
    define: { __LORI_BUNDLED_CATALOG__: JSON.stringify(JSON.stringify(catalog)), __LORI_BUNDLED_LINEUP__: JSON.stringify(JSON.stringify(lineup)), __LORI_TMDB__: JSON.stringify(JSON.stringify(tmdb)), __LORI_REMOTE_RELAY__: JSON.stringify(remoteRelayOrigin()), __LORI_NETWORKED__: JSON.stringify(net.networked), __LORI_MEDIA_ORIGINS__: JSON.stringify(JSON.stringify(net.mediaOrigins)), __LORI_API_ORIGINS__: JSON.stringify(JSON.stringify(net.apiOrigins)), __LORI_PROVIDER_FIXTURES__: JSON.stringify(o.providerFixtures ? await fs.readFile(path.join(root, 'tests/fixtures/providers.json'), 'utf8') : 'null') } });
  if (tmdb) { await fs.mkdir(path.join(next, 'media', 'tmdb')); await fs.copyFile(path.join(root, 'assets/tmdb-logo.svg'), path.join(next, TMDB_LOGO)); for (const rel of tmdbImages) await fs.copyFile(path.join(o.tmdbDir, 'images', path.basename(rel)), path.join(next, rel)); }
  await fs.copyFile(path.join(root, 'src/boot.css'), path.join(next, 'boot.css'));
  await fs.copyFile(path.join(root, 'assets/icon.png'), path.join(next, 'assets/icon.png'));
  await fs.writeFile(path.join(next, 'media/lori-test-clip.mp4'), clip);
  await fs.copyFile(path.resolve(root, '../../LORITVDiagnostic/media/LICENSE.txt'), path.join(next, 'media/LICENSE.txt'));
  const tracks = await fs.readFile(path.join(root, 'media/lori-tracks-test.mp4'));
  if (sha(tracks) !== TRACKS_SHA) throw new Error('Unexpected tracks clip SHA-256');
  await fs.writeFile(path.join(next, 'media/lori-tracks-test.mp4'), tracks);
  await fs.copyFile(path.join(root, 'media/lori-tracks-test.srt'), path.join(next, 'media/lori-tracks-test.srt'));
  await fs.copyFile(path.join(root, 'media/LICENSE.txt'), path.join(next, 'media/TRACKS-LICENSE.txt'));
  const prod = await fs.readFile(path.join(root, 'index.html'), 'utf8');
  const html = prod.replace(/content="default-src[^"]*"/, `content="${net.csp}"`).replace('<title>LORI TV</title>', '<title>LORI TV Dev</title>')
    .replace('<link rel="stylesheet" href="boot.css">', '<link rel="stylesheet" href="boot.css">\n  <script src="$WEBAPIS/webapis/webapis.js"></script>');
  await fs.writeFile(path.join(next, 'index.html'), html);
  await fs.writeFile(path.join(next, 'config.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="urn:lori-tv:dev" version="0.1.0" viewmodes="maximized">
   <name>LORI TV Dev</name>
   <icon src="assets/icon.png"></icon>
   <content src="index.html"></content>
   <tizen:content-security-policy>${net.csp}</tizen:content-security-policy>
   <tizen:setting screen-orientation="landscape" context-menu="disable" background-support="disable" encryption="disable" install-location="auto" hwkey-event="enable"></tizen:setting>
   <tizen:application id="${DEV_ID}" package="${DEV_ID.split('.')[0]}" required_version="10.0"></tizen:application>
   <tizen:profile name="tv-samsung"></tizen:profile>
${net.access.length ? accessXml(net.access) + '\n' : ''}${net.privileges.map(p => `   <tizen:privilege name="${p}"></tizen:privilege>`).join('\n')}
</widget>
`);
  const hashes = {};
  for (const name of [...devFiles, ...tmdbImages, ...(tmdb ? [TMDB_LOGO] : [])].sort()) hashes[name] = sha(await fs.readFile(path.join(next, name)));
  await fs.rm(devStage, { recursive: true, force: true }); await fs.rename(next, devStage);
  await fs.writeFile(path.join(outputRoot, 'dev-inventory.json'), JSON.stringify(hashes, null, 2) + '\n');
  if (net.networked) await fs.writeFile(netProfileRecord, JSON.stringify(parseNetProfile(o.netProfile), null, 2) + '\n');
  else await fs.rm(netProfileRecord, { force: true });
  return verifyDevStage();
}

/** Files of the current stage: the fixed set plus any recorded TMDB artwork. */
export async function stageFiles() {
  const record = JSON.parse(await fs.readFile(path.join(root, 'Build', 'dev-inventory.json'), 'utf8'));
  const extra = Object.keys(record).filter(n => !devFiles.includes(n));
  if (extra.some(n => n !== TMDB_LOGO && !TMDB_IMAGE.test(n))) throw new Error('Unexpected recorded dev files.');
  return { record, files: [...devFiles, ...extra].sort() };
}

export async function verifyDevStage() {
  const files = await inventory(devStage);
  const { record, files: expected } = await stageFiles();
  if (JSON.stringify(files) !== JSON.stringify(expected)) throw new Error(`Unexpected/missing dev staging files: ${files.join(',')}`);
  for (const name of expected) if (sha(await fs.readFile(path.join(devStage, name))) !== record[name]) throw new Error(`Dev staging mismatch: ${name}`);
  const xml = await fs.readFile(path.join(devStage, 'config.xml'), 'utf8'), html = await fs.readFile(path.join(devStage, 'index.html'), 'utf8');
  if (!xml.includes(`id="${DEV_ID}"`) || xml.includes('O12p0Tvvrb')) throw new Error('Dev identity is not separate from production.');
  // The stage must match its recorded network profile exactly; no record means the offline Dev policy.
  let recorded = null; try { recorded = JSON.parse(await fs.readFile(netProfileRecord, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const net = devNet(recorded);
  const access = [...xml.matchAll(/<access origin="([^"]+)" subdomains="false"/g)].map(m => m[1]);
  if ((xml.match(/<access\b/g) ?? []).length !== access.length || JSON.stringify(access) !== JSON.stringify(net.access)) throw new Error('Dev <access> does not match the network profile.');
  if (!net.networked && /privilege\/internet/.test(xml)) throw new Error('Dev stage must not open the network before rights approval.');
  const privileges = [...xml.matchAll(/<tizen:privilege name="([^"]+)"/g)].map(m => m[1]);
  if (JSON.stringify(privileges) !== JSON.stringify(net.privileges)) throw new Error(`Unexpected dev privileges: ${privileges.join(',')}`);
  if (!xml.includes(net.csp) || !html.includes(net.csp)) throw new Error('Dev CSP mismatch.');
  if (sha(await fs.readFile(path.join(devStage, 'media/lori-test-clip.mp4'))) !== CLIP_SHA) throw new Error('Test clip mismatch.');
  if (sha(await fs.readFile(path.join(devStage, 'media/lori-tracks-test.mp4'))) !== TRACKS_SHA) throw new Error('Tracks clip mismatch.');
  return files;
}

function serve(port = 4176) {
  const types = { '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp4': 'video/mp4', '.txt': 'text/plain', '.xml': 'application/xml' };
  http.createServer(async (req, res) => {
    try {
      const rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname).replace(/^\/+/, '') || 'index.html';
      if (!(await stageFiles()).files.includes(rel)) { res.writeHead(404).end(); return; }
      const body = await fs.readFile(path.join(devStage, rel));
      const headers = { 'Content-Type': types[path.extname(rel)] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
      if (rel === 'index.html') headers['Content-Security-Policy'] = DEV_CSP;
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
      if (range) {
        const startAt = range[1] ? Number(range[1]) : body.length - Number(range[2]), end = range[1] && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
        res.writeHead(206, { ...headers, 'Content-Range': `bytes ${startAt}-${end}/${body.length}`, 'Content-Length': end - startAt + 1 }).end(body.subarray(startAt, end + 1));
      } else res.writeHead(200, { ...headers, 'Content-Length': body.length }).end(body);
    } catch { res.writeHead(500).end(); }
  }).listen(port, '127.0.0.1', () => console.log(`LORI TV Dev preview: http://127.0.0.1:${port}/ (loopback only)`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf('--tmdb'), next = process.argv[i + 1], n = process.argv.indexOf('--net-profile');
  const options = i > 0 ? { tmdbDir: next && !next.startsWith('--') ? path.resolve(next) : DEFAULT_TMDB_DIR } : {};
  // Only an OWNER-APPROVED origin list (net-profile.mjs); package-dev.mjs checks the WGT against that exact profile.
  if (n > 0) options.netProfile = await fs.readFile(path.resolve(process.argv[n + 1]), 'utf8');
  const sd = process.argv.indexOf('--seed'); if (sd > 0) options.seed = path.resolve(process.argv[sd + 1]);
  if (process.argv.includes('--allow-user-addons')) options.userAddons = true;
  if (process.argv.includes('--provider-fixtures')) options.providerFixtures = true;
  const files = await buildDevStage(options);
  const net = options.netProfile ? `NETWORKED from the profile (${parseNetProfile(options.netProfile).origins.length} origins)` : "connect-src 'none', media-src 'self'";
  console.log(`PASS: LORI TV Dev stage (${files.length} files, ${DEV_ID}, ${net}). No package/sign/install.`);
  if (process.argv.includes('--serve')) serve();
}
