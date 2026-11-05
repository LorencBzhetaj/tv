import test from 'node:test';
import assert from 'node:assert/strict';
import {core,fixture,withSeries,publicationSetup,deviceEvidence,context,until,virtualPorts} from './content-fixtures.mjs';

const after='2026-01-01T00:20:00.000Z',expiry='2026-01-01T00:10:00.000Z';
const at=instant=>({...context(),now:instant});
const generate=(s,sequence=1)=>s.publisher.generate(s.data,s.registry,context(),sequence,{providers:[],sources:[]},until);
function splitRights(use,series=false){
  const f=series?withSeries(fixture()):fixture(),grant=structuredClone(f.data.RightsRecord[0]);
  f.data.RightsRecord[0].allowedUses=f.data.RightsRecord[0].allowedUses.filter(v=>v!==use);
  grant.id=`${f.provider.id}:${use}-rights`;grant.provenance.providerRecordId=`${use}-rights`;grant.allowedUses=[use];grant.expiresAt=expiry;
  f.provider.rightsRecordIds.push(grant.id);f.data.RightsRecord.push(grant);return publicationSetup(f);
}
function pausedState(s){
  let release,started;
  const ready=new Promise(resolve=>{started=resolve;});
  const state=new core.CatalogState(s.registry,{...s.security,signer:{...s.security.signer,verify:async(bytes,signature)=>{
    await new Promise(resolve=>{release=resolve;started();});return s.security.signer.verify(bytes,signature);
  }}});
  return {state,ready,release:()=>release()};
}

test('CE-CORR-01 metadata expiry prunes reads, hierarchy and publication independently of playback',async()=>{
  const s=splitRights('metadata',true),p=await generate(s);await s.state.activate(p,context());
  assert.equal(s.state.current(context()).Episode.length,1);
  const out=s.state.current(at(after));
  for(const kind of ['ContentItem','Channel','Series','Season','Episode','PlaybackSource','SourceObservation','Programme'])assert.equal(out[kind].length,0,kind);
  assert.equal(core.validateCatalog(out).ok,true);
  assert.equal(core.sourceDecision(s.data.PlaybackSource[0],s.data,s.registry,at(after)).eligible,true,'playback grant still valid');
  const next=await s.publisher.generate(s.data,s.registry,at(after),2,{providers:[],sources:[]},until);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(next.catalog)),out);
});

test('CE-CORR-01 EPG expiry removes only programmes while channel playback remains eligible',async()=>{
  const s=splitRights('epg');await s.state.activate(await generate(s),context());
  assert.equal(s.state.current(context()).Programme.length,1);
  const out=s.state.current(at(after));assert.equal(out.Programme.length,0);assert.equal(out.Channel.length,1);assert.equal(out.PlaybackSource.length,2);
});

test('CE-CORR-01 revoked dedicated metadata/EPG grant cannot survive the shared projection',()=>{
  for(const use of ['metadata','epg']){
    const s=splitRights(use),grant=s.data.RightsRecord[1];grant.status='revoked';grant.revocationRef='test:revoked-use';
    const out=core.eligibleProjection(s.data,s.registry,context());assert.equal(out.Programme.length,0);
    assert.equal(out.Channel.length,use==='metadata'?0:1);
  }
});

test('CE-CORR-01 narrow metadata/EPG revocation survives rollback without revoking playback rights',async()=>{
  for(const use of ['metadata','epg']){
    const s=splitRights(use),old=structuredClone(s.data);await s.state.activate(await generate(s),context());
    s.data.RightsRecord[1].status='revoked';s.data.RightsRecord[1].revocationRef='test:per-use-revocation';
    await s.state.activate(await generate(s,2),context());await s.state.rollback(old,s.publisher,context(),until);
    const out=s.state.current(context());assert.equal(out.Programme.length,0);assert.equal(out.Channel.length,use==='metadata'?0:1);
    assert.equal(out.RightsRecord.some(r=>r.id===old.RightsRecord[1].id&&r.status==='revoked'),true);
  }
});

