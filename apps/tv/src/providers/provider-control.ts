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
  type Files = Readonly<Record<string, string>>;
  const marker = KEY + '/commit', maxBytes = 2 * 1024 * 1024;
  let proofs: Files[] = [], current: Files | null = null;
  let locked = false, expiry = Infinity;
  const expired = () => !Number.isFinite(o.nowMs()) || o.nowMs() >= expiry;
  const refuse = (reason: string): RegistryStatus => (status = `rejected:${reason}`);
  const lock = (reason: string) => { locked = true; return refuse(reason); };

  // Keep exact signed files. Only authenticated historical denials survive expiry.
  async function authenticate(files: Files) {
    if (!files || typeof files['control.json'] !== 'string' || typeof files[REGISTRY_FILE] !== 'string' ||
        Object.keys(files).length !== 2) throw Error('FILE_SET_MISMATCH');
    const v = await verifyPublication(files, o.trust);
    if (!v.ok) throw Error(v.reason);
    if (v.control.addonId !== REGISTRY_ADDON_ID) throw Error('ADDON_MISMATCH');
    let doc: unknown;
    try { doc = JSON.parse(files[REGISTRY_FILE]!); } catch { throw Error('NOT_JSON'); }
    const r = parseRegistry(doc);
    if (!r.ok) throw Error(r.reason);
    if (r.registry.sequence !== v.control.sequence) throw Error('SEQUENCE_MISMATCH');
    return { registry: r.registry, scheme: v.control.scheme,
      until: v.control.validUntil ? Date.parse(v.control.validUntil) : Infinity };
  }
  const mergeDenials = (prior: RegistryProvider[], registry: ProviderRegistry) => {
    const ids = new Set(prior.map(p => p.id));
    return [...prior, ...registry.providers.filter(p => p.status === 'revoked' && !ids.has(p.id))];
  };
  const digest = (text: string) => o.trust.sha256(text);
  try {
    const raw = await o.kv.get<string>(KEY), expected = await o.kv.get<string>(marker);
    if (raw !== undefined || expected !== undefined) {
      if (typeof raw !== 'string' || raw.length > maxBytes || digest(raw) !== expected) throw Error();
      const chain: Files[] = JSON.parse(raw);
      if (!Array.isArray(chain) || !chain.length || chain.length > 101) throw Error();
      for (const files of chain) {
        const verified = await authenticate(files);
        if (saved && !newer(saved.registry, verified.registry)) throw Error();
        const revoked: RegistryProvider[] = mergeDenials(saved?.revoked ?? [], verified.registry);
        saved = { registry: verified.registry, scheme: verified.scheme, revoked };
        expiry = verified.until;
        current = files;
      }
      proofs = chain.slice(0, -1);
      status = expired() ? 'rejected:EXPIRED' : 'kept';
    }
  } catch { saved = null; current = null; lock('STORAGE_INVALID'); }

  async function apply(files: Files): Promise<RegistryStatus> {
    if (locked) return status;
    let verified;
    try { verified = await authenticate(files); }
    catch (error) { return refuse(error instanceof Error && /^[A-Z0-9_]+(?::provider-registry\.json)?$/.test(error.message) ? error.message : 'INVALID_PUBLICATION'); }
    const { registry, scheme, until } = verified;
    if (!Number.isFinite(o.nowMs()) || until <= o.nowMs()) return refuse('EXPIRED');
    if (saved && !newer(saved.registry, registry)) {
      if (registry.sequence < saved.registry.sequence) return refuse('ROLLBACK');
      if (files[REGISTRY_FILE] !== current?.[REGISTRY_FILE] || files['control.json'] !== current?.['control.json']) return refuse('REPLAY_CONFLICT');
      return (status = 'applied');
    }
    // A prior publication only needs retaining when it introduced new tombstones.
    if (current && saved && saved.registry.providers.some(p => p.status === 'revoked' && saved!.revoked.includes(p))) proofs.push(current);
    const revoked = mergeDenials(saved?.revoked ?? [], registry);
    saved = { registry, scheme, revoked };
    current = files;
    expiry = until;
    const text = JSON.stringify([...proofs, current]);
    // Write the marker first. A torn pair or unverified legacy record blocks all origins.
    // Never expose a relaxation while the commit is outstanding.
    locked = true;
    try {
      if (proofs.length > 100 || text.length > maxBytes) {
        await o.kv.put(marker, 'OVERFLOW');
        return lock('STORAGE_LIMIT');
      }
      const hash = digest(text);
      await o.kv.put(marker, hash);
      await o.kv.put(KEY, text);
      if (await o.kv.get(KEY) !== text || await o.kv.get(marker) !== hash) throw Error();
    } catch {
      // Best effort if the first write failed transiently.
      // A full store can reject even the tiny marker. Removing only our commit
      // marker invalidates the previous snapshot without erasing its evidence.
      try { await o.kv.put(marker, 'INCOMPLETE'); }
      catch { await o.kv.delete(marker).catch(() => undefined); }
      return lock('STORAGE_FAILURE');
    }
    locked = false;
    return (status = 'applied');
  }
  let tail = Promise.resolve();
  const entries = (): RegistryProvider[] => {
    if (!saved) return [];
    const gone = new Set(saved.revoked.map(p => p.id));
    return [...saved.registry.providers.filter(p => !gone.has(p.id)), ...saved.revoked];
  };
  /** Deny wins: one blocked entry on a server blocks that server, whatever other entries say. */
  function blocked(origin: string, use: 'api' | 'media'): ProviderBlock | null {
    let out: ProviderBlock | null = locked || expired() ? 'disabled' : null;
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
    accept(files: Files | null): Promise<RegistryStatus> {
      const copy = files && { ...files };
      const result = tail.then(() => copy ? apply(copy) : status);
      tail = result.then(() => undefined, () => { lock('STORAGE_FAILURE'); });
      return result;
    },
    blocked,
    /** The package's media servers that catalog files may still use. */
    mediaAllowed: (origins: ReadonlySet<string>): Set<string> => new Set([...origins].filter(x => !blocked(x, 'media'))),
    rows(): ProviderRow[] {
      if (!saved || locked || expired()) return [];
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
