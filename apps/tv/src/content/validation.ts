import type { RecordKind, RecordMap, CatalogData, DataKind } from './model.js';

export function canonicalId(providerId:string,providerRecordId:string):string {
  const valid=(v:string)=>/^[A-Za-z0-9][A-Za-z0-9._~-]{0,80}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
  if(!valid(providerId)||!valid(providerRecordId))throw new Error('AMBIGUOUS_ID');
  return `${providerId}:${providerRecordId}`;
}
export const CATALOG_LIMITS=Object.freeze({channels:1000,contentRecords:500,totalPlayableRecords:1500});
export function catalogBudget(input:unknown):boolean {
  if(!input||typeof input!=='object')return false;
  const channels=Object.getOwnPropertyDescriptor(input,'Channel'),content=Object.getOwnPropertyDescriptor(input,'ContentItem');
  if(!channels||!content||!('value' in channels)||!('value' in content)||!Array.isArray(channels.value)||!Array.isArray(content.value))return false;
  return channels.value.length<=CATALOG_LIMITS.channels&&content.value.length<=CATALOG_LIMITS.contentRecords&&channels.value.length+content.value.length<=CATALOG_LIMITS.totalPlayableRecords;
}
// Bounded raw bytes are the ingestion contract for future untrusted network input.
// Semantic limits follow JSON.parse; neither parsing nor object reflection is a hard heap sandbox.
export function parseBoundedJson(bytes:Uint8Array,maxBytes=2097152):unknown {
  if(!(bytes instanceof Uint8Array)||!Number.isSafeInteger(maxBytes)||maxBytes<=0||bytes.byteLength>maxBytes)throw new Error('SIZE_LIMIT');
  rejectUtf8Bom(bytes);
  const value:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!jsonData(value,maxBytes))throw new Error('NON_JSON_OR_UNBOUNDED_DATA');return value;
}
type Check = (v: unknown) => boolean;
const object = (v: unknown): v is Record<string,unknown> => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const text: Check = v => typeof v === 'string' && v.length > 0 && v.length <= 4096 && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v);
const id: Check = v => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9:._~-]{0,191}$/.test(v) && !['__proto__','constructor','prototype'].includes(v);
const bool: Check = v => typeof v === 'boolean';
const integer = (min: number, max: number): Check => v => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;
const choice = (...values: unknown[]): Check => v => values.includes(v);
const nullable = (check: Check): Check => v => v === null || check(v);
const list = (check: Check, max = 1500): Check => v => Array.isArray(v) && v.length <= max && v.every(check) && new Set(v.map(x => JSON.stringify(x))).size === v.length;
const ids = list(id);
const shape = (fields: Record<string,Check>): Check => v => object(v) && Object.keys(v).length === Object.keys(fields).length && Object.entries(fields).every(([k,c]) => Object.hasOwn(v,k) && c(v[k]));
export function jsonData(value:unknown,maxBytes=2097152):boolean {
  const ancestors=new Set<object>();let count=0,bytes=0;
  const charge=(size:number):boolean=>(bytes+=size)<=maxBytes;
  function stringSize(s:string):boolean {
    if(s.length>4096||!charge(2))return false;
    for(let i=0;i<s.length;i++){
      const c=s.charCodeAt(i);let size=1;
      if(c===34||c===92)size=2;
      else if(c<32)size=[8,9,10,12,13].includes(c)?2:6;
      else if(c>=0xd800&&c<=0xdbff&&i+1<s.length&&s.charCodeAt(i+1)>=0xdc00&&s.charCodeAt(i+1)<=0xdfff){size=4;i++;}
      else if(c>=0xd800&&c<=0xdfff)size=6;
      else if(c>=2048)size=3;else if(c>=128)size=2;
      if(!charge(size))return false;
    }
    return true;
  }
  function visit(v:unknown,depth:number):boolean {
    if(++count>100000||depth>32)return false;
    if(typeof v==='string')return stringSize(v);
    if(v===null||typeof v==='boolean')return charge(v===null?4:v?4:5);
    if(typeof v==='number')return Number.isFinite(v)&&charge(String(v).length);
    if(!v||typeof v!=='object'||ancestors.has(v))return false;
    const array=Array.isArray(v);
    if(array?(Object.getPrototypeOf(v)!==Array.prototype||v.length>10000):!object(v))return false;
    if(!charge(2))return false;
    ancestors.add(v);let properties=0;
    // Reject large enumerable objects before allocating a complete own-key list.
    for(const key in v)if(Object.hasOwn(v,key)){
      if(++properties>(array?10000:2048))return false;
      if(array&&(!/^(0|[1-9][0-9]*)$/.test(key)||Number(key)>=v.length))return false;
      if(['__proto__','constructor','prototype'].includes(key))return false;
      const descriptor=Object.getOwnPropertyDescriptor(v,key);
      if(!descriptor||!('value' in descriptor)||!descriptor.enumerable)return false;
      if(properties>1&&!charge(1))return false;
      if(!array&&(!stringSize(key)||!charge(1)))return false;
      if(!visit(descriptor.value,depth+1))return false;
    }
    // This final structural check allocates keys. It is NOT a hard heap bound for
    // hostile in-memory objects/Proxies; those are outside the raw-JSON boundary.
    // No holes, symbols, hidden fields or non-index array properties.
    const valid=(!array||properties===v.length)&&Reflect.ownKeys(v).length===properties+(array?1:0);
    ancestors.delete(v);return valid;
  }
  return Number.isSafeInteger(maxBytes)&&maxBytes>0&&visit(value,0);
}
export function timestamp(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(v) || !Number.isFinite(Date.parse(v))) return false;
  const year=Number(v.slice(0,4)), month=Number(v.slice(5,7)), day=Number(v.slice(8,10));
  return year >= 1970 && year <= 9999 && month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year,month,0)).getUTCDate();
}
export const safePath = (v: unknown): v is string => typeof v === 'string' && v.length <= 240 && /^[a-zA-Z0-9._/-]+$/.test(v) && !v.startsWith('/') && v.split('/').every(p => p !== '' && p !== '.' && p !== '..');
export function rejectUtf8Bom(bytes: Uint8Array): void {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    throw new Error('UTF8_BOM_FORBIDDEN');
  }
}

