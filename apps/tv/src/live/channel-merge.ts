// Smart channel merging (M4 Live; competitive research 02, concept only, clean-room TypeScript).
// Playlists often list one channel several times: "Sport 1 HD", "Sport 1 FHD", "SPORT 1 ᴴᴰ", "Sport 1 4K".
// Every channel gets a canonical merge key (normalised name without quality tags). Channels that share
// a key, within one group or across groups, become one canonical channel whose members are quality
// variants.
// - Manual merges and unmerges are kept: automatic runs never change them.
// - Variant choice ranks by declared quality within the user's cap; the other playable members are the
//   ordered fallbacks.
// - Declared quality comes from the NAME and is not a measurement; the player still verifies playback.
// - Merging never makes a channel playable. Every member keeps its own playability from the media gate.

export interface MergeInput { id: string; name: string; group: string | null }
export interface ManualMerges {
  /** Explicit merges: head id → member ids (head included or not). Never rewritten by automatic runs. */
  merges: ReadonlyArray<{ head: string; members: readonly string[] }>;
  /** Channels the user split out: always stay on their own. */
  unmerged: ReadonlySet<string>;
}
export interface ChannelGroup {
  /** Stable canonical identity: `canon:<scope>:<key>` (automatic) or `manual:<head>`; single channels keep `chan:<id>`. */
  canonicalId: string;
  head: string;
  /** Members by declared quality (best first), ties in playlist order. */
  members: string[];
  key: string;
  manual: boolean;
}
export type QualityCap = 'best' | 1080 | 720;
export const MERGE_LIMITS = Object.freeze({ channels: 50_000, members: 16, name: 200 });

const QUALITY_TAG = /\b(2160p?|4k|uhd|hdr|1080[pi]?|fhd|hevc|h\.?265|raw|720p?|hd|576[pi]?|480[pi]?|sd|50\s?fps|60\s?fps)\b/gi;
const NUMBER_WORDS: Readonly<Record<string, string>> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };

/** Declared quality from the name: 4 = 4K/UHD/HDR, 3 = 1080/FHD/HEVC/RAW, 2 = HD/720, 1 = untagged, 0 = SD. */
export function qualityRank(name: string): number {
  const n = name.normalize('NFKC').toLowerCase();
  if (/\b(2160p?|4k|uhd|hdr)\b/.test(n)) return 4;
  if (/\b(1080[pi]?|fhd|hevc|h\.?265|raw)\b/.test(n)) return 3;
  if (/\b(720p?|hd)\b/.test(n)) return 2;
  if (/\b(576[pi]?|480[pi]?|sd)\b/.test(n)) return 0;
  return 1;
}
/** Height cap for a rank (null = unknown/untagged). */
const rankHeight = (r: number) => (r === 4 ? 2160 : r === 3 ? 1080 : r === 2 ? 720 : r === 0 ? 480 : null);

/**
 * Canonical merge key. Steps, in order:
 * - apply the playlist's strip list;
 * - NFKC (turns superscript ᴴᴰ into HD);
 * - drop whole-word quality tags;
 * - turn English number words into digits;
 * - lower-case and keep letters and digits only.
 * An empty key never merges.
 */
export function mergeKey(name: string, strip: readonly string[] = []): string {
  let n = String(name).slice(0, MERGE_LIMITS.name).normalize('NFKC');
  for (const s of strip) if (s) n = n.split(s).join(' ');
  // "+1" (timeshift) channels are different channels: keep the marker so "Sport 1 +1" never joins "Sport 11".
  n = n.replace(/\+\s?1\b/g, ' plus1 ');
  n = n.replace(QUALITY_TAG, ' ').toLowerCase().replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, w => NUMBER_WORDS[w]!);
  return n.replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Groups channels into canonical channels. Deterministic; manual decisions win over automatic ones. */