test('CE-CORR-02 time advancement during suspended verification rejects the earlier activation',async()=>{
  const s=publicationSetup(),p=await generate(s),paused=pausedState(s),pending=paused.state.activate(p,context());
  await paused.ready;assert.equal(paused.state.current(at(after)),null);paused.release();
  await assert.rejects(pending,/ROLLED_BACK_TIME/);assert.equal(paused.state.policySequence,0);assert.equal(paused.state.current(context()),null);
});

test('CE-CORR-02 expiry observed while replacing an active revision cannot be reversed',async()=>{
  const s=publicationSetup(),p=await generate(s);let suspend=false,release,started;
  const ready=new Promise(resolve=>{started=resolve;});
  const state=new core.CatalogState(s.registry,{...s.security,signer:{...s.security.signer,verify:async(b,sig)=>{
    if(suspend)await new Promise(resolve=>{release=resolve;started();});return s.security.signer.verify(b,sig);
  }}});
  await state.activate(p,context());suspend=true;const pending=state.activate(await generate(s,2),context());await ready;
  assert.equal(state.current(at(until)),null);release();await assert.rejects(pending,/ROLLED_BACK_TIME/);
  assert.equal(state.current(context()),null);assert.equal(state.policySequence,1);
});

test('CE-CORR-02 activation snapshots mutable evaluation inputs before awaiting',async()=>{
  const s=publicationSetup(),paused=pausedState(s),ctx=context(),pending=paused.state.activate(await generate(s),ctx);
  await paused.ready;ctx.now=after;ctx.country='US';ctx.testOnly=false;ctx.revokedSourceIds.push(s.data.PlaybackSource[0].id);
  paused.release();await pending;assert.equal(paused.state.current(context()).ContentItem.length,1);
});

test('CE-CORR-03 authorization flag rejects widened pins, missing membership and source impersonation',()=>{
  const s=publicationSetup();s.data.RightsRecord[0].rightsHolder='Unapproved change';
  let result=core.sourceDecision(s.data.PlaybackSource[0],s.data,s.registry,context());assert.equal(result.eligible,false);assert.equal(result.states.authorizationVerified,false);
  const f=fixture(),provider=structuredClone(f.provider);provider.rightsRecordIds=[];
  result=core.sourceDecision(f.data.PlaybackSource[0],f.data,new core.ProviderRegistry([provider]),context());assert.equal(result.states.authorizationVerified,false);
  f.data.PlaybackSource[0].provenance.providerId='unknown';result=core.sourceDecision(f.data.PlaybackSource[0],f.data,s.registry,context());assert.equal(result.states.authorizationVerified,false);
});

test('CE-CORR-04 caller revocation after generation survives activation failure and later clean contexts',async()=>{
  for(const provider of [false,true]){
    const s=publicationSetup();await s.state.activate(await generate(s),context());const p=await generate(s,2),ctx=context();
    if(provider)ctx.revokedProviderIds=[s.provider.id];else ctx.revokedSourceIds=[s.data.PlaybackSource[0].id];
    await assert.rejects(s.state.activate(p,ctx),/INELIGIBLE_PUBLICATION/);
    assert.equal(s.state.current(context()).ContentItem.length,0);assert.equal(s.state.policySequence,2);
    assert.equal(provider?s.state.revocations().providers.length:s.state.revocations().sources.length,1);
  }
});

test('CE-CORR-04 revocation observed during suspended verification is applied before commit',async()=>{
  const s=publicationSetup(),paused=pausedState(s),pending=paused.state.activate(await generate(s),context());await paused.ready;
  paused.state.current({...context(),revokedSourceIds:[s.data.PlaybackSource[0].id]});paused.release();
  await assert.rejects(pending,/INELIGIBLE_PUBLICATION/);assert.deepEqual(paused.state.revocations().sources,[s.data.PlaybackSource[0].id]);
});

test('CE-CORR-05 byte, string, property, depth, length and node budgets reject before serialization',()=>{
  assert.equal(core.jsonData({text:'x'.repeat(4097)}),false);
  assert.equal(core.jsonData(Array(600).fill('x'.repeat(4096))),false,'aggregate default byte budget');
  assert.equal(core.jsonData({text:'é'.repeat(100)},150),false);
  assert.equal(core.jsonData({text:'\u0000'.repeat(100)},200),false);
  assert.equal(core.jsonData({text:'😀'},15),true);assert.equal(core.jsonData({text:'😀'},14),false);
  assert.equal(core.jsonData(Object.fromEntries(Array.from({length:2049},(_,i)=>[`key${i}`,0]))),false);
  let deep={};for(let i=0;i<34;i++)deep={child:deep};assert.equal(core.jsonData(deep),false);
  assert.equal(core.jsonData(Array(10001).fill(0)),false);
  assert.equal(core.jsonData(Array.from({length:100},()=>Array(1000).fill(0))),false);
});

