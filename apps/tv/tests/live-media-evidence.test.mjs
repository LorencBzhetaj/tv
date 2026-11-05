import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { core, context, fixture, deviceEvidence } from './content-fixtures.mjs';
import { root } from '../scripts/lib.mjs';

const bundle = await build({
  entryPoints: [root + '/src/content/live-media-evidence.ts'],
  bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false,
});
const { validateLiveMediaEvidence } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);

function setup() {
  const f = fixture();
  const source = f.data.PlaybackSource.find(record => record.format === 'hls');
  const observation = f.data.SourceObservation.find(record => record.sourceId === source.id);
  observation.individualDeviceStatus = 'pass';
  observation.individualEvidenceRef = 'test:individual';
  const profiles = deviceEvidence(f);
  const evidence = [...profiles, {
    ...profiles.find(record => record.format === 'hls'),
    reference: 'test:individual', sourceId: source.id,
  }];
  const registry = new core.ProviderRegistry([f.provider], f.data.RightsRecord, evidence);
  const reference = { channelId: source.channelId, url: source.url };
  const decide = (policy = context(), pins = registry) =>
    validateLiveMediaEvidence(reference, f.data, pins, policy);
  return { ...f, source, observation, reference, profiles, evidence, decide };
}

test('independently pinned fixture evidence grants a deterministic decision without mutation', () => {
  const f = setup();
  const before = structuredClone(f.data);
  assert.deepEqual(f.decide(), { eligible: true, reasons: [] });
  assert.deepEqual(f.decide(), f.decide());
  assert.deepEqual(f.data, before);
  assert.equal(f.decide({ ...context(), testOnly: false }).eligible, false);
});

test('URL changes invalidate both the reference and its old technical evidence', () => {
  const f = setup();
  f.source.url = 'https://media.example.org/changed.m3u8';
  assert.deepEqual(f.decide().reasons, ['UNBOUND_OR_AMBIGUOUS_SOURCE']);
  f.reference.url = f.source.url;
  assert.ok(f.decide().reasons.includes('MISSING_FRESH_OBSERVATION'));
  f.observation.representationFingerprint = core.sourceFingerprint(f.source);
  assert.deepEqual(f.decide().reasons, ['INDIVIDUAL_DEVICE_EVIDENCE_REQUIRED']);
});

test('media representation changes invalidate technical evidence', () => {
  const f = setup();
  f.source.codecs = ['hvc1', 'mp4a'];
  assert.ok(f.decide().reasons.includes('MISSING_FRESH_OBSERVATION'));
});

test('rejects expired, future and pre-resolution observations', () => {
  const f = setup();
  assert.ok(f.decide({ ...context(), now: f.observation.observationExpiresAt }).reasons.includes('MISSING_FRESH_OBSERVATION'));
  f.observation.observedAt = '2026-01-01T00:00:01Z';
  assert.ok(f.decide().reasons.includes('MISSING_FRESH_OBSERVATION'));
  f.source.resolvedAt = '2026-01-01T00:00:02Z';
  assert.ok(f.decide({ ...context(), now: f.source.resolvedAt }).reasons.includes('MISSING_FRESH_OBSERVATION'));
});

test('rejects revoked source, provider and pinned grant', () => {
  const f = setup();
  assert.ok(f.decide({ ...context(), revokedSourceIds: [f.source.id] }).reasons.includes('SOURCE_REVOKED'));
  assert.ok(f.decide({ ...context(), revokedProviderIds: [f.provider.id] }).reasons.includes('PROVIDER_REVOKED'));
  Object.assign(f.data.RightsRecord[0], { status: 'revoked', revocationRef: 'test:revoked' });
  assert.ok(f.decide().reasons.includes('RIGHTS_NOT_APPROVED'));
});

test('new failure supersedes an older pass and equal-time observations fail closed', () => {
  const f = setup();
  const later = { ...f.observation, ...f.base('later'), observedAt: '2026-01-01T00:00:01Z', resolution: 'fail' };
  f.data.SourceObservation.push(later);
  const policy = { ...context(), now: later.observedAt };
  assert.ok(f.decide(policy).reasons.includes('SOURCE_NOT_REACHABLE'));
  f.data.SourceObservation.push({ ...f.observation, ...f.base('replay'), observedAt: later.observedAt });
  assert.ok(f.decide(policy).reasons.includes('AMBIGUOUS_OBSERVATION'));
});

test('rejects cross-provider observations and conflicting source identities', () => {
  const f = setup();
  const other = fixture('test-other');
  f.data.SourceObservation.push({ ...f.observation, ...other.base('foreign-observation') });
  assert.deepEqual(f.decide().reasons, ['UNTRUSTED_OBSERVATION_PROVENANCE']);
  f.data.SourceObservation.pop();
  f.data.PlaybackSource.push({ ...f.source, ...f.base('second-source') });
  assert.deepEqual(f.decide().reasons, ['UNBOUND_OR_AMBIGUOUS_SOURCE']);
  f.data.PlaybackSource.push(structuredClone(f.source));
  assert.deepEqual(f.decide().reasons, ['INVALID_FIXTURE_CATALOG']);
});

test('discovery and unpinned grants cannot enable playback', () => {
  const f = setup();
  const catalog = core.emptyCatalog();
  catalog.Channel.push({ ...f.data.Channel[0], sourceIds: [], logoArtworkId: null });
  const registry = new core.ProviderRegistry([f.provider], [], f.evidence);
  assert.equal(validateLiveMediaEvidence(f.reference, catalog, registry, context()).eligible, false);
  assert.ok(f.decide(context(), registry).reasons.includes('UNREGISTERED_RIGHTS'));
});

test('requires both registered Samsung profile and individual source evidence', () => {
  const f = setup();
  const pins = evidence => new core.ProviderRegistry([f.provider], f.data.RightsRecord, evidence);
  assert.ok(f.decide(context(), pins([])).reasons.includes('DEVICE_PROFILE_NOT_VALIDATED'));
  assert.deepEqual(f.decide(context(), pins(f.profiles)).reasons, ['INDIVIDUAL_DEVICE_EVIDENCE_REQUIRED']);
});

test('rejects malformed references without executing accessors', () => {
  const f = setup();
  const registry = new core.ProviderRegistry([f.provider]);
  for (const input of [
    null, [], { ...f.reference, url: 'file:///private' }, { ...f.reference, eligible: true },
    { ...f.reference, get url() { assert.fail('getter executed'); } },
  ]) {
    assert.deepEqual(validateLiveMediaEvidence(input, f.data, registry, context()).reasons, ['INVALID_MEDIA_REFERENCE']);
  }
});
