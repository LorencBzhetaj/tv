// Quality menu (roadmap row 6): choices come from the HLS master that the preflight already fetched and
// checked (net/media-preflight). Pure logic; the player UI uses it once DEC-24 lets the TV read remote
// playlists. "Auto" keeps AVPlay's own adaptive switching; a fixed choice reopens that variant (same
// origin, same gate, same preflight). Codecs that failed on this TV (resolver/intelligence) are hidden.
import { codecBlocked, type CodecStats } from '../resolver/intelligence';

export interface HlsVariant { url: string; height: number | null; bandwidth: number; codecs: string[] }
export interface QualityChoice { id: 'auto' | `${number}p`; label: string; url: string | null; bandwidth: number }
export const QUALITY_LIMITS = Object.freeze({ variants: 32, attrs: 1024 });

const ATTR = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;
const FAMILY: Array<[RegExp, string]> = [[/^(avc1|avc3)\./i, 'avc'], [/^(hvc1|hev1)\./i, 'hevc'], [/^av01\./i, 'av1'], [/^vp09\./i, 'vp9'], [/^mp4a\./i, 'aac'], [/^ac-3$/i, 'ac3'], [/^ec-3$/i, 'eac3']];

/** EXT-X-STREAM-INF variants of a master playlist (null when it is not a master). Bounded. */
export function hlsVariants(text: string, base: string): HlsVariant[] | null {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim());
  if (lines[0] !== '#EXTM3U') return null;
  const out: HlsVariant[] = [];
  for (let i = 1; i < lines.length && out.length < QUALITY_LIMITS.variants; i++) {
    const line = lines[i]!;
    if (!line.startsWith('#EXT-X-STREAM-INF:') || line.length > QUALITY_LIMITS.attrs) continue;
    const attrs = new Map<string, string>();
    for (const m of line.slice(18).matchAll(ATTR)) attrs.set(m[1]!, (m[2] ?? '').replace(/^"|"$/g, ''));
    let j = i + 1; while (j < lines.length && (!lines[j] || lines[j]!.startsWith('#'))) j++;
    const ref = lines[j]; if (!ref) break;
    let url: string; try { url = new URL(ref, base).href; } catch { continue; }
    const bandwidth = Number(attrs.get('BANDWIDTH')); if (!Number.isFinite(bandwidth) || bandwidth <= 0) continue;
    const res = /^(\d{2,5})x(\d{2,5})$/.exec(attrs.get('RESOLUTION') ?? '');
    const codecs = (attrs.get('CODECS') ?? '').split(',').map(c => c.trim()).flatMap(c => FAMILY.filter(([re]) => re.test(c)).map(([, f]) => f));
    out.push({ url, height: res ? Number(res[2]) : null, bandwidth, codecs: [...new Set(codecs)] });
    i = j;
  }
  return out;
}

/** Auto first, then one choice per height (best bandwidth that this TV can decode), highest first, within the cap. */
export function qualityChoices(variants: readonly HlsVariant[], o: { codecs?: CodecStats; capHeight?: number | null } = {}): QualityChoice[] {
  const best = new Map<number, HlsVariant>();
  for (const v of variants) {
    if (!v.height || (o.capHeight && v.height > o.capHeight)) continue;
    if (o.codecs && v.codecs.some(c => codecBlocked(o.codecs!, c))) continue;
    const cur = best.get(v.height); if (!cur || v.bandwidth > cur.bandwidth) best.set(v.height, v);
  }
  const fixed = [...best.values()].sort((a, b) => b.height! - a.height!).map(v => ({ id: `${v.height!}p` as const, label: `${v.height!}p`, url: v.url, bandwidth: v.bandwidth }));
  return fixed.length > 1 ? [{ id: 'auto', label: 'Auto', url: null, bandwidth: 0 }, ...fixed] : [];
}
