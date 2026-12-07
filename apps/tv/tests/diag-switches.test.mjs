// M1 bisection switches: inert in every build except a stage built with LORI_DIAG=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadTs } from './ts-load.mjs';
const d = await loadTs('src/diag/switches.ts');

test('diagnostic switches are inert without the diagnostic define, even when the page sets them', () => {
  globalThis.__loriDiagOff = { observer: true, save: true, learn: true, health: true, positionUi: true, labels: true, events: true };
  try {
    assert.equal(d.DIAG_BUILD, false);
    for (const k of ['observer', 'save', 'learn', 'health', 'positionUi', 'labels', 'events']) assert.equal(d.diagOff(k), false);
  } finally { delete globalThis.__loriDiagOff; }
});

test('only the dev stage can define __LORI_DIAG__, and only from LORI_DIAG=1; the production build never does', () => {
  const dev = fs.readFileSync(new URL('../scripts/build-dev-stage.mjs', import.meta.url), 'utf8');
  assert.match(dev, /__LORI_DIAG__: JSON\.stringify\(process\.env\.LORI_DIAG === '1'\)/);
  for (const f of fs.readdirSync(new URL('../scripts/', import.meta.url))) {
    if (f === 'build-dev-stage.mjs') continue;
    assert.doesNotMatch(fs.readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8'), /__LORI_DIAG__/, f);
  }
});
