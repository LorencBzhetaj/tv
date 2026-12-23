// Signs the audited LORI TV Dev stage (P2; user-approved 2026-12-03). Test-only signing profile;
// never the production identity. Steps: build + verify the stage, add the SDK project file, run
// `tz pack-chain`, then prove the WGT carries exactly the audited files (byte-identical, except the
// SDK-reformatted config.xml, which must keep the same identity, CSP and privileges).
// Signers: --signer cli (default; official standalone Tizen Studio CLI, `tizen package -t wgt -s`)
// or --signer tz (VS Code SDK tz.exe; blocked by Smart App Control since 2026-12-03, see HANDOFF).
// Both sign with the same registered LORI_TV_Development profile; passwords stay in the SDK's
// encrypted .pwd files and are never read here.
// Usage: node scripts/package-dev.mjs [--signer cli|tz] [--catalog [dir]] [--check-only <wgt>]
//   Networked Dev (owner-approved profile only): --net-profile <file> --seed <file> [--check-only <wgt>]. The WGT must match
//   that exact profile; it is written to Build/dev-net-signed so the offline rollback WGT is never overwritten.
import fs from 'node:fs/promises';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tz } from './lib.mjs';
import os from 'node:os';
import { parseNetProfile, devNetworkConfig, accessXml } from './net-profile.mjs';
import { assessDevRelease, fileDigestMatches, leafEvidence, signedLeaves } from './dev-certificate-gates.mjs';
import { buildDevStage, devStage, devFiles, stageFiles, DEFAULT_CATALOG_DIR, DEV_ID, DEV_CSP, DEV_PRIVILEGES } from './build-dev-stage.mjs';

const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const YAML = `# LORI TV Dev (P2). Test-only signing profile; separate identity from production.
project_type: web_app
profile: tv-samsung
api_version: "10.0"
build_type: Debug
output_name: LORITVDev
output_path: ""
opt: false
signing_profile: "LORI_TV_Development"
trust_anchor: []
files:
${devFiles.filter(f => f !== 'config.xml').map(f => `  - ${f}`).join('\n')}
excludes:
  - .tizen-rds
  - .tizen-rds/*
  - Debug/*
  - Release/*
  - tizen_web_project.yaml
deps: []
`;

