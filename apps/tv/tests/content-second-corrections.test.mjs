import test from 'node:test';
import assert from 'node:assert/strict';
import {core,fixture,publicationSetup,deviceEvidence,context,until,virtualPorts} from './content-fixtures.mjs';

const country=(countries,worldwide=false)=>({worldwide,countries,excludedCountries:[]});
const bytes=value=>new TextEncoder().encode(core.canonicalJson(value));
async function signedFixture(s,data,sequence=1){
  // Deliberately constructs invalid signed DATA using the existing TEST-ONLY signer;
  // no production trust/key or historical Tizen package is involved.
  const base=await s.publisher.generate(s.data,s.registry,context(),sequence,{providers:[],sources:[]},until);
  const catalog=bytes(data),{revisionId:discard,...body}=JSON.parse(new TextDecoder().decode(base.revision));void discard;
  body.shards[0].bytes=catalog.length;body.shards[0].digest=await core.contentHash(catalog);
  const revisionId=await core.contentHash(bytes(body)),revision=bytes({...body,revisionId});
  const controlValue=JSON.parse(new TextDecoder().decode(base.control));controlValue.currentRevision=revisionId;controlValue.revisionDigest=await core.contentHash(revision);
  const control=bytes(controlValue),signature=await s.security.signer.sign(control);
  assert.equal(await s.security.signer.verify(control,signature),true,'fixture has a valid test signature');
  return {purpose:'test-only',catalog,revision,control,signature};
}
function catalogFixture(channels,movies,p='test-provider'){
  const f=fixture(p),data=core.emptyCatalog();data.RightsRecord=structuredClone(f.data.RightsRecord);
  for(const format of ['hls','mp4'])for(let i=0;i<(format==='hls'?channels:movies);i++){
    const suffix=`${format}-${i}`,parent=f.base(`item-${suffix}`),source=structuredClone(f.data.PlaybackSource.find(s=>s.format===format)),observation=structuredClone(f.data.SourceObservation.find(o=>o.sourceId===source.id));
    Object.assign(source,f.base(`source-${suffix}`));Object.assign(observation,f.base(`probe-${suffix}`));
    if(format==='hls')data.Channel.push({...structuredClone(f.data.Channel[0]),...parent,providerChannelId:`channel-${i}`,aliases:[],names:{en:'Fixture'},languages:[],categoryIds:[],logoArtworkId:null,sourceIds:[source.id],epgMappingId:null});
    else data.ContentItem.push({...structuredClone(f.data.ContentItem[0]),...parent,aliases:[],titles:{en:'Fixture'},descriptions:{en:'Fixture'},genres:[],categoryIds:[],artworkIds:[],sourceIds:[source.id]});
    source.channelId=format==='hls'?parent.id:null;source.contentItemId=format==='mp4'?parent.id:null;
    observation.sourceId=source.id;observation.representationFingerprint=core.sourceFingerprint(source);
    data.PlaybackSource.push(source);data.SourceObservation.push(observation);
  }
  return {...f,data,adapter:{...f.adapter,discover:async()=>structuredClone(data)}};
}

test('CE-CORR-09 artwork intersects provider and grant territories including unknown restrictions',()=>{
  const cases=[
    [country(['US']),country([],true),'AL',0],
    [country([],true),country(['AL']),'AL',1],
    [country(['US']),country(['AL']),'AL',0],
    [null,country([],true),'AL',0],
    [country([],true),null,'AL',0],
    [country([],true),country([],true),null,0],
    [country([],true),country([],true),'ZZ',0],
    [{...country([],true),excludedCountries:['AL']},country(['AL']),'AL',0],
  ];
  for(const [providerPolicy,grantPolicy,request,expected]of cases){
    const f=fixture();f.provider.supportedTerritories=providerPolicy;f.data.RightsRecord[0].territories=grantPolicy;
    const registry=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));
    assert.equal(core.eligibleProjection(f.data,registry,{...context(),country:request}).Artwork.length,expected);
  }
});

