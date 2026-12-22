import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './ts-load.mjs';
const {ownedMedia}=await loadTs('src/providers/owned-media.ts');
const signal=new AbortController().signal, key='m:tmdb:1';
for (const provider of ['torbox','real-debrid']) test(provider+' broker contract, profile fencing and rate limit',async()=>{
  let calls=0,status=429,now=0,removed=false;
  const port=async (service,path,ref)=>{
    calls++;
    assert.equal(service,provider);
    assert.equal(path,provider==='torbox'?'/v1/api/user/me':'/rest/1.0/user');
    assert.equal(ref,'private');
    return {status,body:provider==='torbox'?{success:true,error:null,data:{plan:2}}:{type:'premium',premium:100}};
  };
  const candidate={providerId:provider,workKey:key,lane:'user',credentialRef:'private',refresh:'resolve-again',url:'https://media.example/a.mp4'};
  const inventory={findOwned:async()=>['a','b','../'],resolveOwned:async()=>[candidate,{...candidate,url:'https://other.example/a.mp4'},{...candidate,workKey:'other'}]};
  const adapter=ownedMedia(provider,'private',port,inventory,id=>id==='a',c=>c.url===candidate.url,()=>now,async()=>{removed=true});
  assert.deepEqual(await adapter.findOwned('foreign',key,signal),[]);
  assert.equal(await adapter.entitlement('private',signal),'unknown');
  status=200;
  assert.deepEqual(await adapter.findOwned('private',key,signal),[]);
  assert.equal(calls,1);
  now=60001;
  assert.deepEqual(await adapter.resolveOwned('private','b',key,signal),[]);
  assert.deepEqual(await adapter.resolveOwned('private','a',key,signal),[candidate]);
  status=401;
  assert.deepEqual(await adapter.findOwned('private',key,signal),[]);
  assert.equal(removed,true);
  status=200;
  assert.deepEqual(await adapter.findOwned('private',key,signal),[]);
});

const {privateLibrary}=await loadTs('src/providers/owned-media.ts');
for (const service of ['torbox','real-debrid']) test(service+' private inventory, safe resolution, refresh and revocation',async()=>{
  const tor=service==='torbox', id=tor?'7':'own';
  let attempts=0, renewals=0, removals=0, quota=false, now=0;
  const candidate={providerId:service,credentialRef:'p',lane:'user',refresh:'resolve-again',workKey:key,url:'https://media.example/item.mp4'};
  const broker={
    async get(provider,path,ref){
      assert.equal(provider,service); assert.equal(ref,'p');
      if (!tor && !attempts++) return {status:401};
      if (!path.includes('?')) return {status:200,body:tor?{success:true,error:null,data:{plan:1}}:{type:'premium',premium:12}};
      if (quota) return {status:429};
      const rows=path.endsWith('offset=0')?Array(50).fill({id:tor?3:'other'}):[{id:tor?7:id,download:'https://ignored.example/'}];
      return {status:200,body:tor?{success:true,error:null,data:rows}:rows};
    },
    async refreshOnce(){renewals++;return true},
    async forget(){removals++},
    async resolve(){return [candidate,{...candidate,url:'https://bad.example/'},{...candidate,unsupported:true}]}
  };
  const lib=privateLibrary(service,'p',broker,x=>x===id,c=>new URL(c.url).hostname==='media.example',c=>!c.unsupported,()=>now);
  assert.deepEqual(await lib.findOwned('p',key,signal),[id]);
  assert.equal(renewals,tor?0:1);
  assert.deepEqual(await lib.resolveOwned('p',id,key,signal),[candidate]);
  quota=true;
  assert.deepEqual(await lib.findOwned('p',key,signal),[]);
  quota=false;
  assert.deepEqual(await lib.findOwned('p',key,signal),[]);
  now=60001;
  assert.deepEqual(await lib.findOwned('p',key,signal),[id]);
  broker.get=async()=>({status:401});
  assert.deepEqual(await lib.findOwned('p',key,signal),[]);
  assert.equal(removals,1);
  assert.deepEqual(await lib.findOwned('p',key,signal),[]);
});
