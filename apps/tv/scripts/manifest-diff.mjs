// M8 / S11 review aid: compares the production and dev package manifests (config.xml) side by side:
// application id, privileges, <access> origins and the CSP directive by directive. Read-only; it builds
// nothing and changes nothing. The production gate (DEC-24) opens only after the owner reviews this diff.
//   node scripts/manifest-diff.mjs [prodConfig] [devConfig]   (defaults: Build/package and Build/dev)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './lib.mjs';

const attr = (tag, name) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
export function readManifest(xml) {
  const app = /<tizen:application\b[^>]*>/.exec(xml)?.[0] ?? '';
  const csp = /<tizen:content-security-policy>([\s\S]*?)<\/tizen:content-security-policy>/.exec(xml)?.[1]?.trim() ?? '';
  const directives = Object.fromEntries(csp.split(';').map(d => d.trim()).filter(Boolean).map(d => { const [k, ...v] = d.split(/\s+/); return [k, v.join(' ')]; }));
  return {
    id: attr(app, 'id'), required: attr(app, 'required_version'),
    privileges: [...xml.matchAll(/<tizen:privilege\s+name="([^"]+)"/g)].map(m => m[1]).sort(),
    access: [...xml.matchAll(/<access\b[^>]*>/g)].map(m => `${attr(m[0], 'origin')}${attr(m[0], 'subdomains') === 'true' ? ' (+subdomains)' : ''}`).sort(),
    csp: directives,
  };
}
export function diffManifests(prod, dev) {
  const rows = [['application id', prod.id, dev.id], ['required_version', prod.required, dev.required]];
  const set = (a, b) => [...new Set([...a, ...b])].sort();
  for (const p of set(prod.privileges, dev.privileges)) rows.push([`privilege ${p.replace('http://tizen.org/privilege/', '')}`, prod.privileges.includes(p) ? 'yes' : '—', dev.privileges.includes(p) ? 'yes' : '—']);
  for (const a of set(prod.access, dev.access)) rows.push([`access ${a}`, prod.access.includes(a) ? 'yes' : '—', dev.access.includes(a) ? 'yes' : '—']);
  for (const d of set(Object.keys(prod.csp), Object.keys(dev.csp))) rows.push([`csp ${d}`, prod.csp[d] ?? '—', dev.csp[d] ?? '—']);
  return rows.map(([what, p, d]) => ({ what, production: p ?? '—', dev: d ?? '—', differs: p !== d }));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [p = path.join(root, 'Build', 'package', 'config.xml'), d = path.join(root, 'Build', 'dev', 'config.xml')] = process.argv.slice(2);
  const rows = diffManifests(readManifest(fs.readFileSync(p, 'utf8')), readManifest(fs.readFileSync(d, 'utf8')));
  console.log('| Item | Production | Dev | |\n|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.what} | \`${r.production}\` | \`${r.dev}\` | ${r.differs ? '**differs**' : ''} |`);
}
