#!/usr/bin/env node
// Runs the LORI Remote relay LOCALLY and serves the phone PWA (apps/remote).
//   node services/remote-relay/bin/relay.mjs [--port 8787] [--host 127.0.0.1] [--tv-origin <origin>]...
// Defaults bind to 127.0.0.1 only. Binding to a LAN address or deploying needs the user's approval
// (no VPS, no production network activation). State is memory only; nothing is written to disk.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRelayServer } from '../src/server.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const all = name => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]] : []));
const port = Number(opt('--port', process.env.LORI_RELAY_PORT ?? '8787'));
const host = opt('--host', process.env.LORI_RELAY_HOST ?? '127.0.0.1');
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('Invalid --port'); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const staticDir = path.resolve(here, '../../../apps/remote');
const { server } = createRelayServer({
  staticDir,
  tvOrigins: all('--tv-origin'),
  publicOrigin: opt('--public-origin', undefined),
  log: event => console.log(`${new Date().toISOString()} ${event}`), // events only: never codes, tokens or names
});
server.listen(port, host, () => {
  console.log(`LORI Remote relay (local) on http://${host}:${port}/  PWA: ${staticDir}`);
  if (host !== '127.0.0.1' && host !== '::1' && host !== 'localhost') console.warn('WARNING: bound beyond loopback. Plain HTTP exposes pairing codes and tokens on the network; use TLS in front of it.');
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
