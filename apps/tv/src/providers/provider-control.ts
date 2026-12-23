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
  // One commit is three writes: FLOOR says what is coming (sequence, hash, every denial so far), RECORD holds the whole
  // signed chain with its own hash, FLOOR confirms it. Each state in between is recognised at the next start and either
  // finished or released by the same or a newer publication, so a power cut or a failed write never blocks playback for
  // good (2026-12-22), and a denial is on disk before anything else. The older pair (KEY, LEGACY) is only read.
  const LEGACY = KEY + '/commit', RECORD = KEY + '/record', FLOOR = KEY + '/floor', maxBytes = 2 * 1024 * 1024;
  let proofs: Files[] = [], current: Files | null = null;
  let locked = false, expiry = Infinity;
  type Chain = { saved: Saved; proofs: Files[]; current: Files };
  /**
   * Why providers are locked and what would release them. Null: not locked, or nothing here can release it.
   * `fits` is asked about an authenticated, unexpired publication; `denied` stays in force whatever that publication says.
   */
  let recovery: { reload: true } | { reload: false; fits(sequence: number, files: Files): boolean; denied: RegistryProvider[]; base: Chain | null } | null = null;
  const expired = () => !Number.isFinite(o.nowMs()) || o.nowMs() >= expiry;
  const refuse = (reason: string): RegistryStatus => (status = `rejected:${reason}`);
  const lock = (reason: string) => { locked = true; return refuse(reason); };
  const PENDING = 'PENDING:';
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
  const digest = (text: string) => o.trust.sha256(text);
  const mergeDenials = (prior: RegistryProvider[], registry: ProviderRegistry) => {
    const ids = new Set(prior.map(p => p.id));
    return [...prior, ...registry.providers.filter(p => p.status === 'revoked' && !ids.has(p.id))];
  };
  const union = (...lists: RegistryProvider[][]) => { const out: RegistryProvider[] = []; for (const p of lists.flat()) if (!out.some(x => x.id === p.id)) out.push(p); return out; };
  /** Authenticates a stored chain in order. Null when any part of it is not exactly what was once accepted. */
  async function readChain(text: unknown): Promise<(Chain & { until: number }) | null> {
    try {
      if (typeof text !== 'string' || text.length > maxBytes) return null;
      const chain: Files[] = JSON.parse(text);
      if (!Array.isArray(chain) || !chain.length || chain.length > 101) return null;
      const all: Saved[] = [];
      let until = Infinity;
      for (const files of chain) {
        const verified = await authenticate(files), last = all[all.length - 1];
        if (last && !newer(last.registry, verified.registry)) return null;
        all.push({ registry: verified.registry, scheme: verified.scheme, revoked: mergeDenials(last?.revoked ?? [], verified.registry) });
        until = verified.until;
      }
      return { saved: all[all.length - 1]!, proofs: chain.slice(0, -1), current: chain[chain.length - 1]!, until };
    } catch { return null; }
  }
  const useChain = (r: Chain & { until: number }, denied: RegistryProvider[] = []) => {
    saved = { ...r.saved, revoked: union(r.saved.revoked, denied) }; proofs = r.proofs; current = r.current; expiry = r.until;
    locked = false; recovery = null; status = expired() ? 'rejected:EXPIRED' : 'kept';
  };
  /** The floor is local and unsigned, so it is used only to refuse: a sequence to reach and denials to keep. */
  function readFloor(v: unknown): { sequence: number; hash: string; denied: RegistryProvider[] } | null {
    const f = v as { sequence?: unknown; hash?: unknown; denied?: unknown } | null | undefined;
    if (!f || typeof f !== 'object' || !Number.isSafeInteger(f.sequence) || (f.sequence as number) < 1 || typeof f.hash !== 'string' || !Array.isArray(f.denied)) return null;
    const list = f.denied as RegistryProvider[], text = (x: unknown): x is string => typeof x === 'string';
    if (!list.every(p => p && text(p.id) && text(p.name) && text(p.kind) && p.status === 'revoked' && Array.isArray(p.apiOrigins) && p.apiOrigins.every(text) && Array.isArray(p.mediaOrigins) && p.mediaOrigins.every(text))) return null;
    return { sequence: f.sequence as number, hash: f.hash, denied: list };
  }
  const same = (a: Files, b: Files) => a[REGISTRY_FILE] === b[REGISTRY_FILE] && a['control.json'] === b['control.json'];
  /** What a complete chain becomes once `files` is added: the same rule for a commit and for proving an interrupted one. */
  const extend = (base: Chain | null, files: Files): Files[] => {
    if (!base) return [files];
    // A prior publication only needs retaining when it introduced new tombstones.
    const before = new Set(base.proofs.flatMap(f => { try { return (JSON.parse(f[REGISTRY_FILE]!) as ProviderRegistry).providers.filter(p => p.status === 'revoked').map(p => p.id); } catch { return []; } }));
    const added = base.saved.registry.providers.some(p => p.status === 'revoked' && !before.has(p.id));
    return [...(added ? [...base.proofs, base.current] : base.proofs), files];
  };

  async function load(): Promise<void> {
    saved = null; current = null; proofs = []; expiry = Infinity; recovery = null;
    let rec: unknown, flo: unknown, raw: unknown, expected: unknown;
    try { [rec, flo, raw, expected] = [await o.kv.get(RECORD), await o.kv.get(FLOOR), await o.kv.get(KEY), await o.kv.get(LEGACY)]; }
    // Unreadable is not empty: nothing is accepted on top of a state that could not be read.
    catch { lock('STORAGE_INVALID'); recovery = { reload: true }; return; }
    if (rec !== undefined || flo !== undefined) {
      const r = rec as { hash?: unknown; text?: unknown } | null | undefined, floor = readFloor(flo);
      const whole = r && typeof r.text === 'string' && digest(r.text) === r.hash ? await readChain(r.text) : null, hash = String(r?.hash ?? '');
      if (whole && floor && floor.hash === hash) return useChain(whole, floor.denied);
      // The power went after the record was written: it is exactly the announced one, so the commit is finished here.
      if (whole && floor && floor.hash === PENDING + hash && floor.sequence === whole.saved.registry.sequence) {
        useChain(whole, floor.denied);
        await o.kv.put(FLOOR, { ...floor, hash }).catch(() => undefined);
        return;
      }
      // The power went while the older pair was being carried over: that pair is still whole and is the announced state.
      if (rec === undefined && floor && typeof raw === 'string' && floor.hash === PENDING + digest(raw) && digest(raw) === expected) {
        const old = await readChain(raw);
        if (old) { useChain(old, floor.denied); await store(saved!, raw).catch(() => undefined); return; }
      }
      lock('STORAGE_INVALID');
      if (floor) { const need = Math.max(floor.sequence, whole?.saved.registry.sequence ?? 0); recovery = { reload: false, fits: (n, files) => n > need || (n === need && (whole?.saved.registry.sequence !== n || same(files, whole.current))), denied: union(whole?.saved.revoked ?? [], floor.denied), base: whole }; }
      // The floor was withdrawn because a newer publication could not be stored: only a newer one may follow.
      else if (whole && flo === undefined) recovery = { reload: false, fits: n => n > whole.saved.registry.sequence, denied: whole.saved.revoked, base: whole };
      return;
    }
    if (raw === undefined && expected === undefined) return;
    const old = await readChain(raw), hash = typeof raw === 'string' ? digest(raw) : '';
    if (old && hash === expected) {
      useChain(old);
      await store(old.saved, raw as string).catch(() => undefined); // Carried over once; the older pair stays as it was.
      return;
    }
    lock('STORAGE_INVALID');
    if (!old && raw !== undefined) return; // Not authentic: nothing to continue from.
    // Interrupted by an earlier version. Either the publication offered now is exactly the one being written then, or
    // that version recorded that a newer one could not be stored.
    const given = expected === undefined || expected === 'INCOMPLETE';
    recovery = { reload: false, denied: old?.saved.revoked ?? [], base: old, fits: (n, files) => digest(JSON.stringify(extend(old, files))) === expected || (given && !!old && n > old.saved.registry.sequence) };
  }
  async function store(next: Saved, text: string): Promise<void> {
    const hash = digest(text), floorAs = (h: string) => ({ sequence: next.registry.sequence, hash: h, denied: next.revoked });
    await o.kv.put(FLOOR, floorAs(PENDING + hash));
    await o.kv.put(RECORD, { hash, text });
    await o.kv.put(FLOOR, floorAs(hash));
    const back = await o.kv.get<{ text?: unknown }>(RECORD), floor = readFloor(await o.kv.get(FLOOR));
    if (back?.text !== text || floor?.hash !== hash) throw Error();
  }
  await load();

  async function apply(files: Files): Promise<RegistryStatus> {
    if (locked && recovery?.reload) await load();
    if (locked && (!recovery || recovery.reload)) return status;
    const repair = locked && recovery && !recovery.reload ? recovery : null, was = status;
    let verified;
    try { verified = await authenticate(files); }
    catch (error) { const reason = error instanceof Error && /^[A-Z0-9_]+(?::provider-registry\.json)?$/.test(error.message) ? error.message : 'INVALID_PUBLICATION'; return repair ? was : refuse(reason); }
    const { registry, scheme, until } = verified;
    if (!Number.isFinite(o.nowMs()) || until <= o.nowMs()) return repair ? was : refuse('EXPIRED');
    // Locked: only a publication that is provably not behind what this TV had already accepted releases the lock.
    if (repair && !repair.fits(registry.sequence, files)) return was;
    if (!repair && saved && !newer(saved.registry, registry)) {
      if (registry.sequence < saved.registry.sequence) return refuse('ROLLBACK');
      if (!current || !same(files, current)) return refuse('REPLAY_CONFLICT');
      return (status = 'applied');
    }
    const held: Chain | null = repair ? repair.base : saved && current ? { saved, proofs, current } : null;
    const base = held && newer(held.saved.registry, registry) ? held : null;
    const chain = extend(base, files), denied = repair ? repair.denied : saved?.revoked ?? [];
    // Deny first: while the commit is outstanding everything is locked, and its denials already apply.
    saved = { registry, scheme, revoked: mergeDenials(denied, registry) };
    const next = saved, text = JSON.stringify(chain);
    proofs = chain.slice(0, -1); current = files; expiry = until;
    locked = true;
    // Until the commit is confirmed, only this publication or a newer one may finish it.
    recovery = { reload: false, fits: n => n >= registry.sequence, denied: next.revoked, base };
    const pending = () => o.kv.put(FLOOR, { sequence: registry.sequence, hash: PENDING, denied: next.revoked });
    if (proofs.length > 100 || text.length > maxBytes) { await pending().catch(() => undefined); recovery = null; return lock('STORAGE_LIMIT'); }
    try { await store(next, text); }
    catch {
      // The denials must survive a restart although the registry could not be stored. When not even this small note
      // fits, withdrawing the floor keeps the previous registry from being used alone; its evidence stays.
      const announced = readFloor(await o.kv.get(FLOOR).catch(() => undefined))?.sequence === registry.sequence;
      if (!announced) await pending().catch(async () => { await o.kv.delete(FLOOR).catch(() => undefined); await o.kv.delete(LEGACY).catch(() => undefined); });
      return lock('STORAGE_FAILURE');
    }
    locked = false; recovery = null;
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
    /** Online providers are off because the stored registry is damaged or unfinished (not because it says so). */
    get locked() { return locked; },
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
