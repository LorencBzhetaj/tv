import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { root } from './lib.mjs';

const source = 'https://hls-test.onlinemenu.al/phase10a/v1/index.m3u8';
const origin = new URL(source).origin;
const csp = `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'self'; media-src ${origin}; connect-src 'none'; base-uri 'none'; form-action 'none'`;
const output = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-hls10a-unsigned-'));
await build({
  entryPoints: [path.join(root, 'src/dev-hls.ts')], outfile: path.join(output, 'app.js'),
  bundle: true, platform: 'browser', format: 'iife', target: 'chrome130',
  define: { PHASE10A_SOURCE: JSON.stringify(source) },
});
await fs.copyFile(path.join(root, 'src/boot.css'), path.join(output, 'boot.css'));
await fs.copyFile(path.join(root, 'assets/icon.png'), path.join(output, 'icon.png'));
await fs.writeFile(path.join(output, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>LORI TV HLS 10A Test</title><link rel="stylesheet" href="boot.css">
<script src="$WEBAPIS/webapis/webapis.js"></script></head>
<body><main id="app"></main><script src="app.js"></script></body></html>
`);
await fs.writeFile(path.join(output, 'config.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets"
  id="urn:lori-tv:hls-10a-test" version="0.1.0" viewmodes="maximized">
  <name>LORI TV HLS 10A Test</name>
  <icon src="icon.png"/>
  <content src="index.html"/>
  <tizen:content-security-policy>${csp}</tizen:content-security-policy>
  <tizen:setting screen-orientation="landscape" background-support="disable" hwkey-event="enable"/>
  <tizen:application id="HsA10LoriX.LORIHLS10ATest" package="HsA10LoriX" required_version="10.0"/>
  <tizen:profile name="tv-samsung"/>
  <access origin="${origin}" subdomains="false"/>
  <tizen:privilege name="http://tizen.org/privilege/internet"/>
</widget>
`);
console.log(output);
