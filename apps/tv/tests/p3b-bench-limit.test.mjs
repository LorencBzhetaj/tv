// Package 3B / B4: the Dev-only catalog size limit keeps row members first, trims row keys, and refuses odd values.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
const { limitTmdbDoc, validBenchLimit, BENCH_LIMIT_KEY } = await loadTs('src/content/bench-limit.ts');

test('limit: row members first, then file order; rows keep only kept keys; input not mutated', () => {
  const doc = { schema: 1, works: [{ workKey: 'm:tmdb:1' }, { workKey: 'm:tmdb:2' }, { workKey: 'm:tmdb:3' }], rows: [{ id: 'trending-movies', keys: ['m:tmdb:3', 'm:tmdb:2'] }] };
  const out = limitTmdbDoc(doc, 1);
  assert.deepEqual(out.works.map(w => w.workKey), ['m:tmdb:2']);
  assert.deepEqual(out.rows[0].keys, ['m:tmdb:2']);
  assert.equal(doc.works.length, 3);
  assert.equal(limitTmdbDoc(null, 5), null);
});
test('limit values: integers 50..2000 only', () => {
  for (const v of [50, 500, 2000]) assert.equal(validBenchLimit(v), v);
  for (const v of [49, 2001, 1.5, '500', null, undefined]) assert.equal(validBenchLimit(v), null);
  assert.equal(BENCH_LIMIT_KEY, 'bench/catalogLimit');
});
test('the size key is read only by the Dev entry, never by the production entry', () => {
  const src = f => fs.readFileSync(path.resolve(import.meta.dirname, '..', 'src', f), 'utf8');
  assert.match(src('main-dev.ts'), /BENCH_LIMIT_KEY/);
  assert.doesNotMatch(src('main.ts'), /bench-limit|BENCH_LIMIT_KEY/);
});