function parsePublicHttps(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 2048 ||
      !value.startsWith('https://') || /[\s\\?#\x00-\x1f\x7f]/.test(value) ||
      value.slice(8).split('/')[0]?.includes('@')) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(url.hostname) ||
        /^\d+(?:\.\d+)+$/.test(url.hostname) ||
        /(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export function publicHttps(value: unknown): value is string {
  return typeof value === 'string' && parsePublicHttps(value)?.href === value;
}

export function publicHttpsOrigin(value: unknown): value is string {
  return typeof value === 'string' && parsePublicHttps(value)?.origin === value;
}
const origin: Check = publicHttpsOrigin;
// Assigned ISO 3166-1 alpha-2 codes only; unknown/user-assigned regions deny access.
const countries = new Set('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' '));
export const isCountry = (v:unknown):v is string => typeof v === 'string' && countries.has(v);
const country: Check = isCountry;
const language: Check = v => { try { return typeof v === 'string' && v.length <= 40 && Intl.getCanonicalLocales(v).length === 1; } catch { return false; } };
const localized: Check = v => object(v) && Object.keys(v).length > 0 && Object.keys(v).length <= 32 && Object.entries(v).every(([k,t]) => language(k) && text(t));
const territory = shape({worldwide:bool,countries:list(country,250),excludedCountries:list(country,250)});
const provenance = shape({providerId:id,providerRecordId:id,attribution:text,evidenceRef:id,testOnly:bool});
const base = {schemaVersion:choice(1),id,provenance};
const status=choice('unknown','pass','fail'), auth=choice('none','requires-approval'), digest: Check=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fields: Record<RecordKind,Record<string,Check>> = {
  Provider:{...base,name:text,contractVersion:id,type:choice('live','vod','mixed','metadata','epg','sports','test'),status:choice('active','disabled','revoked'),approvalStatus:choice('approved','pending','denied'),authorizationStatus:choice('approved','pending','denied'),origins:shape({api:list(origin,32),media:list(origin,32),cdn:list(origin,32),artwork:list(origin,32)}),capabilities:list(choice('discovery','metadata','observations','epg','health','rights'),6),supportedTerritories:nullable(territory),categoryIds:ids,attribution:text,authPolicy:auth,drmPolicy:auth,adPolicy:choice('none','provider-native'),quotas:shape({requestsPerWindow:integer(1,10000),windowMs:integer(1,86400000),concurrency:integer(1,2),maxResponseBytes:integer(1,2097152)}),refreshPolicy:shape({intervalMs:integer(1,86400000),timeoutMs:integer(1,10000),maxRetries:integer(0,2)}),reviewedAt:timestamp,validUntil:timestamp,rightsRecordIds:ids},
  RightsRecord:{...base,providerId:id,evidenceRef:id,rightsHolder:text,allowedUses:list(choice('metadata','artwork','epg','media-url','playback'),5),territories:nullable(territory),startsAt:timestamp,expiresAt:timestamp,reviewDueAt:timestamp,status:choice('approved','pending','denied','revoked'),revocationRef:nullable(id)},
  ContentItem:{...base,providerIds:ids,aliases:ids,kind:choice('movie','episode'),titles:localized,descriptions:localized,classification:nullable(text),categoryIds:ids,genres:list(text,64),year:nullable(integer(1880,9999)),artworkIds:ids,sourceIds:ids},
  Channel:{...base,providerChannelId:id,aliases:ids,names:localized,country:nullable(country),languages:list(language,32),categoryIds:ids,logoArtworkId:nullable(id),sourceIds:ids,epgMappingId:nullable(id)},
  Series:{...base,providerSeriesId:id,aliases:ids,titles:localized,descriptions:localized,artworkIds:ids,seasonIds:ids},
  Season:{...base,seriesId:id,providerSeasonId:id,number:nullable(integer(0,100000)),order:integer(0,100000),episodeIds:ids},
  Episode:{...base,seriesId:id,seasonId:id,providerEpisodeId:id,number:nullable(integer(0,100000)),order:integer(0,100000),contentItemId:id},
  PlaybackSource:{...base,providerId:id,contentItemId:nullable(id),channelId:nullable(id),url:publicHttps,format:choice('hls','mp4'),codecs:list(text,16),container:text,profile:id,rightsRecordId:id,territoryPolicy:nullable(territory),expiresAt:timestamp,resolvedAt:timestamp,capabilityEvidenceRef:nullable(id),authPolicy:auth,drmPolicy:auth,headersPolicy:choice('none')},
  SourceObservation:{...base,sourceId:id,representationFingerprint:digest,observedAt:timestamp,observationExpiresAt:timestamp,resolution:status,playlist:status,format:status,deviceProfileStatus:status,deviceProfileEvidenceRef:nullable(id),individualDeviceStatus:status,individualEvidenceRef:nullable(id),reasonCodes:ids},
  Programme:{...base,providerProgrammeId:id,channelId:id,startsAtUTC:timestamp,endsAtUTC:timestamp,titles:localized,descriptions:localized,timezoneEvidence:text,mappingId:id,revisionRef:id,validUntil:timestamp},
  Artwork:{...base,providerId:id,url:nullable(publicHttps),exportedPath:nullable(safePath),mediaType:choice('image/png','image/jpeg','image/webp'),width:integer(1,8192),height:integer(1,8192),rightsRecordId:id,attribution:text,cachePolicy:choice('none','permitted'),republication:bool,expiresAt:timestamp},
  CatalogRevision:{schemaVersion:choice(1),revisionId:digest,generatedAt:timestamp,shards:list(shape({path:safePath,digest,bytes:integer(1,2097152),required:bool}),64),requiredShardPaths:list(safePath,64),providerIds:ids,attribution:list(text,1500)},
  CatalogControl:{schemaVersion:choice(1),policySequence:integer(1,Number.MAX_SAFE_INTEGER),currentRevision:digest,revisionDigest:digest,issuedAt:timestamp,validUntil:timestamp,revokedProviderIds:ids,revokedSourceIds:ids,signingKeyId:id,envelopeVersion:choice(1)},
};
export const dataKinds: DataKind[]=['RightsRecord','ContentItem','Channel','Series','Season','Episode','PlaybackSource','SourceObservation','Programme','Artwork'];
export type Validation<T> = {ok:true;value:T} | {ok:false;reasons:string[]};
export function validateRecord<K extends RecordKind>(kind:K,input:unknown):Validation<RecordMap[K]> {
  if(!Object.hasOwn(fields,kind))return {ok:false,reasons:['UNKNOWN_SCHEMA']};
  if(!jsonData(input)||!shape(fields[kind])(input))return {ok:false,reasons:[`INVALID_${kind}`]};
  const v=input as RecordMap[K];const r=input as Record<string,unknown>;
  // Existing namespace exceptions: Provider uses its bare registry key;
  // CatalogRevision uses a digest, CatalogControl uses its policy sequence.
  if(kind==='Provider'){
    const p=input as RecordMap['Provider'];if(p.id!==p.provenance.providerId)return {ok:false,reasons:['AMBIGUOUS_PROVIDER_ID']};
  }else if(kind!=='CatalogRevision'&&kind!=='CatalogControl'){
    const record=input as RecordMap[DataKind];
    try{if(record.id!==canonicalId(record.provenance.providerId,record.provenance.providerRecordId))return {ok:false,reasons:['AMBIGUOUS_CANONICAL_ID']};}
    catch{return {ok:false,reasons:['AMBIGUOUS_CANONICAL_ID']};}
  }
  const ordered=(start:string,end:string)=>Date.parse(r[start] as string)<Date.parse(r[end] as string);
  if(kind==='Provider'&&!ordered('reviewedAt','validUntil') || kind==='RightsRecord'&&(!ordered('startsAt','expiresAt')||!ordered('startsAt','reviewDueAt')) || kind==='PlaybackSource'&&(!ordered('resolvedAt','expiresAt')||Number(r.contentItemId!==null)+Number(r.channelId!==null)!==1) || kind==='SourceObservation'&&(!ordered('observedAt','observationExpiresAt') || r.deviceProfileStatus==='pass'&&!r.deviceProfileEvidenceRef || r.individualDeviceStatus==='pass'&&!r.individualEvidenceRef) || kind==='Programme'&&!ordered('startsAtUTC','endsAtUTC') || kind==='Artwork'&&Number(r.url!==null)+Number(r.exportedPath!==null)!==1 || kind==='CatalogControl'&&(!ordered('issuedAt','validUntil')||Date.parse(r.validUntil as string)-Date.parse(r.issuedAt as string)>86400000)) return {ok:false,reasons:[`INVALID_${kind}_RELATIONSHIP`]};
  return {ok:true,value:structuredClone(v)};
}
export function emptyCatalog():CatalogData {return {RightsRecord:[],ContentItem:[],Channel:[],Series:[],Season:[],Episode:[],PlaybackSource:[],SourceObservation:[],Programme:[],Artwork:[]};}
export function validateCatalog(input:unknown):Validation<CatalogData> {
  if(!catalogBudget(input))return {ok:false,reasons:['CATALOG_BUDGET']};
  if(!jsonData(input)||!object(input)||Object.keys(input).length!==dataKinds.length)return {ok:false,reasons:['INVALID_CATALOG']};
  const seen=new Set<string>();
  for(const kind of dataKinds){const entries=input[kind];if(!Array.isArray(entries)||entries.length>10000)return {ok:false,reasons:[`INVALID_${kind}_COLLECTION`]};for(const entry of entries){const result=validateRecord(kind,entry);if(!result.ok)return result;const id=result.value.id;if(seen.has(id))return {ok:false,reasons:['DUPLICATE_ID']};seen.add(id);}}
  const data=structuredClone(input) as unknown as CatalogData;
  // Enforce identity disjointness on direct publication/activation paths too,
  // not only adapter normalization. Resolve aliases only after the full ID set exists.
  const canonicalIds=new Set(dataKinds.flatMap(kind=>data[kind].map(record=>record.id))),aliasOwners=new Map<string,string>();
  for(const kind of dataKinds)for(const record of data[kind])if('aliases' in record)for(const alias of record.aliases){
    if(canonicalIds.has(alias)||aliasOwners.has(alias)&&aliasOwners.get(alias)!==record.id)return {ok:false,reasons:['AMBIGUOUS_ALIAS_ID']};
    aliasOwners.set(alias,record.id);
  }
  const has=(kind:DataKind,id:string)=>data[kind].some(x=>x.id===id);
  for(const item of data.ContentItem)if(item.sourceIds.some(id=>!data.PlaybackSource.some(s=>s.id===id&&s.contentItemId===item.id))||item.artworkIds.some(id=>!has('Artwork',id)))return {ok:false,reasons:['BROKEN_CONTENT_REFERENCE']};
  for(const c of data.Channel)if(c.sourceIds.some(id=>!data.PlaybackSource.some(s=>s.id===id&&s.channelId===c.id))||c.logoArtworkId!==null&&!has('Artwork',c.logoArtworkId))return {ok:false,reasons:['BROKEN_CHANNEL_REFERENCE']};
  for(const s of data.PlaybackSource)if(!has('RightsRecord',s.rightsRecordId)||(s.contentItemId!==null&&!has('ContentItem',s.contentItemId))||(s.channelId!==null&&!has('Channel',s.channelId)))return {ok:false,reasons:['BROKEN_SOURCE_REFERENCE']};
  for(const o of data.SourceObservation)if(!has('PlaybackSource',o.sourceId))return {ok:false,reasons:['BROKEN_OBSERVATION_REFERENCE']};
  for(const s of data.Series)if(s.seasonIds.some(id=>!data.Season.some(x=>x.id===id&&x.seriesId===s.id)))return {ok:false,reasons:['BROKEN_SERIES_REFERENCE']};
  for(const s of data.Season)if(!data.Series.some(series=>series.id===s.seriesId&&series.seasonIds.includes(s.id))||s.episodeIds.some(id=>!data.Episode.some(x=>x.id===id&&x.seasonId===s.id&&x.seriesId===s.seriesId)))return {ok:false,reasons:['BROKEN_SEASON_REFERENCE']};
  for(const e of data.Episode)if(!has('Series',e.seriesId)||!data.Season.some(s=>s.id===e.seasonId&&s.seriesId===e.seriesId&&s.episodeIds.includes(e.id))||!data.ContentItem.some(c=>c.id===e.contentItemId&&c.kind==='episode'))return {ok:false,reasons:['BROKEN_EPISODE_REFERENCE']};
  for(const c of data.ContentItem)if(c.kind==='episode'&&!data.Episode.some(e=>e.contentItemId===c.id))return {ok:false,reasons:['ORPHAN_EPISODE_CONTENT']};
  for(const p of data.Programme)if(!data.Channel.some(c=>c.id===p.channelId&&c.epgMappingId===p.mappingId))return {ok:false,reasons:['BROKEN_EPG_MAPPING']};
  for(const a of data.Artwork)if(!has('RightsRecord',a.rightsRecordId))return {ok:false,reasons:['BROKEN_ARTWORK_RIGHTS']};
  return {ok:true,value:data};
}
