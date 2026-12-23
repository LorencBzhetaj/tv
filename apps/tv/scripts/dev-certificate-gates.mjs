// Dev release evidence only. No SDK invocation, installation or trust-store writes.
import { X509Certificate } from 'node:crypto';

// Public leaf fingerprints from the approved historical signing reference.
const pins = {
  author: 'ABDC3886FF405BF7B9A91AA5036ADFCEE6991814D73C1FE2D562AE4F10C3A0B7',
  distributor: 'F6DB2FBE50A025C793E7D97084A5254180C1BDB8FD331C40C6BD180B7D253996',
};

// Only a definitive mismatch is negative evidence. A missing file or failed tool
// supplies no result. These checks do not establish trust in a certificate chain.
export function inspectLeaf(der, now = Date.now(), privateKey) {
  const result = {};
  if (!der) return result;
  try {
    const leaf = new X509Certificate(der);
    result.fingerprint = leaf.fingerprint256.replaceAll(':', '');
    const from = Date.parse(leaf.validFrom), until = Date.parse(leaf.validTo);
    if ([from, until, now].every(Number.isFinite)) result.inPeriod = from <= now && now <= until;
    if (privateKey) result.keyMatches = leaf.checkPrivateKey(privateKey);
  } catch { /* unavailable evidence stays unknown */ }
  return result;
}

export function leafEvidence(read) {
  const evidence = {};
  for (const role of Object.keys(pins)) {
    const leaf = inspectLeaf(read(role));
    if (leaf.fingerprint) evidence[role + 'Identity'] = leaf.fingerprint === pins[role];
    evidence[role + 'Period'] = leaf.inPeriod;
  }
  return evidence;
}

export function signedLeaves(read) {
  return leafEvidence(role => {
    const xml = read(role === 'author' ? 'author-signature.xml' : 'signature1.xml');
    const first = /<X509Certificate>([^<]+)<\/X509Certificate>/.exec(xml)?.[1];
    return first && Buffer.from(first, 'base64');
  });
}

// Raw file references only. Transform and in-document validation still require XMLDSig.
export function fileDigestMatches(ref, sha256Hex, sha512Base64) {
  if (ref.alg === 'http://www.w3.org/2001/04/xmlenc#sha256')
    return /^[0-9a-f]{64}$/i.test(sha256Hex) && ref.digest === Buffer.from(sha256Hex,'hex').toString('base64');
  return ref.alg === 'http://www.w3.org/2001/04/xmlenc#sha512' &&
    /^[A-Za-z0-9+/]{86}==$/.test(sha512Base64) && ref.digest === sha512Base64;
}

// Only boolean results from the corresponding trusted checks are admissible.
// Do not pass raw package fields, CLI flags or transport errors as verdicts.
const groups = {
  SAMSUNG_REQUIRED: ['authorPeriod','distributorPeriod','authorSignature','distributorSignature','duid','platformPolicy'],
  SECURITY_REQUIRED: ['referenceDigests','authorKeyMatch','distributorKeyMatch','revocation','deviceIdentity','dataPreservation'],
  PROJECT_POLICY: ['profile','authorIdentity','distributorIdentity','stageIntegrity','devIdentity','rollback'],
  OPTIONAL_DIAGNOSTIC: ['windowsDistributorRoot','optionalMetadata'],
};

// The SDK proves key possession by signing. Device and post-sign evidence
// cannot be prerequisites for creating a local, quarantined WGT.
export function assessDevRelease(evidence = {}, infrastructure = {}) {
  const checks = {};
  const blockers = [];
  for (const [category, names] of Object.entries(groups)) {
    for (const name of names) {
      const value = Object.hasOwn(evidence, name) ? evidence[name] : undefined;
      const optional = category === 'OPTIONAL_DIAGNOSTIC';
      const status = value === true ? 'VALID' : value === false ? (optional ? 'POLICY_WARNING' : 'INVALID')
        : optional && value === null ? 'NOT_APPLICABLE' : 'UNVERIFIED';
      checks[name] = { category, status };
      if (!optional && status !== 'VALID') blockers.push(name);
    }
  }
  const unavailable = ['sdk','sdb','windowsPolicy','connection'].filter(k => infrastructure[k] !== true);
  const signingBlockers = blockers.filter(k =>
    ['authorPeriod','distributorPeriod','authorIdentity','distributorIdentity',
      'profile','stageIntegrity','devIdentity'].includes(k) ||
    (['authorKeyMatch','distributorKeyMatch','revocation'].includes(k) && checks[k].status === 'INVALID'));
  const readyForSigning = !signingBlockers.length && infrastructure.sdk === true && infrastructure.windowsPolicy === true;
  return { checks, signingBlockers, readyForSigning, blockers, unavailable,
    readyForInstall: !blockers.length && !unavailable.length };
}
