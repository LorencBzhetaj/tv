import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import {randomBytes} from 'node:crypto';
import {loadTs} from './ts-load.mjs';

const {browserLibraryHttp} = await loadTs('src/sources/http.ts');
const {createJellyfinLibrary,jellyfinQuickConnect} = await loadTs('src/sources/jellyfin-library.ts');
const {createAddonClient} = await loadTs('src/addons/stremio-client.ts');
const {fetchAddonTransport} = await loadTs('src/addons/fetch-transport.ts');

// Disposable protocol peer. Files are discovered from the test media directory.
async function peer(t) {
  const id = () => randomBytes(16).toString('hex');
  const state = {secret:id(), token:id(), user:id(), approved:false, status:200};
  const files = fs.readdirSync('media').filter(f => f.endsWith('.mp4')).map(f => ({
    Id:id(), Name:f, Type:'Movie', MediaSources:[{Id:id(),Container:'mp4',MediaStreams:[
      {Type:'Audio',Language:'eng'}, ...fs.existsSync('media/'+f.replace(/mp4$/, 'srt')) ? [{Type:'Subtitle',Language:'sqi'}] : []
    ]}]
  }));
  const series = {Type:'Series',Name:'Local',Id:id()};
  const server = http.createServer(async (req,res) => {
    const {pathname:p,searchParams:q} = new URL(req.url,state.origin);
    const send = (data,status=200) => {res.writeHead(status);res.end(JSON.stringify(data))};
    if (p === '/QuickConnect/Initiate' && req.method === 'POST') return send({Code:'123456',Secret:state.secret});
    if (p === '/QuickConnect/Connect') return send({Authenticated:q.get('secret')===state.secret && state.approved});
    if (p === '/Users/AuthenticateWithQuickConnect') {
      let body=''; for await(const b of req) body+=b;
      if (state.approved && JSON.parse(body).Secret===state.secret) return send({AccessToken:state.token,User:{Id:state.user}});
      return send({},401);
    }
    if(p==='/list.m3u') {
      res.writeHead(state.status);
      return res.end('#EXTM3U\n#EXTINF:-1,Local\nhttps://local.example/public/'+files[0].Name+'\n');
    }
    if(p==='/player_api.php') {
      if(q.get('password')!==state.secret) return send({},401);
      if(!q.has('action')) return send({user_info:{auth:1,status:state.approved?'Active':'Expired'}});
      return send(q.get('action')==='get_vod_streams' ? files.map((f,i)=>({stream_id:i+1,name:f.Name,container_extension:'mp4'})) : []);
    }
    if (p.startsWith('/addon/')) {
      if(req.headers.authorization || req.headers.cookie) return send({},403);
      if(p.endsWith('/manifest.json')) return send({id:'local.test',version:'1.0.0',name:'Local',types:['movie'],resources:['catalog','stream'],catalogs:[{id:'own',type:'movie'}]});
      if(p.endsWith('/catalog/movie/own.json')) return send({metas:files.map(f=>({id:f.Id,name:f.Name,type:'movie'}))});
      const match=files.find(f=>p.endsWith('/stream/movie/'+f.Id+'.json'));
      return match ? send({streams:[{url:'https://local.example/public/'+match.Name}]}) : send({},404);
    }
    const file=files.find(f=>p==='/Videos/'+f.Id+'/stream.mp4' || p==='/public/'+f.Name);
    if(file && req.headers.range==='bytes=0-63' && (p.startsWith('/public/') || q.get('ApiKey')===state.token)) {
      const bytes=fs.readFileSync('media/'+file.Name);
      res.writeHead(206,{'Content-Range':'bytes 0-63/'+bytes.length});return res.end(bytes.subarray(0,64));
    }
    if(!state.token || !req.headers.authorization?.includes('Token="'+state.token+'"')) return send({},401);
    if(p==='/Sessions/Logout' && req.method==='POST'){state.token=null;return send({})}
    if(q.get('userId')!==state.user) return send({},403);
    if(state.hold){res.once('close',state.closed);state.hold();return}
    if(state.status!==200) return send({},state.status);
    const items=p==='/Items' ? [...files,series] : p==='/Shows/'+series.Id+'/Episodes' ?
      files.map((f,i)=>({...f,ParentIndexNumber:0,IndexNumber:i+1})) : [];
    const start=Number(q.get('startIndex'));
    send({Items:items.slice(start,start+Number(q.get('limit'))),TotalRecordCount:items.length});
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  t.after(()=>{server.closeAllConnections();server.close()});
  state.origin='http://127.0.0.1:'+server.address().port;
  return state;
}
async function login(t) {
  const state=await peer(t);
  const opts={origin:state.origin,client:{deviceId:'local',version:'1'},http:browserLibraryHttp(fetch)};
  const auth=jellyfinQuickConnect(opts), {secret}=await auth.begin();
  assert.equal(await auth.poll(secret),null);
  state.approved=true;
  const session=await auth.poll(secret);
  return {state,lib:createJellyfinLibrary({...opts,session,pageSize:1,sourceId:'jf',name:'Local',credentialRef:'opaque'})};
}
async function checkMedia(url) {
  const r=await fetch(url,{headers:{Range:'bytes=0-63'}});
  assert.equal(r.status,206);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),fs.readFileSync('media/lori-tracks-test.mp4').subarray(0,64));
}
test('Jellyfin protocol: paging, tracks, special, authenticated ranges and logout',async t=>{
  const {state,lib}=await login(t);
  const {part}=await lib.load();
  assert.ok(!JSON.stringify(part).includes(state.token));
  const movie=part.entries.find(x=>x.kind==='movie').workKey;
  assert.deepEqual(lib.subtitleLanguages(movie),['sqi']);
  await checkMedia(lib.candidates(movie)[0].url);
  const [ep]=await lib.episodes(part.entries.find(x=>x.kind==='series').workKey);
  assert.equal(ep.season,0);
  await checkMedia(lib.candidates(ep.workKey)[0].url);
  const store=new Set(['opaque']);
  await lib.signOut(async ref=>store.delete(ref));
  assert.equal(store.size,0);assert.equal(state.token,null);
  assert.deepEqual(lib.candidates(movie),[]);
  await assert.rejects(lib.load(),{reason:'UNAUTHORIZED'});
});
test('Jellyfin protocol: abort closes socket, explicit retry after quota and expired credentials', {timeout:5000}, async t=>{
  const {state,lib}=await login(t);
  const arrived=new Promise(done=>state.hold=done), closed=new Promise(done=>state.closed=done);
  const ctl=new AbortController(), pending=lib.load(ctl.signal);
  await arrived;ctl.abort();await assert.rejects(pending);await closed;
  state.hold=null;state.status=429;
  await assert.rejects(lib.load(),{reason:'RATE_LIMITED'});
  state.status=200;
  const {part}=await lib.load();
  state.token=null;
  await assert.rejects(lib.episodes(part.entries.find(x=>x.kind==='series').workKey),{reason:'UNAUTHORIZED'});
  assert.deepEqual(lib.candidates(part.entries[0].workKey),[]);
});
test('add-on protocol: manifest, catalog and direct media read without credentials',async t=>{
  const {origin}=await peer(t);
  // Substitute only the transport destination inside the isolated test.
  const transport=fetchAddonTransport((url,init)=>fetch(origin+new URL(url).pathname,init));
  const addon=createAddonClient({manifestUrl:'https://local.example/addon/manifest.json',transport});
  assert.equal((await addon.manifest()).id,'local.test');
  const [movie]=await addon.catalog('movie','own');
  const [stream]=await addon.streams('movie',movie.id);
  const {filterStream}=await loadTs('src/addons/stream-filter.ts');
  const policy={addonId:'local.test',lane:'user',workKey:'m:tmdb:1',kind:'vod',approvedMediaOrigins:new Set(),approvedSubtitleOrigins:new Set(),allowPrivateHttp:false};
  assert.equal(filterStream(stream,policy).accept,false);
  policy.approvedMediaOrigins.add('https://local.example');
  const result=filterStream(stream,policy);
  assert.equal(result.accept,true);
  await checkMedia(origin+new URL(result.candidate.url).pathname);
});

