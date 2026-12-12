// Catalog trust for LORI static add-on publications (M8; DEC-10 prerequisite). One signed control lists
// every file digest plus policy: sequence (anti-rollback), generatedAt / validUntil (expiry) and
// revokedSourceIds (sticky revocation). Schemes:
//  - 'test-only': accepted ONLY when the build allows it (the development identity);
//  - 'ecdsa-p256-sha256': WebCrypto ECDSA P-256 (S1 2026-12-03 TV probe: ECDSA P-256 verify works,
//    Ed25519 is NotSupported). The signature is base64 IEEE-P1363 (r||s) over the UTF-8 payload. It is
//    accepted only for a keyId in the build's trust anchors; production ships NO anchor until DEC-10
//    approves a key, and a test key is never an anchor.
// The cache keeps the last known good publication, refuses older sequences and expired controls, and
// never forgets a revocation once seen.
import type { KeyValueStore } from '../storage/kv';

export interface VerifiedControl { /** DEC-32 kill switch: user add-ons are allowed only while the signed control says so. */ userAddonsAllowed: boolean; attribution: string[]; addonId: string; sequence: number; generatedAt: string; validUntil: string | null; revokedSourceIds: string[]; testOnly: boolean; scheme: 'test-only' | 'ecdsa-p256-sha256'; payloadDigest: string }
export type ControlResult = { ok: true; control: VerifiedControl } | { ok: false; reason: string };
export interface TrustAnchors { allowTestSignature: boolean; anchors: ReadonlyMap<string, CryptoKey>; sha256(text: string): string; subtle?: SubtleCrypto }

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const iso = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && Number.isFinite(Date.parse(v));
const STABLE_ID = /^[A-Za-z0-9:._~-]{1,200}$/;

function b64(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text) || text.length % 4) return null;
  try { return Uint8Array.from(atob(text), c => c.charCodeAt(0)); } catch { return null; }
}

/** Public key from a JWK (kty EC, crv P-256, x/y only; no private part ever accepted). */
export async function importAnchor(jwk: JsonWebKey, subtle: SubtleCrypto = crypto.subtle): Promise<CryptoKey> {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.x !== 'string' || typeof jwk.y !== 'string' || 'd' in jwk) throw new Error('ANCHOR_INVALID');
  return subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
}

/** Verifies the signed control and every file digest before anything is parsed (AC-ADD-5). */
export async function verifyPublication(files: Readonly<Record<string, string>>, trust: TrustAnchors): Promise<ControlResult> {
  const controlText = files['control.json'];
  if (typeof controlText !== 'string') return { ok: false, reason: 'CONTROL_MISSING' };
  let control: unknown, payload: unknown;
  try { control = JSON.parse(controlText); payload = plain(control) && typeof control.payload === 'string' ? JSON.parse(control.payload) : null; } catch { return { ok: false, reason: 'CONTROL_INVALID' }; }
  if (!plain(control) || !plain(payload) || !plain(payload.files) || typeof payload.addonId !== 'string') return { ok: false, reason: 'CONTROL_INVALID' };
  const payloadText = control.payload as string, signature = control.signature;
  if (!plain(signature)) return { ok: false, reason: 'SIGNATURE_MISSING' };
  let scheme: VerifiedControl['scheme'];
  if (signature.scheme === 'test-only') {
    if (!trust.allowTestSignature) return { ok: false, reason: 'TEST_SIGNATURE_REJECTED' };
    if (signature.value !== 'TEST-NOT-A-SIGNATURE:' + trust.sha256(payloadText)) return { ok: false, reason: 'SIGNATURE_MISMATCH' };
    scheme = 'test-only';
  } else if (signature.scheme === 'ecdsa-p256-sha256') {
    const key = typeof signature.keyId === 'string' ? trust.anchors.get(signature.keyId) : undefined;
    if (!key) return { ok: false, reason: 'SIGNATURE_UNVERIFIED' };
    const sig = typeof signature.value === 'string' ? b64(signature.value) : null;
    if (!sig || sig.length !== 64) return { ok: false, reason: 'SIGNATURE_MISMATCH' };
    const subtle = trust.subtle ?? crypto.subtle;
    const good = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, new TextEncoder().encode(payloadText)).catch(() => false);
    if (!good) return { ok: false, reason: 'SIGNATURE_MISMATCH' };
    scheme = 'ecdsa-p256-sha256';
  } else return { ok: false, reason: 'SIGNATURE_UNVERIFIED' };
  const sequence = payload.policySequence ?? payload.sequence;
  if (!Number.isSafeInteger(sequence) || (sequence as number) < 1) return { ok: false, reason: 'CONTROL_INVALID' };
  if (!iso(payload.generatedAt)) return { ok: false, reason: 'CONTROL_INVALID' };
  const validUntil = payload.validUntil ?? null;
  if (validUntil !== null && (!iso(validUntil) || Date.parse(validUntil) <= Date.parse(payload.generatedAt))) return { ok: false, reason: 'CONTROL_INVALID' };
  // A production signature without an expiry would be valid forever: refused.
  if (scheme !== 'test-only' && validUntil === null) return { ok: false, reason: 'EXPIRY_REQUIRED' };
  const revoked = payload.revokedSourceIds ?? [];
  if (!Array.isArray(revoked) || revoked.length > 5000 || !revoked.every(r => typeof r === 'string' && STABLE_ID.test(r))) return { ok: false, reason: 'CONTROL_INVALID' };
  if (payload.testOnly === true && scheme !== 'test-only') return { ok: false, reason: 'CONTROL_INVALID' };
  // Data-provider attribution (e.g. TMDB's required notice), shown on the TV wherever the catalog is used.
  const attribution = payload.attribution ?? [];
  if (!Array.isArray(attribution) || attribution.length > 5 || !attribution.every(a => typeof a === 'string' && a.length > 0 && a.length <= 200 && !/[\u0000-<>]/.test(a))) return { ok: false, reason: 'CONTROL_INVALID' };
  const listed = payload.files as Record<string, unknown>;
  const present = Object.keys(files).filter(p => p !== 'control.json').sort();
  if (JSON.stringify(present) !== JSON.stringify(Object.keys(listed).sort())) return { ok: false, reason: 'FILE_SET_MISMATCH' };
  for (const p of present) if (listed[p] !== trust.sha256(files[p]!)) return { ok: false, reason: `DIGEST_MISMATCH:${p}` };
  return { ok: true, control: { userAddonsAllowed: payload.userAddonsAllowed === true, attribution: attribution as string[], addonId: payload.addonId, sequence: sequence as number, generatedAt: payload.generatedAt, validUntil, revokedSourceIds: [...new Set(revoked as string[])].sort(), testOnly: payload.testOnly === true, scheme, payloadDigest: trust.sha256(payloadText) } };
}

