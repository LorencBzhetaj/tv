// phase-run.mjs : resilient runner for the in-page phase soak (M1 slowdown, 2026-12-08).
//   LORI_TV=<ip>:<port> LORI_SDB=<sdb> node phase-run.mjs <minutes> <outDir> [--no-launch] [--drop-at <s>]
// - launches the Dev app once (launch.sh) unless --no-launch, starts `phaseCycles` in the page;
// - every LORI_PHASE_BATCH_S (60 s) appends only the NEW rows to <outDir>/phase.jsonl and rewrites
//   <outDir>/status.json, so the PC holds everything measured up to the last batch;
// - on any inspector failure re-forwards the saved port (reconnect.sh; never relaunches the app) with
//   backoff, and resumes from the last saved row index (no duplicates, no gaps);
// - if the app's inspector is gone for good (app closed, TV standby) it stops and marks status "app-gone";
// - keeps the PC awake with a child PowerShell holding SetThreadExecutionState(ES_CONTINUOUS |
//   ES_SYSTEM_REQUIRED) that exits when this process exits (the flag dies with its thread);
// - --drop-at <s> removes the SDB forward once after <s> seconds (smoke test of the recovery path).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const minutes = Number(args[0]), outDir = path.resolve(args[1] ?? '');
if (!(minutes > 0) || !args[1]) { console.error('usage: node phase-run.mjs <minutes> <outDir> [--no-launch] [--drop-at <s>]'); process.exit(64); }
const opt = k => { const i = args.indexOf(k); return i > 0 ? args[i + 1] : null; };
const noLaunch = args.includes('--no-launch'), dropAt = opt('--drop-at') ? Number(opt('--drop-at')) : null;
const PORT = process.env.LORI_INSPECT_PORT || '9301', SDB = process.env.LORI_SDB, TV = process.env.LORI_TV;
if (!TV || !SDB) { console.error('set LORI_TV and LORI_SDB'); process.exit(64); }
const batchS = Number(process.env.LORI_PHASE_BATCH_S) || 60;
fs.mkdirSync(outDir, { recursive: true });
const rowsFile = path.join(outDir, 'phase.jsonl'), statusFile = path.join(outDir, 'status.json'), logFile = path.join(outDir, 'runner.log');
const log = m => { const line = `${new Date().toISOString()} ${m}`; console.log(line); fs.appendFileSync(logFile, line + '\n'); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Keep-awake, scoped to this process: the helper polls our pid and exits when we are gone.
const awakePs = `Add-Type -Namespace W -Name P -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);';
$r = [W.P]::SetThreadExecutionState([uint32]2147483649); Write-Output "awake:$r";
while (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 5 }`;
const awake = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', awakePs], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
awake.stdout.on('data', d => log(`keep-awake helper pid ${awake.pid}: ${String(d).trim()}`));
const cleanup = () => { try { awake.kill(); } catch { /* already gone */ } };
process.on('exit', cleanup); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { cleanup(); process.exit(130); });

const cdp = (expr, timeoutMs = 60000) => {
  const out = execFileSync('node', [path.join(here, 'cdp.mjs'), PORT, expr], { encoding: 'utf8', timeout: timeoutMs + 5000, env: { ...process.env, LORI_CDP_TIMEOUT_MS: String(timeoutMs) }, stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out);
};
const reconnect = () => { try { execFileSync('bash', [path.join(here, 'reconnect.sh')], { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }); return true; } catch { return false; } };

let saved = fs.existsSync(rowsFile) ? fs.readFileSync(rowsFile, 'utf8').split('\n').filter(Boolean).length : 0;
const status = { startedAt: null, endedAt: null, minutes, savedRows: saved, fails: 0, reconnects: 0, state: 'starting', lastBatchAt: null };
const writeStatus = () => fs.writeFileSync(statusFile, JSON.stringify(status, null, 1));

if (!noLaunch) {
  log('launching LORI TV Dev (launch.sh)');
  execFileSync('bash', [path.join(here, 'launch.sh')], { stdio: 'inherit', timeout: 120000 });
  await sleep(8000);
}
if (!noLaunch || saved === 0) {
  const r = execFileSync('node', [path.join(here, 'p2.mjs'), PORT, `${process.env.LORI_PHASE_SCENARIO || 'phaseCycles'}=${Math.round(minutes * 60000)}`], { encoding: 'utf8', timeout: 120000 });
  log(`phaseCycles: ${r.trim().split('\n').pop()}`);
}
status.startedAt = new Date().toISOString(); status.state = 'running'; writeStatus();

let dropped = false, misses = 0;
const t0 = Date.now();
for (;;) {
  await sleep(batchS * 1000);
  if (dropAt !== null && !dropped && Date.now() - t0 >= dropAt * 1000) {
    dropped = true;
    try { execFileSync(SDB, ['-s', TV, 'forward', '--remove', `tcp:${PORT}`], { stdio: 'ignore', timeout: 30000 }); log('smoke: SDB forward removed on purpose'); } catch { /* ignore */ }
  }
  let r = null;
  try {
    r = cdp(`(() => { const P = window.__psoak; return P ? { running: P.running, fails: P.fails, errors: (P.errors || []).slice(-50), total: P.rows.length, rows: P.rows.slice(${saved}) } : null; })()`);
  } catch (e) {
    misses++;
    log(`inspector read failed (${misses}): ${String(e.stderr || e.message).split('\n').find(l => /Error|timeout|closed/.test(l)) ?? 'error'}`);
    status.state = 'reconnecting'; writeStatus();
    for (let i = 0; i < 5 && !r; i++) {
      if (reconnect()) { status.reconnects++; log('reconnected (forward restored, app not relaunched)'); break; }
      await sleep(Math.min(60000, 5000 * 2 ** i));
    }
    if (misses >= 6) { status.state = 'app-gone'; status.endedAt = new Date().toISOString(); writeStatus(); log(`stopping: inspector unreachable 6 times; ${saved} rows saved`); process.exit(3); }
    continue;
  }
  misses = 0;
  if (!r) { status.state = 'no-run-in-page'; writeStatus(); log('page has no phase run (app relaunched or reloaded?)'); process.exit(4); }
  if (r.rows.length) { fs.appendFileSync(rowsFile, r.rows.map(x => JSON.stringify(x)).join('\n') + '\n'); saved += r.rows.length; }
  Object.assign(status, { savedRows: saved, fails: r.fails, errors: r.errors, pageRows: r.total, state: r.running ? 'running' : 'done', lastBatchAt: new Date().toISOString() });
  writeStatus();
  log(`batch: +${r.rows.length} rows (saved ${saved}/${r.total}), fails ${r.fails}`);
  if (!r.running) { status.endedAt = new Date().toISOString(); writeStatus(); log('run complete'); break; }
}
cleanup();
process.exit(0);
