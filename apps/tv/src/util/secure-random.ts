// Cryptographically secure randomness for PIN salts, profile ids and credential handles. There is no
// fallback: without Web Crypto getRandomValues the call throws, so callers fail closed (no PIN set, no
// source saved) instead of using a predictable generator. A test forbids the non-crypto Math generator in src/
export type RandomBytes = (n: number) => Uint8Array;

export function secureRandomBytes(n: number, scope: { crypto?: { getRandomValues?: <T extends Uint8Array>(a: T) => T } } = globalThis as never): Uint8Array {
  const c = scope.crypto;
  if (!c || typeof c.getRandomValues !== 'function') throw new Error('SECURE_RANDOM_UNAVAILABLE');
  return c.getRandomValues(new Uint8Array(n));
}

export function secureHex(n: number, bytes: RandomBytes = secureRandomBytes): string {
  return Array.from(bytes(n), b => b.toString(16).padStart(2, '0')).join('');
}

/** Uniform token over `alphabet` by rejection sampling (no modulo bias). */
export function secureToken(length: number, alphabet: string, bytes: RandomBytes = secureRandomBytes): string {
  if (alphabet.length < 2 || alphabet.length > 256) throw new Error('ALPHABET');
  const limit = 256 - (256 % alphabet.length);
  let out = '';
  while (out.length < length) for (const b of bytes(length * 2)) { if (b < limit && out.length < length) out += alphabet[b % alphabet.length]; }
  return out;
}
