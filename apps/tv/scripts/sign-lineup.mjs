// Signs a LORI Manager live lineup (metadata only) into a NEW, EMPTY folder: live-lineup.json + control.json.
// No network access, no upload, no hosting. The signature is test-only unless --sign-key is given.
//   node scripts/sign-lineup.mjs --lineup <export>/live-lineup.json --out <new dir> [--sequence 1]
//     [--valid-days 14] [--sign-key <PKCS#8 PEM outside the repo> --key-id <id>]
// Refused: a signing key inside the repository, a production signature without --valid-days, and any
// lineup that carries a URL other than a channel logo (streams and credentials never leave Manager).
import { build } from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './lib.mjs';

const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const lineupPath = arg('--lineup'), out = arg('--out');
if (!lineupPath || !out) throw new Error('Usage: --lineup <live-lineup.json> --out <new empty dir>');
const sequence = Number(arg('--sequence') ?? '1');
const validDays = arg('--valid-days'), signKey = arg('--sign-key'), keyId = arg('--key-id');
if (signKey) {
  if (!keyId) throw new Error('--key-id is required with --sign-key');
  const rel = path.relative(path.resolve(root, '..', '..'), path.resolve(signKey));
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw new Error('Refusing a signing key inside the repository');
  if (!validDays) throw new Error('--valid-days is required for a production signature');
}
try { if ((await fs.readdir(out)).length) throw new Error(`--out must be empty: ${out}`); } catch (e) { if (e.code !== 'ENOENT') throw e; }

const bundle = await build({ entryPoints: [path.join(root, 'src/live/lineup.ts')], bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false });
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-lineup-'));
let lib;
try { const f = path.join(tmp, 'l.mjs'); await fs.writeFile(f, bundle.outputFiles[0].contents); lib = await import(pathToFileURL(f).href); }
finally { await fs.rm(tmp, { recursive: true, force: true }); }

const sha256 = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const text = await fs.readFile(path.resolve(lineupPath), 'utf8');
const generated = new Date(); generated.setMilliseconds(0);
const key = signKey ? crypto.createPrivateKey(await fs.readFile(path.resolve(signKey), 'utf8')) : null;
if (key && (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1')) throw new Error('--sign-key must be an EC P-256 private key');
const files = lib.buildLineupPublication(text, {
  sequence, generatedAt: generated.toISOString(), sha256,
  ...(validDays ? { validUntil: new Date(generated.getTime() + Number(validDays) * 86400000).toISOString() } : {}),
  sign: payload => key
    ? { scheme: 'ecdsa-p256-sha256', keyId, value: crypto.sign('sha256', Buffer.from(payload, 'utf8'), { key, dsaEncoding: 'ieee-p1363' }).toString('base64') }
    : { scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + sha256(payload) },
});
await fs.mkdir(out, { recursive: true });
for (const [name, body] of files) await fs.writeFile(path.join(out, name), body, { flag: 'wx' });
console.log(JSON.stringify({ out: path.resolve(out), files: [...files.keys()], signed: key ? 'ecdsa-p256-sha256' : 'test-only', sequence }, null, 2));
