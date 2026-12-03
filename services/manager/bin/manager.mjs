#!/usr/bin/env node
// LORI Manager CLI (local only).
//   node services/manager/bin/manager.mjs passphrase        set or replace the admin passphrase (hidden prompt)
//   node services/manager/bin/manager.mjs serve [--port N]  start the dashboard on http://127.0.0.1:N/ (default 8787)
// Data, secrets and exports live in %USERPROFILE%\.lori\manager (override with LORI_MANAGER_DIR, never inside the repo).
import readline from 'node:readline';
import { assertOutsideRepo, defaultDataDir } from '../src/fsutil.mjs';
import { setPassphrase, checkPassphraseShape, PASSPHRASE } from '../src/auth.mjs';
import { createManagerServer } from '../src/server.mjs';

const [cmd] = process.argv.slice(2);
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const dataDir = assertOutsideRepo(defaultDataDir());

function hidden(prompt) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY) { const rl = readline.createInterface({ input }); rl.once('line', l => { resolve(l); rl.close(); }); rl.once('close', () => resolve('')); return; }
    process.stdout.write(prompt);
    input.setRawMode(true); input.resume(); input.setEncoding('utf8');
    let value = '';
    const onData = ch => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { input.setRawMode(false); input.pause(); input.off('data', onData); process.stdout.write('\n'); return resolve(value); }
        if (c === '\u0003') { input.setRawMode(false); process.stdout.write('\n'); return reject(new Error('cancelled')); }
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1); else value += c;
      }
    };
    input.on('data', onData);
  });
}

if (cmd === 'passphrase') {
  const a = await hidden(`New admin passphrase (min ${PASSPHRASE.min} characters): `);
  checkPassphraseShape(a);
  if (process.stdin.isTTY) { const b = await hidden('Repeat: '); if (a !== b) { console.error('Passphrases do not match; nothing changed.'); process.exit(1); } }
  await setPassphrase(dataDir, a);
  console.log(`Passphrase saved (scrypt) in ${dataDir}. Existing sessions end when the server restarts.`);
} else if (cmd === 'serve') {
  const port = Number(arg('--port') ?? 8787);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('--port must be 1024–65535');
  const m = await createManagerServer({ dataDir, port });
  const { url } = await m.listen();
  console.log(`LORI Manager on ${url} (127.0.0.1 only). Data: ${dataDir}. Ctrl+C to stop.`);
  const stop = () => m.close().then(() => process.exit(0));
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
} else {
  console.log('Usage: node services/manager/bin/manager.mjs passphrase | serve [--port 8787]');
  process.exit(cmd ? 1 : 0);
}
