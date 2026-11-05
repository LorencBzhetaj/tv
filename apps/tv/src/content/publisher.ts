import type { CatalogData, CatalogControl, CatalogRevision, CatalogSigningPort, EvaluationContext, RightsRecord } from './model.js';
import { ProviderRegistry } from './registry.js';
import { eligibleProjection } from './eligibility.js';
import { catalogBudget, dataKinds, parseBoundedJson, timestamp, validateCatalog, validateRecord } from './validation.js';
import { canonicalJson } from './serialization.js';
const encode=(value:unknown)=>new TextEncoder().encode(canonicalJson(value));
export async function contentHash(bytes:Uint8Array):Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes)))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
function decode(bytes:Uint8Array,limit:number):unknown {
  if(bytes.byteLength>limit)throw new Error('SIZE_LIMIT');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes),parsed=parseBoundedJson(bytes,limit);
  // Exact canonical bytes reject duplicate keys, alternate encodings and trailing data.
  if(canonicalJson(parsed)!==text)throw new Error('NON_CANONICAL_JSON');return parsed;
}
export interface TestPublication { purpose:'test-only'; control:Uint8Array; revision:Uint8Array; catalog:Uint8Array; signature:Uint8Array }
export interface PublicationSecurity { mode:'test-only'|'production'; signer:CatalogSigningPort }
function securityGate(security:PublicationSecurity):void {
  if(security.mode!=='test-only'||security.signer.purpose!=='test-only'||!security.signer.keyId.startsWith('test:'))throw new Error('PRODUCTION_SIGNING_TIME_TRUST_GATE_UNRESOLVED');
}
export function validateProviderBindings(data:CatalogData,registry:ProviderRegistry):void {
  for(const kind of dataKinds)for(const record of data[kind]){
    const provider=registry.get(record.provenance.providerId);if(!provider)throw new Error('UNKNOWN_PROVIDER');
    if(record.provenance.testOnly!==provider.provenance.testOnly)throw new Error('PROVENANCE_SCOPE_MISMATCH');
    if('providerId' in record&&record.providerId!==provider.id)throw new Error('PROVIDER_BINDING_MISMATCH');
  }
  for(const source of data.PlaybackSource){const rights=data.RightsRecord.find(r=>r.id===source.rightsRecordId);if(rights?.providerId!==source.providerId)throw new Error('CROSS_PROVIDER_RIGHTS');}
  for(const rights of data.RightsRecord)if(!registry.rightsMatch(rights))throw new Error('ADAPTER_CANNOT_APPROVE_OR_WIDEN_RIGHTS');
}
export class CatalogPublisher {
  private security:PublicationSecurity;
  constructor(security:PublicationSecurity){securityGate(security);this.security=security;}
  async generate(input:unknown,registry:ProviderRegistry,context:EvaluationContext,sequence:number,revocations:{providers:readonly string[];sources:readonly string[]},validUntil:string):Promise<TestPublication> {
    context=structuredClone(context);revocations=structuredClone(revocations);
    if(!context.testOnly||!context.trustedTime)throw new Error('TEST_ONLY_TRUSTED_TIME_REQUIRED');
    const checked=validateCatalog(input);if(!checked.ok)throw new Error(checked.reasons.join(','));validateProviderBindings(checked.value,registry);
    const revokedRights=new Set(checked.value.RightsRecord.filter(r=>r.status==='revoked').map(r=>r.id));
    const policy={...context,revokedProviderIds:[...new Set([...context.revokedProviderIds,...revocations.providers,...registry.all().filter(p=>p.status==='revoked').map(p=>p.id)])].sort(),revokedSourceIds:[...new Set([...context.revokedSourceIds,...revocations.sources,...checked.value.PlaybackSource.filter(s=>revokedRights.has(s.rightsRecordId)).map(s=>s.id)])].sort()};
    const data=eligibleProjection(checked.value,registry,policy);
    if(!catalogBudget(data))throw new Error('CATALOG_BUDGET');
    const catalog=encode(data);if(catalog.length>2097152)throw new Error('SHARD_SIZE_LIMIT');
    const providers=[...new Set(dataKinds.flatMap(k=>data[k].map(r=>r.provenance.providerId)))].sort();
    const revisionBody={schemaVersion:1 as const,generatedAt:context.now,shards:[{path:'catalog.json',digest:await contentHash(catalog),bytes:catalog.length,required:true}],requiredShardPaths:['catalog.json'],providerIds:providers,attribution:providers.map(id=>registry.get(id)!.attribution)};
    const revision=encode({...revisionBody,revisionId:await contentHash(encode(revisionBody))});
    const controlValue:CatalogControl={schemaVersion:1,policySequence:sequence,currentRevision:await contentHash(encode(revisionBody)),revisionDigest:await contentHash(revision),issuedAt:context.now,validUntil,revokedProviderIds:policy.revokedProviderIds,revokedSourceIds:policy.revokedSourceIds,signingKeyId:this.security.signer.keyId,envelopeVersion:1};
    const parsed=validateRecord('CatalogControl',controlValue);if(!parsed.ok)throw new Error(parsed.reasons.join(','));
    const control=encode(parsed.value);if(control.length>262144)throw new Error('CONTROL_SIZE_LIMIT');
    const signature=await this.security.signer.sign(control.slice());if(signature.length===0||signature.length>8192)throw new Error('INVALID_TEST_SIGNATURE');
    return {purpose:'test-only',catalog,revision,control,signature};
  }
}

