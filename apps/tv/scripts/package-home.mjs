// Signs the LORI Home stage (E6; signing and install user-approved 2026-12-04) with the registered
// LORI_TV_Development profile through the official Tizen Studio CLI. Never the production identity.
// Proves the WGT carries exactly the verified stage files (config.xml: same identity, CSP and
// privileges after SDK reformatting) and that both signatures cover every file.
// Usage: node scripts/package-home.mjs [--check-only <wgt>]
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { wgtHashes, readEntry, signatureProblems, tizenCli } from './package-dev.mjs';
import { buildHomeStage, homeStage, homeFiles, HOME_ID, HOME_CSP, HOME_PRIVILEGES } from './build-home-stage.mjs';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

export async function checkHomeWgt(wgt) {
  const { hashes, sha512 } = wgtHashes(wgt), problems = [];
  const expected = new Set([...homeFiles, 'author-signature.xml', 'signature1.xml']);
  for (const name of Object.keys(hashes)) if (!expected.has(name)) problems.push(`unexpected entry ${name}`);
  for (const name of homeFiles) {
    if (!hashes[name]) { problems.push(`missing ${name}`); continue; }
    if (name !== 'config.xml' && hashes[name] !== sha(await fs.readFile(path.join(homeStage, name)))) problems.push(`changed ${name}`);
  }
  for (const s of ['author-signature.xml', 'signature1.xml']) if (!hashes[s]) problems.push(`missing ${s}`);
  problems.push(...signatureProblems(wgt, sha512, path.join(os.homedir(), 'SamsungCertificate', 'LORI_TV_Development'), homeFiles));
  const xml = readEntry(wgt, 'config.xml');
  if (!xml.includes(`id="${HOME_ID}"`) || /O12p0Tvvrb|LoriDv0001/.test(xml)) problems.push('identity');
  if (/<access\b/.test(xml) || /privilege\/internet/.test(xml)) problems.push('network opened');
  const privileges = [...xml.matchAll(/<tizen:privilege name="([^"]+)"/g)].map(m => m[1]);
  if (JSON.stringify(privileges) !== JSON.stringify(HOME_PRIVILEGES)) problems.push(`privileges ${privileges}`);
  if (!xml.includes(HOME_CSP)) problems.push('CSP');
  return { problems, sha256: sha(await fs.readFile(wgt)), entries: Object.keys(hashes).length };
}

async function signWithCli() {
  if (!existsSync(tizenCli)) throw new Error(`Tizen Studio CLI not found at ${tizenCli}`);
  const work = path.join(path.dirname(homeStage), 'home-signed'), app = path.join(work, 'app'), out = path.join(work, 'out');
  await fs.rm(work, { recursive: true, force: true });
  for (const f of homeFiles) { await fs.mkdir(path.dirname(path.join(app, f)), { recursive: true }); await fs.copyFile(path.join(homeStage, f), path.join(app, f)); }
  await fs.mkdir(out, { recursive: true });
  execFileSync('cmd.exe', ['/d', '/s', '/c', `""${tizenCli}" package -t wgt -s LORI_TV_Development -o "${out}" -- "${app}""`], { stdio: 'inherit', windowsVerbatimArguments: true });
  const name = (await fs.readdir(out)).find(f => f.endsWith('.wgt'));
  if (!name) throw new Error('CLI produced no WGT');
  const wgt = path.join(out, 'LORIHome.wgt'); await fs.rename(path.join(out, name), wgt);
  return wgt;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf('--check-only');
  let wgt = i > 0 ? process.argv[i + 1] : null;
  if (!wgt) { await buildHomeStage(); wgt = await signWithCli(); }
  const result = await checkHomeWgt(wgt);
  console.log(JSON.stringify({ wgt, ...result }, null, 1));
  if (result.problems.length) process.exit(1);
}
