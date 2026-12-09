// Signs the staged Shaka lab with the registered LORI_TV_Development profile (official Tizen CLI) and
// verifies the package before any install: exact file set and hashes, both signatures covering every
// file, separate identity, CSP, no privileges, no <access>. User approval for this lab: 2026-12-05.
//   node experiments/shaka/sign-lab.mjs                       offline 0.1.0 (Build/stage → Build/signed)
//   node experiments/shaka/sign-lab.mjs --net <origin> --path <p>  DEC-24 0.2.0 (Build/stage-net → Build/signed-net; owner-approved
//        2026-12-09): exactly the internet privilege, one <access> for <origin> (subdomains=false) and the netPolicy CSP
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { wgtHashes, readEntry, signatureProblems, tizenCli } from '../../apps/tv/scripts/package-dev.mjs';
import { LAB_ID, LAB_CSP, checkVendor, netPolicy } from './build-lab.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const argOf = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const np = argOf('--net') ? netPolicy(argOf('--net'), argOf('--path')) : null;
const stage = path.join(here, 'Build', np ? 'stage-net' : 'stage'), work = path.join(here, 'Build', np ? 'signed-net' : 'signed'), app = path.join(work, 'app'), out = path.join(work, 'out');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
async function list(dir, base = dir) {
  const files = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...await list(p, base)); else files.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return files.sort();
}

if (!checkVendor().ok) throw new Error('vendor check failed');
const files = await list(stage);
await fs.rm(work, { recursive: true, force: true });
for (const f of files) { await fs.mkdir(path.dirname(path.join(app, f)), { recursive: true }); await fs.copyFile(path.join(stage, f), path.join(app, f)); }
await fs.mkdir(out, { recursive: true });
execFileSync('cmd.exe', ['/d', '/s', '/c', `""${tizenCli}" package -t wgt -s LORI_TV_Development -o "${out}" -- "${app}""`], { stdio: 'inherit', windowsVerbatimArguments: true });
const name = (await fs.readdir(out)).find(f => f.endsWith('.wgt'));
if (!name) throw new Error('CLI produced no WGT');
const wgt = path.join(out, 'LORIShakaLab.wgt'); await fs.rename(path.join(out, name), wgt);

const { hashes, sha512 } = wgtHashes(wgt), problems = [];
const expected = new Set([...files, 'author-signature.xml', 'signature1.xml']);
for (const n of Object.keys(hashes)) if (!expected.has(n)) problems.push(`unexpected entry ${n}`);
for (const f of files) { if (!hashes[f]) problems.push(`missing ${f}`); else if (f !== 'config.xml' && hashes[f] !== sha(await fs.readFile(path.join(stage, f)))) problems.push(`changed ${f}`); }
problems.push(...signatureProblems(wgt, sha512, undefined, files));
const xml = readEntry(wgt, 'config.xml');
if (!xml.includes(`id="${LAB_ID.app}"`) || /O12p0Tvvrb|LoriDv0001/.test(xml)) problems.push('identity');
if (np) {
  const privileges = [...xml.matchAll(/<tizen:privilege name="([^"]+)"/g)].map(m => m[1]);
  if (JSON.stringify(privileges) !== JSON.stringify(np.privileges)) problems.push(`privileges ${privileges}`);
  const access = xml.match(/<access\b[^>]*>/g) ?? [];
  if (access.length !== 1 || access[0] !== np.access) problems.push(`access ${access}`);
  const csp = xml.match(/<tizen:content-security-policy>([^<]*)</);
  if (!csp || csp[1] !== np.csp) problems.push('CSP');
  if (!xml.includes('version="0.2.0"')) problems.push('version');
  if (!readEntry(wgt, 'lab.js').includes(np.origin)) problems.push('guard origin missing from lab.js');
} else {
  if (/<access\b/.test(xml) || /<tizen:privilege/.test(xml)) problems.push('privileges or access present');
  if (!xml.includes(LAB_CSP)) problems.push('CSP');
}
const shakaHash = hashes['shaka-player.compiled.js'];
const lock = JSON.parse(await fs.readFile(path.join(here, 'vendor.lock.json'), 'utf8'));
if (shakaHash !== lock.sha256) problems.push('shaka hash differs from the lock');
if (!files.includes('licenses/LICENSE')) problems.push('licence missing');
console.log(JSON.stringify({ wgt, problems, sha256: sha(await fs.readFile(wgt)), entries: Object.keys(hashes).length }, null, 1));
if (problems.length) process.exit(1);
