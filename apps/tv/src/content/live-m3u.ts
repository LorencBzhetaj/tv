import type { CatalogData } from './model.js';
import { normalizeRecord } from './normalization.js';
import { RefreshFailure } from './refresh.js';
import type { ProviderRegistry } from './registry.js';
import { canonicalId, emptyCatalog, publicHttps, validateCatalog } from './validation.js';

export const LIVE_M3U_LIMITS = Object.freeze({
  bytes: 262144,
  entries: 500,
  lineBytes: 2048,
  nameBytes: 256,
});

/** Operator-supplied import context. evidenceRef identifies the import provenance. */
export interface LiveM3uContext {
  registry: ProviderRegistry;
  providerId: string;
  evidenceRef: string;
  language: string;
}

export interface LiveM3uImport {
  catalog: CatalogData;
  streamReferences: ReadonlyArray<{ channelId: string; url: string }>;
}

function invalid(code: string): never {
  const error = new RefreshFailure('invalid-data');
  error.message = code;
  throw error;
}

/**
 * UTF-8, exact #EXTM3U header, LF or CRLF, and two-line entries:
 * #EXTINF:-1 tvg-id="stable-id",Display name
 * https://approved-media-origin/path
 * Empty lines are allowed between entries. Other attributes and directives
 * are unsupported. Stream references are discovery data, not PlaybackSource.
 */
export function parseLiveM3u(input: Uint8Array, context: LiveM3uContext): LiveM3uImport {
  const provider = context.registry.get(context.providerId);
  if (!provider || !['live', 'mixed', 'test'].includes(provider.type)) invalid('M3U_PROVIDER');
  const byteLimit = Math.min(LIVE_M3U_LIMITS.bytes, provider.quotas.maxResponseBytes);
  if (!(input instanceof Uint8Array) || input.byteLength > byteLimit) invalid('M3U_BYTES');

  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input);
  } catch {
    invalid('M3U_UTF8');
  }
  const lines = text.split(/\r?\n/);
  if (lines[0] !== '#EXTM3U') invalid('M3U_HEADER');
  const encoder = new TextEncoder();
  for (const line of lines) {
    if (encoder.encode(line).length > LIVE_M3U_LIMITS.lineBytes ||
        /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(line)) invalid('M3U_LINE');
  }

  const catalog = emptyCatalog();
  const references = new Map<string, string>();
  for (let index = 1; index < lines.length; index++) {
    const line = lines[index];
    if (line === '') continue;
    if (catalog.Channel.length >= LIVE_M3U_LIMITS.entries) invalid('M3U_ENTRIES');
    const match = /^#EXTINF:-1 tvg-id="([A-Za-z0-9][A-Za-z0-9._~-]{0,80})",(.+)$/.exec(line ?? '');
    const providerChannelId = match?.[1];
    const name = match?.[2]?.trim();
    if (!providerChannelId || !name || /[<>]/.test(name) ||
        encoder.encode(name).length > LIVE_M3U_LIMITS.nameBytes) invalid('M3U_METADATA');
    const url = lines[++index];
    if (!publicHttps(url) || !url.startsWith('https://') || /[\s\\?#]/.test(url) ||
        url.slice(8).split('/')[0] !== new URL(url).host ||
        !context.registry.permits(provider.id, url, 'media')) invalid('M3U_URL');

    let channel;
    try {
      channel = normalizeRecord('Channel', {
        schemaVersion: 1,
        id: canonicalId(provider.id, providerChannelId),
        provenance: {
          providerId: provider.id, providerRecordId: providerChannelId,
          attribution: provider.attribution, evidenceRef: context.evidenceRef,
          testOnly: provider.provenance.testOnly,
        },
        providerChannelId, aliases: [], names: { [context.language]: name },
        country: null, languages: [], categoryIds: [], logoArtworkId: null,
        sourceIds: [], epgMappingId: null,
      });
    } catch {
      invalid('M3U_CHANNEL');
    }
    if (references.has(channel.id)) invalid('M3U_DUPLICATE_ID');
    catalog.Channel.push(channel);
    references.set(channel.id, url);
  }
  if (catalog.Channel.length === 0) invalid('M3U_EMPTY');
  catalog.Channel.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const checked = validateCatalog(catalog);
  if (!checked.ok) invalid('M3U_CATALOG');
  return {
    catalog: checked.value,
    streamReferences: catalog.Channel.map(({ id }) => ({ channelId: id, url: references.get(id)! })),
  };
}
