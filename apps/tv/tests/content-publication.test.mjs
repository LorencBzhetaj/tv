import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceEvidence,core,fixture,context,now,until,publicationSetup,signer,virtualPorts} from './content-fixtures.mjs';
const generate=(s,sequence=1,revocations={providers:[],sources:[]})=>s.publisher.generate(s.data,s.registry,context(),sequence,revocations,until);

test('CE deterministic publication has immutable digested content and explicit test-only signature boundary',async()=>{
  const s=publicationSetup(),one=await generate(s),two=await generate(s);assert.deepEqual(one,two);assert.equal(one.purpose,'test-only');assert.match(new TextDecoder().decode(one.signature),/^TEST-NOT-A-SIGNATURE/);
  const reversed=structuredClone(s.data);for(const kind of core.dataKinds)reversed[kind].reverse();assert.deepEqual(await s.publisher.generate(reversed,s.registry,context(),1,{providers:[],sources:[]},until),one);
});
test('CE production publication and unapproved signing implementations are blocked',()=>{
  assert.throws(()=>new core.CatalogPublisher({mode:'production',signer:signer()}),/UNRESOLVED/);assert.throws(()=>new core.CatalogPublisher({mode:'test-only',signer:{...signer(),purpose:'production-approved'}}));
});
test('CE publisher refuses invalid/incomplete, unknown-provider and cross-provider rights data',async()=>{
  const s=publicationSetup();for(const mutate of [d=>d.RightsRecord.splice(0),d=>d.ContentItem[0].provenance.providerId='unknown',d=>d.RightsRecord[0].providerId='unknown']){const d=structuredClone(s.data);mutate(d);await assert.rejects(s.publisher.generate(d,s.registry,context(),1,{providers:[],sources:[]},until));}
});
test('CE metadata/artwork/EPG rights are independently required for public export',async()=>{
  const s=publicationSetup();s.data.RightsRecord[0].allowedUses=['playback','media-url'];s.registry=new core.ProviderRegistry([s.provider],s.data.RightsRecord,deviceEvidence(s));const p=await generate(s),data=JSON.parse(new TextDecoder().decode(p.catalog));assert.equal(data.ContentItem.length,0);assert.equal(data.Channel.length,0);assert.equal(data.Programme.length,0);assert.equal(data.Artwork.length,0);
});
test('CE control lease and revision sequence must be valid before signing',async()=>{
  const s=publicationSetup();await assert.rejects(generate(s,0));await assert.rejects(s.publisher.generate(s.data,s.registry,context(),1,{providers:[],sources:[]},'2026-01-03T00:00:00Z'));await assert.rejects(s.publisher.generate(s.data,s.registry,{...context(),trustedTime:false},1,{providers:[],sources:[]},until));
});
test('CE atomic activation rejects corruption and preserves exact LKG bytes',async()=>{
  const s=publicationSetup(),one=await generate(s);await s.state.activate(one,context());const previous=s.state.snapshot();const two=await generate(s,2);two.catalog[two.catalog.length-1]^=1;await assert.rejects(s.state.activate(two,context()),/SHARD_DIGEST/);assert.deepEqual(s.state.snapshot(),previous);assert.equal(s.state.current(context()).Channel.length,1);
});
test('CE invalid signatures cannot update policy, revocations or active data',async()=>{
  const s=publicationSetup();await s.state.activate(await generate(s),context());const bad=await generate(s,2,{providers:[s.provider.id],sources:[]});bad.signature[0]^=1;await assert.rejects(s.state.activate(bad,context()),/BAD_SIGNATURE/);assert.equal(s.state.policySequence,1);assert.deepEqual(s.state.revocations(),{providers:[],sources:[]});
});
test('CE signed newer revocation survives partial data failure and safe rollback cannot revive source',async()=>{
  const s=publicationSetup();await s.state.activate(await generate(s),context());const two=await generate(s,2,{providers:[],sources:[s.data.PlaybackSource[0].id]});two.catalog=new Uint8Array([0]);await assert.rejects(s.state.activate(two,context()));assert.equal(s.state.current(context()).ContentItem.length,0);assert.equal(s.state.policySequence,2);
  await s.state.rollback(s.data,s.publisher,context(),until);assert.equal(s.state.policySequence,3);assert.equal(s.state.current(context()).ContentItem.length,0);assert.equal(s.state.current(context()).Channel.length,1);
});
test('CE old policy replay, expired lease and clock rollback fail closed',async()=>{
  const s=publicationSetup(),one=await generate(s);await s.state.activate(one,context());await assert.rejects(s.state.activate(one,context()),/REPLAY/);assert.equal(s.state.current({...context(),now:until}),null);assert.equal(s.state.current({...context(),now:'2025-12-31T23:59:59Z'}),null);assert.equal(s.state.current({...context(),trustedTime:false}),null);
});
test('CE malformed canonical JSON, duplicate keys and unsafe record properties are rejected',async()=>{
  assert.throws(()=>core.canonicalJson({bad:undefined}));const s=publicationSetup(),pub=await generate(s);
  const original=new TextDecoder().decode(pub.control);pub.control=new TextEncoder().encode(original.replace('"schemaVersion":1','"schemaVersion":1,"schemaVersion":1'));pub.signature=await s.security.signer.sign(pub.control);
  await assert.rejects(s.state.activate(pub,context()),/NON_CANONICAL_JSON/);assert.equal(s.state.policySequence,0);
});
test('CE snapshot getters and input objects cannot mutate committed state',async()=>{
  const s=publicationSetup(),pub=await generate(s);await s.state.activate(pub,context());pub.catalog[0]=0;s.state.snapshot().catalog[0]=0;assert.equal(s.state.current(context()).ContentItem.length,1);const copy=s.state.current(context());copy.ContentItem=[];assert.equal(s.state.current(context()).ContentItem.length,1);
});
test('CE activation serialization rejects concurrent reentrant publication',async()=>{
  const s=publicationSetup();let release;const slow={...s.security,signer:{...s.security.signer,verify:()=>new Promise(r=>{release=r;})}},state=new core.CatalogState(s.registry,slow);const pub=await generate(s),first=state.activate(pub,context());await assert.rejects(state.activate(pub,context()),/BUSY/);release(true);await first;
});
test('CE provider revocation removes eligible catalog even when old snapshot is retained',async()=>{
  const s=publicationSetup();await s.state.activate(await generate(s),context());await s.state.activate(await generate(s,2,{providers:[s.provider.id],sources:[]}),context());assert.equal(s.state.current(context()).Channel.length,0);assert.equal(s.state.current(context()).ContentItem.length,0);
});
test('CE refresh isolates malformed provider response and retains its previous timestamps',async()=>{
  const a=fixture('test-a'),b=fixture('test-b');
  a.data.ContentItem[0].aliases=['test-a:movie-alias'];b.data.ContentItem[0].aliases=['test-b:movie-alias'];
  const registry=new core.ProviderRegistry([a.provider,b.provider],[...a.data.RightsRecord,...b.data.RightsRecord],[...deviceEvidence(a),...deviceEvidence(b)]),previous=core.emptyCatalog();
  for(const kind of core.dataKinds)previous[kind]=structuredClone([...a.data[kind],...b.data[kind]]);
  assert.equal(core.validateCatalog(previous).ok,true);
  const expected=structuredClone(previous);expected.ContentItem.find(c=>c.id==='test-b:movie').titles.en='Updated test';
  const timestampFields=['startsAtUTC','endsAtUTC','observedAt','observationExpiresAt','expiresAt','resolvedAt','startsAt','reviewDueAt','reviewedAt','validUntil'];
  for(const kind of core.dataKinds)for(const record of expected[kind])if(record.provenance.providerId==='test-b'){
    for(const field of timestampFields)if(typeof record[field]==='string')record[field]=new Date(record[field]).toISOString();
  }
  let badCalls=0;const bad={...a.adapter,discover:async()=>{badCalls++;return {unexpected:[]};}};
  b.data.ContentItem[0].titles.en='Updated test';
  const refresh=new core.ProviderRefresh(registry,virtualPorts()),result=await refresh.run([bad,b.adapter],previous,context());
  assert.equal(badCalls,1);
  assert.deepEqual(result.failures,[{providerId:'test-a',reason:'invalid-data',attempts:1}]);
  assert.deepEqual(result.refreshed,['test-b']);
  assert.equal(core.validateCatalog(result.data).ok,true);
  for(const kind of core.dataKinds){
    const identities=records=>records.map(record=>[record.id,record.provenance.providerId]).sort(([a],[b])=>a<b?-1:a>b?1:0);
    assert.deepEqual(identities(result.data[kind]),identities(expected[kind]),`${kind}: record IDs and ownership`);
    for(const record of expected[kind])assert.deepEqual(result.data[kind].find(actual=>actual.id===record.id),record,`${kind}: ${record.id}`);
  }
  assert.equal(result.data.SourceObservation.find(o=>o.sourceId==='test-a:mp4').observedAt,now);
});
test('CE transient retries are bounded, respect Retry-After and return a verified batch',async()=>{
  const s=publicationSetup(),ports=virtualPorts();let calls=0;const adapter={...s.adapter,discover:async()=>{calls++;if(calls<3)throw new core.RefreshFailure('rate-limit',1000);return s.data;}};const result=await new core.ProviderRefresh(s.registry,ports).run([adapter],core.emptyCatalog(),context());assert.equal(calls,3);assert.deepEqual(ports.waits,[1000,1000]);assert.equal(result.failures.length,0);
});
test('CE authorization/territory failures never retry or replace last-known-good',async()=>{
  for(const reason of ['authorization','territory']){const s=publicationSetup(),ports=virtualPorts();let calls=0;const adapter={...s.adapter,discover:async()=>{calls++;throw new core.RefreshFailure(reason);}};const result=await new core.ProviderRefresh(s.registry,ports).run([adapter],s.data,context());assert.equal(calls,1);assert.equal(ports.waits.length,0);assert.deepEqual(result.data,s.data);assert.equal(result.failures[0].reason,reason);}
});
test('CE provider quotas and refresh intervals cannot be bypassed by repeated refresh calls',async()=>{
  const f=fixture();f.provider.quotas.requestsPerWindow=1;const registry=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f)),ports=virtualPorts(),refresh=new core.ProviderRefresh(registry,ports);assert.equal((await refresh.run([f.adapter],core.emptyCatalog(),context())).refreshed.length,1);const result=await refresh.run([f.adapter],f.data,context());assert.equal(result.failures[0].reason,'rate-limit');assert.equal(result.failures[0].attempts,0);
});
test('CE unknown adapters cross-provider records and duplicate adapters are rejected',async()=>{
  const s=publicationSetup(),refresh=new core.ProviderRefresh(s.registry,virtualPorts());assert.equal((await refresh.run([{...s.adapter,providerId:'unknown'}],s.data,context())).failures[0].reason,'provider-gate');await assert.rejects(refresh.run([s.adapter,s.adapter],s.data,context()));const other=fixture('other');assert.equal((await refresh.run([{...s.adapter,discover:async()=>other.data}],s.data,context())).failures[0].reason,'invalid-data');
});
test('CE timeout aborts adapter work and does not wait forever',async()=>{
  let signal;await assert.rejects(core.systemRefreshPorts.deadline(s=>{signal=s;return new Promise(()=>{});},2),/timeout/);assert.equal(signal.aborted,true);
});
test('CE malformed provider accessors are quarantined without executing getters',async()=>{
  const s=publicationSetup();let invoked=false;const batch={};Object.defineProperty(batch,'ContentItem',{enumerable:true,get(){invoked=true;throw Error('unsafe');}});const result=await new core.ProviderRefresh(s.registry,virtualPorts()).run([{...s.adapter,discover:async()=>batch}],s.data,context());assert.equal(invoked,false);assert.equal(result.failures[0].reason,'invalid-data');assert.deepEqual(result.data,s.data);
});
test('CE equal-time conflicting observations cannot mask a known failure',()=>{
  const s=publicationSetup(),bad=structuredClone(s.data.SourceObservation[0]);bad.id='test-provider:conflict';bad.provenance.providerRecordId='conflict';bad.resolution='fail';s.data.SourceObservation.push(bad);assert.ok(core.sourceDecision(s.data.PlaybackSource[0],s.data,s.registry,context()).reasons.includes('AMBIGUOUS_OBSERVATION'));
});
test('CE adapters cannot approve or widen registry-pinned rights grants',async()=>{
  const s=publicationSetup();s.data.RightsRecord[0].rightsHolder='Untrusted replacement';
  assert.equal(core.sourceDecision(s.data.PlaybackSource[0],s.data,s.registry,context()).eligible,false);
  await assert.rejects(generate(s),/ADAPTER_CANNOT_APPROVE_OR_WIDEN_RIGHTS/);
  const result=await new core.ProviderRefresh(s.registry,virtualPorts()).run([s.adapter],core.emptyCatalog(),context());assert.equal(result.failures[0].reason,'invalid-data');
});
test('CE narrow provider revocation propagates persistent source tombstones',async()=>{
  const s=publicationSetup();await s.state.activate(await generate(s),context());s.data.RightsRecord[0].status='revoked';s.data.RightsRecord[0].revocationRef='test:provider-revocation';const revoked=await generate(s,2);await s.state.activate(revoked,context());assert.equal(s.state.revocations().sources.length,2);assert.equal(s.state.current(context()).Channel.length,0);
  s.data.RightsRecord[0].status='approved';s.data.RightsRecord[0].revocationRef=null;await s.state.rollback(s.data,s.publisher,context(),until);assert.equal(s.state.current(context()).Channel.length,0);
});
test('CE observing expiry cannot revive LKG by rolling time back to a former valid value',async()=>{
  const s=publicationSetup();await s.state.activate(await generate(s),context());assert.equal(s.state.current({...context(),now:until}),null);assert.equal(s.state.current(context()),null);
});
test('CE refresh run deadline rejects retries that would exceed its bounded job budget',async()=>{
  const s=publicationSetup(),ports=virtualPorts();const adapter={...s.adapter,discover:async()=>{throw new core.RefreshFailure('rate-limit',600000);}};const result=await new core.ProviderRefresh(s.registry,ports).run([adapter],s.data,context());assert.equal(result.failures[0].attempts,1);assert.equal(ports.waits.length,0);
});
