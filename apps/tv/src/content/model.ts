export type Status = 'unknown' | 'pass' | 'fail';
export type Use = 'metadata' | 'artwork' | 'epg' | 'media-url' | 'playback';
export interface Territory { worldwide: boolean; countries: string[]; excludedCountries: string[] }
export interface Provenance { providerId: string; providerRecordId: string; attribution: string; evidenceRef: string; testOnly: boolean }
export interface Base { schemaVersion: 1; id: string; provenance: Provenance }
export interface Provider extends Base {
  name: string; contractVersion: string; type: 'live' | 'vod' | 'mixed' | 'metadata' | 'epg' | 'sports' | 'test';
  status: 'active' | 'disabled' | 'revoked'; approvalStatus: 'approved' | 'pending' | 'denied'; authorizationStatus: 'approved' | 'pending' | 'denied';
  origins: { api: string[]; media: string[]; cdn: string[]; artwork: string[] }; capabilities: string[];
  supportedTerritories: Territory | null; categoryIds: string[]; attribution: string;
  authPolicy: 'none' | 'requires-approval'; drmPolicy: 'none' | 'requires-approval'; adPolicy: 'none' | 'provider-native';
  quotas: { requestsPerWindow: number; windowMs: number; concurrency: number; maxResponseBytes: number };
  refreshPolicy: { intervalMs: number; timeoutMs: number; maxRetries: number };
  reviewedAt: string; validUntil: string; rightsRecordIds: string[];
}
export interface RightsRecord extends Base {
  providerId: string; evidenceRef: string; rightsHolder: string; allowedUses: Use[]; territories: Territory | null;
  startsAt: string; expiresAt: string; reviewDueAt: string; status: 'approved' | 'pending' | 'denied' | 'revoked'; revocationRef: string | null;
}
export interface ContentItem extends Base {
  providerIds: string[]; aliases: string[]; kind: 'movie' | 'episode'; titles: Record<string,string>; descriptions: Record<string,string>;
  classification: string | null; categoryIds: string[]; genres: string[]; year: number | null; artworkIds: string[]; sourceIds: string[];
}
export interface Channel extends Base {
  providerChannelId: string; aliases: string[]; names: Record<string,string>; country: string | null; languages: string[];
  categoryIds: string[]; logoArtworkId: string | null; sourceIds: string[]; epgMappingId: string | null;
}
export interface Series extends Base { providerSeriesId: string; aliases: string[]; titles: Record<string,string>; descriptions: Record<string,string>; artworkIds: string[]; seasonIds: string[] }
export interface Season extends Base { seriesId: string; providerSeasonId: string; number: number | null; order: number; episodeIds: string[] }
export interface Episode extends Base { seriesId: string; seasonId: string; providerEpisodeId: string; number: number | null; order: number; contentItemId: string }
export interface PlaybackSource extends Base {
  providerId: string; contentItemId: string | null; channelId: string | null; url: string; format: 'hls' | 'mp4';
  codecs: string[]; container: string; profile: string; rightsRecordId: string; territoryPolicy: Territory | null;
  expiresAt: string; resolvedAt: string; capabilityEvidenceRef: string | null; authPolicy: 'none' | 'requires-approval'; drmPolicy: 'none' | 'requires-approval'; headersPolicy: 'none';
}
export interface SourceObservation extends Base {
  sourceId: string; representationFingerprint: string; observedAt: string; observationExpiresAt: string; resolution: Status; playlist: Status; format: Status;
  deviceProfileStatus: Status; deviceProfileEvidenceRef: string | null; individualDeviceStatus: Status; individualEvidenceRef: string | null; reasonCodes: string[];
}
export interface Programme extends Base {
  providerProgrammeId: string; channelId: string; startsAtUTC: string; endsAtUTC: string; titles: Record<string,string>; descriptions: Record<string,string>;
  timezoneEvidence: string; mappingId: string; revisionRef: string; validUntil: string;
}
export interface Artwork extends Base {
  providerId: string; url: string | null; exportedPath: string | null; mediaType: 'image/png' | 'image/jpeg' | 'image/webp'; width: number; height: number;
  rightsRecordId: string; attribution: string; cachePolicy: 'none' | 'permitted'; republication: boolean; expiresAt: string;
}
export interface CatalogRevision {
  schemaVersion: 1; revisionId: string; generatedAt: string;
  shards: Array<{ path: string; digest: string; bytes: number; required: boolean }>;
  requiredShardPaths: string[]; providerIds: string[]; attribution: string[];
}
export interface CatalogControl {
  schemaVersion: 1; policySequence: number; currentRevision: string; revisionDigest: string; issuedAt: string; validUntil: string;
  revokedProviderIds: string[]; revokedSourceIds: string[]; signingKeyId: string; envelopeVersion: 1;
}
export interface RecordMap { Provider: Provider; RightsRecord: RightsRecord; ContentItem: ContentItem; Channel: Channel; Series: Series; Season: Season; Episode: Episode; PlaybackSource: PlaybackSource; SourceObservation: SourceObservation; Programme: Programme; Artwork: Artwork; CatalogRevision: CatalogRevision; CatalogControl: CatalogControl }
export type RecordKind = keyof RecordMap;
export type DataKind = Exclude<RecordKind,'CatalogRevision' | 'CatalogControl' | 'Provider'>;
export type CatalogData = { [K in DataKind]: RecordMap[K][] };
export interface EvaluationContext { now: string; trustedTime: boolean; country: string | null; testOnly: boolean; revokedProviderIds: readonly string[]; revokedSourceIds: readonly string[] }
export interface Decision { eligible: boolean; reasons: string[] }

// Production algorithm, bootstrap, key rotation and trusted clock remain approval gates.
export interface CatalogSigningPort { purpose: 'test-only'; keyId: string; sign(bytes: Uint8Array): Promise<Uint8Array>; verify(bytes: Uint8Array, signature: Uint8Array): Promise<boolean> }
export interface AdapterContext { signal: AbortSignal; now: string }
export interface ProviderAdapter {
  providerId: string; testOnly: boolean;
  discover(context: AdapterContext): Promise<unknown>;
  metadata(ids: readonly string[], context: AdapterContext): Promise<unknown>;
  observations(ids: readonly string[], context: AdapterContext): Promise<unknown>;
  epg(context: AdapterContext): Promise<unknown>;
  health(context: AdapterContext): Promise<{ status: Status; reasonCodes: string[] }>;
  rights(context: AdapterContext): Promise<unknown>;
}
