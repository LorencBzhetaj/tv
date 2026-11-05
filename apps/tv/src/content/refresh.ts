import type { CatalogData, EvaluationContext, ProviderAdapter, AdapterContext } from './model.js';
import { ProviderRegistry } from './registry.js';
import { normalizeBatch } from './normalization.js';
import { emptyCatalog, dataKinds, validateCatalog, jsonData, parseBoundedJson } from './validation.js';
import { canonicalJson } from './serialization.js';
import { validateProviderBindings } from './publisher.js';

export type RetryClass='timeout'|'network'|'rate-limit'|'authorization'|'territory'|'invalid-data'|'unknown';
export class RefreshFailure extends Error { retryClass:RetryClass;retryAfterMs:number;constructor(kind:RetryClass,retryAfterMs=0){super(kind);this.retryClass=kind;this.retryAfterMs=retryAfterMs;} }
export interface RefreshPorts { nowMs():number; wait(ms:number):Promise<void>; deadline<T>(task:(signal:AbortSignal)=>Promise<T>,ms:number):Promise<T> }
export const systemRefreshPorts:RefreshPorts={nowMs:()=>performance.now(),wait:ms=>new Promise(resolve=>setTimeout(resolve,ms)),deadline:async(task,ms)=>{
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([task(controller.signal),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new RefreshFailure('timeout'));},ms);})]);}finally{if(timer!==undefined)clearTimeout(timer);controller.abort();}
}};
export interface RefreshReport { data:CatalogData; failures:Array<{providerId:string;reason:RetryClass|'provider-gate';attempts:number}>; refreshed:string[] }
export class ProviderRefresh {
  private registry:ProviderRegistry;private ports:RefreshPorts;private windows=new Map<string,{start:number;count:number}>();private active=new Set<string>();private refreshedAt=new Map<string,number>();
  constructor(registry:ProviderRegistry,ports:RefreshPorts=systemRefreshPorts){this.registry=registry;this.ports=ports;}
  async run(adapters:readonly ProviderAdapter[],previous:CatalogData,context:EvaluationContext):Promise<RefreshReport> {
    const validated=validateCatalog(previous);if(!validated.ok)throw new Error('INVALID_PREVIOUS_CATALOG');
    const output=structuredClone(validated.value),failures:RefreshReport['failures']=[],refreshed:string[]=[];
    if(adapters.length>100||new Set(adapters.map(a=>a.providerId)).size!==adapters.length)throw new Error('ADAPTER_LIMIT_OR_DUPLICATE');
    if(!context.testOnly||!context.trustedTime)throw new Error('REFRESH_PRODUCTION_TIME_GATE');
    const runDeadline=this.ports.nowMs()+600000;
    for(const adapter of [...adapters].sort((a,b)=>a.providerId<b.providerId?-1:1)){
      let attempts=0;const p=this.registry.get(adapter.providerId);
      try{this.registry.adapter(adapter,context);if(!p||this.active.has(p.id)||this.active.size>=2)throw new Error('PROVIDER_BUSY');}
      catch{failures.push({providerId:adapter.providerId,reason:'provider-gate',attempts});continue;}
      if(this.ports.nowMs()-(this.refreshedAt.get(p.id)??-Infinity)<p.refreshPolicy.intervalMs){failures.push({providerId:p.id,reason:'rate-limit',attempts});continue;}
      this.active.add(p.id);
      try {
        for(;;){
          const current=this.ports.nowMs();if(!Number.isFinite(current)||current<0)throw new RefreshFailure('unknown');
          if(current>=runDeadline)throw new RefreshFailure('timeout');
          let window=this.windows.get(p.id);if(!window||current-window.start>=p.quotas.windowMs){window={start:current,count:0};this.windows.set(p.id,window);}
          if(current<window.start)throw new RefreshFailure('unknown');
          if(window.count>=p.quotas.requestsPerWindow)throw new RefreshFailure('rate-limit',p.quotas.windowMs-(current-window.start));
          window.count++;attempts++;
          try {
            const response=await this.ports.deadline((signal)=>adapter.discover({signal,now:context.now}),Math.min(p.refreshPolicy.timeoutMs,runDeadline-current));
            // Raw-byte port is canonical JSON for this controlled core. Real upstream
            // feed parsing requires its own approved bounded adapter contract.
            const batch=response instanceof Uint8Array?parseBoundedJson(response,p.quotas.maxResponseBytes):response;
            if(response instanceof Uint8Array&&canonicalJson(batch)!==new TextDecoder('utf-8',{fatal:true}).decode(response))throw new RefreshFailure('invalid-data');
            // Future transports must also cap received/decompressed bytes before parsing.
            if(!jsonData(batch,p.quotas.maxResponseBytes))throw new RefreshFailure('invalid-data');
            const normalized=normalizeBatch(batch);if(normalized.rejections.length)throw new RefreshFailure('invalid-data');
            const checked=validateCatalog(normalized.data);if(!checked.ok)throw new RefreshFailure('invalid-data');validateProviderBindings(checked.value,this.registry);
            for(const kind of dataKinds)if(checked.value[kind].some(r=>r.provenance.providerId!==p.id))throw new RefreshFailure('invalid-data');
            const candidate=emptyCatalog();for(const kind of dataKinds)(candidate[kind] as unknown[])=[...output[kind].filter(r=>r.provenance.providerId!==p.id),...checked.value[kind]];
            const merged=validateCatalog(candidate);if(!merged.ok)throw new RefreshFailure('invalid-data');
            for(const kind of dataKinds)(output[kind] as unknown[])=merged.value[kind];refreshed.push(p.id);this.refreshedAt.set(p.id,this.ports.nowMs());break;
          } catch(error){const failure=error instanceof RefreshFailure?error:new RefreshFailure('invalid-data');
            const transient=['timeout','network','rate-limit'].includes(failure.retryClass);
            const wait=Math.max(250*2**(attempts-1),failure.retryAfterMs);
            if(!transient||attempts>p.refreshPolicy.maxRetries||wait>600000||this.ports.nowMs()+wait>=runDeadline)throw failure;
            await this.ports.wait(wait);
          }
        }
      }catch(error){failures.push({providerId:p.id,reason:error instanceof RefreshFailure?error.retryClass:'invalid-data',attempts});}
      finally{this.active.delete(p.id);}
    }
    return {data:output,failures,refreshed};
  }
}
export type AdapterCallContext = AdapterContext;
