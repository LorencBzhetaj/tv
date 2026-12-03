// Test entry point: build the production, development and LORI Home stages ONCE, then run every test file.
// Tests only read the stages, so parallel test files can never observe a stage being rewritten.
//   node scripts/test.mjs [extra node --test args]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { root } from './lib.mjs';
const run = (args, label) => { const r = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', windowsHide: true }); if (r.status !== 0) { console.error(`${label} failed`); process.exit(r.status ?? 1); } };
run(['scripts/build.mjs'], 'production stage build');
run(['scripts/build-dev-stage.mjs'], 'development stage build');
run(['scripts/build-home-stage.mjs'], 'LORI Home stage build');
const files = fs.readdirSync(path.join(root, 'tests')).filter(f => f.endsWith('.test.mjs')).sort().map(f => path.join('tests', f));
run(['--test', ...process.argv.slice(2), ...files], 'tests');
// Server-side services (never bundled into the TV app) run with the same entry point.
const services = path.resolve(root, '..', '..', 'services');
for (const svc of fs.existsSync(services) ? fs.readdirSync(services) : []) {
  const dir = path.join(services, svc, 'tests');
  if (!fs.existsSync(dir)) continue;
  const svcFiles = fs.readdirSync(dir).filter(f => f.endsWith('.test.mjs')).sort().map(f => path.join(dir, f));
  const r = spawnSync(process.execPath, ['--test', ...svcFiles], { cwd: path.join(services, svc), stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) { console.error(`services/${svc} tests failed`); process.exit(r.status ?? 1); }
}