test('CE-CORR-10 fingerprint matches SHA-256 vectors and independent WebCrypto',async()=>{
  assert.equal(core.sha256Fingerprint(new Uint8Array()),'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(core.sha256Fingerprint(new TextEncoder().encode('abc')),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  for(const value of ['x'.repeat(55),'x'.repeat(56),'x'.repeat(64),'x'.repeat(1000),'é😀'.repeat(40)]){
    const input=new TextEncoder().encode(value);assert.equal(core.sha256Fingerprint(input),await core.contentHash(input));
  }
  const source=fixture().data.PlaybackSource[0];const fingerprint=core.sourceFingerprint(source);
  assert.match(fingerprint,/^[a-f0-9]{64}$/);assert.equal(fingerprint.includes(source.url),false);
  assert.equal(core.sourceFingerprint({...source,codecs:[...source.codecs].reverse()}),fingerprint);
  const canonical={version:1,url:source.url,format:source.format,profile:source.profile,container:source.container,codecs:[...source.codecs].sort(),authPolicy:source.authPolicy,drmPolicy:source.drmPolicy,headersPolicy:source.headersPolicy};
  assert.equal(fingerprint,await core.contentHash(new TextEncoder().encode(JSON.stringify(canonical))));
});

test('CE-CORR-10 URL format codec container and profile changes invalidate technical observations',()=>{
  for(const format of ['mp4','hls'])for(const mutate of [s=>s.url='https://media.example.org/replaced',s=>s.format=s.format==='mp4'?'hls':'mp4',s=>s.codecs=['different'],s=>s.container='different',s=>s.profile='test:changed']){
    const f=fixture(),source=f.data.PlaybackSource.find(s=>s.format===format),registry=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));
    assert.equal(core.sourceDecision(source,f.data,registry,context()).eligible,true);mutate(source);
    const result=core.sourceDecision(source,f.data,registry,context());assert.equal(result.eligible,false);assert.equal(result.states.sourceReachable,false);assert.equal(result.states.mediaFormatValidated,false);assert.equal(result.states.playlistValidated,false);
  }
});

test('CE-CORR-10 earlier probes fail and equal resolution/probe timestamps permit fresh revalidation',()=>{
  const f=fixture(),source=f.data.PlaybackSource[0],observation=f.data.SourceObservation[0],registry=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));
  source.resolvedAt='2026-01-01T00:10:00.000Z';const ctx={...context(),now:'2026-01-01T00:20:00.000Z'};
  assert.equal(core.sourceDecision(source,f.data,registry,ctx).eligible,false,'same representation but earlier resolution evidence');
  observation.observedAt=source.resolvedAt;assert.equal(core.sourceDecision(source,f.data,registry,ctx).eligible,true);
  source.url='https://media.example.org/new.mp4';assert.equal(core.sourceDecision(source,f.data,registry,ctx).eligible,false);
  observation.representationFingerprint=core.sourceFingerprint(source);assert.equal(core.sourceDecision(source,f.data,registry,ctx).eligible,true);
  const missing=structuredClone(observation);delete missing.representationFingerprint;assert.equal(core.validateRecord('SourceObservation',missing).ok,false);
});

test('CE-CORR-11 shared validation and direct generation reject spoofed IDs and changed provenance',async()=>{
  const s=publicationSetup();
  for(const mutate of [
    d=>{d.ContentItem[0].id='other-provider:movie';d.PlaybackSource[0].contentItemId=d.ContentItem[0].id;},
    d=>{d.ContentItem[0].provenance.providerId='other-provider';},
    d=>{d.ContentItem[0].provenance.providerRecordId='different';},
    d=>{d.PlaybackSource[0].id='test-provider:changed';d.ContentItem[0].sourceIds=[d.PlaybackSource[0].id];d.SourceObservation[0].sourceId=d.PlaybackSource[0].id;},
  ]){
    const data=structuredClone(s.data);mutate(data);assert.equal(core.validateCatalog(data).ok,false);
    await assert.rejects(s.publisher.generate(data,s.registry,context(),1,{providers:[],sources:[]},until),/CANONICAL/);
    const state=new core.CatalogState(s.registry,s.security);
    await assert.rejects(state.activate(await signedFixture(s,data),context()),/CANONICAL/);assert.equal(state.snapshot(),null);
  }
});

