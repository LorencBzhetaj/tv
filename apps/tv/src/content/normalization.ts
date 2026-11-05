import type { RecordKind, RecordMap, DataKind, CatalogData } from './model.js';
import { dataKinds, emptyCatalog, validateRecord, jsonData } from './validation.js';
export { canonicalId } from './validation.js';
import { canonicalJson } from './serialization.js';

export function normalizeText(value:string):string {return value.normalize('NFC').trim().replace(/\s+/g,' ');}
export function normalizeLanguage(value:string):string {return Intl.getCanonicalLocales(value)[0]??'';}
export function normalizeRecord<K extends RecordKind>(kind:K,input:unknown,categoryMapping:Readonly<Record<string,string>> = {}):RecordMap[K] {
  const parsed=validateRecord(kind,input);if(!parsed.ok)throw new Error(parsed.reasons.join(','));
  const value=parsed.value as unknown as Record<string,unknown>;
  for(const key of ['titles','descriptions','names'])if(value[key]){
    const localized:Record<string,string>={};for(const [language,text]of Object.entries(value[key] as Record<string,string>)){const tag=normalizeLanguage(language);if(Object.hasOwn(localized,tag))throw new Error('AMBIGUOUS_LANGUAGE_ALIAS');localized[tag]=normalizeText(text);}
    value[key]=Object.fromEntries(Object.entries(localized).sort(([a],[b])=>a<b?-1:a>b?1:0));
  }
  if(Array.isArray(value.languages))value.languages=[...new Set((value.languages as string[]).map(normalizeLanguage))].sort();
  if(Array.isArray(value.categoryIds))value.categoryIds=[...new Set((value.categoryIds as string[]).map(id=>Object.hasOwn(categoryMapping,id)?categoryMapping[id]!:id))].sort();
  for(const key of ['aliases','providerIds','artworkIds','sourceIds','rightsRecordIds'])if(Array.isArray(value[key]))value[key]=[...(value[key] as string[])].sort();
  for(const key of ['startsAtUTC','endsAtUTC','observedAt','observationExpiresAt','expiresAt','resolvedAt','startsAt','reviewDueAt','reviewedAt','validUntil'])if(typeof value[key]==='string')value[key]=new Date(value[key]).toISOString();
  const checked=validateRecord(kind,value);if(!checked.ok)throw new Error(checked.reasons.join(','));return checked.value;
}
export function normalizeBatch(input:unknown):{data:CatalogData;rejections:Array<{kind:string;index:number;reason:string}>} {
  const data=emptyCatalog(),rejections:Array<{kind:string;index:number;reason:string}>=[];
  if(!jsonData(input)||!input||typeof input!=='object'||Array.isArray(input)||Object.getPrototypeOf(input)!==Object.prototype)throw new Error('MALFORMED_PROVIDER_RESPONSE');
  const obj=input as Record<string,unknown>;
  if(Object.keys(obj).some(k=>!dataKinds.includes(k as DataKind)))throw new Error('UNKNOWN_COLLECTION');
  for(const kind of dataKinds){const entries=obj[kind]??[];if(!Array.isArray(entries)||entries.length>10000)throw new Error('RESPONSE_LIMIT');const seen=new Map<string,string>(),aliases=new Map<string,string>();
    for(const [index,entry]of entries.entries())try {
      const normalized=normalizeRecord(kind,entry);const bytes=canonicalJson(normalized),old=seen.get(normalized.id);
      if(aliases.has(normalized.id)&&aliases.get(normalized.id)!==normalized.id)throw new Error('AMBIGUOUS_ALIAS_ID');
      if(old!==undefined){if(old!==bytes)throw new Error('AMBIGUOUS_DUPLICATE');continue;}
      for(const alias of ('aliases' in normalized?normalized.aliases:[]) as string[]){const owner=aliases.get(alias);if(owner&&owner!==normalized.id)throw new Error('AMBIGUOUS_ALIAS');if(alias===normalized.id||seen.has(alias))throw new Error('AMBIGUOUS_ALIAS_ID');}
      for(const alias of ('aliases' in normalized?normalized.aliases:[]) as string[])aliases.set(alias,normalized.id);
      seen.set(normalized.id,bytes);(data[kind] as Array<RecordMap[typeof kind]>).push(normalized);
    }catch(error){rejections.push({kind,index,reason:error instanceof Error?error.message:'INVALID_RECORD'});}
    data[kind].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  }
  return {data,rejections};
}
