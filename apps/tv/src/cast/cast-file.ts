// LORI Cast 07B: Gallery / Local File (docs/LORI_CAST_GALLERY_ARCHITECTURE.md, option B). PREPARATION ONLY.
// This module holds the TV-side contract and its checks; there is NO transport here. The WebRTC
// DataChannel path is built only after feasibility tests F1–F6 and a separate networking approval
// (DEC-24). Nothing in the app calls this yet.
//  - The phone offers ONE chosen file: name, size, MIME (and optional duration). No path, no gallery listing.
//  - The TV refuses kids profiles, a second transfer, oversize/overlong files and unknown types, and
//    otherwise asks on screen ("Play 'clip.mp4' from Pixel? 312 MB") before any byte is accepted.
//  - Received bytes are counted against the declared size and the TV limit; the first bytes must be
//    an MP4/MOV `ftyp` box. Nothing is written to TV storage; buffers are dropped on stop/Back/hide/error.

export const CAST_FILE_LIMITS = Object.freeze({ bytes: 1024 * 1024 * 1024, durationS: 3 * 3600, name: 80, signalBytes: 16 * 1024, offerTtlMs: 60_000 });
export const CAST_FILE_MIME = Object.freeze(['video/mp4', 'video/quicktime'] as const);
export type CastFileMime = (typeof CAST_FILE_MIME)[number];
export interface CastFileOffer { name: string; size: number; mime: CastFileMime; durationS: number | null }

const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Strict parse of a relayed offer. A name never carries a path: anything after the last slash/backslash is kept. */
export function parseCastFileOffer(raw: unknown): { ok: true; offer: CastFileOffer } | { ok: false; reason: 'SHAPE' | 'NAME' | 'SIZE' | 'MIME' | 'DURATION' } {
  if (!plain(raw) || raw.type !== 'cast-file') return { ok: false, reason: 'SHAPE' };
  const keys = Object.keys(raw).sort().join(',');
  if (keys !== 'mime,name,size,type' && keys !== 'durationS,mime,name,size,type') return { ok: false, reason: 'SHAPE' };
  if (typeof raw.name !== 'string') return { ok: false, reason: 'NAME' };
  const base = raw.name.split(/[\\/]/).pop()!.normalize('NFC').trim();
  if (!base || [...base].length > CAST_FILE_LIMITS.name || UNSAFE.test(base) || base === '.' || base === '..') return { ok: false, reason: 'NAME' };
  if (!Number.isSafeInteger(raw.size) || (raw.size as number) < 1) return { ok: false, reason: 'SIZE' };
  if (!CAST_FILE_MIME.includes(raw.mime as CastFileMime)) return { ok: false, reason: 'MIME' };
  let durationS: number | null = null;
  if (raw.durationS !== undefined) {
    if (typeof raw.durationS !== 'number' || !Number.isFinite(raw.durationS) || raw.durationS < 0) return { ok: false, reason: 'DURATION' };
    durationS = Math.round(raw.durationS);
  }
  return { ok: true, offer: { name: base, size: raw.size as number, mime: raw.mime as CastFileMime, durationS } };
}

export type CastFileDecision =
  | { kind: 'confirm'; name: string; sizeLabel: string; from: string }
  | { kind: 'refuse'; reason: 'KIDS_PROFILE' | 'BUSY' | 'TOO_LARGE' | 'TOO_LONG' | 'NOT_PAIRED' };

/** What the TV does with a parsed offer. It never accepts without the on-screen confirmation. */
export function castFileDecision(offer: CastFileOffer, ctx: { paired: boolean; phoneName: string; kids: boolean; busy: boolean; maxBytes?: number }): CastFileDecision {
  if (!ctx.paired) return { kind: 'refuse', reason: 'NOT_PAIRED' };
  if (ctx.kids) return { kind: 'refuse', reason: 'KIDS_PROFILE' };
  if (ctx.busy) return { kind: 'refuse', reason: 'BUSY' };
  if (offer.size > Math.min(ctx.maxBytes ?? CAST_FILE_LIMITS.bytes, CAST_FILE_LIMITS.bytes)) return { kind: 'refuse', reason: 'TOO_LARGE' };
  if (offer.durationS !== null && offer.durationS > CAST_FILE_LIMITS.durationS) return { kind: 'refuse', reason: 'TOO_LONG' };
  return { kind: 'confirm', name: offer.name, sizeLabel: sizeLabel(offer.size), from: ctx.phoneName };
}

export function sizeLabel(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** MP4/MOV signature: a box of size ≥ 8 whose type at offset 4 is `ftyp` (QuickTime files may start with `wide`/`free`/`mdat` + later ftyp; those are refused here and need a full receive). */
export function isMp4Family(head: Uint8Array): boolean {
  if (head.length < 12) return false;
  const size = ((head[0]! << 24) | (head[1]! << 16) | (head[2]! << 8) | head[3]!) >>> 0;
  return (size === 1 || size >= 8) && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70;
}

/**
 * Bounded receive accounting for one accepted transfer. The first chunk must carry the signature;
 * the total may never exceed the declared size; `drop()` forgets everything (stop, Back, hide, error).
 */
export function createReceiveBudget(offer: CastFileOffer) {
  let received = 0, state: 'receiving' | 'complete' | 'failed' | 'dropped' = 'receiving', failure: string | null = null;
  return {
    accept(chunk: Uint8Array): 'ok' | 'complete' | 'refused' {
      if (state !== 'receiving') return 'refused';
      if (received === 0 && !isMp4Family(chunk)) { state = 'failed'; failure = 'SIGNATURE'; return 'refused'; }
      if (received + chunk.length > offer.size) { state = 'failed'; failure = 'OVER_DECLARED_SIZE'; return 'refused'; }
      received += chunk.length;
      if (received === offer.size) { state = 'complete'; return 'complete'; }
      return 'ok';
    },
    drop(): void { if (state === 'receiving' || state === 'complete') state = 'dropped'; received = 0; },
    get state() { return state; },
    get failure() { return failure; },
    get received() { return received; },
    get progress() { return offer.size ? received / offer.size : 0; },
  };
}
