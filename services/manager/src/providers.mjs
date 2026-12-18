// Package 3B requirement 3: the provider registry in LORI Manager. The owner records each real provider
// with its written basis and exact origins, activates, deactivates or revokes it, and checks whether its
// server answers. Export writes `provider-registry.json` with a sequence that only grows, for signing like
// the catalog; the TV refuses older sequences and runs a provider only inside its package's origins.
// The entry rules are the TV's own (apps/tv/src/providers/registry.ts), loaded with type stripping.
import path from 'node:path';
import { readJson, writeJsonAtomic } from './fsutil.mjs';
import { InputError } from './validate.mjs';
import { boundedFetchText } from './fetcher.mjs';
import { providerProblems, PROVIDER_KINDS, PROVIDER_BASES } from '../../../apps/tv/src/providers/registry.ts';

export { PROVIDER_KINDS, PROVIDER_BASES };
const HEALTH_KEEP = 20;

export async function createProviderStore(dataDir, { now = Date.now, fetchText = boundedFetchText } = {}) {
  const file = path.join(dataDir, 'providers.json');
  const state = await readJson(file, { v: 1, sequence: 0, providers: [], health: {} });
  state.health ??= {};
  let queue = Promise.resolve();
  const persist = () => { const p = queue.then(() => writeJsonAtomic(file, state)); queue = p.catch(() => {}); return p; };
  const iso = () => new Date(now()).toISOString();
  const find = id => { const p = state.providers.find(x => x.id === id); if (!p) throw new InputError('PROVIDER_NOT_FOUND', 404); return p; };
  const clean = list => (Array.isArray(list) ? [...new Set(list.map(x => (typeof x === 'string' ? x.trim().replace(/\/$/, '') : x)))] : list);

  return {
    list: () => state.providers.map(p => ({ ...p, health: (state.health[p.id] ?? []).slice(-5) })),
    /** Create or update. A change of origins or basis sets the provider back to disabled: it must be activated again. */
    async save(id, body) {
      if (!body || typeof body !== 'object') throw new InputError('BODY_INVALID');
      const prev = state.providers.find(x => x.id === id);
      const next = { id, kind: body.kind ?? prev?.kind, name: typeof body.name === 'string' ? body.name.trim() : prev?.name, status: prev?.status ?? 'disabled',
        basis: body.basis ?? prev?.basis, basisRef: typeof body.basisRef === 'string' ? body.basisRef.trim() : prev?.basisRef,
        apiOrigins: clean(body.apiOrigins ?? prev?.apiOrigins ?? []), mediaOrigins: clean(body.mediaOrigins ?? prev?.mediaOrigins ?? []),
        contentTypes: body.contentTypes ?? prev?.contentTypes, updatedAt: iso() };
      if (prev?.status === 'revoked') throw new InputError('PROVIDER_REVOKED', 409);
      const changedTrust = prev && (prev.basis !== next.basis || prev.basisRef !== next.basisRef || JSON.stringify(prev.apiOrigins) !== JSON.stringify(next.apiOrigins) || JSON.stringify(prev.mediaOrigins) !== JSON.stringify(next.mediaOrigins));
      if (changedTrust) next.status = 'disabled';
      const bad = providerProblems(next); if (bad.length) throw new InputError(`PROVIDER_${bad[0]}`);
      if (prev) Object.assign(prev, next); else { if (state.providers.length >= 100) throw new InputError('PROVIDER_LIMIT', 409); state.providers.push(next); }
      await persist();
      return { provider: { ...next }, statusReset: !!changedTrust };
    },
    /** active / disabled / revoked. Revocation is final for that id. */
    async setStatus(id, status) {
      if (!['active', 'disabled', 'revoked'].includes(status)) throw new InputError('STATUS_INVALID');
      const p = find(id);
      if (p.status === 'revoked') throw new InputError('PROVIDER_REVOKED', 409);
      p.status = status; p.updatedAt = iso(); await persist(); return { ...p };
    },
    /** Health check: one bounded request to the provider's first API origin (SSRF rules of the fetcher apply). */
    async check(id) {
      const p = find(id), target = p.apiOrigins[0] ?? p.mediaOrigins[0];
      if (!target) throw new InputError('PROVIDER_NO_ORIGIN', 409);
      const t0 = now(); let ok = false, code = null;
      try { await fetchText(`${target}/`, { maxBytes: 64 * 1024, timeoutMs: 10000, maxRedirects: 0 }); ok = true; } catch (e) { code = e?.code ?? 'FETCH_FAILED'; }
      const rec = { at: iso(), ok, code, ms: Math.max(0, now() - t0) };
      state.health[id] = [...(state.health[id] ?? []), rec].slice(-HEALTH_KEEP); await persist();
      return rec;
    },
    /** The registry document as the next export would write it (sequence not consumed). */
    preview: () => ({ schemaVersion: 1, kind: 'lori-provider-registry', sequence: state.sequence + 1, generatedAt: iso(), providers: state.providers.map(p => ({ ...p })) }),
    /** Consumes the next sequence; null when there is nothing to publish. */
    async publish() {
      if (!state.providers.length) return null;
      state.sequence += 1; await persist();
      return { schemaVersion: 1, kind: 'lori-provider-registry', sequence: state.sequence, generatedAt: iso(), providers: state.providers.map(p => ({ ...p })) };
    },
  };
}
