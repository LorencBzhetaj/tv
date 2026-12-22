// Offline B6 migration boundary. Never activate or import unauthenticated legacy data.
import { verifyPublication, type TrustAnchors } from '../content/catalog-trust';
import { REGISTRY_ADDON_ID, REGISTRY_FILE } from './provider-control';
import { parseRegistry } from './registry';
import { checkRegistryRecovery, type RegistryCheckpoint } from './registry-checkpoint';

type ProtectedHead = Pick<RegistryCheckpoint,'sequence'|'controlSha256'|'cumulativeDenialsSha256'> & {
  checkedAt: number; denials: string[];
};
export interface RecoveryPorts {
  scope: string;
  authorityKey: CryptoKey;
  registryTrust: TrustAnchors;
  trustedTime(): number | null;
  request(challenge: string, signal: AbortSignal): Promise<{ body: string; signature: Uint8Array<ArrayBuffer> }>;
  // Independent protected storage. CAS must atomically retain the chain, floor and all denials.
  read(scope: string): Promise<ProtectedHead>;
  commit(scope: string, expected: ProtectedHead, next: ProtectedHead, chain: string): Promise<boolean>;
  readChain(scope: string): Promise<string>;
}
const maxAge = 60000;
const hex = (bytes: Uint8Array) => Array.from(bytes, x => x.toString(16).padStart(2,'0')).join('');

export async function recoverRegistry(chain: string, ports: RecoveryPorts, signal: AbortSignal) {
  try {
    const {scope, registryTrust:trust, authorityKey:key} = ports;
    if (!scope || scope.length > 128 || signal.aborted || chain.length > 2097152 ||
        new TextEncoder().encode(chain).length > 2097152 || trust.allowTestSignature ||
        key.type !== 'public' || key.algorithm.name !== 'ECDSA' ||
        (key.algorithm as EcKeyAlgorithm).namedCurve !== 'P-256') return false;
    const history = JSON.parse(chain);
    if (!Array.isArray(history) || !history.length || history.length > 101) return false;
    const floor = await ports.read(scope);
    const hashSet = (values: string[]) => trust.sha256(JSON.stringify(values));
    if (!Number.isSafeInteger(floor.checkedAt) || floor.checkedAt <= 0 ||
        hashSet(floor.denials) !== floor.cumulativeDenialsSha256) return false;
    const denied = new Set<string>();
    let head: RegistryCheckpoint | null = null;
    for (const files of history) {
      if (signal.aborted || Object.keys(files).length !== 2 ||
          typeof files[REGISTRY_FILE] !== 'string' || typeof files['control.json'] !== 'string') return false;
      const result = await verifyPublication(files, trust);
      if (!result.ok) return false;
      const c = result.control, doc = parseRegistry(JSON.parse(files[REGISTRY_FILE]));
      if (!doc.ok || c.testOnly || c.scheme !== 'ecdsa-p256-sha256' || c.addonId !== REGISTRY_ADDON_ID ||
          c.sequence !== doc.registry.sequence || c.sequence <= (head?.sequence ?? 0) ||
          !c.validUntil || c.generatedAt !== doc.registry.generatedAt || c.revokedSourceIds.length) return false;
      for (const p of doc.registry.providers) if (p.status === 'revoked') {
        denied.add(JSON.stringify([p.id,[...p.apiOrigins].sort(),[...p.mediaOrigins].sort()]));
      }
      head = {scope, sequence:c.sequence, controlSha256:c.payloadDigest,
        cumulativeDenialsSha256:hashSet([...denied].sort()), validFromMs:Date.parse(c.generatedAt), validUntilMs:Date.parse(c.validUntil)};
    }
    if (!head || floor.denials.some(x => !denied.has(x)) || (head.sequence === floor.sequence &&
        (head.controlSha256 !== floor.controlSha256 || head.cumulativeDenialsSha256 !== floor.cumulativeDenialsSha256))) return false;

    const challenge = hex(crypto.getRandomValues(new Uint8Array(32)));
    const {body,signature} = await ports.request(challenge, signal);
    if (signal.aborted || body.length > 2048 || signature.length !== 64 ||
        !await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,signature,new TextEncoder().encode(body))) return false;
    const r = JSON.parse(body);
    const {sequence,controlSha256,cumulativeDenialsSha256,validFromMs,validUntilMs} = r;
    const reply = {scope,sequence,controlSha256,cumulativeDenialsSha256,validFromMs,validUntilMs,challenge};
    if (body !== JSON.stringify({purpose:'lori-registry-v1',...reply})) return false;
    const now = ports.trustedTime();
    if (now === null || now < floor.checkedAt ||
        checkRegistryRecovery(head,reply,scope,now,challenge,floor.sequence,maxAge) !== 'consistent') return false;
    const next = {sequence,controlSha256,cumulativeDenialsSha256,checkedAt:now,denials:[...denied].sort()};
    if (signal.aborted || !await ports.commit(scope,floor,next,chain)) return false;
    const stored = await ports.read(scope);
    if (stored.sequence !== sequence || stored.checkedAt !== now || stored.controlSha256 !== controlSha256 ||
        stored.cumulativeDenialsSha256 !== cumulativeDenialsSha256 || hashSet(stored.denials) !== cumulativeDenialsSha256 ||
        await ports.readChain(scope) !== chain) return false;
    const end = ports.trustedTime();
    return !signal.aborted && end !== null && end >= now &&
      checkRegistryRecovery(head,reply,scope,end,challenge,floor.sequence,maxAge) === 'consistent';
  } catch { return false; }
}
