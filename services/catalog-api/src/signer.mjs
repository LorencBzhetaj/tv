// ECDSA P-256 signer for the catalog update feed (DEC-10 format, as accepted by the TV's
// verifyPublication in apps/tv/src/content/catalog-trust.ts): base64 IEEE-P1363 (r||s) over the UTF-8
// payload text. The private key is read from a file OUTSIDE the repository whose path comes from
// configuration only; there is no default path. Errors are codes: they never contain the key, its path
// or its contents.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';

export const SIGNATURE_SCHEME = 'ecdsa-p256-sha256';
const KEY_ID = /^[A-Za-z0-9._:-]{1,64}$/;

export class SignerError extends Error { constructor(code) { super(code); this.code = code; } }

/** Wraps a P-256 private KeyObject. Refuses any other key type or curve. */
export function createSigner(privateKey, keyId) {
  if (typeof keyId !== 'string' || !KEY_ID.test(keyId)) throw new SignerError('SIGNING_KEY_ID_INVALID');
  if (!(privateKey instanceof crypto.KeyObject) || privateKey.type !== 'private' || privateKey.asymmetricKeyType !== 'ec' || privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new SignerError('SIGNING_KEY_INVALID');
  const publicKey = crypto.createPublicKey(privateKey);
  return Object.freeze({
    keyId,
    sign(payloadText) {
      return { scheme: SIGNATURE_SCHEME, keyId, value: crypto.sign('sha256', Buffer.from(payloadText, 'utf8'), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') };
    },
    /** Public JWK (x/y only) for a TV trust anchor; never the private part. */
    publicJwk() { const { kty, crv, x, y } = publicKey.export({ format: 'jwk' }); return { kty, crv, x, y }; },
  });
}

/** Loads a PKCS#8/SEC1 PEM or a private JWK from `file`. */
export async function loadSigner(file, keyId) {
  if (typeof file !== 'string' || !file) throw new SignerError('SIGNING_KEY_UNCONFIGURED');
  let text;
  try { text = await fs.readFile(file, 'utf8'); } catch { throw new SignerError('SIGNING_KEY_UNREADABLE'); }
  if (text.length > 16 * 1024) throw new SignerError('SIGNING_KEY_INVALID');
  let key;
  try {
    const trimmed = text.trim();
    key = trimmed.startsWith('{') ? crypto.createPrivateKey({ key: JSON.parse(trimmed), format: 'jwk' }) : crypto.createPrivateKey(trimmed);
  } catch { throw new SignerError('SIGNING_KEY_INVALID'); }
  return createSigner(key, keyId);
}
