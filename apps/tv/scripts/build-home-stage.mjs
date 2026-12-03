// LORI Home staging (E6; separate identity approved 2026-12-04). Unsigned stage only: packaging,
// signing and installing need a separate approval. No network: connect-src 'none', no internet
// privilege, no <access>. Privileges: application.info, application.launch, tv.inputdevice.
//   node scripts/build-home-stage.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { root, sha, inventory } from './lib.mjs';

export const homeStage = path.join(root, 'Build', 'home');
export const HOME_ID = 'LoriHm0001.LORIHome';
export const HOME_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; media-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'";
export const HOME_PRIVILEGES = ['http://tizen.org/privilege/application.info', 'http://tizen.org/privilege/application.launch', 'http://tizen.org/privilege/tv.inputdevice'];
export const homeFiles = ['app.js', 'assets/icon.png', 'boot.css', 'config.xml', 'index.html'];

export async function buildHomeStage() {
  const next = `${homeStage}.next`;
  await fs.rm(next, { recursive: true, force: true });
  await fs.mkdir(path.join(next, 'assets'), { recursive: true });
  await build({ entryPoints: [path.join(root, 'src', 'main-home.ts')], outfile: path.join(next, 'app.js'), bundle: true, format: 'iife', platform: 'browser', target: 'chrome130', minify: true, legalComments: 'none' });
  await fs.copyFile(path.join(root, 'src/boot.css'), path.join(next, 'boot.css'));
  await fs.copyFile(path.join(root, 'assets/icon.png'), path.join(next, 'assets/icon.png'));
  const prod = await fs.readFile(path.join(root, 'index.html'), 'utf8');
  await fs.writeFile(path.join(next, 'index.html'), prod.replace(/content="default-src[^"]*"/, `content="${HOME_CSP}"`).replace('<title>LORI TV</title>', '<title>LORI Home</title>').replace('Enable JavaScript to open LORI TV.', 'Enable JavaScript to open LORI Home.'));
  await fs.writeFile(path.join(next, 'config.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="urn:lori-tv:home" version="0.1.0" viewmodes="maximized">
   <name>LORI Home</name>
   <icon src="assets/icon.png"></icon>
   <content src="index.html"></content>
   <tizen:content-security-policy>${HOME_CSP}</tizen:content-security-policy>
   <tizen:setting screen-orientation="landscape" context-menu="disable" background-support="disable" encryption="disable" install-location="auto" hwkey-event="enable"></tizen:setting>
   <tizen:application id="${HOME_ID}" package="${HOME_ID.split('.')[0]}" required_version="10.0"></tizen:application>
   <tizen:profile name="tv-samsung"></tizen:profile>
${HOME_PRIVILEGES.map(p => `   <tizen:privilege name="${p}"></tizen:privilege>`).join('\n')}
</widget>
`);
  await fs.rm(homeStage, { recursive: true, force: true }); await fs.rename(next, homeStage);
  return verifyHomeStage();
}

export async function verifyHomeStage() {
  const files = await inventory(homeStage);
  if (JSON.stringify(files) !== JSON.stringify(homeFiles)) throw new Error(`Unexpected/missing home staging files: ${files.join(',')}`);
  const xml = await fs.readFile(path.join(homeStage, 'config.xml'), 'utf8'), js = await fs.readFile(path.join(homeStage, 'app.js'), 'utf8');
  const privileges = [...xml.matchAll(/<tizen:privilege name="([^"]+)"/g)].map(m => m[1]);
  if (JSON.stringify(privileges) !== JSON.stringify(HOME_PRIVILEGES)) throw new Error('Home privileges differ from the approved set.');
  if (!xml.includes(`id="${HOME_ID}"`) || /O12p0Tvvrb\.LORITVProduction"|LoriDv0001"|<access|privilege\/internet/.test(xml)) throw new Error('Home identity is not separate or has network access.');
  if (!xml.includes("connect-src 'none'")) throw new Error('Home must not have network access.');
  for (const marker of ['TEST-NOT-A-SIGNATURE', 'avplay', 'lori-test-clip', 'webapis']) if (js.includes(marker)) throw new Error(`Home bundle carries ${marker}`);
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = await buildHomeStage();
  console.log(`PASS: LORI Home stage (${files.length} files, ${HOME_ID}, connect-src 'none', privileges: application.info/launch, tv.inputdevice). No package/sign/install. app.js ${sha(await fs.readFile(path.join(homeStage, 'app.js'))).slice(0, 8)}`);
}
