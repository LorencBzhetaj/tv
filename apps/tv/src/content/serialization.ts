import { jsonData } from './validation.js';
export function canonicalJson(value:unknown):string {
  if(!jsonData(value))throw new Error('NON_JSON_OR_UNBOUNDED_DATA');
  function canonical(v:unknown):unknown {
    if(Array.isArray(v))return v.map(canonical);
    if(v!==null&&typeof v==='object')return Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,x])=>[k,canonical(x)]));
    return v;
  }
  return JSON.stringify(canonical(value));
}
