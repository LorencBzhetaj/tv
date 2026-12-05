// node services/catalog-api/bin/catalog-api.mjs [--port 8787] [--host 127.0.0.1] [--cache-dir <outside repo>]
//   [--env <tmdb.env>] [--signing-key <P-256 key file outside repo> --key-id <id>] [--refresh-minutes 30]
// LOCAL ONLY until DEC-24 acceptance and deployment approval. Prints the address and whether signing is
// configured; never the token, the key or the key path.
import { loadConfig, startFromConfig } from '../src/server.mjs';
const cfg = loadConfig();
const { server, signing } = await startFromConfig(cfg);
server.on('listening', () => console.log(JSON.stringify({ listening: `http://${cfg.host}:${cfg.port}`, signing })));
