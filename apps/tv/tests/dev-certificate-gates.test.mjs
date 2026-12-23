import test from 'node:test';
import assert from 'node:assert/strict';
import { rootCertificates } from 'node:tls';
import { createHash, generateKeyPairSync, sign, verify, X509Certificate } from 'node:crypto';
import { assessDevRelease, fileDigestMatches, inspectLeaf, signedLeaves } from '../scripts/dev-certificate-gates.mjs';

// Real public test input from the runtime CA bundle. Never an application trust anchor.
const cert = rootCertificates.map(pem => new X509Certificate(pem)).find(c =>
  c.publicKey.asymmetricKeyType === 'rsa' && c.verify(c.publicKey) &&
  Date.parse(c.validFrom) <= Date.now() && Date.parse(c.validTo) >= Date.now());
const infrastructure = { sdk: true, sdb: true, windowsPolicy: true, connection: true };
const positive = Object.fromEntries(assessDevRelease().blockers.map(k => [k, true]));
const report = patch => assessDevRelease({ ...positive, ...patch }, infrastructure);

test('local signing needs a trusted stage and SDK but no TV or post-sign result', () => {
  const offline = { sdk:true, windowsPolicy:true };
  const local = { ...positive, authorSignature:undefined, distributorSignature:undefined,
    duid:undefined, revocation:undefined, authorKeyMatch:undefined, distributorKeyMatch:undefined };
  const r = assessDevRelease(local,offline);
  assert.ok(r.readyForSigning);
  assert.equal(r.readyForInstall,false);
  for (const k of ['revocation','authorKeyMatch','distributorKeyMatch','profile','devIdentity','stageIntegrity','authorPeriod','distributorIdentity'])
    assert.equal(assessDevRelease({...local,[k]:false},offline).readyForSigning,false);
  assert.equal(assessDevRelease(local,{...offline,sdk:false}).readyForSigning,false);
});

test('raw file digests bind exact bytes and exact algorithm identifiers', () => {
  const hash = (alg, value) => createHash(alg).update(value).digest();
  for (const alg of ['sha256','sha512']) {
    const ref = {alg:'http://www.w3.org/2001/04/xmlenc#'+alg,digest:hash(alg,'ok').toString('base64')};
    const check = text => fileDigestMatches(ref,hash('sha256',text).toString('hex'),hash('sha512',text).toString('base64'));
    assert.ok(check('ok'));
    assert.equal(check('changed'),false);
    ref.alg='unknown#'+alg;
    assert.equal(check('ok'),false);
  }
});

test('real certificate self-signature and dates are valid but unrelated leaf is rejected', () => {
  assert.ok(cert.verify(cert.publicKey));
  const xml = '<X509Certificate>' + cert.raw.toString('base64') + '</X509Certificate>';
  const evidence = signedLeaves(() => xml);
  assert.equal(evidence.authorPeriod, true);
  assert.equal(evidence.distributorIdentity, false);
  assert.equal(report(evidence).readyForInstall, false);
});
test('expiry after notAfter is concrete invalidity', () => {
  const expired = inspectLeaf(cert.raw, Date.parse(cert.validTo) + 1);
  assert.equal(report({ authorPeriod: expired.inPeriod }).checks.authorPeriod.status, 'INVALID');
});
test('invalid signature cannot be offset by a successful root diagnostic', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const signature = sign('sha256', Buffer.from('fixture'), privateKey);
  assert.ok(verify('sha256', Buffer.from('fixture'), publicKey, signature));
  const result = report({ authorSignature: verify('sha256', Buffer.from('changed'), publicKey, signature), windowsDistributorRoot: true });
  assert.deepEqual(result.blockers, ['authorSignature']);
  assert.equal(result.readyForInstall, false);
});
test('unrelated ephemeral key fails the leaf key check', () => {
  const {privateKey} = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const leaf = inspectLeaf(cert.raw, Date.now(), privateKey);
  assert.equal(report({ authorKeyMatch:leaf.keyMatches }).checks.authorKeyMatch.status, 'INVALID');
});
test('confirmed revocation blocks despite missing independent chain', () => {
  const r = report({ revocation:false, windowsDistributorRoot:false });
  assert.equal(r.checks.revocation.status, 'INVALID');
  assert.deepEqual(r.blockers,['revocation']);
});
test('unavailable Windows root is diagnostic only', () => {
  const r = report({windowsDistributorRoot:false});
  assert.equal(r.checks.windowsDistributorRoot.status, 'POLICY_WARNING');
  assert.ok(r.readyForInstall);
});
test('missing optional metadata stays unknown or explicitly inapplicable', () => {
  assert.equal(report({}).checks.optionalMetadata.status,'UNVERIFIED');
  assert.equal(report({optionalMetadata:null}).checks.optionalMetadata.status,'NOT_APPLICABLE');
  assert.ok(report({}).readyForInstall);
});
test('missing mandatory evidence cannot be defaulted or passed by a string', () => {
  for (const key of Object.keys(positive)) for (const value of [null, undefined, 'VALID', 1]) {
    const r = report({[key]:value});
    assert.equal(r.checks[key].status, 'UNVERIFIED');
    assert.equal(r.readyForInstall,false);
  }
  assert.equal(report(signedLeaves(() => '')).readyForInstall, false);
});
for (const name of ['sdb','windowsPolicy','sdk','connection']) test(name+' unavailable leaves certificate evidence unchanged', () => {
  const r = assessDevRelease(positive,{...infrastructure,[name]:false});
  assert.deepEqual(r.unavailable,[name]);
  assert.deepEqual(r.checks,report({}).checks);
  assert.equal(r.readyForInstall,false);
});
test('Samsung policy rejection blocks the release without invalidating the author certificate', () => {
  const r = report({platformPolicy:false});
  assert.deepEqual(r.blockers,['platformPolicy']);
  assert.equal(r.checks.authorPeriod.status,'VALID');
  assert.equal(r.readyForInstall,false);
});
