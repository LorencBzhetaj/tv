import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { core, context, deviceEvidence, fixture, publicationSetup, until } from './content-fixtures.mjs';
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
  const { publisher, security } = publicationSetup(f);
  const pins = deviceEvidence(f);
  const registry = new core.ProviderRegistry([f.provider], f.data.RightsRecord, [
    ...pins, { ...pins.find(pin => pin.format === 'hls'), reference: 'test:individual', sourceId: source.id },
  ]);
  const state = new core.CatalogState(registry, security);
  const reference = { channelId: source.channelId, url: source.url };
  const evaluate = (policy = context()) =>
    validateLiveMediaEvidence(reference, state.current(policy), registry, policy);
  const publish = (data, sequence, sources = [], policy = context()) =>
    publisher.generate(data, registry, policy, sequence, { providers: [], sources }, until);
  return { ...f, source, observation, publisher, state, evaluate, publish };
}

for (const revocation of ['source', 'grant']) {
  test(`active ${revocation} revocation survives replay, conflicting control and rollback`, async () => {
    const f = setup();
    const a = await f.publish(f.data, 1);
    await f.state.activate(a, context());
    const old = f.state.current(context());
    assert.deepEqual(f.evaluate(), { eligible: true, reasons: [] });

    const next = structuredClone(old);
    if (revocation === 'grant') Object.assign(next.RightsRecord[0], {
      status: 'revoked', revocationRef: 'test:revoked-grant',
    });
    const b = await f.publish(next, 2, revocation === 'source' ? [f.source.id] : []);
    await f.state.activate(b, context());
    assert.equal(f.state.policySequence, 2);
    assert.deepEqual(f.state.snapshot(), b);
    const denied = f.evaluate();
    assert.equal(denied.eligible, false);

    await assert.rejects(f.state.activate(a, context()), /REPLAY_OR_EXPIRED_CONTROL/);
    const conflict = await f.publish(old, 2);
    await assert.rejects(f.state.activate(conflict, context()), /REPLAY_OR_EXPIRED_CONTROL/);
    assert.deepEqual(f.state.snapshot(), b);
    assert.deepEqual(f.evaluate(), denied);

    await f.state.rollback(old, f.publisher, context(), until);
    assert.equal(f.state.policySequence, 3);
    assert.deepEqual(f.evaluate(), denied);
    const active = f.state.current(context());
    assert.ok(f.state.revocations().sources.includes(f.source.id));
    assert.ok(!active.PlaybackSource.some(record => record.id === f.source.id));
    assert.ok(!active.SourceObservation.some(record => record.sourceId === f.source.id));
    if (revocation === 'grant') assert.equal(active.RightsRecord[0].revocationRef, 'test:revoked-grant');
  });
}

test('verified revocation controls eligibility while a corrupt transfer retains last-known-good bytes', async () => {
  const f = setup();
  const a = await f.publish(f.data, 1);
  await f.state.activate(a, context());
  assert.equal(f.evaluate().eligible, true);
  const b = await f.publish(f.data, 2, [f.source.id]);
  b.catalog[0] ^= 1;
  await assert.rejects(f.state.activate(b, context()), /SHARD_DIGEST/);
  assert.deepEqual(f.state.snapshot(), a);
  assert.equal(f.state.policySequence, 2);
  assert.equal(f.evaluate().eligible, false);
});

test('missing active state and expired observations deny eligibility before the catalog lease ends', async () => {
  const f = setup();
  assert.equal(f.state.current(context()), null);
  assert.equal(f.evaluate().eligible, false);
  f.observation.observationExpiresAt = '2026-01-01T00:01:00Z';
  await f.state.activate(await f.publish(f.data, 1), context());
  assert.equal(f.evaluate().eligible, true);
  const expired = { ...context(), now: f.observation.observationExpiresAt };
  assert.ok(f.state.current(expired));
  assert.equal(f.evaluate(expired).eligible, false);
  assert.equal(f.evaluate().eligible, false);
});
