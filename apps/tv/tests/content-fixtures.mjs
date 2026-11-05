// Controlled test adapter/data only. No endpoint is requested and no real availability is asserted.
import { build } from 'esbuild';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { root } from '../scripts/lib.mjs';
const bundle=await build({entryPoints:[path.join(root,'src/content/index.ts')],bundle:true,platform:'node',format:'esm',target:'node24',write:false});
const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'lori-content-tests-'));
let loaded;
try {const entry=path.join(temporary,'core.mjs');await fs.writeFile(entry,bundle.outputFiles[0].contents,{flag:'wx'});loaded=await import(pathToFileURL(entry).href);}
finally {await fs.rm(temporary,{recursive:true});}
export const core=loaded;
export const now='2026-01-01T00:00:00.000Z',until='2026-01-01T12:00:00.000Z';
export const territory=()=>({worldwide:true,countries:[],excludedCountries:['US']});
export const context=()=>({now,trustedTime:true,country:'AL',testOnly:true,revokedProviderIds:[],revokedSourceIds:[]});
export function fixture(p='test-provider') {
  const provenance=key=>({providerId:p,providerRecordId:key,attribution:'Test fixture — no real provider',evidenceRef:'test:rights-evidence',testOnly:true});
  const base=key=>({schemaVersion:1,id:`${p}:${key}`,provenance:provenance(key)});
  const provider={...base(p),id:p,name:'Test adapter only',contractVersion:'test-v1',type:'test',status:'active',approvalStatus:'approved',authorizationStatus:'approved',origins:{api:['https://api.example.org'],media:['https://media.example.org'],cdn:[],artwork:['https://images.example.org']},capabilities:['discovery','metadata','observations','epg','health','rights'],supportedTerritories:territory(),categoryIds:['news','movies'],attribution:'Test fixture — no real provider',authPolicy:'none',drmPolicy:'none',adPolicy:'provider-native',quotas:{requestsPerWindow:10,windowMs:60000,concurrency:1,maxResponseBytes:2097152},refreshPolicy:{intervalMs:21600000,timeoutMs:100,maxRetries:2},reviewedAt:'2025-01-01T00:00:00Z',validUntil:'2027-01-01T00:00:00Z',rightsRecordIds:[`${p}:rights`]};
  const data=core.emptyCatalog();
  data.RightsRecord.push({...base('rights'),providerId:p,evidenceRef:'test:rights-evidence',rightsHolder:'Test fixture',allowedUses:['metadata','artwork','epg','media-url','playback'],territories:territory(),startsAt:'2025-01-01T00:00:00Z',expiresAt:'2027-01-01T00:00:00Z',reviewDueAt:'2027-01-01T00:00:00Z',status:'approved',revocationRef:null});
  data.Artwork.push({...base('art'),providerId:p,url:'https://images.example.org/test.png',exportedPath:null,mediaType:'image/png',width:117,height:117,rightsRecordId:`${p}:rights`,attribution:'Test image',cachePolicy:'permitted',republication:true,expiresAt:'2027-01-01T00:00:00Z'});
  data.ContentItem.push({...base('movie'),providerIds:[p],aliases:['test:movie-alias'],kind:'movie',titles:{en:'Test movie'},descriptions:{en:'Controlled test data'},classification:'unrated',categoryIds:['movies'],genres:['test'],year:2026,artworkIds:[`${p}:art`],sourceIds:[`${p}:mp4`]});
  data.Channel.push({...base('channel'),providerChannelId:'channel',aliases:[],names:{en:'Test channel'},country:'AL',languages:['en'],categoryIds:['news'],logoArtworkId:`${p}:art`,sourceIds:[`${p}:hls`],epgMappingId:`${p}:mapping`});
  for(const format of ['mp4','hls']){
    data.PlaybackSource.push({...base(format),providerId:p,contentItemId:format==='mp4'?`${p}:movie`:null,channelId:format==='hls'?`${p}:channel`:null,url:`https://media.example.org/${format==='mp4'?'test.mp4':'playlist.m3u8'}`,format,codecs:['avc1','mp4a'],container:format==='mp4'?'mp4':'mpeg-ts',profile:'test:avc-aac',rightsRecordId:`${p}:rights`,territoryPolicy:territory(),expiresAt:'2026-01-02T00:00:00Z',resolvedAt:now,capabilityEvidenceRef:'test:profile',authPolicy:'none',drmPolicy:'none',headersPolicy:'none'});
    data.SourceObservation.push({...base(`observation-${format}`),sourceId:`${p}:${format}`,representationFingerprint:core.sourceFingerprint(data.PlaybackSource.at(-1)),observedAt:now,observationExpiresAt:'2026-01-02T00:00:00Z',resolution:'pass',playlist:format==='hls'?'pass':'unknown',format:'pass',deviceProfileStatus:'pass',deviceProfileEvidenceRef:'test:profile',individualDeviceStatus:'unknown',individualEvidenceRef:null,reasonCodes:[]});
  }
  data.Programme.push({...base('programme'),providerProgrammeId:'programme',channelId:`${p}:channel`,startsAtUTC:now,endsAtUTC:'2026-01-01T01:00:00Z',titles:{en:'Test programme'},descriptions:{en:'Test EPG'},timezoneEvidence:'UTC offset +00:00, test only',mappingId:`${p}:mapping`,revisionRef:'test:epg-v1',validUntil:'2026-01-02T00:00:00Z'});
  const adapter={providerId:p,testOnly:true,discover:async()=>structuredClone(data),metadata:async()=>[],observations:async()=>[],epg:async()=>[],health:async()=>({status:'unknown',reasonCodes:['TEST_ONLY']}),rights:async()=>[]};
  return {provider,data,adapter,base};
}
export function withSeries(f) {
  const {data,base,provider}=f,p=provider.id;data.ContentItem[0].kind='episode';
  data.Series.push({...base('series'),providerSeriesId:'series',aliases:[],titles:{en:'Test series'},descriptions:{en:'Test series'},artworkIds:[],seasonIds:[`${p}:season`]});
  data.Season.push({...base('season'),seriesId:`${p}:series`,providerSeasonId:'season',number:1,order:1,episodeIds:[`${p}:episode`]});
  data.Episode.push({...base('episode'),seriesId:`${p}:series`,seasonId:`${p}:season`,providerEpisodeId:'episode',number:1,order:1,contentItemId:`${p}:movie`});return f;
}
export function signer() {return {purpose:'test-only',keyId:'test:unsigned-stub',sign:async bytes=>new TextEncoder().encode('TEST-NOT-A-SIGNATURE:'+await core.contentHash(bytes)),verify:async(bytes,sig)=>new TextDecoder().decode(sig)==='TEST-NOT-A-SIGNATURE:'+await core.contentHash(bytes)};}
export function deviceEvidence(f) {return f.data.PlaybackSource.map(s=>({reference:'test:profile',providerId:f.provider.id,format:s.format,profile:s.profile,codecs:[...s.codecs],container:s.container,sourceId:null,sourceRepresentation:core.sourceRepresentation(s),testOnly:true}));}
export function publicationSetup(f=fixture()) {const registry=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f)),security={mode:'test-only',signer:signer()};return {...f,registry,security,publisher:new core.CatalogPublisher(security),state:new core.CatalogState(registry,security)};}
export function virtualPorts(){let time=1000;const waits=[];return {waits,advance:ms=>time+=ms,nowMs:()=>time,wait:async ms=>{waits.push(ms);time+=ms;},deadline:async task=>task(new AbortController().signal)};}