interface CacheRecord { sequence: number; payloadDigest: string; validUntil: string | null; files: Record<string, string>; revoked: string[] }
export type AcceptResult = { ok: true; control: VerifiedControl; revoked: ReadonlySet<string> } | { ok: false; reason: 'ROLLBACK' | 'REPLAY_CONFLICT' | 'EXPIRED' | 'NOT_YET_VALID' | 'ADDON_MISMATCH' };

/**
 * Last-known-good cache for one add-on. `nowMs` must be trusted time; skew allows small clock error on
 * generatedAt only. Revocations are a union over everything ever accepted (deny wins, never forgotten).
 */
export function createCatalogCache(o: { kv: KeyValueStore; addonId: string; nowMs: () => number; skewMs?: number }) {
  const key = `catalog-trust/${o.addonId}`, skew = o.skewMs ?? 5 * 60_000;
  const read = async () => (await o.kv.get<CacheRecord>(key)) ?? null;
  return {
    async accept(files: Readonly<Record<string, string>>, c: VerifiedControl): Promise<AcceptResult> {
      if (c.addonId !== o.addonId) return { ok: false, reason: 'ADDON_MISMATCH' };
      const now = o.nowMs(), prev = await read();
      if (Date.parse(c.generatedAt) > now + skew) return { ok: false, reason: 'NOT_YET_VALID' };
      if (c.validUntil !== null && Date.parse(c.validUntil) <= now) return { ok: false, reason: 'EXPIRED' };
      if (prev && c.sequence < prev.sequence) return { ok: false, reason: 'ROLLBACK' };
      if (prev && c.sequence === prev.sequence && c.payloadDigest !== prev.payloadDigest) return { ok: false, reason: 'REPLAY_CONFLICT' };
      const revoked = [...new Set([...(prev?.revoked ?? []), ...c.revokedSourceIds])].sort();
      await o.kv.put(key, { sequence: c.sequence, payloadDigest: c.payloadDigest, validUntil: c.validUntil, files: { ...files }, revoked } satisfies CacheRecord);
      return { ok: true, control: c, revoked: new Set(revoked) };
    },
    /** The cached publication while unexpired; null otherwise (the caller shows no Lane A playback). */
    async lastKnownGood(): Promise<{ files: Record<string, string>; sequence: number; revoked: ReadonlySet<string> } | null> {
      const r = await read();
      if (!r || (r.validUntil !== null && Date.parse(r.validUntil) <= o.nowMs())) return null;
      return { files: r.files, sequence: r.sequence, revoked: new Set(r.revoked) };
    },
    async revoked(): Promise<ReadonlySet<string>> { return new Set((await read())?.revoked ?? []); },
  };
}
export type CatalogCache = ReturnType<typeof createCatalogCache>;
