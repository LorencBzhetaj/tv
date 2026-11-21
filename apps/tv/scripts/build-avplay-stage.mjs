import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { root, sha } from './lib.mjs';

const fixture = await fs.readFile(path.resolve(root, '../../LORITVDiagnostic/media/video-test.mp4'));
if (sha(fixture) !== 'c32fcd38d73e657a11c7192b3964633e8fe6ce1e1fc09aa00e176550544eaa75') {
  throw new Error('Unexpected diagnostic fixture SHA-256');
}
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'self'; media-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'";
const output = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-avplay-unsigned-'));
await build({
  entryPoints: [path.join(root, 'src/dev-movies.ts')], outfile: path.join(output, 'app.js'),
  bundle: true, platform: 'browser', format: 'iife', target: 'chrome130',
});
await fs.copyFile(path.join(root, 'src/boot.css'), path.join(output, 'boot.css'));
await fs.copyFile(path.join(root, 'assets/icon.png'), path.join(output, 'icon.png'));
await fs.writeFile(path.join(output, 'test-movie.mp4'), fixture);
await fs.writeFile(path.join(output, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>LORI TV AVPlay Test</title><link rel="stylesheet" href="boot.css">
<script src="$WEBAPIS/webapis/webapis.js"></script></head>
<body><main id="app" data-avplay="required"></main><script src="app.js"></script></body></html>
`);
await fs.writeFile(path.join(output, 'config.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets"
  id="urn:lori-tv:avplay-test" version="0.1.0" viewmodes="maximized">
  <name>LORI TV AVPlay Test</name>
  <icon src="icon.png"/>
  <content src="index.html"/>
  <tizen:content-security-policy>${csp}</tizen:content-security-policy>
  <tizen:setting screen-orientation="landscape" background-support="disable" hwkey-event="enable"/>
  <tizen:application id="AvP09LoriT.LORIAVPlayTest" package="AvP09LoriT" required_version="10.0"/>
  <tizen:profile name="tv-samsung"/>
  <tizen:privilege name="http://tizen.org/privilege/filesystem.read"/>
</widget>
`);
console.log(output);
