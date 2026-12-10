// Remote sidecar subtitles (SRT / WebVTT). AVPlay's setExternalSubtitlePath needs a local plain path (S1 H11-3) and
// the Dev build has no filesystem write, so a remote sidecar is fetched by the app, parsed here and rendered by the
// player overlay from the media clock. The file is untrusted: size, cue count and cue text are bounded, markup is
// stripped, and nothing in it is ever interpreted as HTML.

export interface Cue { startMs: number; endMs: number; text: string }
export const SIDECAR_LIMITS = Object.freeze({ maxChars: 512 * 1024, maxCues: 5000, maxCueChars: 300, maxCueMs: 30000 });

const TIME = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})$/;
function ms(t: string): number | null {
  const m = TIME.exec(t.trim()); if (!m) return null;
  const h = Number(m[1] ?? 0), min = Number(m[2]), s = Number(m[3]), frac = Number(m[4]!.padEnd(3, '0'));
  if (min > 59 || s > 59) return null;
  return ((h * 60 + min) * 60 + s) * 1000 + frac;
}

/** Parses SRT or WebVTT text into sorted, bounded cues. Returns null when the input is too large or has no cue. */
export function parseSidecar(input: string): Cue[] | null {
  if (typeof input !== 'string' || input.length > SIDECAR_LIMITS.maxChars) return null;
  const blocks = input.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    const at = lines.findIndex(l => l.includes('-->'));
    if (at < 0 || at > 1) continue;
    const [a, rest] = lines[at]!.split('-->');
    const start = ms(a ?? ''), end = ms((rest ?? '').trim().split(/\s+/)[0] ?? '');
    if (start === null || end === null || end <= start) continue;
    const text = lines.slice(at + 1).join(' ').replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '').replace(/\s+/g, ' ').trim().slice(0, SIDECAR_LIMITS.maxCueChars);
    if (!text) continue;
    cues.push({ startMs: start, endMs: Math.min(end, start + SIDECAR_LIMITS.maxCueMs), text });
    if (cues.length >= SIDECAR_LIMITS.maxCues) break;
  }
  cues.sort((x, y) => x.startMs - y.startMs);
  return cues.length ? cues : null;
}

/** Index of the cue showing at `t` (binary search over start times), or -1. */
export function cueIndexAt(cues: readonly Cue[], t: number): number {
  let lo = 0, hi = cues.length - 1, found = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (cues[mid]!.startMs <= t) { found = mid; lo = mid + 1; } else hi = mid - 1; }
  return found >= 0 && t < cues[found]!.endMs ? found : -1;
}

/** Fetches one sidecar with credentials omitted, a timeout and a size bound; a dropped connection is retried twice. Null on any failure. */
export async function fetchSidecar(url: string, fetcher: (u: string, init: RequestInit) => Promise<Response>, timeoutMs = 8000, retryMs: readonly number[] = [1000, 3000]): Promise<Cue[] | null> {
  for (const wait of retryMs) { const r = await once(url, fetcher, timeoutMs); if (r !== 'network') return r; await new Promise(done => setTimeout(done, wait)); }
  const last = await once(url, fetcher, timeoutMs); return last === 'network' ? null : last;
}
async function once(url: string, fetcher: (u: string, init: RequestInit) => Promise<Response>, timeoutMs: number): Promise<Cue[] | null | 'network'> {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetcher(url, { signal: ctl.signal, credentials: 'omit', redirect: 'error', cache: 'no-store' });
    if (!res.ok) return null;
    if (Number(res.headers.get('content-length') ?? '0') > SIDECAR_LIMITS.maxChars) return null;
    return parseSidecar(await res.text());
  } catch { return 'network'; } finally { clearTimeout(timer); }
}
