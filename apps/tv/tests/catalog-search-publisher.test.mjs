// Unified catalog, search and the publisher prototype. Fixture evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { loadTs } from './ts-load.mjs';
const c = await loadTs('src/core/index.ts');
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

test('metadata-only titles are never playable; offers make them handoff (AC-DET-4)', () => {
  const entries = c.buildUnifiedCatalog({ locale: 'en',
    laneB: [{ workKey: 'm:tmdb:10331', kind: 'movie', title: 'Night of the Living Dead', year: 1968, posterUrl: null, genres: ['Horror'], candidateCount: 1 }],
    metadataOnly: [
      { workKey: 'm:tmdb:278', kind: 'movie', titles: { en: 'The Shawshank Redemption' }, aliases: [], description: '', year: 1994, genres: ['Drama'], people: ['Tim Robbins'], posterUrl: null, rating: null },
      { workKey: 'm:tmdb:10331', kind: 'movie', titles: { en: 'Duplicate' }, aliases: [], description: '', year: 1968, genres: [], people: ['Duane Jones'], posterUrl: null, rating: null },
      { workKey: 'm:tmdb:999', kind: 'movie', titles: { en: 'Amélie' }, aliases: [], description: '', year: 2001, genres: [], people: [], posterUrl: null, rating: null }],
    offers: [{ workKey: 'm:tmdb:278', appName: 'Netflix', appId: null, url: null, offerType: 'subscription', sourceRef: 't' }] });
  const by = Object.fromEntries(entries.map(e => [e.workKey, e.availability]));
  assert.deepEqual(by, { 'm:tmdb:10331': 'playable', 'm:tmdb:278': 'handoff', 'm:tmdb:999': 'unavailable' });
  const idx = c.createSearchIndex(entries);
  assert.equal(idx.search('amelie').hits[0].entry.workKey, 'm:tmdb:999', 'accent folding (AC-SRCH-1)');
  const r = idx.search('t');
  assert.equal(r.hits[0].entry.availability, 'playable', 'playable before metadata-only (AC-SRCH-6)');
  assert.equal(idx.search('tim robbins').hits[0].entry.workKey, 'm:tmdb:278');
  assert.deepEqual(idx.search('night', 'series').hits, [], 'scopes');
  assert.deepEqual(idx.suggest('ni'), ['Night of the Living Dead']);
});

test('publisher: streams only for rights-approved items; control hashes verify every file (AC-ADD-5)', () => {
  const seed = JSON.parse(fs.readFileSync(new URL('../publisher/seeds/lori-archive.seed.json', import.meta.url), 'utf8'));
  const opts = { policySequence: 1, generatedAt: '2026-12-01T00:00:00Z', userAddonsAllowed: true, includePending: false, sha256: sha, sign: p => ({ scheme: 'test-only', keyId: 'k', value: 'TEST-NOT-A-SIGNATURE:' + sha(p) }) };
  const real = c.buildStaticAddon(seed, opts);
  assert.deepEqual(real.report.published, [], 'nothing streams while rights review is pending');
  assert.ok([...real.files.keys()].every(k => !k.startsWith('stream/')));
  const approved = structuredClone(seed); approved.items[0].rights = { status: 'approved', evidenceRef: 'review:1', license: 'PD' };
  const out = c.buildStaticAddon(approved, opts);
  assert.deepEqual(out.report.published, ['tt0063350']);
  assert.equal(out.report.metadataOnly.find(m => m.id === 'lori:tears-of-steel').reason, 'RIGHTS_PENDING_REVIEW');
  const control = JSON.parse(out.files.get('control.json'));
  for (const [path, body] of out.files) if (path !== 'control.json') assert.equal(c.verifyAddonFile(control, path, body, sha), true, path);
  assert.equal(c.verifyAddonFile(control, 'stream/movie/tt0063350.json', '{"streams":[]}', sha), false, 'tampered file rejected');
  const pending = c.buildStaticAddon(approved, { ...opts, includePending: true });
  assert.ok(pending.report.published.includes('lori:tears-of-steel'), 'MOV is a progressive file; the device decides playability (HW-F1)');
  assert.match(JSON.parse(pending.files.get('manifest.json')).name, /TEST/);
});
