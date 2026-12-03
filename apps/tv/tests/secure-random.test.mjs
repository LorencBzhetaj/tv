// Item 4 (2026-12-03): PIN salts, profile ids and credential handles use Web Crypto only. Without it they
// fail closed; Math.random never appears in application source.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
const r = await loadTs('src/util/secure-random.ts');
const cred = await loadTs('src/storage/credentials.ts');

test('secure random: throws without Web Crypto, never falls back', () => {
  assert.throws(() => r.secureRandomBytes(8, {}), /SECURE_RANDOM_UNAVAILABLE/);
  assert.throws(() => r.secureRandomBytes(8, { crypto: {} }), /SECURE_RANDOM_UNAVAILABLE/);
  assert.equal(r.secureRandomBytes(16).length, 16);
  assert.match(r.secureHex(16), /^[0-9a-f]{32}$/);
});

test('secure token: rejection sampling skips biased bytes; credential handle shape', () => {
  let i = 0; const seq = [255, 252, 0, 35, 36, 251];
  const bytes = n => Uint8Array.from({ length: n }, () => seq[i++ % seq.length]);
  // 36 symbols: bytes >= 252 are rejected; 0→a, 35→9, 36→a, 251→z (251 % 36 = 35 → '9')
  assert.equal(r.secureToken(4, 'abcdefghijklmnopqrstuvwxyz0123456789', bytes), 'a9a9');
  assert.match(cred.newCredentialHandle(), /^cred-[a-z0-9]{24}$/);
  assert.notEqual(cred.newCredentialHandle(), cred.newCredentialHandle());
  assert.throws(() => cred.newCredentialHandle(() => { throw new Error('SECURE_RANDOM_UNAVAILABLE'); }), /SECURE_RANDOM_UNAVAILABLE/);
});

test('no Math.random anywhere in application source', async () => {
  const hits = [];
  const walk = async d => { for (const e of await fs.readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) await walk(p); else if (/\.ts$/.test(e.name) && /Math\.random/.test(await fs.readFile(p, 'utf8'))) hits.push(p); } };
  await walk(path.resolve('src'));
  assert.deepEqual(hits, []);
});
