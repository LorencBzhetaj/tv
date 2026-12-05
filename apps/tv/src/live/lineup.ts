// Signed live lineup (Manager → TV; M4/M5). The Manager export `live-lineup.json` is metadata only:
// names, numbers, categories, guide ids and the owner's merge/unmerge decisions. It has NO stream URL
// and NO credential: the TV joins it with streams from its own credential store.
// The lineup travels as a signed publication in the same DEC-10 format as catalogs: control.json carries
// the payload with the file digest, signed ECDSA P-256 (or test-only in dev builds), verified with the
// same trust anchors (catalog-trust verifyPublication). The input is untrusted and parsed with limits.
import { verifyPublication, type TrustAnchors, type VerifiedControl } from '../content/catalog-trust';
import type { ManualMerges } from './channel-merge';
import type { LiveChannelInput } from './live-service';

export const LINEUP_ADDON_ID = 'lori-lineup';
export const LINEUP_FILE = 'live-lineup.json';
export const LINEUP_LIMITS = Object.freeze({ bytes: 4 * 1024 * 1024, channels: 50_000, merges: 5000, members: 16, categories: 500, name: 128 });
const ID = /^[A-Za-z0-9_-]{1,80}$/;

export interface LineupChannel { id: string; sourceId: string; number: number | null; name: string; group: string | null; categoryId: string | null; epgId: string | null }
export interface Lineup { generatedAt: string; channels: LineupChannel[]; manual: ManualMerges; categories: Array<{ id: string; en: string; sq: string; order: number }> }
export type LineupResult = { ok: true; lineup: Lineup; control: VerifiedControl } | { ok: false; reason: string };

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v) ? v : null);

/** Strict parse of the lineup document (after the signature and digest were verified). */
export function parseLineup(text: string): { ok: true; lineup: Lineup } | { ok: false; reason: string } {
  if (text.length > LINEUP_LIMITS.bytes) return { ok: false, reason: 'TOO_LARGE' };
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { return { ok: false, reason: 'NOT_JSON' }; }
  if (!plain(doc) || doc.kind !== 'lori-live-lineup' || (doc.schemaVersion !== 1 && doc.schemaVersion !== 2)) return { ok: false, reason: 'NOT_LINEUP' };
  if (!Array.isArray(doc.channels) || doc.channels.length > LINEUP_LIMITS.channels) return { ok: false, reason: 'CHANNELS_INVALID' };
  const channels: LineupChannel[] = [], ids = new Set<string>();
  for (const c of doc.channels) {
    if (!plain(c) || typeof c.id !== 'string' || !ID.test(c.id) || typeof c.sourceId !== 'string' || !ID.test(c.sourceId) || ids.has(c.id)) return { ok: false, reason: 'CHANNEL_INVALID' };
    const name = str(c.name, LINEUP_LIMITS.name); if (!name) return { ok: false, reason: 'CHANNEL_INVALID' };
    const number = c.number === null || c.number === undefined ? null : Number.isInteger(c.number) && (c.number as number) >= 1 && (c.number as number) <= 99999 ? c.number as number : NaN;
    if (Number.isNaN(number)) return { ok: false, reason: 'CHANNEL_INVALID' };
    ids.add(c.id);
    channels.push({ id: c.id, sourceId: c.sourceId, number, name, group: str(c.group, LINEUP_LIMITS.name), categoryId: typeof c.categoryId === 'string' && ID.test(c.categoryId) ? c.categoryId : null, epgId: str(c.epgId, 128) });
  }
  // Merge decisions referring to unknown channels are dropped, never guessed.
  const rawMerges = Array.isArray(doc.merges) ? doc.merges.slice(0, LINEUP_LIMITS.merges) : [];
  const merges = rawMerges.filter(plain).map(m => ({ head: String(m.head), members: Array.isArray(m.members) ? m.members.filter((x): x is string => typeof x === 'string' && ids.has(x)).slice(0, LINEUP_LIMITS.members - 1) : [] }))
    .filter(m => ids.has(m.head) && m.members.length);
  const unmerged = new Set(Array.isArray(doc.unmerged) ? doc.unmerged.filter((x): x is string => typeof x === 'string' && ids.has(x)).slice(0, LINEUP_LIMITS.merges) : []);
  const categories = (Array.isArray(doc.categories) ? doc.categories.slice(0, LINEUP_LIMITS.categories) : []).filter(plain).flatMap(k => {
    const names = plain(k.names) ? k.names : {};
    const en = str(names.en, LINEUP_LIMITS.name);
    return typeof k.id === 'string' && ID.test(k.id) && en ? [{ id: k.id, en, sq: str(names.sq, LINEUP_LIMITS.name) ?? en, order: Number.isInteger(k.order) ? k.order as number : 0 }] : [];
  });
  return { ok: true, lineup: { generatedAt: typeof doc.generatedAt === 'string' ? doc.generatedAt : '', channels, manual: { merges, unmerged }, categories } };
}