/** Lists a WGT with .NET ZipFile (local headers use data descriptors) and returns name → sha256. */
export function wgtHashes(wgt) {
  const ps = `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead('${wgt.replace(/'/g, "''")}'); try { foreach($e in $z.Entries){ if($e.Length -ge 0 -and -not $e.FullName.EndsWith('/')){ $m=New-Object IO.MemoryStream; $s=$e.Open(); $s.CopyTo($m); $s.Close(); $b=$m.ToArray(); $h=[Security.Cryptography.SHA256]::Create().ComputeHash($b); $e.FullName + ' ' + (($h|%{$_.ToString('x2')}) -join '') + ' ' + [Convert]::ToBase64String([Security.Cryptography.SHA512]::Create().ComputeHash($b)) } } } finally { $z.Dispose() }`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' });
  const sha512 = {};
  const hashes = Object.fromEntries(out.trim().split(/\r?\n/).map(l => { const p = l.split(' '), b64 = p.pop(), hex = p.pop(), name = p.join(' '); sha512[name] = b64; return [name, hex]; }));
  return { hashes, sha512 };
}
export function readEntry(wgt, name) {
  const ps = `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead('${wgt.replace(/'/g, "''")}'); try { $r=New-Object IO.StreamReader($z.GetEntry('${name}').Open()); $r.ReadToEnd() } finally { $z.Dispose() }`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

const certB64 = pem => pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
/** Widget digital signature structure (W3C widgets-digsig): each signature covers every content
 *  file with a matching SHA-512 digest, the distributor signature also covers the author signature,
 *  roles are right, and the author certificate is the registered LORI_TV_Development one.
 *  Cryptographic verification of the chain is done by the TV at install (it rejects bad packages). */
export function signatureProblems(wgt, sha512, certDir = path.join(os.homedir(), 'SamsungCertificate', 'LORI_TV_Development'), files = devFiles, hashes) {
  const problems = [];
  for (const [sig, role, extra] of [['author-signature.xml', 'role-author', []], ['signature1.xml', 'role-distributor', ['author-signature.xml']]]) {
    if (!sha512[sig]) continue;
    const xml = readEntry(wgt, sig);
    if (!xml.includes(`widgets-digsig#${role}`)) problems.push(`${sig} role`);
    const entries = [...xml.matchAll(/<Reference URI="([^"#]+)">[\s\S]*?<DigestMethod Algorithm="([^"]+)"[\s\S]*?<DigestValue>([^<]+)<\/DigestValue>/g)]
      .map(m => [decodeURIComponent(m[1]), { alg: m[2], digest: m[3].replace(/\s+/g, '') }]);
    const refs = new Map(entries);
    if (refs.size !== entries.length) problems.push(sig + ' duplicate digest target');
    for (const name of [...files, ...extra]) {
      const r = refs.get(name);
      if (!r) problems.push(`${sig} does not cover ${name}`);
      else {
        if (r.alg.endsWith('#sha256')) hashes ??= wgtHashes(wgt).hashes;
        if (!fileDigestMatches(r, hashes?.[name], sha512[name])) problems.push(`${sig} digest mismatch or unsupported algorithm ${name}`);
      }
    }
    for (const name of refs.keys()) if (!files.includes(name) && !extra.includes(name)) problems.push(`${sig} covers unexpected ${name}`);
    if (sig === 'author-signature.xml') {
      const first = /<X509Certificate>([^<]+)<\/X509Certificate>/.exec(xml)?.[1]?.replace(/\s+/g, '');
      let expected = null; try { expected = certB64(readFileSync(path.join(certDir, 'author.crt'), 'utf8')); } catch { problems.push('author.crt not readable'); }
      if (expected && first !== expected) problems.push('author certificate is not LORI_TV_Development');
    }
  }
  return problems;
}

const TEXT_ENTRY = /[.](js|html|css|xml|json|txt|srt|vtt)$/;
/** Forbidden content in a Dev package (the pre-install security checklist, made automatic 2026-12-06):
 *  credentials and keys, the TMDB API host, LAN addresses, relay paths, sockets, WebRTC and network calls.
 *  The Dev app has no network: any of these means something was bundled that must not be. */
export const FORBIDDEN_CONTENT = Object.freeze([
  ['jwt-token', 'eyJhbGci'], ['private-key', 'PRIVATE KEY-----'], ['bearer-header', 'Bearer '], ['tmdb-api-host', ['api', 'themoviedb', 'org'].join('.')] /* assembled: TV scripts never spell the host (publisher isolation test) */,
  ['lan-address-192', '192.168.'], ['lan-address-10', '//10.'], ['relay-path', '/remote-relay'], ['websocket-url', 'ws://'], ['websocket-tls-url', 'wss://'],
  ['websocket', 'new WebSocket'], ['webrtc', 'RTCPeerConnection'], ['xhr', 'XMLHttpRequest'], ['fetch', 'fetch('], ['send-beacon', 'sendBeacon'],
]);
/** `networked` lifts only `fetch(`: media preflight and sidecar subtitles need it. Every other rule stays. */
export function contentProblems(entries, networked = false) {
  const out = [];
  // TMDB episode synopses name a wrestling manager, "Paul Bearer" (3B data, 18 times). Only that exact name is skipped; any
  // other "Bearer " is refused, and the JWT and key rules still read the whole text.
  const scan = (id, text) => (id === 'bearer-header' ? text.replaceAll('Paul Bearer ', '') : text);
  for (const { name, text } of entries) for (const [id, needle] of FORBIDDEN_CONTENT) if (!(networked && id === 'fetch') && scan(id, text).includes(needle)) out.push(`forbidden ${id} in ${name}`);
  return out;
}

/** Network rules of a Dev config.xml: the offline policy, or exactly one owner-approved profile. */
export function networkProblems(xml, profile = null) {
  const net = devNetworkConfig(profile, { csp: DEV_CSP, privileges: DEV_PRIVILEGES }), problems = [];
  const access = [...xml.matchAll(/<access\b[^>]*>/g)].map(m => m[0].replace(/\s*\/?>$/, ''));
  const wanted = [...accessXml(net.access).matchAll(/<access\b[^>]*>/g)].map(m => m[0].replace(/\s*\/?>$/, ''));
  if (JSON.stringify(access) !== JSON.stringify(wanted)) problems.push(net.networked ? `access ${access}` : 'network opened');
  const privileges = [...xml.matchAll(/<tizen:privilege name="([^"]+)"/g)].map(m => m[1]);
  if (JSON.stringify(privileges) !== JSON.stringify(net.privileges)) problems.push(`privileges ${privileges}`);
  const csp = [...xml.matchAll(/<tizen:content-security-policy>([^<]*)</g)].map(m => m[1].trim());
  if (csp.length !== 1 || csp[0] !== net.csp) problems.push('CSP');
  return problems;
}
/** A profile may be packaged only when it records the owner's approval. */
export function packageableProfile(text) {
  const profile = parseNetProfile(text);
  if (!/^OWNER-APPROVED \d{4}-\d{2}-\d{2}/.test(profile.decision ?? '')) throw new Error('The network profile does not record an owner approval.');
  return profile;
}

function leafProblems(release) {
  return ['authorPeriod','distributorPeriod','authorIdentity','distributorIdentity']
    .filter(name => release.checks[name].status !== 'VALID')
    .map(name => name + ' ' + release.checks[name].status);
}

export async function checkDevWgt(wgt, profile = null) {
  const { hashes, sha512 } = wgtHashes(wgt), problems = [];
  const { files } = await stageFiles();
  const expected = new Set([...files, 'author-signature.xml', 'signature1.xml']);
  for (const name of Object.keys(hashes)) if (!expected.has(name)) problems.push(`unexpected entry ${name}`);
  for (const name of files) {
    if (!hashes[name]) { problems.push(`missing ${name}`); continue; }
    if (name !== 'config.xml' && hashes[name] !== sha(await fs.readFile(path.join(devStage, name)))) problems.push(`changed ${name}`);
  }
  for (const sig of ['author-signature.xml', 'signature1.xml']) if (!hashes[sig]) problems.push(`missing ${sig}`);
  problems.push(...signatureProblems(wgt, sha512, undefined, files, hashes));
  // Structural checks cannot attest XMLDSig, current device access or data safety.
  const release = assessDevRelease(signedLeaves(name => hashes[name] ? readEntry(wgt, name) : ''));
  problems.push(...leafProblems(release));
  const xml = readEntry(wgt, 'config.xml');
  if (!xml.includes(`id="${DEV_ID}"`) || xml.includes('O12p0Tvvrb')) problems.push('identity');
  problems.push(...networkProblems(xml, profile));
  // An entry identical to the audited stage file is read from the stage: a catalog package has hundreds of data files.
  const text = [];
  for (const name of Object.keys(hashes).filter(n => TEXT_ENTRY.test(n) && !n.endsWith('signature1.xml') && !n.endsWith('author-signature.xml'))) {
    const staged = files.includes(name) ? await fs.readFile(path.join(devStage, name)) : null;
    text.push({ name, text: staged && sha(staged) === hashes[name] ? staged.toString('utf8') : readEntry(wgt, name) });
  }
  problems.push(...contentProblems(text, !!profile));
  return { problems, release, sha256: sha(await fs.readFile(wgt)), entries: Object.keys(hashes).length };
}

export const tizenCli = process.env.TIZEN_CLI ?? 'C:\\tizen-studio\\tools\\ide\\bin\\tizen.bat';
/** Copies exactly the audited files to a clean directory (the CLI signs every file it finds) and
 *  signs it with the standalone CLI and the registered LORI_TV_Development profile. */
async function signWithCli(folder = 'dev-signed') {
  if (!existsSync(tizenCli)) throw new Error(`Tizen Studio CLI not found at ${tizenCli}`);
  const work = path.join(path.dirname(devStage), folder), app = path.join(work, 'app'), out = path.join(work, 'out');
  await fs.rm(work, { recursive: true, force: true });
  for (const f of (await stageFiles()).files) { await fs.mkdir(path.dirname(path.join(app, f)), { recursive: true }); await fs.copyFile(path.join(devStage, f), path.join(app, f)); }
  await fs.mkdir(out, { recursive: true });
  execFileSync('cmd.exe', ['/d', '/s', '/c', `""${tizenCli}" package -t wgt -s LORI_TV_Development -o "${out}" -- "${app}""`], { stdio: 'inherit', windowsVerbatimArguments: true });
  const name = (await fs.readdir(out)).find(f => f.endsWith('.wgt'));
  if (!name) throw new Error('CLI produced no WGT');
  const wgt = path.join(out, 'LORITVDev.wgt'); await fs.rename(path.join(out, name), wgt);
  return wgt;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const i = process.argv.indexOf('--check-only');
  let wgt = i > 0 ? process.argv[i + 1] : null;
  const np = process.argv.indexOf('--net-profile'), sd = process.argv.indexOf('--seed');
  const netProfile = np > 0 ? await fs.readFile(path.resolve(process.argv[np + 1]), 'utf8') : null;
  const profile = netProfile ? packageableProfile(netProfile) : null;
  if (profile && sd < 0) throw new Error('A networked package needs its reviewed seed (--seed).');
  if (!wgt) {
    // Check only the public signing references before building or invoking the SDK.
    const refs = leafEvidence(role => {
      try { return readFileSync(path.join(os.homedir(), 'SamsungCertificate', 'LORI_TV_Development', role + '.crt')); }
      catch { return undefined; }
    });
    const failures = leafProblems(assessDevRelease(refs));
    if (failures.length) throw new Error(failures.join(', '));
    const ti = process.argv.indexOf('--catalog'), tn = process.argv[ti + 1];
    await buildDevStage({ ...(profile ? { netProfile, seed: path.resolve(process.argv[sd + 1]) } : {}), ...(ti > 0 ? { catalogDir: tn && !tn.startsWith('--') ? path.resolve(tn) : DEFAULT_CATALOG_DIR } : {}), ...(process.argv.includes('--allow-user-addons') ? { userAddons: true } : {}), ...(process.argv.includes('--provider-fixtures') ? { providerFixtures: true } : {}) });
    const s = process.argv.indexOf('--signer'), signer = s > 0 ? process.argv[s + 1] : 'cli';
    if (profile && signer !== 'cli') throw new Error('Networked packages are signed with the cli signer only.');
    if (signer === 'tz') {
      await fs.writeFile(path.join(devStage, 'tizen_web_project.yaml'), YAML);
      execFileSync(tz, ['pack-chain', `--proj-dir=${devStage}`], { stdio: 'inherit' });
      const out = path.join(devStage, 'Debug');
      wgt = path.join(out, (await fs.readdir(out)).find(f => f.endsWith('.wgt')));
    } else if (signer === 'cli') wgt = await signWithCli(profile ? 'dev-net-signed' : 'dev-signed');
    else throw new Error(`unknown signer ${signer}`);
  }
  const result = await checkDevWgt(wgt, profile);
  console.log(JSON.stringify({ wgt, ...result }, null, 1));
  if (result.problems.length) process.exit(1);
}