test('CE-CORR-11 global domain identity uniqueness rejects cross-kind duplicates in both key orders',async()=>{
  const s=publicationSetup(),data=structuredClone(s.data),channel=data.Channel[0],movie=data.ContentItem[0];
  channel.id=movie.id;channel.provenance.providerRecordId=movie.provenance.providerRecordId;
  data.PlaybackSource[1].channelId=movie.id;data.Programme[0].channelId=movie.id;
  for(const input of [data,Object.fromEntries(Object.entries(data).reverse())]){
    assert.deepEqual(core.validateCatalog(input),{ok:false,reasons:['DUPLICATE_ID']});
    await assert.rejects(s.publisher.generate(input,s.registry,context(),1,{providers:[],sources:[]},until),/DUPLICATE_ID/);
    const state=new core.CatalogState(s.registry,s.security);
    await assert.rejects(state.activate(await signedFixture(s,input),context()),/DUPLICATE_ID/);assert.equal(state.snapshot(),null);
  }
  assert.equal(core.validateRecord('Provider',s.provider).ok,true,'bare registry-key namespace is preserved');
});

test('CE-CORR-12 one budget predicate covers exact maxima and cross-collection aggregates',()=>{
  assert.equal(Object.isFrozen(core.CATALOG_LIMITS),true);
  assert.equal(core.catalogBudget({Channel:Array(1000).fill(null),ContentItem:Array(500).fill(null)}),true,'counts only; schema is checked separately');
  for(const [channels,content]of [[1001,0],[0,501],[900,600],[1000,501]])assert.equal(core.catalogBudget({Channel:Array(channels).fill(null),ContentItem:Array(content).fill(null)}),false);
  const mixed=Array.from({length:501},(_,i)=>({kind:i<450?'movie':'episode'}));assert.equal(core.catalogBudget({Channel:[],ContentItem:mixed}),false,'episode and movie content share one aggregate');
});

test('CE-CORR-12 validation generation and signed activation apply the same count ceiling',async()=>{
  for(const [channels,movies]of [[1000,0],[0,500]]){
    const f=catalogFixture(channels,movies),s=publicationSetup();assert.equal(core.validateCatalog(f.data).ok,true,'exact boundary within other caps');
    const publication=await s.publisher.generate(f.data,s.registry,context(),1,{providers:[],sources:[]},until);await s.state.activate(publication,context());
    assert.equal(s.state.current(context()).Channel.length,channels);assert.equal(s.state.current(context()).ContentItem.length,movies);
  }
  for(const [channels,movies]of [[1001,0],[0,501]]){
    const f=catalogFixture(channels,movies),s=publicationSetup();assert.equal(core.jsonData(f.data),true,'test isolates count ceiling from byte/node limits');
    assert.deepEqual(core.validateCatalog(f.data),{ok:false,reasons:['CATALOG_BUDGET']});
    await assert.rejects(s.publisher.generate(f.data,s.registry,context(),1,{providers:[],sources:[]},until),/CATALOG_BUDGET/);
    const signed=await signedFixture(s,f.data);assert.ok(signed.catalog.length<=2097152);await assert.rejects(s.state.activate(signed,context()),/CATALOG_BUDGET/);
  }
});

test('CE-CORR-12 provider merging cannot exceed the aggregate VOD budget or discard earlier provider data',async()=>{
  const a=catalogFixture(0,300,'test-a'),b=catalogFixture(0,201,'test-b');
  const registry=new core.ProviderRegistry([a.provider,b.provider],[...a.data.RightsRecord,...b.data.RightsRecord],[...deviceEvidence(a),...deviceEvidence(b)]);
  const result=await new core.ProviderRefresh(registry,virtualPorts()).run([a.adapter,b.adapter],core.emptyCatalog(),context());
  assert.deepEqual(result.refreshed,['test-a']);assert.equal(result.data.ContentItem.length,300);assert.equal(result.failures[0].providerId,'test-b');
});

test('CE-CORR-13 raw byte ceiling is checked before decoding/parsing and malformed UTF-8 fails',()=>{
  const original=JSON.parse;let called=false;JSON.parse=function(...args){called=true;return original.apply(JSON,args);};
  try{assert.throws(()=>core.parseBoundedJson(new Uint8Array(20),10),/SIZE_LIMIT/);assert.equal(called,false);}
  finally{JSON.parse=original;}
  assert.throws(()=>core.parseBoundedJson(new Uint8Array([0xff])));
  assert.throws(()=>core.parseBoundedJson(new TextEncoder().encode('{"__proto__":{}}')));
});

