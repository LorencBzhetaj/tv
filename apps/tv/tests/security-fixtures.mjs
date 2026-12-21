import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { root, sdk, sha } from '../scripts/lib.mjs';

export const fixtureHashes = Object.freeze({
  m1: '8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee',
  r8: '526030eeb6c890682af3f84538ab7f321f57ca47b01e68e5c4bca79c9e00ea11',
});

export function fixturePaths(env = process.env, appRoot = root) {
  const paths = {
    m1: env.LORI_TEST_WGT ?? path.join(appRoot, 'Build', 'm1-reference', 'package.wgt'),
    r8: env.LORI_SIGNING_REFERENCE ?? path.resolve(appRoot, '../../LORITVDiagnostic/Debug/LORITVDiagnostic.wgt'),
    sdk: env.LORI_TIZEN_SDK ?? sdk,
  };
  for (const [name, value] of Object.entries(paths)) {
    if (!value || !path.isAbsolute(value)) throw new Error(`SECURITY ASSERTIONS: NOT EXECUTED\n${name} prerequisite must use a nonempty absolute path.`);
  }
  return paths;
}

export async function securityPrerequisites(env = process.env, appRoot = root) {
  const paths = fixturePaths(env, appRoot), bytes = {}, problems = [];
  for (const [name, variable] of [['m1', 'LORI_TEST_WGT'], ['r8', 'LORI_SIGNING_REFERENCE']]) {
    try {
      if (!(await fs.stat(paths[name])).isFile()) throw new Error('not a regular file');
      const data = await fs.readFile(paths[name]);
      if (sha(data) !== fixtureHashes[name]) problems.push(`${name.toUpperCase()} fixture SHA-256 mismatch (${variable}); rejected before Java execution.`);
      else bytes[name] = data;
    } catch (error) {
      problems.push(`${name.toUpperCase()} fixture unavailable (${variable}; ${error.code ?? error.message}). Provision the original trusted WGT through a private absolute path.`);
    }
  }
  const suffix = process.platform === 'win32' ? '.exe' : '';
  const java = path.join(paths.sdk, 'jdk', 'bin', 'java' + suffix);
  const javac = path.join(paths.sdk, 'jdk', 'bin', 'javac' + suffix);
  for (const [name, file] of [['Java', java], ['Javac', javac]]) {
    try { if (!(await fs.stat(file)).isFile()) throw new Error(); }
    catch { problems.push(`${name} unavailable. Set LORI_TIZEN_SDK to the existing SDK data directory.`); }
  }
  if (problems.length) throw new Error(`SECURITY ASSERTIONS: NOT EXECUTED\n${problems.join('\n')}\nPublic tests: npm run test:public. Full verification remains incomplete.`);
  return { paths, bytes, java, javac };
}

export async function withSecurityWorkspace(prerequisites, execute) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-tv-security-'));
  try {
    const m1 = path.join(workspace, 'm1.wgt'), r8 = path.join(workspace, 'r8.wgt');
    await fs.writeFile(m1, prerequisites.bytes.m1, { flag: 'wx', mode: 0o600 });
    await fs.writeFile(r8, prerequisites.bytes.r8, { flag: 'wx', mode: 0o600 });
    const classes = path.join(workspace, 'classes'); await fs.mkdir(classes);
    return await execute({ m1, r8, classes });
  } finally {
    // Only the unique directory created above is disposable; originals stay outside it.
    await fs.rm(workspace, { recursive: true });
    for (const name of ['m1', 'r8']) {
      if (sha(await fs.readFile(prerequisites.paths[name])) !== fixtureHashes[name]) throw new Error(`Original ${name.toUpperCase()} fixture changed during verification.`);
    }
  }
}