/**
 * Verifies and parses a signed lineup publication.
 * - signature, file set and digest first (no parsing before);
 * - addon id must be the lineup id;
 * - expired or older-than-known sequences are refused (anti-rollback).
 */
export async function importLineup(files: Readonly<Record<string, string>>, trust: TrustAnchors, o: { nowMs: number; lastSequence?: number | null }): Promise<LineupResult> {
  const v = await verifyPublication(files, trust);
  if (!v.ok) return v;
  if (v.control.addonId !== LINEUP_ADDON_ID) return { ok: false, reason: 'ADDON_MISMATCH' };
  if (v.control.validUntil && Date.parse(v.control.validUntil) <= o.nowMs) return { ok: false, reason: 'EXPIRED' };
  if (o.lastSequence != null && v.control.sequence < o.lastSequence) return { ok: false, reason: 'ROLLBACK' };
  const text = files[LINEUP_FILE];
  if (typeof text !== 'string') return { ok: false, reason: 'LINEUP_MISSING' };
  const p = parseLineup(text);
  return p.ok ? { ok: true, lineup: p.lineup, control: v.control } : p;
}

/**
 * Joins the lineup with streams the TV holds itself (credential store / user source).
 * Channels without a stream are left out. Order: number, then name. The Manager guide id becomes the
 * tvg-id, so the EPG ladder finds it in any guide source by priority.
 */
export function joinLineup(lineup: Lineup, stream: (c: LineupChannel) => string | null): { channels: LiveChannelInput[]; manual: ManualMerges } {
  const out: Array<LiveChannelInput & { n: number | null }> = [];
  for (const c of lineup.channels) {
    const url = stream(c);
    if (url) out.push({ id: c.id, name: c.name, url, group: c.categoryId ? lineup.categories.find(k => k.id === c.categoryId)?.en ?? c.group : c.group, tvgId: c.epgId, n: c.number });
  }
  out.sort((a, b) => (a.n ?? 1e9) - (b.n ?? 1e9) || a.name.localeCompare(b.name, 'en'));
  return { channels: out.map(({ n: _n, ...c }) => c), manual: lineup.manual };
}

/** Builds the publication files (used by scripts/sign-lineup.mjs and tests). */
export function buildLineupPublication(lineupText: string, o: { sequence: number; generatedAt: string; validUntil?: string; sha256(t: string): string; sign(payload: string): { scheme: 'test-only' | 'ecdsa-p256-sha256'; keyId: string; value: string } }): Map<string, string> {
  const parsed = parseLineup(lineupText);
  if (!parsed.ok) throw new Error(`LINEUP_${parsed.reason}`);
  if (/https?:\/\//i.test(lineupText.replace(/"logo"\s*:\s*"https:\/\/[^"]*"/g, ''))) throw new Error('LINEUP_CONTAINS_URL');
  if (!Number.isSafeInteger(o.sequence) || o.sequence < 1) throw new Error('SEQUENCE');
  const payload = JSON.stringify({ schemaVersion: 2, addonId: LINEUP_ADDON_ID, policySequence: o.sequence, generatedAt: o.generatedAt, testOnly: false,
    ...(o.validUntil ? { validUntil: o.validUntil } : {}), files: { [LINEUP_FILE]: o.sha256(lineupText) } }) + '\n';
  return new Map([[LINEUP_FILE, lineupText], ['control.json', JSON.stringify({ payload, signature: o.sign(payload) }) + '\n']]);
}

export interface LineupApplied { channels: readonly LiveChannelInput[]; manual: ManualMerges | null; sequence: number | null; scheme: 'test-only' | 'ecdsa-p256-sha256' | null; status: 'applied' | 'none' | 'empty' | `rejected:${string}` }
/**
 * Applies a signed lineup on the TV: verify → anti-rollback against the last accepted sequence → join with
 * the streams the TV holds. Any failure keeps the current channels (never a partial lineup). A lineup that
 * joins to no channel is ignored. The accepted sequence is returned for the caller to persist.
 */
export async function applyLineup(files: Readonly<Record<string, string>> | null, trust: TrustAnchors, o: {
  nowMs: number; lastSequence: number | null; current: readonly LiveChannelInput[];
  /** The stream the TV holds for a lineup channel (its own source / credential store), or null. */
  stream: (c: LineupChannel) => string | null;
}): Promise<LineupApplied> {
  const keep = (status: 'none' | 'empty' | `rejected:${string}`): LineupApplied => ({ channels: o.current, manual: null, sequence: o.lastSequence, scheme: null, status });
  if (!files) return keep('none');
  const r = await importLineup(files, trust, { nowMs: o.nowMs, lastSequence: o.lastSequence });
  if (!r.ok) return keep(`rejected:${r.reason}`);
  const j = joinLineup(r.lineup, o.stream);
  if (!j.channels.length) return keep('empty');
  return { channels: j.channels, manual: j.manual, sequence: r.control.sequence, scheme: r.control.scheme, status: 'applied' };
}
