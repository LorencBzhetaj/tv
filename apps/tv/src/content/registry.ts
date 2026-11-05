import type { Provider, ProviderAdapter, EvaluationContext, RightsRecord, PlaybackSource } from './model.js';
import { publicHttps, timestamp, validateRecord } from './validation.js';
import { normalizeRecord } from './normalization.js';
import { canonicalJson } from './serialization.js';
import { sourceFingerprint } from './fingerprint.js';

// Operator-provisioned evidence, separate from adapter-reported observations.
export interface DeviceEvidence { reference:string;providerId:string;format:'hls'|'mp4';profile:string;codecs:string[];container:string;sourceId:string|null;sourceRepresentation?:string;testOnly:boolean }
// Individual evidence binds to the tested representation; URL rotation requires re-approval.
export function sourceRepresentation(source:PlaybackSource):string {
  return sourceFingerprint(source);
}
export class ProviderRegistry {
  private entries = new Map<string,Provider>();
  private grants = new Map<string,RightsRecord>();
  private evidence:DeviceEvidence[]=[];
  constructor(providers:readonly unknown[],approvedRights:readonly unknown[] = [],deviceEvidence:readonly DeviceEvidence[] = []) {
    if(providers.length>100)throw new Error('PROVIDER_LIMIT');
    for(const input of providers){const parsed=validateRecord('Provider',input);if(!parsed.ok)throw new Error(parsed.reasons.join(','));const p=parsed.value;if(p.provenance.providerId!==p.id||this.entries.has(p.id))throw new Error('PROVIDER_ID_CONFLICT');this.entries.set(p.id,p);}
    if(approvedRights.length>1500)throw new Error('RIGHTS_LIMIT');
    for(const input of approvedRights){const grant=normalizeRecord('RightsRecord',input);if(!this.entries.get(grant.providerId)?.rightsRecordIds.includes(grant.id)||this.grants.has(grant.id))throw new Error('UNREGISTERED_OR_DUPLICATE_RIGHTS');this.grants.set(grant.id,grant);}
    if(deviceEvidence.length>1500)throw new Error('EVIDENCE_LIMIT');
    for(const item of deviceEvidence){if(!this.entries.has(item.providerId)||!item.reference||!['hls','mp4'].includes(item.format)||!item.profile||!item.container||!Array.isArray(item.codecs)||item.codecs.length===0||item.codecs.some(c=>typeof c!=='string')||typeof item.testOnly!=='boolean'||item.sourceId!==null&&(!item.sourceRepresentation||!/^[a-f0-9]{64}$/.test(item.sourceRepresentation)))throw new Error('INVALID_OPERATOR_EVIDENCE');this.evidence.push(structuredClone(item));}
  }
  deviceEvidence(source:PlaybackSource,context:EvaluationContext,reference:string|null,individual=false):boolean {
    return !!reference&&this.evidence.some(e=>e.reference===reference&&e.providerId===source.providerId&&e.format===source.format&&e.profile===source.profile&&e.container===source.container&&canonicalJson([...e.codecs].sort())===canonicalJson([...source.codecs].sort())&&(context.testOnly||!e.testOnly)&&(individual?e.sourceId===source.id&&e.sourceRepresentation===sourceRepresentation(source):e.sourceId===null));
  }
  rightsMatch(input:RightsRecord|undefined):boolean {try {if(!input)return false;const approved=this.grants.get(input.id);if(!approved)return false;const normalized=normalizeRecord('RightsRecord',input);
    // A revoked pinned grant may carry updated nonempty evidence, never widened
    // fields or renewed rights. Learned irreversible revocation is enforced by CatalogState.
    const expected=normalized.status==='revoked'&&normalized.revocationRef?{...approved,status:'revoked',revocationRef:normalized.revocationRef}:approved;
    return canonicalJson(normalized)===canonicalJson(expected);}catch{return false;}}
  get(id:string):Provider|undefined {const p=this.entries.get(id);return p?structuredClone(p):undefined;}
  all():Provider[] {return [...this.entries.values()].map(p=>structuredClone(p)).sort((a,b)=>a.id.localeCompare(b.id,'en'));}
  reasons(id:string,context:EvaluationContext):string[] {
    const p=this.get(id);if(!p)return ['UNKNOWN_PROVIDER'];const errors:string[]=[];
    if(!context.trustedTime||!timestamp(context.now))errors.push('UNTRUSTED_TIME');
    if(p.status!=='active'||p.approvalStatus!=='approved'||p.authorizationStatus!=='approved')errors.push('PROVIDER_NOT_AUTHORIZED');
    if(context.revokedProviderIds.includes(id)||p.status==='revoked')errors.push('PROVIDER_REVOKED');
    if(Date.parse(p.reviewedAt)>Date.parse(context.now)||Date.parse(p.validUntil)<=Date.parse(context.now))errors.push('PROVIDER_EXPIRED');
    if(!context.testOnly&&(p.type==='test'||p.provenance.testOnly))errors.push('TEST_ONLY_PROVIDER');
    if(p.authPolicy!=='none'||p.drmPolicy!=='none')errors.push('AUTH_DRM_GATE');
    return errors;
  }
  permits(id:string,url:string,kind:'api'|'media'|'artwork'):boolean {
    const p=this.get(id);return !!p&&publicHttps(url)&&[...p.origins[kind],...(kind==='media'?p.origins.cdn:[])].includes(new URL(url).origin);
  }
  adapter(adapter:ProviderAdapter,context:EvaluationContext):ProviderAdapter {
    const reasons=this.reasons(adapter.providerId,context);const p=this.get(adapter.providerId);
    if(reasons.length||!p||!p.capabilities.includes('discovery')||adapter.testOnly!==p.provenance.testOnly)throw new Error(reasons.join(',')||'ADAPTER_SCOPE_MISMATCH');
    return adapter;
  }
}
