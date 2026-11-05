import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { root, sha } from './lib.mjs';

const bytes = await fs.readFile(path.resolve(root, '../../LORITVDiagnostic/media/video-test.mp4'));
if (sha(bytes) !== 'c32fcd38d73e657a11c7192b3964633e8fe6ce1e1fc09aa00e176550544eaa75') {
  throw new Error('Unexpected diagnostic fixture SHA-256');
}
const output = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-playback-preview-'));
await build({
  entryPoints: [path.join(root, 'src/dev-movies.ts')], outfile: path.join(output, 'app.js'),
  bundle: true, platform: 'browser', format: 'iife', target: 'chrome130',
});
await fs.copyFile(path.join(root, 'src/boot.css'), path.join(output, 'boot.css'));
await fs.writeFile(path.join(output, 'test-movie.mp4'), bytes);
await fs.writeFile(path.join(output, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; media-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>LORI TV playback preview</title><link rel="stylesheet" href="boot.css"></head>
<body><main id="app"></main><script src="app.js"></script></body></html>`);
console.log(output);
