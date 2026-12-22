import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { syntheticBundle } from '../scripts/build-benchmark-stage.mjs';

test('benchmark synthetic data stays in an independent catalog and has bounded sizes', async () => {
  const window = {};
  vm.runInNewContext(await syntheticBundle(), { window, performance, TextEncoder, TextDecoder, URL });
  assert.deepEqual(Object.keys(window), ['__loriSynthetic']);
  for (const n of [500,1000,2000,5000]) {
    const result = window.__loriSynthetic(n);
    assert.equal(result.synthetic,true);
    assert.equal(result.count,n);
    assert.ok(result.hits > 0 && result.hits <= 60);
  }
  assert.throws(() => window.__loriSynthetic(5001), /BENCH_SIZE/);
});