// In-memory, fixture-only reference transaction. No IndexedDB/host/production verifier implied.
export class CatalogState {
  private sequence=0;private revokedProviders=new Set<string>();private revokedSources=new Set<string>();private lastNow=-Infinity;
  private active:{publication:TestPublication;data:CatalogData;control:CatalogControl}|null=null;private busy=false;
  private accepted:{control:CatalogControl;bytes:Uint8Array}|null=null;
  private revokedRights=new Map<string,RightsRecord>();
  private pendingRevision:string|null=null;private verifiedRevision:string|null=null;
  private security:PublicationSecurity;private registry:ProviderRegistry;
  constructor(registry:ProviderRegistry,security:PublicationSecurity){securityGate(security);this.registry=registry;this.security=security;}
  get policySequence():number{return this.sequence;}
  revisionStatus():{pending:string|null;verified:string|null;active:string|null}{return {pending:this.pendingRevision,verified:this.verifiedRevision,active:this.active?.control.currentRevision??null};}
  revocations():{providers:string[];sources:string[]}{return {providers:[...this.revokedProviders].sort(),sources:[...this.revokedSources].sort()};}
  snapshot():TestPublication|null{return this.active?structuredClone(this.active.publication):null;}
  private timeCheck(context:EvaluationContext):number {
    const now=Date.parse(context.now);
    if(!context.testOnly||!context.trustedTime||!timestamp(context.now)||now<this.lastNow)throw new Error('UNTRUSTED_OR_ROLLED_BACK_TIME');
    return now;
  }
  private observe(context:EvaluationContext):EvaluationContext {
    const copy=structuredClone(context),now=this.timeCheck(copy);this.lastNow=Math.max(this.lastNow,now);
    // Caller context is a trusted local policy input, not adapter/network data.
    // Deny wins; known revocations persist for this state lifetime, even on failed transfers.
    copy.revokedProviderIds.forEach(id=>this.revokedProviders.add(id));copy.revokedSourceIds.forEach(id=>this.revokedSources.add(id));
    return this.effective(copy);
  }
  private effective(context:EvaluationContext):EvaluationContext {
    return {...context,revokedProviderIds:[...new Set([...context.revokedProviderIds,...this.revokedProviders])],revokedSourceIds:[...new Set([...context.revokedSourceIds,...this.revokedSources])]};
  }
  private rightsPolicy(data:CatalogData,authenticatedEvidenceUpdate=false):CatalogData {
    const copy=structuredClone(data);
    copy.RightsRecord=copy.RightsRecord.map(grant=>{
      const known=this.revokedRights.get(grant.id);
      // Only verified candidate data may update evidence on an already-revoked
      // pinned grant. Reads/rollback keep the latest committed evidence; deny is sticky.
      const updated=authenticatedEvidenceUpdate&&grant.status==='revoked'&&this.registry.rightsMatch(grant);
      return structuredClone(known&&!updated?known:grant);
    });
    return copy;
  }
  current(context:EvaluationContext):CatalogData|null {
    let observed:EvaluationContext;try{observed=this.observe(context);}catch{return null;}
    if(!this.active||Date.parse(observed.now)>=Date.parse(this.active.control.validUntil)||this.accepted&&Date.parse(observed.now)>=Date.parse(this.accepted.control.validUntil))return null;
    return eligibleProjection(this.rightsPolicy(this.active.data),this.registry,observed);
  }
  async activate(candidate:TestPublication,context:EvaluationContext):Promise<void> {
    if(this.busy)throw new Error('ACTIVATION_BUSY');this.busy=true;
    try {
      context=this.observe(context);
      // Check incoming byte lengths before copying or hashing any untrusted payload.
      const bounded=(bytes:unknown,limit:number,empty=false):bytes is Uint8Array=>bytes instanceof Uint8Array&&(empty||bytes.byteLength>0)&&bytes.byteLength<=limit;
      if(!candidate||Object.getPrototypeOf(candidate)!==Object.prototype||Reflect.ownKeys(candidate).length!==5)throw new Error('PUBLICATION_BOUNDARY');
      const read=(key:keyof TestPublication):unknown=>{
        const descriptor=Object.getOwnPropertyDescriptor(candidate,key);
        if(!descriptor||!descriptor.enumerable||!('value' in descriptor))throw new Error('PUBLICATION_BOUNDARY');return descriptor.value;
      };
      const purpose=read('purpose'),signature=read('signature'),controlBytes=read('control'),revisionBytes=read('revision'),catalogBytes=read('catalog');
      if(purpose!=='test-only'||!bounded(signature,8192)||!bounded(controlBytes,262144)||!bounded(revisionBytes,2097152,true)||!bounded(catalogBytes,2097152,true))throw new Error('PUBLICATION_BOUNDARY');
      const copy=(bytes:Uint8Array):Uint8Array=>Uint8Array.prototype.slice.call(bytes) as Uint8Array;
      const p:TestPublication={purpose,signature:copy(signature),control:copy(controlBytes),revision:copy(revisionBytes),catalog:copy(catalogBytes)};
      if(!await this.security.signer.verify(p.control.slice(),p.signature.slice()))throw new Error('BAD_SIGNATURE');
      const parsed=validateRecord('CatalogControl',decode(p.control,262144));if(!parsed.ok)throw new Error('INVALID_CONTROL');const control=parsed.value;
      const now=this.timeCheck(context);
      const resume=control.policySequence===this.sequence&&this.pendingRevision===control.currentRevision&&!!this.accepted&&p.control.length===this.accepted.bytes.length&&p.control.every((b,i)=>b===this.accepted!.bytes[i]);
      if(control.signingKeyId!==this.security.signer.keyId||control.policySequence<this.sequence||control.policySequence===this.sequence&&!resume||Date.parse(control.issuedAt)>now||Date.parse(control.validUntil)<=now)throw new Error('REPLAY_OR_EXPIRED_CONTROL');
      // No await between the time check and the accepted-policy transaction.
      if(!resume){this.sequence=control.policySequence;this.accepted={control,bytes:p.control.slice()};this.pendingRevision=control.currentRevision;this.verifiedRevision=null;}
      this.lastNow=Math.max(this.lastNow,now);
      control.revokedProviderIds.forEach(id=>this.revokedProviders.add(id));control.revokedSourceIds.forEach(id=>this.revokedSources.add(id));
      // Valid newer revocation/control policy survives a failed catalog transfer; LKG bytes do not change.
      if(await contentHash(p.revision)!==control.revisionDigest)throw new Error('REVISION_DIGEST');
      const rev=validateRecord('CatalogRevision',decode(p.revision,2097152));if(!rev.ok)throw new Error('INVALID_REVISION');const revision:CatalogRevision=rev.value;
      const {revisionId,...body}=revision;
      if(revisionId!==control.currentRevision||await contentHash(encode(body))!==revisionId||revision.generatedAt!==control.issuedAt||revision.requiredShardPaths.length!==1||revision.requiredShardPaths[0]!=='catalog.json'||revision.shards.length!==1)throw new Error('INCOMPLETE_REVISION');
      const shard=revision.shards[0]!;if(shard.path!=='catalog.json'||!shard.required||shard.bytes!==p.catalog.length||await contentHash(p.catalog)!==shard.digest)throw new Error('SHARD_DIGEST');
      const data=validateCatalog(decode(p.catalog,2097152));if(!data.ok)throw new Error(data.reasons.join(','));validateProviderBindings(data.value,this.registry);
      this.timeCheck(context);
      const effective=this.effective(context);
      if(canonicalJson(eligibleProjection(this.rightsPolicy(data.value,true),this.registry,effective))!==canonicalJson(data.value))throw new Error('INELIGIBLE_PUBLICATION');
      const providers=[...new Set(dataKinds.flatMap(k=>data.value[k].map(r=>r.provenance.providerId)))].sort();
      if(canonicalJson(providers)!==canonicalJson(revision.providerIds)||canonicalJson(providers.map(id=>this.registry.get(id)!.attribution))!==canonicalJson(revision.attribution))throw new Error('ATTRIBUTION_MISMATCH');
      // Final synchronous transaction; reads during verification may advance time or revoke sources.
      this.timeCheck(context);this.verifiedRevision=revisionId;
      // Grant tombstones are learned only from a complete authenticated/digested catalog.
      for(const grant of data.value.RightsRecord)if(grant.status==='revoked')this.revokedRights.set(grant.id,structuredClone(grant));
      this.active={publication:p,data:data.value,control};this.pendingRevision=null;
    } finally {this.busy=false;}
  }
  async rollback(old:CatalogData,publisher:CatalogPublisher,context:EvaluationContext,validUntil:string):Promise<TestPublication>{
    const checked=validateCatalog(old);if(!checked.ok)throw new Error(checked.reasons.join(','));
    validateProviderBindings(checked.value,this.registry);
    const candidate=await publisher.generate(this.rightsPolicy(checked.value),this.registry,context,this.sequence+1,this.revocations(),validUntil);
    await this.activate(candidate,context);return candidate;
  }
}