test('CE-CORR-05 oversized provider batch is isolated before normalization and original data remains',async()=>{
  const s=publicationSetup(),data=structuredClone(s.data);data.ContentItem[0].titles.en='x'.repeat(4097);
  const original=JSON.stringify;let rawSerialized=false;
  JSON.stringify=function(value,...args){if(value===data)rawSerialized=true;return original.call(JSON,value,...args);};
  try{
    const result=await new core.ProviderRefresh(s.registry,virtualPorts()).run([{...s.adapter,discover:async()=>data}],s.data,context());
    assert.equal(result.failures[0].reason,'invalid-data');assert.deepEqual(result.data,s.data);assert.equal(rawSerialized,false,'raw response must not be stringified before rejection');
  }finally{JSON.stringify=original;}
});

test('CE-CORR-05 oversized publication bytes are rejected before signature execution',async()=>{
  const s=publicationSetup(),p=await generate(s);let called=false;
  const state=new core.CatalogState(s.registry,{...s.security,signer:{...s.security.signer,verify:async()=>{called=true;return true;}}});
  p.catalog=new Uint8Array(2097153);await assert.rejects(state.activate(p,context()),/PUBLICATION_BOUNDARY/);assert.equal(called,false);
  const extra={...await generate(s),unapproved:new Uint8Array(1)};await assert.rejects(state.activate(extra,context()),/PUBLICATION_BOUNDARY/);assert.equal(called,false);
});

test('CE-CORR-06 malformed arrays cannot pass validation or canonical serialization',()=>{
  const hole=Array(1);hole.extra=true;
  const extra=['ok'];extra.extra=true;
  const symbol=['ok'];symbol[Symbol('hidden')]=true;
  const prototype=['ok'];Object.setPrototypeOf(prototype,Object.create(Array.prototype));
  const accessor=['ok'];Object.defineProperty(accessor,'0',{enumerable:true,get(){throw Error('must not run');}});
  const hidden=['ok'];Object.defineProperty(hidden,'extra',{value:true});
  for(const bad of [hole,Array(1),extra,symbol,prototype,accessor,hidden]){
    assert.equal(core.jsonData(bad),false);assert.throws(()=>core.canonicalJson(bad));
    const f=fixture();f.data.ContentItem[0].genres=bad;assert.equal(core.validateCatalog(f.data).ok,false);
  }
  assert.equal(core.canonicalJson(['a','b']),'["a","b"]');
});

test('CE-CORR-07 exact accepted control can resume interrupted transfer but not replay completed activation',async()=>{
  const s=publicationSetup();await s.state.activate(await generate(s),context());const previous=s.state.snapshot(),p=await generate(s,2),broken=structuredClone(p);broken.catalog=new Uint8Array();
  await assert.rejects(s.state.activate(broken,context()),/SHARD_DIGEST/);assert.equal(s.state.policySequence,2);assert.deepEqual(s.state.snapshot(),previous);
  assert.equal(s.state.revisionStatus().pending,JSON.parse(new TextDecoder().decode(p.control)).currentRevision);
  await s.state.activate(p,context());assert.equal(s.state.revisionStatus().pending,null);assert.equal(s.state.revisionStatus().verified,s.state.revisionStatus().active);
  await assert.rejects(s.state.activate(p,context()),/REPLAY/);
});

test('CE-CORR-07 same-sequence different control is rejected and pending revocations survive resume',async()=>{
  const s=publicationSetup(),revocations={providers:[],sources:[s.data.PlaybackSource[0].id]};
  const p=await s.publisher.generate(s.data,s.registry,context(),2,revocations,until),broken=structuredClone(p);broken.catalog=new Uint8Array([0]);
  await assert.rejects(s.state.activate(broken,context()),/SHARD_DIGEST/);
  const changed=await s.publisher.generate(s.data,s.registry,context(),2,revocations,'2026-01-01T11:00:00Z');await assert.rejects(s.state.activate(changed,context()),/REPLAY/);
  await s.state.activate(p,context());assert.equal(s.state.current(context()).ContentItem.length,0);assert.deepEqual(s.state.revocations().sources,revocations.sources);
});