export function mergeChannels(channels: readonly MergeInput[], o: { acrossGroups?: boolean; manual?: ManualMerges; strip?: readonly string[] } = {}): ChannelGroup[] {
  const list = channels.slice(0, MERGE_LIMITS.channels), order = new Map(list.map((c, i) => [c.id, i])), byId = new Map(list.map(c => [c.id, c]));
  const rank = (id: string) => qualityRank(byId.get(id)?.name ?? '');
  const sortMembers = (ids: string[]) => ids.sort((a, b) => rank(b) - rank(a) || order.get(a)! - order.get(b)!);
  const taken = new Set<string>(), groups: ChannelGroup[] = [];
  for (const m of o.manual?.merges ?? []) {
    const ids = [...new Set([m.head, ...m.members])].filter(id => byId.has(id) && !taken.has(id)).slice(0, MERGE_LIMITS.members);
    if (!ids.includes(m.head) || ids.length < 2) continue;
    ids.forEach(id => taken.add(id));
    const rest = sortMembers(ids.filter(id => id !== m.head));
    groups.push({ canonicalId: `manual:${m.head}`, head: m.head, members: [m.head, ...rest], key: mergeKey(byId.get(m.head)!.name, o.strip), manual: true });
  }
  const buckets = new Map<string, string[]>();
  for (const c of list) {
    if (taken.has(c.id)) continue;
    const key = mergeKey(c.name, o.strip);
    if (!key || o.manual?.unmerged.has(c.id)) { taken.add(c.id); groups.push({ canonicalId: `chan:${c.id}`, head: c.id, members: [c.id], key, manual: false }); continue; }
    const scope = o.acrossGroups ? '*' : (c.group ?? '');
    const b = `${scope}\u0000${key}`;
    (buckets.get(b) ?? buckets.set(b, []).get(b)!).push(c.id);
  }
  for (const [b, ids] of buckets) {
    const [scope, key] = b.split('\u0000') as [string, string];
    const members = sortMembers(ids.slice(0, MERGE_LIMITS.members));
    // Overflow beyond the member bound stays as single channels (never silently dropped).
    for (const extra of ids.slice(MERGE_LIMITS.members)) groups.push({ canonicalId: `chan:${extra}`, head: extra, members: [extra], key, manual: false });
    // The head is the channel listed first, so playlist position does not change when a 4K variant arrives.
    const head = [...ids].sort((a, c) => order.get(a)! - order.get(c)!)[0]!;
    groups.push(members.length > 1 ? { canonicalId: `canon:${scope || '-'}:${key}`, head, members, key, manual: false } : { canonicalId: `chan:${head}`, head, members, key, manual: false });
  }
  return groups.sort((a, b) => order.get(a.head)! - order.get(b.head)!);
}

/** Groups with more than one member (duplicate detection for Manager). */
export const duplicates = (groups: readonly ChannelGroup[]) => groups.filter(g => g.members.length > 1);

/**
 * Playback order for one canonical channel.
 * - Playable members only.
 * - The best declared quality within the cap comes first.
 * - Over-cap members come only after every in-cap one (still better than nothing).
 * - Unknown quality sits between the capped tags.
 */
export function variantOrder(group: ChannelGroup, names: (id: string) => string, playable: (id: string) => boolean, cap: QualityCap = 'best'): string[] {
  const capH = cap === 'best' ? Infinity : cap;
  const ok = group.members.filter(playable);
  const within = (id: string) => { const h = rankHeight(qualityRank(names(id))); return h === null || h <= capH; };
  return [...ok.filter(within), ...ok.filter(id => !within(id))];
}

/** Manual edits: pure functions producing the next ManualMerges (Manager and TV settings). */
export function manualMerge(m: ManualMerges, head: string, members: readonly string[]): ManualMerges {
  const ids = new Set([head, ...members]);
  const merges = m.merges.filter(x => !ids.has(x.head)).map(x => ({ head: x.head, members: x.members.filter(id => !ids.has(id)) }));
  return { merges: [...merges, { head, members: [...ids].filter(id => id !== head) }], unmerged: new Set([...m.unmerged].filter(id => !ids.has(id))) };
}
/** Unmerge a whole group (every member stands alone) or one member. */
export function manualUnmerge(m: ManualMerges, group: ChannelGroup, only?: string): ManualMerges {
  const out = only ? [only] : group.members;
  const merges = m.merges.map(x => (x.head === group.head && !only ? null : { head: x.head, members: x.members.filter(id => !out.includes(id)) })).filter((x): x is { head: string; members: string[] } => !!x && x.members.length > 0);
  return { merges, unmerged: new Set([...m.unmerged, ...out]) };
}
