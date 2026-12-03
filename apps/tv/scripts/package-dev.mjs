// Signs the audited LORI TV Dev stage (P2; user-approved 2026-12-03). Test-only signing profile;
// never the production identity. Steps: build + verify the stage, add the SDK project file, run
// `tz pack-chain`, then prove the WGT carries exactly the audited files (byte-identical, except the
// SDK-reformatted config.xml, which must keep the same identity, CSP and privileges).
// Usage: node scripts/package-dev.mjs [--check-only <wgt>]
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tz } from './lib.mjs';
import { buildDevStage, devStage, devFiles, DEV_ID, DEV_CSP, DEV_PRIVILEGES } from './build-dev-stage.mjs';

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
function wgtHashes(wgt) {
  const ps = `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead('${wgt.replace(/'/g, "''")}'); try { foreach($e in $z.Entries){ if($e.Length -ge 0 -and -not $e.FullName.EndsWith('/')){ $s=$e.Open(); $h=[Security.Cryptography.SHA256]::Create().ComputeHash($s); $s.Close(); $e.FullName + ' ' + (($h|%{$_.ToString('x2')}) -join '') } } } finally { $z.Dispose() }`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' });
  return Object.fromEntries(out.trim().split(/\r?\n/).map(l => { const i = l.lastIndexOf(' '); return [l.slice(0, i), l.slice(i + 1)]; }));
}
function readEntry(wgt, name) {
  const ps = `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead('${wgt.replace(/'/g, "''")}'); try { $r=New-Object IO.StreamReader($z.GetEntry('${name}').Open()); $r.ReadToEnd() } finally { $z.Dispose() }`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' });
}

export async function checkDevWgt(wgt) {
  const hashes = wgtHashes(wgt), problems = [];
  const expected = new Set([...devFiles, 'author-signature.xml', 'signature1.xml']);
  for (const name of Object.keys(hashes)) if (!expected.has(name)) problems.push(`unexpected entry ${name}`);
  for (const name of devFiles) {
    if (!hashes[name]) { problems.push(`missing ${name}`); continue; }
    if (name !== 'config.xml' && hashes[name] !== sha(await fs.readFile(path.join(devStage, name)))) problems.push(`changed ${name}`);
  }
  for (const sig of ['author-signature.xml', 'signature1.xml']) if (!hashes[sig]) problems.push(`missing ${sig}`);
  const xml = readEntry(wgt, 'config.xml');
  if (!xml.includes(`id="${DEV_ID}"`) || xml.includes('O12p0Tvvrb')) problems.push('identity');
  if (/<access\b/.test(xml) || /privilege\/internet/.test(xml)) problems.push('network opened');
  const privileges = [...xml.matchAll(/<tizen:privilege name="([^"]+)"/g)].map(m => m[1]);
  if (JSON.stringify(privileges) !== JSON.stringify(DEV_PRIVILEGES)) problems.push(`privileges ${privileges}`);
  if (!xml.includes(DEV_CSP)) problems.push('CSP');
  return { problems, sha256: sha(await fs.readFile(wgt)), entries: Object.keys(hashes).length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const i = process.argv.indexOf('--check-only');
  let wgt = i > 0 ? process.argv[i + 1] : null;
  if (!wgt) {
    await buildDevStage();
    await fs.writeFile(path.join(devStage, 'tizen_web_project.yaml'), YAML);
    execFileSync(tz, ['pack-chain', `--proj-dir=${devStage}`], { stdio: 'inherit' });
    const out = path.join(devStage, 'Debug');
    wgt = path.join(out, (await fs.readdir(out)).find(f => f.endsWith('.wgt')));
  }
  const result = await checkDevWgt(wgt);
  console.log(JSON.stringify({ wgt, ...result }, null, 1));
  if (result.problems.length) process.exit(1);
}
