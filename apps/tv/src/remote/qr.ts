// Minimal QR Code encoder (ISO/IEC 18004): byte mode, error correction level M, versions 1-6
// (up to 106 bytes), automatic mask choice. Enough for the LORI Remote pairing URL. No network.
const DATA_CW = [0, 16, 28, 44, 64, 86, 108];
const EC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4];

function gfTables(): { exp: Uint8Array; log: Uint8Array } {
  const exp = new Uint8Array(512), log = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) exp[i] = exp[i - 255]!;
  return { exp, log };
}
// Pure, so a build that never calls the encoder drops this module entirely.
const GF = /* @__PURE__ */ gfTables();
const mul = (a: number, b: number): number => (a && b ? GF.exp[GF.log[a]! + GF.log[b]!]! : 0);

/** Reed-Solomon error-correction codewords for `data` (generator roots alpha^0..alpha^(n-1)). */
export function reedSolomon(data: readonly number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    for (let k = 0; k < gen.length; k++) { next[k]! ^= gen[k]!; next[k + 1]! ^= mul(gen[k]!, GF.exp[i]!); }
    gen = next;
  }
  const msg = [...data, ...new Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const c = msg[i]!; if (c) for (let j = 0; j < gen.length; j++) msg[i + j]! ^= mul(gen[j]!, c); }
  return msg.slice(data.length);
}

/** 15-bit format information for level M (format bits 00) and the given mask. */
export function formatBits(mask: number): number {
  const data = (0 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | (rem & 0x3ff)) ^ 0x5412;
}

/** Data plus EC codewords in transmission order (blocks interleaved). */
export function codewords(bytes: Uint8Array, version: number): number[] {
  const cw = DATA_CW[version]!, bits: number[] = [];
  const put = (v: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(0b0100, 4); put(bytes.length, 8); for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cw * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; data.length < cw; pad ^= 0xec ^ 0x11) data.push(pad);
  const nb = BLOCKS[version]!, size = cw / nb, ec = EC_PER_BLOCK[version]!;
  const blocks = Array.from({ length: nb }, (_, b) => data.slice(b * size, (b + 1) * size));
  const ecs = blocks.map(b => reedSolomon(b, ec));
  const out: number[] = [];
  for (let i = 0; i < size; i++) for (const b of blocks) out.push(b[i]!);
  for (let i = 0; i < ec; i++) for (const e of ecs) out.push(e[i]!);
  return out;
}

const MASKS: ReadonlyArray<(r: number, c: number) => boolean> = [
  (r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (_, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

export interface QrMatrix { version: number; size: number; mask: number; dark: boolean[][]; isFunction: boolean[][] }

function base(version: number) {
  const size = 17 + 4 * version;
  const dark = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (r: number, c: number, v: boolean) => { dark[r]![c] = v; fn[r]![c] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cr, cc] of [[3, 3], [3, size - 4], [size - 4, 3]] as const)
    for (let dr = -4; dr <= 4; dr++) for (let dc = -4; dc <= 4; dc++) {
      const r = cr + dr, c = cc + dc, d = Math.max(Math.abs(dr), Math.abs(dc));
      if (r >= 0 && r < size && c >= 0 && c < size) set(r, c, d !== 2 && d !== 4);
    }
  if (version >= 2) { const p = size - 7; for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(p + dr, p + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1); }
  // Reserve both format-information areas and the dark module.
  for (let i = 0; i < 9; i++) if (i !== 6) { set(8, i, false); set(i, 8, false); } // index 6 stays timing
  for (let i = 0; i < 8; i++) { set(8, size - 1 - i, false); set(size - 1 - i, 8, false); }
  return { size, dark, fn };
}

function drawFormat(dark: boolean[][], size: number, mask: number): void {
  const bits = formatBits(mask), bit = (i: number) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) dark[i]![8] = bit(i);
  dark[7]![8] = bit(6); dark[8]![8] = bit(7); dark[8]![7] = bit(8);
  for (let i = 9; i < 15; i++) dark[8]![14 - i] = bit(i);
  for (let i = 0; i < 8; i++) dark[8]![size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) dark[size - 15 + i]![8] = bit(i);
  dark[size - 8]![8] = true;
}

/** The module order data codewords are placed in (zigzag column pairs, skipping the timing column). */
export function dataPositions(size: number, fn: readonly boolean[][]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const c = right - j, r = upward ? size - 1 - v : v;
      if (!fn[r]![c]) out.push([r, c]);
    }
  }
  return out;
}

function penalty(m: boolean[][], size: number): number {
  let score = 0, darkCount = 0;
  const line = (get: (i: number) => boolean) => {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && get(i) === get(i - 1)) run++;
      else { if (run >= 5) score += 3 + run - 5; run = 1; }
    }
    for (let i = 0; i + 11 <= size; i++) {
      const s = Array.from({ length: 11 }, (_, k) => (get(i + k) ? 1 : 0)).join('');
      if (s === '10111010000' || s === '00001011101') score += 40;
    }
  };
  for (let r = 0; r < size; r++) { line(i => m[r]![i]!); line(i => m[i]![r]!); }
  for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) { const v = m[r]![c]; if (v === m[r]![c + 1] && v === m[r + 1]![c] && v === m[r + 1]![c + 1]) score += 3; }
  for (const row of m) for (const v of row) if (v) darkCount++;
  return score + Math.floor(Math.abs((darkCount * 100) / (size * size) - 50) / 5) * 10;
}

export function encodeQr(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const version = DATA_CW.findIndex((cw, v) => v > 0 && bytes.length <= cw - 2);
  if (version < 1) throw new Error('QR_TOO_LONG');
  const { size, dark, fn } = base(version);
  const cws = codewords(bytes, version);
  const positions = dataPositions(size, fn);
  positions.forEach(([r, c], i) => { dark[r]![c] = i < cws.length * 8 ? ((cws[i >>> 3]! >>> (7 - (i & 7))) & 1) === 1 : false; });
  let best: { mask: number; dark: boolean[][]; score: number } | null = null;
  for (let mask = 0; mask < 8; mask++) {
    const m = dark.map(row => [...row]);
    for (const [r, c] of positions) if (MASKS[mask]!(r, c)) m[r]![c] = !m[r]![c];
    drawFormat(m, size, mask);
    const score = penalty(m, size);
    if (!best || score < best.score) best = { mask, dark: m, score };
  }
  return { version, size, mask: best!.mask, dark: best!.dark, isFunction: fn };
}
