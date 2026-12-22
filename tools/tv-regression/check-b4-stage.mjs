// Offline acceptance of the actual staged catalog against the publisher's original snapshot.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadTs } from '../../apps/tv/tests/ts-load.mjs';
import { devStage, verifyDevStage } from '../../apps/tv/scripts/build-dev-stage.mjs';
import { packPublication } from '../../services/catalog-publisher/src/pack.mjs';

const files = await verifyDevStage();
const original = JSON.parse(await fs.readFile(process.argv[2], 'utf8'));
const text = name => fs.readFile(path.join(devStage, name), 'utf8');
const data = packPublication(original, { image: u => u ? u.replace(/\.(jpg|jpeg|png)$/, '.webp') : null });
assert.equal(data.size, files.filter(n => n.startsWith('data/')).length);
for (const [name, expected] of data) {
  assert.ok(await text('data/' + name) === expected, 'publication mismatch ' + name);
}
for (const file of files.filter(n => /\.(js|html|json|xml|css|txt|srt|svg)$/.test(n))) {
  assert.ok(!/-----BEGIN [A-Z ]*PRIVATE KEY|Bearer\s+[\w.-]{20,}|[?&](api_key|access_token|password)=[^&\s"]+|https?:\/\/[^/\s"']+:[^/\s"']+@/i.test(await text(file)), 'credential pattern in ' + file);
}
const P = await loadTs('src/content/packaged-catalog.ts');
const C = await loadTs('src/app/catalog-service.ts');
const read = P.packagedReader(async name => new Response(await text(name)));
const parsed = P.parsePackagedIndex(await read('index.json'), Date.now());
assert.ok(parsed.ok, parsed.reason);
const catalog = C.createCatalogService([parsed.index.part]);
const feed = P.createPackagedFeed({ read, catalog, index: parsed.index });
assert.equal(catalog.entries.length, original.works.length);
assert.equal(feed.stats.reads, 0);
let seasons = 0, loaded = 0, episodes = 0, specials = 0, longest = 0;
for (const w of original.works) {
  const key = w.workKey;
  assert.ok(await feed.details(key), key);
  assert.equal(catalog.get(key).availability, 'unavailable');
  if (w.kind !== 'series') continue;
  const numbers = catalog.extras(key).seasons.map(s => s.number);
  assert.deepEqual(numbers, w.seasons.map(s => s.number));
  seasons += numbers.length;
  for (const s of w.seasonDetails ?? []) {
    if (!s.episodes?.length) continue;
    assert.ok(await feed.season(key, s.number), key + '/' + s.number);
    const actual = catalog.extras(key).seasons.find(x => x.number === s.number).episodes;
    assert.deepEqual(actual.map(x => x.number), s.episodes.map(x => x.number));
    loaded++;
    episodes += actual.length;
    if (!s.number) specials++;
    longest = Math.max(longest, actual.length);
  }
}
assert.equal(feed.stats.errors, 0);
assert.ok(feed.open() <= P.PACKAGED_LIMITS.details);
console.log('PASS B4', JSON.stringify({ files: files.length, works: original.works.length, seasons, loaded, episodes, specials, longest, ...feed.stats }));