test('CE-CORR-13 controlled canonical raw-JSON adapter path preserves strict inventory and duplicate-key rejection',async()=>{
  const s=publicationSetup(),ports=virtualPorts();
  const result=await new core.ProviderRefresh(s.registry,ports).run([{...s.adapter,discover:async()=>bytes(s.data)}],core.emptyCatalog(),context());assert.deepEqual(result.refreshed,[s.provider.id]);
  const duplicate=new TextEncoder().encode(new TextDecoder().decode(bytes(s.data)).replace('"ContentItem":','"ContentItem":[],"ContentItem":'));
  const bad=await new core.ProviderRefresh(s.registry,virtualPorts()).run([{...s.adapter,discover:async()=>duplicate}],s.data,context());assert.equal(bad.failures[0].reason,'invalid-data');assert.deepEqual(bad.data,s.data);
});

async function revokedSetup(){
  const f=fixture(),grant=structuredClone(f.data.RightsRecord[0]);
  grant.id=`${f.provider.id}:epg-rights`;grant.provenance.providerRecordId='epg-rights';grant.allowedUses=['epg'];
  f.data.RightsRecord[0].allowedUses=f.data.RightsRecord[0].allowedUses.filter(use=>use!=='epg');
  f.provider.rightsRecordIds.push(grant.id);f.data.RightsRecord.push(grant);
  const s=publicationSetup(f),old=structuredClone(s.data);
  await s.state.activate(await s.publisher.generate(s.data,s.registry,context(),1,{providers:[],sources:[]},until),context());
  grant.status='revoked';grant.revocationRef='test:revocation-A';
  await s.state.activate(await s.publisher.generate(s.data,s.registry,context(),2,{providers:[],sources:[]},until),context());
  return {...s,grant,old,oldA:structuredClone(s.data)};
}
const evidence=(s,data=s.state.current(context()))=>data.RightsRecord.find(r=>r.id===s.grant.id);
const nextPublication=s=>s.publisher.generate(s.data,s.registry,context(),3,{providers:[],sources:[]},until);
function pauseDigest(target,tracker){
  const original=crypto.subtle.digest.bind(crypto.subtle);let release,notify,paused=false;
  const ready=new Promise(resolve=>{notify=resolve;});
  const hook=tracker.method(crypto.subtle,'digest',async(algorithm,input)=>{
    if(!paused&&Buffer.from(input).equals(Buffer.from(target))){paused=true;await new Promise(resolve=>{release=resolve;notify();});}
    return original(algorithm,input);
  });
  return {ready,release:()=>release(),restore:()=>hook.mock.restore()};
}

test('CE final authenticated revocation evidence A to B remains revoked',async()=>{
  const s=await revokedSetup();s.grant.revocationRef='test:revocation-B';
  assert.equal(s.registry.rightsMatch(s.grant),true);await s.state.activate(await nextPublication(s),context());
  assert.equal(evidence(s).revocationRef,'test:revocation-B');assert.equal(evidence(s).status,'revoked');
  assert.equal(s.state.current(context()).Programme.length,0);assert.equal(s.state.current(context()).Channel.length,1);
});

test('CE final updated revocation evidence does not block unrelated valid metadata updates',async()=>{
  const s=await revokedSetup();s.grant.revocationRef='test:revocation-B';s.data.ContentItem[0].titles.en='Updated authorized title';
  await s.state.activate(await nextPublication(s),context());
  assert.equal(evidence(s).revocationRef,'test:revocation-B');assert.equal(s.state.current(context()).ContentItem[0].titles.en,'Updated authorized title');
  assert.equal(s.state.current(context()).Programme.length,0);
});

test('CE final attempted unrevocation cannot replace committed evidence B',async()=>{
  const s=await revokedSetup();s.grant.revocationRef='test:revocation-B';await s.state.activate(await nextPublication(s),context());
  const previous=s.state.snapshot();s.grant.status='approved';s.grant.revocationRef=null;
  const attempt=await s.publisher.generate(s.data,s.registry,context(),4,{providers:[],sources:[]},until);
  await assert.rejects(s.state.activate(attempt,context()),/INELIGIBLE_PUBLICATION/);
  assert.deepEqual(s.state.snapshot(),previous);assert.equal(evidence(s).revocationRef,'test:revocation-B');assert.equal(s.state.current(context()).Programme.length,0);
});

