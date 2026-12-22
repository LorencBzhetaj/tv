import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { loadTs } from './ts-load.mjs';
const {recoverRegistry,startProviderControl}=await loadTs('src/providers/registry-recovery.ts');
const {buildRegistryPublication}=await loadTs('src/providers/provider-control.ts');
const sha256=t=>crypto.createHash('sha256').update(t).digest('hex');
const keys=()=>crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const registry=keys(), authority=keys();
const pub=k=>crypto.subtle.importKey('jwk',k.publicKey.export({format:'jwk'}),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
const sign=(key,t)=>crypto.sign('sha256',Buffer.from(t),{key:key.privateKey,dsaEncoding:'ieee-p1363'});
const generatedAt='2026-12-19T00:00:00.000Z', now=Date.parse(generatedAt)+100;
const files=Object.fromEntries(buildRegistryPublication(JSON.stringify({schemaVersion:1,kind:'lori-provider-registry',sequence:2,generatedAt,providers:[]}),
  {generatedAt,validUntil:new Date(now+90000).toISOString(),sha256,sign:t=>({scheme:'ecdsa-p256-sha256',keyId:'k',value:sign(registry,t).toString('base64')})}));
const chain=JSON.stringify([files]);
async function setup() {
  const scope='dev/unit', controlSha256=sha256(JSON.parse(files['control.json']).payload), cumulativeDenialsSha256=sha256('[]');
  let state={sequence:1,checkedAt:now-10,controlSha256,cumulativeDenialsSha256,denials:[]}, stored;
  return {scope, authorityKey:await pub(authority),registryTrust:{allowTestSignature:false,anchors:new Map([['k',await pub(registry)]]),sha256,subtle:crypto.subtle},
    trustedTime:()=>now,read:async()=>state,readChain:async()=>stored,
    commit:async(_,expected,next,text)=>{if(expected!==state)return false;state=next;stored=text;return true},
    request:async challenge=>{
      const body=JSON.stringify({purpose:'lori-registry-v1',scope,sequence:2,controlSha256,cumulativeDenialsSha256,validFromMs:now,validUntilMs:now+5000,challenge});
      return {body,signature:sign(authority,body)};
    }};
}
const run=(p,c=chain)=>recoverRegistry(c,p,new AbortController().signal);
test('strict startup quarantines legacy storage and fails closed on offline restart or clock loss',async()=>{
  const ports=await setup(), origin='https://local.example';
  const opts={trust:ports.registryTrust,kv:{get:()=>assert.fail('legacy read')},nowMs:()=>now,
    build:{apiOrigins:new Set([origin]),mediaOrigins:new Set()}};
  assert.equal((await startProviderControl(opts)).blocked(origin,'api'),'disabled');
  const request={ports,signal:new AbortController().signal};
  const policy=await startProviderControl(opts,{...request,replacement:chain});
  assert.equal(policy.status,'kept');
  assert.equal(policy.blocked(origin,'api'),null);
  ports.trustedTime=()=>null;
  assert.equal(policy.blocked(origin,'api'),'disabled');
  ports.trustedTime=()=>now;
  assert.equal(policy.mediaAllowed(new Set([origin])).size,0);
  assert.equal((await startProviderControl(opts,request)).status,'kept');
  ports.authorityKey=await pub(keys());
  assert.equal((await startProviderControl(opts,request)).status,'rejected:RECOVERY_REQUIRED');
  ports.request=async()=>{throw Error('offline')};
  assert.equal((await startProviderControl(opts,request)).rows().length,0);
});

test('approved signer rotation retains historical revocations on protected restart',async()=>{
  const ports=await setup(), nextKey=keys(), origin='https://local.example';
  const make=(sequence,status,id,key)=>Object.fromEntries(buildRegistryPublication(JSON.stringify({
    schemaVersion:1,kind:'lori-provider-registry',sequence,generatedAt,
    providers:[{id:'aaa',kind:'xtream',name:'Local',basis:'owner-entitled',basisRef:'Test',
      status,apiOrigins:[origin],mediaOrigins:[],contentTypes:['movie'],updatedAt:generatedAt}]
  }),{generatedAt,validUntil:new Date(now+90000).toISOString(),sha256,
    sign:t=>({scheme:'ecdsa-p256-sha256',keyId:id,value:sign(key,t).toString('base64')})}));
  const revoke=make(2,'revoked','k',registry), head=make(3,'active','rotated',nextKey);
  const replacement=JSON.stringify([revoke,head]);
  const opts={trust:ports.registryTrust,kv:{},nowMs:()=>now,build:{apiOrigins:new Set([origin]),mediaOrigins:new Set()}};
  ports.request=async challenge=>{
    const body=JSON.stringify({purpose:'lori-registry-v1',scope:ports.scope,sequence:3,
      controlSha256:sha256(JSON.parse(head['control.json']).payload),
      cumulativeDenialsSha256:sha256(JSON.stringify([JSON.stringify(['aaa',[origin],[]])])),
      validFromMs:now,validUntilMs:now+5000,challenge});
    return {body,signature:sign(authority,body)};
  };
  const request={ports,signal:new AbortController().signal};
  assert.equal((await startProviderControl(opts,{...request,replacement})).blocked(origin,'api'),'disabled');
  ports.registryTrust.anchors.set('rotated',await pub(nextKey));
  const result=await startProviderControl(opts,{...request,replacement});
  assert.equal(result.status,'kept');
  assert.equal(result.blocked(origin,'api'),'revoked');
  assert.equal((await startProviderControl(opts,request)).blocked(origin,'api'),'revoked');
  assert.equal(await run(ports,JSON.stringify([head])),false);
});
test('independent signed challenge, exact migration, restart and replay',async()=>{
  const p=await setup(), request=p.request;
  let last;
  p.request=async n=>last=await request(n);
  assert.equal(await run(p),true);
  p.request=async()=>last;
  assert.equal(await run(p),false);
  p.request=request;
  assert.equal(await run(p,await p.readChain()),true);
});
test('deny wrong key, offline, missing time, rollback, conflict and torn writes',async()=>{
  const p=await setup();
  for(const overrides of [{authorityKey:await pub(keys())},{trustedTime:()=>null},{trustedTime:()=>now-100},
    {request:async()=>{throw Error()}},{commit:async()=>false},{readChain:async()=>''},
    {read:async()=>({...await p.read(),sequence:3})},{read:async()=>({...await p.read(),sequence:2,controlSha256:'f'.repeat(64)})},
    {read:async()=>({...await p.read(),denials:['x'],cumulativeDenialsSha256:sha256('["x"]')})}])
    assert.equal(await run({...await setup(),...overrides}),false);
  assert.equal(await run(p,'[{}]'),false);
  assert.equal(await run(p,chain.replace('providers','changed')),false);
});
