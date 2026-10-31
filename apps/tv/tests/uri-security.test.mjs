import test from 'node:test';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { root } from '../scripts/lib.mjs';
import { securityPrerequisites, withSecurityWorkspace } from './security-fixtures.mjs';

test('Java XMLDSig rejects unsafe URIs, inventory violations and tampered digests', async () => {
  const prerequisites = await securityPrerequisites();
  await withSecurityWorkspace(prerequisites, async ({ m1, r8, classes }) => {
    function run(command, args, stage) {
      const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      if (result.error || result.status !== 0) throw new Error(`${stage}: ${result.error?.message ?? `exit ${result.status}`}`);
      return result.stdout;
    }
    run(prerequisites.javac, ['-d', classes, path.join(root, 'scripts/VerifyWgt.java'), path.join(root, 'tests/VerifyWgtSecurity.java')], 'SECURITY ASSERTIONS: NOT EXECUTED; Java compilation failed');
    run(prerequisites.java, ['-cp', classes, 'VerifyWgt', m1, r8], 'SECURITY ASSERTIONS: NOT EXECUTED; positive cryptographic baseline failed');
    const output = run(prerequisites.java, ['-cp', classes, 'VerifyWgtSecurity', m1, r8], 'SECURITY ASSERTIONS: FAIL');
    if (!/^PASS: 22 URI\/archive\/tamper security assertions; original WGT read-only\.$/m.test(output)) throw new Error('SECURITY ASSERTIONS: FAIL; expected all 22 unchanged assertions.');
    console.log('SECURITY ASSERTIONS: PASS (22/22). No full PKI-chain trust or revocation validation.');
  });
});
