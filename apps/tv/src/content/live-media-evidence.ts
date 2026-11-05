import type { Decision, EvaluationContext } from './model.js';
import type { ProviderRegistry } from './registry.js';
import { eligibleProjection, sourceDecision } from './eligibility.js';
import { jsonData, publicHttps, validateCatalog } from './validation.js';

/**
 * Evaluate one untrusted discovery reference against the current, independently
 * provisioned fixture catalog and operator registry. The caller owns freshness
 * of the catalog snapshot and policy context. This function stores no state and
 * cannot detect replay of a whole previously trusted snapshot.
 */
export function validateLiveMediaEvidence(
  reference: unknown,
  fixtureCatalog: unknown,
  registry: ProviderRegistry,
  context: EvaluationContext,
): Decision {
  const deny = (reason: string): Decision => ({ eligible: false, reasons: [reason] });
  if (!context.testOnly) return deny('FIXTURE_CONTEXT_REQUIRED');
  if (!jsonData(reference, 4096) || !reference || typeof reference !== 'object' ||
      Array.isArray(reference) || Object.keys(reference).length !== 2 ||
      !Object.hasOwn(reference, 'channelId') || !Object.hasOwn(reference, 'url')) {
    return deny('INVALID_MEDIA_REFERENCE');
  }
  const { channelId, url } = reference as Record<string, unknown>;
  if (typeof channelId !== 'string' || !publicHttps(url)) return deny('INVALID_MEDIA_REFERENCE');

  const checked = validateCatalog(fixtureCatalog);
  if (!checked.ok) return deny('INVALID_FIXTURE_CATALOG');
  const data = checked.value;
  const channel = data.Channel.find(record => record.id === channelId);
  if (!channel?.provenance.testOnly) return deny('UNKNOWN_FIXTURE_CHANNEL');
  const providerId = channel.provenance.providerId;
  if (!registry.get(providerId)?.provenance.testOnly) return deny('FIXTURE_PROVIDER_REQUIRED');
  const matches = data.PlaybackSource.filter(source => source.channelId === channelId && source.url === url);
  const source = matches[0];
  if (!source || matches.length !== 1 || !channel.sourceIds.includes(source.id) ||
      source.providerId !== providerId || !source.provenance.testOnly) {
    return deny('UNBOUND_OR_AMBIGUOUS_SOURCE');
  }
  if (data.SourceObservation.some(observation => observation.sourceId === source.id &&
      (observation.provenance.providerId !== providerId || !observation.provenance.testOnly))) {
    return deny('UNTRUSTED_OBSERVATION_PROVENANCE');
  }

  // The existing decision checks the newest observation against the exact
  // fingerprint, timestamps, revocations, pinned rights and device profile.
  const decision = sourceDecision(source, data, registry, context);
  if (!decision.eligible) return { eligible: false, reasons: decision.reasons };
  if (!decision.states.individualPlaybackTested) return deny('INDIVIDUAL_DEVICE_EVIDENCE_REQUIRED');
  try {
    const eligible = eligibleProjection(data, registry, context).Channel.some(record =>
      record.id === channelId && record.sourceIds.includes(source.id));
    return eligible ? { eligible: true, reasons: [] } : deny('CHANNEL_NOT_ELIGIBLE');
  } catch {
    return deny('INVALID_FIXTURE_PROJECTION');
  }
}