test('CE-CORR-08 alias-to-canonical-ID collision is rejected in both insertion orders',()=>{
  const f=fixture(),other=structuredClone(f.data.ContentItem[0]);other.id=`${f.provider.id}:other`;other.provenance.providerRecordId='other';other.aliases=[];
  f.data.ContentItem[0].aliases=[other.id];
  for(const entries of [[f.data.ContentItem[0],other],[other,f.data.ContentItem[0]]]){
    const result=core.normalizeBatch({ContentItem:entries});assert.equal(result.rejections.length,1);assert.match(result.rejections[0].reason,/ALIAS_ID/);
    const direct=structuredClone(f.data);direct.ContentItem=structuredClone(entries);direct.ContentItem.find(c=>c.id===other.id).sourceIds=[];
    assert.deepEqual(core.validateCatalog(direct),{ok:false,reasons:['AMBIGUOUS_ALIAS_ID']});
  }
});

test('CE late adapter completion after timeout cannot replace returned catalog',{timeout:2000},async()=>{
  const s=publicationSetup();s.provider.refreshPolicy.maxRetries=0;s.provider.refreshPolicy.timeoutMs=5;
  const registry=new core.ProviderRegistry([s.provider],s.data.RightsRecord,deviceEvidence(s));let finish;
  let signal;const adapter={...s.adapter,discover:ctx=>{signal=ctx.signal;return new Promise(resolve=>{finish=resolve;});}};
  await s.state.activate(await generate(s),context());const snapshot=s.state.snapshot();
  const result=await new core.ProviderRefresh(registry,core.systemRefreshPorts).run([adapter],s.data,context());
  assert.equal(signal.aborted,true);assert.equal(typeof finish,'function');
  const changed=structuredClone(s.data);changed.ContentItem[0].titles.en='Late update';finish(changed);await Promise.resolve();await Promise.resolve();
  assert.equal(result.failures[0].reason,'timeout');assert.deepEqual(result.data,s.data);assert.deepEqual(s.state.snapshot(),snapshot);
});

test('CE individual evidence cannot follow a changed source representation under the same ID',()=>{
  const f=fixture(),source=f.data.PlaybackSource[0],observation=f.data.SourceObservation[0];
  observation.individualDeviceStatus='pass';observation.individualEvidenceRef='test:individual';
  const individual={...deviceEvidence(f)[0],reference:'test:individual',sourceId:source.id};
  const registry=new core.ProviderRegistry([f.provider],f.data.RightsRecord,[...deviceEvidence(f),individual]);
  assert.equal(core.sourceDecision(source,f.data,registry,context()).states.individualPlaybackTested,true);
  source.url='https://media.example.org/replacement.mp4';
  source.resolvedAt='2026-01-01T00:10:00.000Z';const ctx={...context(),now:'2026-01-01T00:20:00.000Z'};
  const result=core.sourceDecision(source,f.data,registry,ctx);assert.equal(result.eligible,false);assert.equal(result.states.sourceReachable,false);assert.equal(result.states.individualPlaybackTested,false);
  observation.representationFingerprint=core.sourceFingerprint(source);
  assert.equal(core.sourceDecision(source,f.data,registry,ctx).eligible,false,'matching digest alone cannot renew an earlier observation');
  observation.observedAt=source.resolvedAt;
  assert.equal(core.sourceDecision(source,f.data,registry,ctx).eligible,true);
  assert.equal(core.sourceDecision(source,f.data,registry,ctx).states.individualPlaybackTested,false);
  const renewed={...individual,sourceRepresentation:core.sourceRepresentation(source)};
  const renewedRegistry=new core.ProviderRegistry([f.provider],f.data.RightsRecord,[...deviceEvidence(f),renewed]);
  assert.equal(core.sourceDecision(source,f.data,renewedRegistry,ctx).states.individualPlaybackTested,true);
});
