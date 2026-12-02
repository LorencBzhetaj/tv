// Builds the B5 core UI preview (fixture data, no media, no network) into a new temp folder.
//   node scripts/build-core-preview.mjs           -> prints the output folder
//   node scripts/build-core-preview.mjs --serve   -> also serves it on http://127.0.0.1:4175 (loopback only)
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { root } from './lib.mjs';

const output = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-core-preview-'));
await build({ entryPoints: [path.join(root, 'src/dev-core-preview.ts')], outfile: path.join(output, 'app.js'), bundle: true, platform: 'browser', format: 'iife', target: 'chrome130' });
await fs.copyFile(path.join(root, 'src/ui/preview.css'), path.join(output, 'preview.css'));
await fs.writeFile(path.join(output, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>LORI TV core UI preview</title><link rel="stylesheet" href="preview.css"></head>
<body><div id="app"></div><script src="app.js"></script></body></html>`);
console.log(output);
if (process.argv.includes('--serve')) {
  const files = new Map([['/', 'index.html'], ['/index.html', 'index.html'], ['/app.js', 'app.js'], ['/preview.css', 'preview.css']]);
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
  http.createServer(async (req, res) => {
    const name = files.get(req.url ?? '');
    if (req.method !== 'GET' || !name) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(name)], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(await fs.readFile(path.join(output, name)));
  }).listen(4175, '127.0.0.1', () => console.log('Core UI preview: http://127.0.0.1:4175 (loopback only, fixture data)'));
}
