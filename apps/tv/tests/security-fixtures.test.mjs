import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fixturePaths, securityPrerequisites } from './security-fixtures.mjs';

async function temporary(run) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-fixture-preflight-'));
  try { await run(folder); } finally { await fs.rm(folder, { recursive: true }); }
}
test('fixture paths retain documented private defaults', () => {
  const root = path.resolve('fixture-app'); const paths = fixturePaths({}, root);
  assert.equal(paths.m1, path.join(root, 'Build/m1-reference/package.wgt'));
  assert.equal(paths.r8, path.resolve(root, '../../LORITVDiagnostic/Debug/LORITVDiagnostic.wgt'));
});
test('explicit external fixture and SDK paths are honored', () => {
  const env = { LORI_TEST_WGT: path.resolve('private/m1.wgt'), LORI_SIGNING_REFERENCE: path.resolve('private/r8.wgt'), LORI_TIZEN_SDK: path.resolve('sdk') };
  assert.deepEqual(fixturePaths(env), { m1: env.LORI_TEST_WGT, r8: env.LORI_SIGNING_REFERENCE, sdk: env.LORI_TIZEN_SDK });
});
test('empty or relative explicit paths fail rather than silently falling back', () => {
  for (const key of ['LORI_TEST_WGT', 'LORI_SIGNING_REFERENCE', 'LORI_TIZEN_SDK']) for (const value of ['', 'relative']) assert.throws(() => fixturePaths({ [key]: value }), /NOT EXECUTED.*\n.*absolute path/);
});
test('missing fixtures and tools report explicit unexecuted prerequisites', async () => temporary(async folder => {
  await assert.rejects(securityPrerequisites({ LORI_TEST_WGT: path.join(folder, 'm1.wgt'), LORI_SIGNING_REFERENCE: path.join(folder, 'r8.wgt'), LORI_TIZEN_SDK: folder }), error => {
    for (const text of ['NOT EXECUTED', 'LORI_TEST_WGT', 'LORI_SIGNING_REFERENCE', 'Java unavailable', 'Javac unavailable', 'Full verification remains incomplete']) assert.ok(error.message.includes(text));
    return true;
  });
}));
test('directories cannot be accepted as signed fixtures', async () => temporary(async folder => {
  await assert.rejects(securityPrerequisites({ LORI_TEST_WGT: folder, LORI_SIGNING_REFERENCE: folder, LORI_TIZEN_SDK: folder }), /NOT EXECUTED[\s\S]*not a regular file/);
}));
test('incorrect fixture hashes reject before Java; environment cannot replace trusted hashes', async () => temporary(async folder => {
  const m1 = path.join(folder, 'm1.wgt'), r8 = path.join(folder, 'r8.wgt');
  // Deliberately invalid negative inputs; never substitutes for trusted signing fixtures.
  await fs.writeFile(m1, 'invalid M1'); await fs.writeFile(r8, 'invalid R8');
  await assert.rejects(securityPrerequisites({ LORI_TEST_WGT: m1, LORI_SIGNING_REFERENCE: r8, LORI_TIZEN_SDK: folder, LORI_SIGNING_REFERENCE_SHA256: 'override' }), error => {
    assert.match(error.message, /M1 fixture SHA-256 mismatch/); assert.match(error.message, /R8 fixture SHA-256 mismatch/); assert.match(error.message, /before Java execution/); return true;
  });
  assert.equal(await fs.readFile(m1, 'utf8'), 'invalid M1'); assert.equal(await fs.readFile(r8, 'utf8'), 'invalid R8');
}));
