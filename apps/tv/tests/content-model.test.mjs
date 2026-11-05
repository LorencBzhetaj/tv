import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceEvidence,core,fixture,withSeries,context,now,until,publicationSetup} from './content-fixtures.mjs';

test('CE schemas validate all13 canonical records without alternate models',async()=>{
  const f=withSeries(fixture());assert.equal(core.validateRecord('Provider',f.provider).ok,true);
  for(const kind of core.dataKinds)for(const record of f.data[kind])assert.equal(core.validateRecord(kind,record).ok,true,kind);
  assert.equal(core.validateCatalog(f.data).ok,true);const s=publicationSetup(f);const pub=await s.publisher.generate(f.data,s.registry,context(),1,{providers:[],sources:[]},until);
  for(const [kind,bytes]of [['CatalogRevision',pub.revision],['CatalogControl',pub.control]])assert.equal(core.validateRecord(kind,JSON.parse(new TextDecoder().decode(bytes))).ok,true);
});
test('CE schema rejects extra/private fields, unknown schema, malformed enums and nulls',()=>{
  const f=fixture();for(const value of [null,[],{...f.provider,apiKey:'never-export'},{...f.provider,schemaVersion:2},{...f.provider,status:'trusted-by-url'}])assert.equal(core.validateRecord('Provider',value).ok,false);
  assert.equal(core.validateRecord('Unknown',{}).ok,false);
});
test('CE untrusted accessors, cycles, prototypes and oversized/deep input are rejected without execution',()=>{
  const f=fixture();let called=false;Object.defineProperty(f.provider,'name',{get(){called=true;throw Error('getter');},enumerable:true});assert.equal(core.validateRecord('Provider',f.provider).ok,false);assert.equal(called,false);
  const loop={};loop.x=loop;assert.throws(()=>core.canonicalJson(loop));assert.throws(()=>core.normalizeBatch(Object.create({ContentItem:[]})));assert.throws(()=>core.canonicalJson(JSON.parse('{"__proto__":{}}')));
  let deep={};for(let i=0;i<40;i++)deep={deep};assert.throws(()=>core.canonicalJson(deep));assert.equal(core.jsonData(new Date()),false);
});
test('CE URLs and archive paths reject secrets, schemes, private/IP/ambiguous destinations',()=>{
  for(const url of ['http://media.example.org/a','https://user:secret@media.example.org/a','https://127.0.0.1/a','https://2130706433/a','https://[::1]/a','https://a.local/a','https://a.internal/a','file:///a','https://media.example.org/a?token=private','https://media.example.org/a#x'])assert.equal(core.publicHttps(url),false,url);
  for(const p of ['../x','/x','a\\b','a%2Fb','a//b'])assert.equal(core.safePath(p),false,p);
  assert.equal(core.publicHttps('https://media.example.org/a.mp4'),true);
});
test('CE explicit times reject ambiguous timestamps, invalid dates and reversed intervals',()=>{
  for(const time of ['2026-01-01 00:00','2026-02-30T00:00:00Z','not-time'])assert.equal(core.timestamp(time),false);
  const f=fixture();f.data.Programme[0].endsAtUTC=now;assert.equal(core.validateRecord('Programme',f.data.Programme[0]).ok,false);
  assert.equal(core.timestamp('2026-03-29T03:30:00+02:00'),true);
});
test('CE catalog rejects missing references, duplicate IDs and wrong channel EPG mapping',()=>{
  const f=fixture();const variants=[d=>d.RightsRecord.splice(0),d=>d.ContentItem.push(structuredClone(d.ContentItem[0])),d=>d.Programme[0].mappingId='test:wrong',d=>d.PlaybackSource[0].channelId=d.Channel[0].id];
  for(const mutate of variants){const d=structuredClone(f.data);mutate(d);assert.equal(core.validateCatalog(d).ok,false);}
});
test('CE series season episode references are bidirectional and individually typed',()=>{
  const f=withSeries(fixture());f.data.Season[0].episodeIds=[];assert.equal(core.validateCatalog(f.data).ok,false);
});
test('CE registry rejects malformed/unknown/duplicate providers and returns immutable copies',()=>{
  const f=fixture(),r=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));assert.deepEqual(r.reasons('unknown',context()),['UNKNOWN_PROVIDER']);assert.throws(()=>new core.ProviderRegistry([f.provider,f.provider]));assert.throws(()=>new core.ProviderRegistry([{...f.provider,origins:{media:['*']}}]));const copy=r.get(f.provider.id);copy.name='mutated';assert.notEqual(r.get(f.provider.id).name,'mutated');
});
test('CE registry respects expiration revocation approval auth and test/production scope',()=>{
  const f=fixture();for(const patch of [{status:'disabled'},{authorizationStatus:'pending'},{validUntil:now},{authPolicy:'requires-approval'}]){const provider={...f.provider,...patch};if(patch.validUntil)provider.reviewedAt='2025-01-01T00:00:00Z';const r=new core.ProviderRegistry([provider]);assert.ok(r.reasons(provider.id,context()).length);}
  const r=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));assert.ok(r.reasons(f.provider.id,{...context(),testOnly:false}).includes('TEST_ONLY_PROVIDER'));assert.ok(r.reasons(f.provider.id,{...context(),revokedProviderIds:[f.provider.id]}).includes('PROVIDER_REVOKED'));assert.throws(()=>r.adapter({...f.adapter,testOnly:false},context()));
});
test('CE origins must match approved exact media/artwork contracts; public URL is not authorization',()=>{
  const f=fixture(),r=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));assert.equal(r.permits(f.provider.id,'https://media.example.org/a','media'),true);assert.equal(r.permits(f.provider.id,'https://evil.example.org/a','media'),false);assert.equal(r.permits('unknown','https://media.example.org/a','media'),false);
});
test('CE stable IDs do not use titles/URLs and ambiguous IDs are rejected',()=>{
  assert.equal(core.canonicalId('test-provider','movie'),'test-provider:movie');assert.throws(()=>core.canonicalId('p','../title'));const f=fixture();f.data.ContentItem[0].id='invented';assert.throws(()=>core.normalizeRecord('ContentItem',f.data.ContentItem[0]),/AMBIGUOUS/);
});
test('CE normalization preserves attribution and normalizes Unicode language categories and explicit offsets',()=>{
  const f=fixture();const c=f.data.Channel[0];c.names={'en-us':'  Cafe\u0301   TV '};c.languages=['en-us'];c.categoryIds=['legacy'];const out=core.normalizeRecord('Channel',c,{legacy:'news'});assert.deepEqual(out.names,{'en-US':'Café TV'});assert.deepEqual(out.languages,['en-US']);assert.deepEqual(out.categoryIds,['news']);assert.deepEqual(out.provenance,c.provenance);assert.equal(c.categoryIds[0],'legacy');
  f.data.Programme[0].startsAtUTC='2026-01-01T01:00:00+01:00';assert.equal(core.normalizeRecord('Programme',f.data.Programme[0]).startsAtUTC,now);
});
test('CE dedup collapses identical IDs only and reports conflicts/aliases without title merges',()=>{
  const f=fixture();const a=f.data.ContentItem[0],b=structuredClone(a);b.id='test-provider:other';b.provenance.providerRecordId='other';b.aliases=[];const result=core.normalizeBatch({ContentItem:[a,structuredClone(a),b]});assert.equal(result.data.ContentItem.length,2);assert.equal(result.rejections.length,0);
  const conflict={...structuredClone(a),titles:{en:'Different'}};const rejected=core.normalizeBatch({ContentItem:[a,conflict]});assert.equal(rejected.rejections[0].reason,'AMBIGUOUS_DUPLICATE');b.aliases=[...a.aliases];assert.equal(core.normalizeBatch({ContentItem:[a,b]}).rejections[0].reason,'AMBIGUOUS_ALIAS');
});
test('CE normalization rejects unknown collections malformed provider responses and oversized arrays',()=>{
  for(const input of [null,[],{secret:[]},{ContentItem:Array(10001).fill({})}])assert.throws(()=>core.normalizeBatch(input));
  assert.equal(core.normalizeBatch({ContentItem:[{}]}).rejections.length,1);
});
