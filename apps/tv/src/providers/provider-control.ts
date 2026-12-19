// Package 3B: the signed provider registry on the TV (LORI Manager export, DEC-10 publication format).
// It only ever narrows what runs. A provider that the registry switches off or revokes is blocked everywhere it
// could run: owner sources and add-ons on its servers, and catalog files on its media servers. It can never widen
// this package's origins, approve a source for the owner, or make a title playable.
// The last accepted registry is kept and applied before anything connects; an older sequence is refused, and a
// revoked provider stays revoked whatever a later registry says.
import { verifyPublication, type TrustAnchors } from '../content/catalog-trust';
import type { KeyValueStore } from '../storage/kv';
import { applyRegistry, newer, parseRegistry, type ProviderBasis, type ProviderDecision, type ProviderRegistry, type RegistryProvider } from './registry';

export const REGISTRY_ADDON_ID = 'lori-provider-registry', REGISTRY_FILE = 'provider-registry.json';
const KEY = 'providers/registry';
interface Saved { registry: ProviderRegistry; scheme: 'test-only' | 'ecdsa-p256-sha256'; revoked: RegistryProvider[] }
export type ProviderBlock = 'disabled' | 'revoked';
export interface ProviderRow { id: string; name: string; basis: ProviderBasis; decision: ProviderDecision }
export type RegistryStatus = 'none' | 'applied' | 'kept' | `rejected:${string}`;

export async function createProviderControl(o: { kv: KeyValueStore; trust: TrustAnchors; nowMs: () => number; build: { apiOrigins: ReadonlySet<string>; mediaOrigins: ReadonlySet<string> } }) {
  let saved: Saved | null = null, status: RegistryStatus = 'none';
  const raw = await o.kv.get<Saved>(KEY).catch(() => undefined);
  const known = raw ? parseRegistry(raw.registry) : null;
  if (raw && known?.ok && (raw.scheme !== 'test-only' || o.trust.allowTestSignature)) { saved = { registry: known.registry, scheme: raw.scheme, revoked: Array.isArray(raw.revoked) ? raw.revoked : [] }; status = 'kept'; }

  const entries = (): RegistryProvider[] => {
    if (!saved) return [];
    const gone = new Set(saved.revoked.map(p => p.id));
    return [...saved.registry.providers.filter(p => !gone.has(p.id)), ...saved.revoked];
  };
  /** Deny wins: one blocked entry on a server blocks that server, whatever other entries say. */
  function blocked(origin: string, use: 'api' | 'media'): ProviderBlock | null {
    let out: ProviderBlock | null = null;
    for (const p of entries()) {
      if (p.status === 'active' || !(use === 'api' ? p.apiOrigins : p.mediaOrigins).includes(origin)) continue;
      // An owner source may share a CDN with others: its media servers are not blocked, its own server is.
      if (use === 'media' && p.kind !== 'catalog' && p.kind !== 'live') continue;
      if (p.status === 'revoked') return 'revoked';
      out = 'disabled';
    }
    return out;
  }
  return {
    /** Verifies and applies a publication; any failure keeps the registry already in force. */
    async accept(files: Readonly<Record<string, string>> | null): Promise<RegistryStatus> {
      if (!files) return status;
      const v = await verifyPublication(files, o.trust);
      const refuse = (reason: string): RegistryStatus => (status = `rejected:${reason}`);
      if (!v.ok) return refuse(v.reason);
      if (v.control.addonId !== REGISTRY_ADDON_ID) return refuse('ADDON_MISMATCH');
      if (v.control.validUntil && Date.parse(v.control.validUntil) <= o.nowMs()) return refuse('EXPIRED');
      let doc: unknown; try { doc = JSON.parse(files[REGISTRY_FILE] ?? ''); } catch { return refuse('NOT_JSON'); }
      const r = parseRegistry(doc);
      if (!r.ok) return refuse(r.reason);
      if (r.registry.sequence !== v.control.sequence) return refuse('SEQUENCE_MISMATCH');
      if (saved && !newer(saved.registry, r.registry)) {
        if (r.registry.sequence < saved.registry.sequence) return refuse('ROLLBACK');
        return JSON.stringify(r.registry) === JSON.stringify(saved.registry) ? (status = 'applied') : refuse('REPLAY_CONFLICT');
      }
      const ids = new Set(saved?.revoked.map(p => p.id));
      saved = { registry: r.registry, scheme: v.control.scheme, revoked: [...(saved?.revoked ?? []), ...r.registry.providers.filter(p => p.status === 'revoked' && !ids.has(p.id))] };
      await o.kv.put(KEY, saved).catch(() => undefined);
      return (status = 'applied');
    },
    blocked,
    /** The package's media servers that catalog files may still use. */
    mediaAllowed: (origins: ReadonlySet<string>): Set<string> => new Set([...origins].filter(x => !blocked(x, 'media'))),
    rows(): ProviderRow[] {
      if (!saved) return [];
      const list = entries(), by = new Map(applyRegistry({ ...saved.registry, providers: list }, o.build).map(d => [d.id, d.decision]));
      return list.map(p => ({ id: p.id, name: p.name, basis: p.basis, decision: by.get(p.id)! }));
    },
    get status() { return status; },
    get sequence() { return saved?.registry.sequence ?? null; },
    get scheme() { return saved?.scheme ?? null; },
  };
}
export type ProviderControl = Awaited<ReturnType<typeof createProviderControl>>;

/** Publication files for a Manager export (build scripts and tests). */
export function buildRegistryPublication(registryText: string, o: { generatedAt: string; validUntil?: string; sha256(t: string): string; sign(payload: string): { scheme: 'test-only' | 'ecdsa-p256-sha256'; keyId: string; value: string } }): Map<string, string> {
  const r = parseRegistry(JSON.parse(registryText));
  if (!r.ok) throw new Error(`REGISTRY_${r.reason}`);
  const payload = JSON.stringify({ schemaVersion: 2, addonId: REGISTRY_ADDON_ID, policySequence: r.registry.sequence, generatedAt: o.generatedAt, testOnly: false,
    ...(o.validUntil ? { validUntil: o.validUntil } : {}), files: { [REGISTRY_FILE]: o.sha256(registryText) } }) + '\n';
  return new Map([[REGISTRY_FILE, registryText], ['control.json', JSON.stringify({ payload, signature: o.sign(payload) }) + '\n']]);
}
