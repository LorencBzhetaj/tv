// Independent comparison only. Both inputs MUST already be authenticated by separate verifiers.
// No trust transport, activation, cache migration or authority is enabled by this module.
export interface RegistryCheckpoint {
  scope: string;
  sequence: number;
  controlSha256: string;
  cumulativeDenialsSha256: string;
  validFromMs: number;
  validUntilMs: number;
}

/** Caller supplies a verified authority response, a new challenge per request and the protected
 * enrollment floor. This only compares evidence. No local state can mint an activation lease. */
export function checkRegistryRecovery(local: RegistryCheckpoint | null,
  reply: (RegistryCheckpoint & { challenge: string }) | null, scope: string, now: number,
  challenge: string, floor: number, maxAgeMs: number) {
  if (!reply || !/^[a-f0-9]{64}$/.test(challenge) || challenge !== reply.challenge ||
      !Number.isSafeInteger(floor) || floor < 1 || !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 1) return 'unavailable';
  if (reply.sequence < floor) return 'rollback';
  if (now - reply.validFromMs >= maxAgeMs || reply.validUntilMs - reply.validFromMs > maxAgeMs) return 'stale';
  return compareRegistryCheckpoint(local, reply, scope, now);
}

export function compareRegistryCheckpoint(local: RegistryCheckpoint | null, authority: RegistryCheckpoint | null,
  expectedScope: string, trustedNowMs: number) {
  if (!local || !authority || !expectedScope || !Number.isSafeInteger(trustedNowMs) || trustedNowMs <= 0) return 'unavailable';
  const sha = (s: string) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
  for (const record of [local, authority]) {
    if (record.scope !== expectedScope || !Number.isSafeInteger(record.sequence) || record.sequence < 1 ||
        !sha(record.controlSha256) || !sha(record.cumulativeDenialsSha256)) return 'invalid';
    if (!Number.isSafeInteger(record.validFromMs) || !Number.isSafeInteger(record.validUntilMs) ||
        record.validFromMs <= 0 || trustedNowMs < record.validFromMs || trustedNowMs >= record.validUntilMs) return 'stale';
  }
  if (local.sequence < authority.sequence) return 'rollback';
  if (local.sequence > authority.sequence) return 'unconfirmed';
  return local.controlSha256 === authority.controlSha256 &&
    local.cumulativeDenialsSha256 === authority.cumulativeDenialsSha256 ? 'consistent' : 'conflict';
}