test('CE final rollback preserves evidence B over old approved and old revoked-A snapshots',async()=>{
  const s=await revokedSetup();s.grant.revocationRef='test:revocation-B';await s.state.activate(await nextPublication(s),context());
  for(const old of [s.old,s.oldA]){
    await s.state.rollback(old,s.publisher,context(),until);
    assert.equal(evidence(s).revocationRef,'test:revocation-B');assert.equal(evidence(s).status,'revoked');assert.equal(s.state.current(context()).Programme.length,0);
  }
});

test('CE final interrupted evidence update learns B only after exact verified resume',async()=>{
  const s=await revokedSetup();s.grant.revocationRef='test:revocation-B';const valid=await nextPublication(s),broken=structuredClone(valid);broken.catalog=new Uint8Array([0]);
  const previous=s.state.snapshot();await assert.rejects(s.state.activate(broken,context()),/SHARD_DIGEST/);
  assert.deepEqual(s.state.snapshot(),previous);assert.equal(evidence(s).revocationRef,'test:revocation-A');assert.equal(s.state.policySequence,3);
  await s.state.activate(valid,context());assert.equal(evidence(s).revocationRef,'test:revocation-B');assert.equal(s.state.revisionStatus().pending,null);
  await assert.rejects(s.state.activate(valid,context()),/REPLAY/);
});

test('CE final unauthenticated or tampered updates cannot change revocation evidence',async()=>{
  const s=await revokedSetup();s.grant.revocationRef='test:revocation-B';const valid=await nextPublication(s),badSignature=structuredClone(valid);badSignature.signature[0]^=1;
  await assert.rejects(s.state.activate(badSignature,context()),/BAD_SIGNATURE/);assert.equal(s.state.policySequence,2);assert.equal(evidence(s).revocationRef,'test:revocation-A');
  const badData=structuredClone(valid);badData.catalog[0]^=1;await assert.rejects(s.state.activate(badData,context()),/SHARD_DIGEST/);
  assert.equal(evidence(s).revocationRef,'test:revocation-A');assert.equal(s.state.current(context()).Programme.length,0);
});

test('CE final invalid evidence fields fail binding and rollback validation without laundering',async()=>{
  const s=await revokedSetup();s.grant.revocationRef='test:revocation-B';const good=await nextPublication(s),data=JSON.parse(new TextDecoder().decode(good.catalog));let sequence=3;
  for(const mutate of [r=>{r.revocationRef=null;},r=>{r.revocationRef='';},r=>{r.rightsHolder='Unapproved holder';},r=>{r.expiresAt='2028-01-01T00:00:00Z';}]){
    const bad=structuredClone(data);mutate(evidence(s,bad));
    await assert.rejects(s.state.activate(await signedFixture(s,bad,sequence++),context()),/INVALID_RightsRecord|ADAPTER_CANNOT/);
    const policy=s.state.policySequence;await assert.rejects(s.state.rollback(bad,s.publisher,context(),until),/INVALID_RightsRecord|ADAPTER_CANNOT/);
    assert.equal(s.state.policySequence,policy);assert.equal(evidence(s).revocationRef,'test:revocation-A');
  }
});

test('CE final exported-path artwork is schema-valid but not eligible for publication',async()=>{
  const s=publicationSetup();s.data.Artwork[0].url=null;s.data.Artwork[0].exportedPath='artwork/test.png';
  assert.equal(core.validateRecord('Artwork',s.data.Artwork[0]).ok,true);
  const projection=core.eligibleProjection(s.data,s.registry,context());assert.equal(projection.Artwork.length,0);assert.equal(projection.Channel[0].logoArtworkId,null);assert.deepEqual(projection.ContentItem[0].artworkIds,[]);
  const publication=await s.publisher.generate(s.data,s.registry,context(),1,{providers:[],sources:[]},until);assert.equal(JSON.parse(new TextDecoder().decode(publication.catalog)).Artwork.length,0);
});

