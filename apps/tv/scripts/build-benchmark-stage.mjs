// Run only against a fresh integrated package2 Dev stage in scratch. Never signs or launches.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { root, inventory, sha } from './lib.mjs';
import { DEV_ID, devStage, netProfileRecord, verifyDevStage } from './build-dev-stage.mjs';
import { parseNetProfile } from './net-profile.mjs';

const name = 'LORI TV Benchmark', pkg = 'LoriBm0001', id = pkg + '.LORITVBenchmark';
const output = path.join(root, 'Build', 'benchmark');
function once(text, before, after) {
  assert.equal(text.split(before).length, 2, 'Expected a single build marker: ' + before);
  return text.replace(before, () => after);
}

// No persistent state, candidate URLs or mutation of the app's real catalog.
export async function syntheticBundle() {
  const result = await build({
    stdin: { resolveDir: root, contents: `
      import { createCatalogService } from './src/app/catalog-service';
      import { entryOf, workKeyOf } from './src/sources/user-library';
      window.__loriSynthetic = size => {
        if (![500,1000,2000,5000].includes(size)) throw Error('BENCH_SIZE');
        const entries = Array.from({length:size}, (_, i) => {
          const kind = i % 2 ? 'series' : 'movie';
          return entryOf(kind, workKeyOf(kind, 'benchmark', String(i), null),
            { title:'Synthetic ' + kind + ' ' + i, year:2000, genres:[], description:'', playable:false });
        });
        const start = performance.now();
        const catalog = createCatalogService([{id:'benchmark', entries, candidates:new Map(), report:[]}]);
        const count = catalog.entries.length, built = performance.now();
        const index = catalog.index, indexed = performance.now();
        const hits = index.search('synthetic').hits.length;
        return {synthetic:true, size, count, hits, buildMs:built-start, indexMs:indexed-built, searchMs:performance.now()-indexed};
      };
    ` },
    bundle:true, platform:'browser', target:'chrome130', minify:true, write:false, legalComments:'none'
  });
  return result.outputFiles[0].text;
}

export async function stageBenchmark() {
  const files = await verifyDevStage();
  assert.deepEqual(JSON.parse(await fs.readFile(netProfileRecord,'utf8')),
    parseNetProfile(await fs.readFile(path.join(root,'net-profiles/package2.json'),'utf8')));
  const read = file => fs.readFile(path.join(devStage,file),'utf8');
  assert.equal(JSON.parse(await read('data/index.json')).works.length,453);
  const manifest = once(once(once(await read('config.xml'),
    'id="urn:lori-tv:dev"', 'id="urn:lori-tv:benchmark"'),
    '<name>LORI TV Dev</name>', '<name>'+name+'</name>'),
    'id="'+DEV_ID+'" package="LoriDv0001"', 'id="'+id+'" package="'+pkg+'"');
  const html = once(await read('index.html'), '<title>LORI TV Dev</title>', '<title>'+name+'</title>');
  const app = await read('app.js');
  assert.ok(app.includes('__loriBench') && app.includes('lori-tv.preferences.v1'));
  // Fail on changes to these compiler output markers rather than silently sharing Dev state.
  const runtime = once(once(app, 'selfId:"'+DEV_ID+'"', 'selfId:"'+id+'"'),
    '"lori-tv"', '"lori-tv-benchmark"')
    .replaceAll('lori-tv.preferences.v1','lori-tv-benchmark.preferences.v1')
    .replaceAll('lori-tv.subtitles.v1','lori-tv-benchmark.subtitles.v1');
  const changes = new Map([['app.js',runtime+'\n;'+await syntheticBundle()],['config.xml',manifest],['index.html',html]]);
  const hashes = {};
  await fs.mkdir(output); // Never reuse an old staging directory.
  for (const file of files) {
    const bytes = changes.get(file) ?? await fs.readFile(path.join(devStage,file));
    const dest = path.join(output,file);
    await fs.mkdir(path.dirname(dest), {recursive:true});
    await fs.writeFile(dest,bytes,{flag:'wx'});
    hashes[file] = sha(bytes);
    assert.equal(sha(await fs.readFile(dest)), hashes[file]);
  }
  assert.deepEqual(await inventory(output), files);
  await fs.writeFile(output+'-inventory.json', JSON.stringify(hashes,null,2)+'\n',{flag:'wx'});
  console.log('PASS unsigned benchmark',id,files.length,hashes['app.js']);
}

import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await stageBenchmark();
