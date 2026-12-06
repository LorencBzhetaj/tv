// Throwaway Manager for UI checks: temporary data folder, the test passphrase from helpers.mjs, one
// authorized sample M3U source with rules. Bound to 127.0.0.1. Never uses %USERPROFILE%\.lori\manager.
//   node services/manager/tests/demo-server.mjs [port]
import { setPassphrase, setViewerPassphrase } from '../src/auth.mjs';
import { createManagerServer } from '../src/server.mjs';
import { tmpDir, PASS, client } from './helpers.mjs';
const port = Number(process.argv[2] ?? 8790);
const dataDir = tmpDir();
await setPassphrase(dataDir, PASS);
await setViewerPassphrase(dataDir, 'read only viewer passphrase'); // demo viewer (test data only)
const m = await createManagerServer({ dataDir, port });
await m.listen();
const c = client(port); await c.login();
const src = (await c.req('POST', '/api/sources', { kind: 'm3u-file', name: 'Sample list', authorized: true, authorizationNote: 'Demo data' })).json.source;
await c.req('PUT', `/api/sources/${src.id}`, { rules: { strip: ['UK:', '[VIP]'], rename: [{ from: 'News24', to: 'News 24' }], groupMap: [{ from: 'UK| SPORT', to: 'Sport' }], dropGroups: ['ADULT'] } });
console.log(`demo manager on http://127.0.0.1:${port}/ (data ${dataDir})`);