test('CE final observed expiry during each suspended digest cannot commit earlier authorization',{timeout:5000},async t=>{
  for(const stage of ['revision','body','catalog']){
    const s=await revokedSetup();s.grant.revocationRef='test:revocation-B';const publication=await nextPublication(s),previous=s.state.snapshot();
    const {revisionId:discard,...body}=JSON.parse(new TextDecoder().decode(publication.revision));void discard;
    const target=stage==='body'?bytes(body):publication[stage],gate=pauseDigest(target,t.mock);
    const pending=s.state.activate(publication,context());
    try{await gate.ready;assert.equal(s.state.current({...context(),now:until}),null);gate.release();await assert.rejects(pending,/ROLLED_BACK_TIME/);}
    finally{gate.restore();}
    assert.deepEqual(s.state.snapshot(),previous);assert.equal(s.state.current(context()),null);
  }
});

test('CE final caller revocation during a suspended catalog digest remains sticky',{timeout:3000},async t=>{
  const s=await revokedSetup(),publication=await nextPublication(s),previous=s.state.snapshot(),gate=pauseDigest(publication.catalog,t.mock);
  const pending=s.state.activate(publication,context());
  try{await gate.ready;s.state.current({...context(),revokedSourceIds:[s.data.PlaybackSource[0].id]});gate.release();await assert.rejects(pending,/INELIGIBLE_PUBLICATION/);}
  finally{gate.restore();}
  assert.deepEqual(s.state.snapshot(),previous);assert.deepEqual(s.state.revocations().sources,[s.data.PlaybackSource[0].id]);assert.equal(s.state.current(context()).ContentItem.length,0);
});

test('CE final raw JSON empty/trailing input and exact byte boundaries are explicit',()=>{
  const empty=new Uint8Array();assert.throws(()=>core.parseBoundedJson(empty));
  for(const raw of ['{}{}','{} trailing','{"x":'])assert.throws(()=>core.parseBoundedJson(new TextEncoder().encode(raw)));
  const raw=new TextEncoder().encode('{"x":"é"}');assert.deepEqual(core.parseBoundedJson(raw,raw.length),{x:'é'});assert.throws(()=>core.parseBoundedJson(raw,raw.length-1),/SIZE_LIMIT/);
  assert.deepEqual(core.parseBoundedJson(new TextEncoder().encode('{} \n')),{});
});

test('CE final malformed UTF-8 rejects while escaped lone-surrogate JSON has deterministic fingerprinting',async()=>{
  // Wrap invalid bytes in otherwise-valid JSON: a nonfatal decoder would wrongly accept them.
  for(const input of [[0xc3],[0xc3,0x28],[0xed,0xa0,0x80],[0xf4,0x90,0x80,0x80]])assert.throws(()=>core.parseBoundedJson(new Uint8Array([0x22,...input,0x22])));
  assert.throws(()=>core.parseBoundedJson(new TextEncoder().encode('{"x":"\\uZZZZ"}')));
  const lone='\ud800',parsed=core.parseBoundedJson(new TextEncoder().encode('{"x":"\\ud800"}'));assert.equal(parsed.x,lone);
  const source=fixture().data.PlaybackSource[0];source.container=lone;
  const representation={version:1,url:source.url,format:source.format,profile:source.profile,container:source.container,codecs:[...source.codecs].sort(),authPolicy:source.authPolicy,drmPolicy:source.drmPolicy,headersPolicy:source.headersPolicy};
  assert.equal(core.sourceFingerprint(source),await core.contentHash(new TextEncoder().encode(JSON.stringify(representation))));
});

test('CE final fingerprint byte ceiling accepts maximum and rejects maximum plus one',async()=>{
  const max=new Uint8Array(1048576);assert.equal(core.sha256Fingerprint(max),await core.contentHash(max));
  assert.throws(()=>core.sha256Fingerprint(new Uint8Array(1048577)),/FINGERPRINT_INPUT_LIMIT/);
  const source=fixture().data.PlaybackSource[0];source.url='x'.repeat(2049);assert.throws(()=>core.sourceFingerprint(source),/FINGERPRINT_INPUT_LIMIT/);
});