test('local M3U and Xtream refresh invalidates prior URLs on quota or account expiry',async t=>{
  const {createM3uLibrary}=await loadTs('src/sources/m3u-library.ts');
  const {createXtreamLibrary}=await loadTs('src/sources/xtream-library.ts');
  const state=await peer(t), http=browserLibraryHttp(fetch);
  const playlist=createM3uLibrary({http,sourceId:'local',playlistUrl:state.origin+'/list.m3u',allowPrivateHttp:false});
  const [ch]=(await playlist.load()).channels;
  assert.ok(playlist.channelUrl(ch.id));
  state.status=429;
  await assert.rejects(playlist.load(),{reason:'RATE_LIMITED'});
  assert.equal(playlist.channelUrl(ch.id),null);
  state.approved=true;
  const xt=createXtreamLibrary({http,sourceId:'xt',name:'local',credentialRef:'ref',server:{origin:state.origin},credential:{username:'owner',password:state.secret}});
  const {part}=await xt.load();
  assert.ok(!JSON.stringify(part).includes(state.secret));
  const key=part.entries[0].workKey;
  assert.equal(xt.candidates(key).length,1);
  state.approved=false;
  await assert.rejects(xt.load(),{reason:'UNAUTHORIZED'});
  assert.deepEqual(xt.candidates(key),[]);
});
