// Integration test for the single-Worker template, including the pinned real
// OAuth provider and D1 in Miniflare. All outbound interactions are fixtures.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {randomBytes,createHash,createHmac} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
execFileSync(process.execPath,['scripts/cloud-build.mjs']);
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
const packed=process.argv.includes('--artifact')?readFileSync('dist/index.js','utf8'):(await build({bundle:true,entryPoints:[config.main],write:false,format:'esm',
  platform:'neutral',mainFields:['module','main'],external:['cloudflare:*','node:*']})).outputFiles[0].text;
assert.doesNotMatch(packed,/siwc_bypass_bearer_token|oai-authenticated-user-id|oai-sites-authorization|SITE_SERVICE/i);
const key=randomBytes(32).toString('base64url'),signing=randomBytes(32);
const origin='https://test.account.workers.dev',resource=origin+'/mcp';
const callback='https://chatgpt.com/test-callback';
const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect';
const sub={name:'wechat.message.received',arguments:{},delivery:{mode:'webhook',url:callback,secret:'whsec_'+signing.toString('base64')}};
const msg={message_id:'101',message_type:1,context_token:'fixture-context',from_user_id:'owner',
 to_user_id:'bot',item_list:[{type:1,text_item:{text:'fixture-message'}}]};
let polls=0,sends=0,events=[],violation,soaking=false,media;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const outboundService=async req=>{
 try{
  const {url,headers:h}=req;
  assert.ok(!url.includes(key)&&!h.get('authorization')?.includes(key));
  if(url===callback||url===callback+'-new'){
   const data=await req.text(),body=JSON.parse(data);
   const sig=createHmac('sha256',signing).update(h.get('webhook-id')+'.'+h.get('webhook-timestamp')+'.'+data).digest('base64');
   assert.equal(h.get('webhook-signature'),'v1,'+sig);
   if(body.challenge)return Response.json({challenge:body.challenge});
   assert.deepEqual(body.data,{ref:body.eventId});assert.ok(!data.includes('fixture-message'));
   if(media)media.inspectEvent(data);
   events.push(body.data.ref);return Response.json({});
  }
  if(url==='https://chatgpt.com/oauth/client.json')return Response.json({client_id:url,client_name:'ChatGPT',
    redirect_uris:[redirect_uri],token_endpoint_auth_method:'none'});
  if(media){
   const fixture=await media.respond(req);
   if(fixture)return fixture;
  }
  assert.equal(new URL(url).origin,'https://ilinkai.weixin.qq.com');
  if(url.includes('get_bot_qrcode'))return Response.json({qrcode:'test-only',qrcode_img_content:'https://weixin.qq.com/demo'});
  if(url.includes('get_qrcode_status'))return Response.json({status:'confirmed',bot_token:'fixture-bot-token',ilink_user_id:'owner',ilink_bot_id:'bot'});
  assert.equal(h.get('authorization'),'Bearer fixture-bot-token');
  if(url.includes('getupdates')){
   polls++;
   if(soaking)await delay(22000);
   return Response.json({msgs:[msg,{...msg,message_id:'102',from_user_id:'other'}],get_updates_buf:'cursor'});
  }
  if(url.includes('sendmessage')){
   const out=(await req.json()).msg;assert.equal(out.to_user_id,'owner');assert.equal(out.context_token,msg.context_token);
   sends++;return Response.json({ret:0});
  }
  throw Error('unexpected network request');
 }catch(e){violation=e;throw e}
};
const previous=process.argv.find(a=>a.startsWith('--upgrade-from='))?.slice('--upgrade-from='.length);
const options=script=>convertV4MiniflareOptions({modules:true,script,compatibilityDate:config.compatibility_date,
 compatibilityFlags:config.compatibility_flags,d1Databases:['DB'],bindings:{OWNER_KEY:key},outboundService,
 verbose:false});
const legacy=previous?readFileSync(previous,'utf8'):null;
const mf=new Miniflare(options(legacy??packed));
const req=(path,init)=>mf.dispatchFetch(origin+path,{...init,redirect:'manual'});
const post=(data,headers={})=>({method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
const form=(data,headers={})=>({method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams(data).toString()});
const asJSON=async r=>{assert.equal(r.status,200);return r.json()};
const manage=(op,data={})=>req('/owner/'+op,post({key,...data},{Origin:origin,'X-Dot-UI':'1'}));
const tick=async(full=false)=>{
 const worker=await mf.getWorker();
 const result=await worker.scheduled({scheduledTime:Date.now()-(full?0:59500),cron:'* * * * *'});
 if(violation)throw violation;
 assert.equal(result.outcome,'ok');
};
async function signIn(client_id,scope,withMedia=false,withAdvanced=false){
 const code_verifier=randomBytes(48).toString('base64url');
 const code_challenge=createHash('sha256').update(code_verifier).digest('base64url');
 const args={client_id,redirect_uri,resource,response_type:'code',state:'local-test',code_challenge,code_challenge_method:'S256',...(scope?{scope}:{})};
 const visit=(o={})=>req('/authorize?'+new URLSearchParams({...args,...o}));
 assert.equal((await visit({code_challenge_method:'plain'})).status,400);
 const extract=async r=>{
  const text=await r.text();assert.ok(!text.includes(key));
  if(withAdvanced)assert.match(text,/<input[^>]+name="advanced"[^>]+value="yes"/);
  const revision=text.match(/name="mediaRevision" value="([^"]+)"/)?.[1];
  if(withMedia==='first'){assert.equal(revision,undefined);assert.match(text,/开启多媒体（可选）/)}
  else if(withMedia){assert.ok(revision);assert.match(text,/name="media"/)}
  else assert.equal(revision,undefined);
  return {handle:text.match(/name="handle" value="([^"]+)"/)[1],Cookie:r.headers.get('set-cookie').split(';')[0],
   ...(revision?{mediaRevision:revision}:{}),...(withMedia?{media:'yes'}:{}),...(withAdvanced?{advanced:'yes'}:{})};
 };
 const approve=({Cookie,...formFields},secret=key,action='approve')=>req('/authorize',form({...formFields,key:secret,action},{Cookie,Origin:origin}));
 const page=await visit();assert.equal(page.status,200,'authorize');
 assert.equal(page.headers.get('referrer-policy'),'strict-origin');
 const start=await extract(page);
 if(withAdvanced)assert.equal((await approve({...start,advanced:'true'})).status,400);
 if(withMedia===true){
  const unchecked={...start};delete unchecked.media;
  assert.equal((await approve(unchecked)).status,400);
  assert.equal((await approve({...start,mediaRevision:'outdated'})).status,400);
 }
 assert.equal((await approve({...start,Cookie:''})).status,400);
 const incorrect=await approve(start,'incorrect');
 assert.equal(incorrect.status,403);
 const retry=await extract(incorrect);
 const success=await approve(retry);assert.equal(success.status,303);
 assert.equal((await approve(retry)).status,400);
 const u=new URL(success.headers.get('location'));
 assert.equal(u.origin+u.pathname,redirect_uri);assert.equal(u.searchParams.get('iss'),origin);
 assert.equal(u.searchParams.get('state'),args.state);
 const token=await req('/token',form({client_id,redirect_uri,grant_type:'authorization_code',
   code_verifier,resource,code:u.searchParams.get('code')}));
 assert.equal(token.status,200,'code exchange');
 const t=await token.json();assert.ok(t.access_token&&t.refresh_token);return t;
}
try{
 const landing=await req('/');assert.equal(landing.status,200);
 const page=await landing.text();assert.ok(page.includes('ChatGPT')&&!page.includes(key));
 assert.equal((await req('/tick',post({}))).status,404);
 assert.equal((await req('/owner/status',post({key}))).status,403);
 assert.equal((await manage('status',{key:'incorrect'})).status,403);
 assert.equal((await asJSON(await manage('status'))).bound,false);
 assert.equal((await req('/mcp',post({},{'oai-authenticated-user-id':'test'}))).status,401);
 const metadata=await asJSON(await req('/.well-known/oauth-protected-resource/mcp'));
 assert.equal(metadata.resource,resource);
 const issuer=await asJSON(await req('/.well-known/oauth-authorization-server'));
 assert.equal(issuer.issuer,origin);assert.ok(issuer.code_challenge_methods_supported.includes('S256'));
 const register=uri=>req('/register',post({client_name:'ChatGPT',redirect_uris:[uri],token_endpoint_auth_method:'none',
 grant_types:['authorization_code','refresh_token']}));
 assert.equal((await register('https://example.org/callback')).status,400);
 const registration=await register(redirect_uri);assert.equal(registration.status,201);
 const {client_id}=await registration.json();
 const t=await signIn(client_id);
 const refresh=refresh_token=>req('/token',form({client_id,grant_type:'refresh_token',refresh_token,resource}));
 const session=await asJSON(await refresh(t.refresh_token));
 console.log('OK: real D1 setup, isolated owner, OAuth discovery, DCR, PKCE, consent, refresh');
 let access=session.access_token;
 const call=(method,params={})=>req('/mcp',post({jsonrpc:'2.0',id:1,method,params},{Authorization:'Bearer '+access}));
 const rpc=async(...args)=>(await asJSON(await call(...args))).result;
 const tool=(name,args={})=>rpc('tools/call',{name,arguments:args});
 const result=async(...args)=>JSON.parse((await tool(...args)).content[0].text);
 assert.equal((await rpc('tools/list')).tools.length,6);
 assert.equal((await call('tools/call',{name:'wechat_inbox',arguments:{}})).status,400);
 assert.equal((await call('tools/call',{name:'wechat_notify',arguments:{}})).status,403);
 assert.equal((await tool('wechat_bind_card')).structuredContent.bound,false);
 assert.equal((await rpc('events/list')).events[0].name,sub.name);
 assert.ok((await rpc('events/subscribe',sub)).id);
 await tick();assert.equal(polls,0);
 const qr=await tool('wechat_bind_begin');assert.deepEqual(qr.content,[]);
 assert.ok(qr._meta.img.startsWith('data:image/svg'));
 assert.equal((await tool('wechat_bind_scan',{nonce:qr._meta.nonce}))._meta.status,'confirmed');
 assert.equal((await result('wechat_status')).subscriptionAuthorized,true);
 console.log('OK: subscription challenge, in-chat QR card, binding and owner status');
 const version=(await result('wechat_status')).version;
 if(previous){
  assert.ok(['2.0.0-alpha.2','2.0.0-alpha.3'].includes(version),version);
  await mf.setOptions(options(packed));
  const updated=await result('wechat_status');
  assert.equal(updated.version,'2.0.0-rc.1');
  assert.ok(updated.bound&&updated.subscriptionAuthorized&&!updated.media&&!updated.mediaAuthorized);
  assert.equal((await rpc('tools/list')).tools.length,6);
  console.log('OK: '+version+' to '+updated.version+' with the same D1, login, OAuth token and text subscription');
 }
 const basic=await result('wechat_status');
 assert.equal(basic.version,'2.0.0-rc.1');
 assert.equal(basic.advancedConsent,false);assert.equal(basic.advancedAuthorized,false);
 for(const name of ['wechat_check','wechat_receive','wechat_tasks','wechat_task_update','wechat_notify',
                    'wechat_check_output','wechat_notify_media','wechat_media_test'])
  assert.equal((await call('tools/call',{name,arguments:{}})).status,403,name);
 // No page reads or manual intake from now until both cron events have fired.
 if(process.argv.includes('--long')){
  const start=Date.now();
  soaking=true;
  await Promise.all([tick(true),delay(60000).then(()=>tick(true))]);
  soaking=false;
  const elapsed=Date.now()-start;
  assert.ok(polls>=4&&polls<=8);
  console.log('OK: two one-minute cron windows, polls='+polls+', elapsed_ms='+elapsed);
 }else{await tick();await tick();assert.equal(polls,2)}
 const afterPolls=polls;
 assert.equal(events.length,1);
 const ref=events[0];
 assert.equal((await result('wechat_inbox',{ref})).messages[0].body,'fixture-message');
 await Promise.all([tool('wechat_reply',{ref,text:'test'}),tool('wechat_reply',{ref,text:'test'})]);assert.equal(sends,1);
 assert.equal((await asJSON(await manage('pause'))).paused,true);
 await tick();assert.equal(polls,afterPolls);
 assert.equal((await asJSON(await manage('resume'))).paused,false);
 const db=await mf.getD1Database('DB');
 const sealed=await db.prepare('SELECT sealed FROM wx_state').first();
 assert.ok(!/fixture|test-only/.test(sealed.sealed));
 console.log('OK: closed-page cron, signed event, duplicate filter, exactly one reply, pause and resume');
 assert.equal((await manage('disconnect')).status,200);
 assert.equal((await call('tools/list')).status,401);
 assert.equal((await refresh(session.refresh_token)).status,401);
 await tick();assert.equal(polls,afterPolls);
 assert.equal((await db.prepare('SELECT * FROM wx_state').all()).results.length,0);
 const second=await signIn('https://chatgpt.com/oauth/client.json',metadata.scopes_supported.join(' '));
 access=second.access_token;
 assert.ok((await rpc('events/subscribe',sub)).id);
 const fallback=await asJSON(await manage('begin'));assert.ok(fallback.img.startsWith('data:image/'));
 assert.equal((await asJSON(await manage('scan',{nonce:fallback.nonce}))).status,'confirmed');
 await tick();assert.equal(polls,afterPolls+1);
 const revoked=await req('/token',form({client_id:'https://chatgpt.com/oauth/client.json',token:second.refresh_token,token_type_hint:'refresh_token'}));
 assert.equal(revoked.status,200);
 await tick();assert.equal(polls,afterPolls+1);
 assert.equal((await asJSON(await manage('status'))).subscribed,false);
 assert.equal((await call('tools/list')).status,401);
 console.log('OK: disconnect, independent CIMD, private fallback QR, revoked grant halts polling');
 const restored=await signIn('https://chatgpt.com/oauth/client.json');
 access=restored.access_token;
 const state=await result('wechat_status');
 assert.equal(state.bound,true);assert.equal(state.subscribed,false);
 assert.equal(state.subscriptionAuthorized,false);assert.equal(state.requiresSubscription,true);
 const moved={...sub,delivery:{...sub.delivery,url:callback+'-new'}};
 const oldCount=events.length;
 assert.ok((await rpc('events/subscribe',moved)).id);
 assert.equal((await tool('wechat_bind_begin'))._meta.status,'bound');
 assert.equal((await result('wechat_status')).subscriptionAuthorized,true);
 await tick();assert.equal(polls,afterPolls+2);assert.equal(events.length,oldCount);
 const extra=await register(redirect_uri); assert.equal(extra.status,201);
 const other=await signIn((await extra.json()).client_id);
 access=other.access_token;
 assert.equal((await result('wechat_status')).subscriptionConflict,true);
 assert.equal((await call('events/subscribe',sub)).status,409);
 assert.equal((await call('events/unsubscribe',moved)).status,409);
 if(violation)throw violation;
 console.log('OK: revoked stream replaced, no second scan or replay, live stream protected');
 if(process.argv.includes('--media')){
  // Isolate rate-limit windows for independent synthetic installations.
  await db.prepare('UPDATE wx_limit SET minute=minute-1').run();
  // Exercise the same deployed Worker, issuer and D1 store with a fresh owner login.
  const {mediaHarness}=await import('./cloud-media-fixtures.mjs');
  assert.equal((await manage('disconnect')).status,200);
  const fresh=await register(redirect_uri);assert.equal(fresh.status,201);
  const client=await fresh.json();
  media=mediaHarness(msg);
  const connect=async withMedia=>{
   const grant=await signIn(client.client_id,undefined,withMedia);
   const tokens=await asJSON(await req('/token',form({client_id:client.client_id,
    grant_type:'refresh_token',refresh_token:grant.refresh_token,resource})));
   access=tokens.access_token;
  };
  try{
   await media.run({connect,manage,events,sub,call,rpc,tool,result,tick,db});
   // A new installation can select media before connecting or scanning.
   assert.equal((await manage('disconnect')).status,200);
   // Simulate a fresh minute after dozens of deliberately invalid sign-ins.
   await db.prepare('UPDATE wx_limit SET minute=minute-1').run();
   // With a legacy media-enabled deployment, verify its original OAuth token
   // on the new code as well as the earlier text-only upgrade.
   const upgradeMedia=!!previous&&version==='2.0.0-alpha.3';
   if(upgradeMedia)await mf.setOptions(options(legacy));
   const first=await signIn('https://chatgpt.com/oauth/client.json',undefined,'first');
   access=first.access_token;
   assert.equal((await rpc('tools/list')).tools.length,13);
   assert.ok((await rpc('events/subscribe',sub)).id);
   const before=await result('wechat_status');
   assert.ok(!before.bound&&before.mediaAuthorized);
   const start=await tool('wechat_bind_begin');
   assert.equal((await tool('wechat_bind_scan',{nonce:start._meta.nonce}))._meta.status,'confirmed');
   assert.ok((await result('wechat_status')).mediaAuthorized);
   if(upgradeMedia){
    await mf.setOptions(options(packed));
    const migrated=await result('wechat_status');
    assert.equal(migrated.version,'2.0.0-rc.1');
    assert.ok(migrated.bound&&migrated.mediaAuthorized&&migrated.subscriptionAuthorized);
    assert.equal(migrated.advancedConsent,false);assert.equal(migrated.advancedAuthorized,false);
    assert.equal((await rpc('tools/list')).tools.length,13);
    assert.equal((await call('tools/call',{name:'wechat_tasks',arguments:{}})).status,403);
    console.log('OK: alpha.3 media subscription preserved, new features denied until explicit consent');
   }
   assert.equal((await manage('pause')).status,200);
   assert.equal((await manage('media',{enabled:false})).status,200);
   assert.equal((await manage('media',{enabled:true})).status,200);
   const restricted=await result('wechat_status');
   assert.ok(restricted.bound&&restricted.paused&&restricted.media&&!restricted.mediaConsent&&!restricted.mediaAuthorized);
   assert.equal((await rpc('tools/list')).tools.length,6);
   console.log('OK: first install with media, paused opt-out and stale media grant rejection');
  }
  finally{if(violation)throw violation}
 }
 if(process.argv.includes('--advanced')){
  // setOptions invalidates D1 stubs held by the previous runtime.
  const db=await mf.getD1Database('DB');
  const {advancedHarness}=await import('./cloud-advanced-fixtures.mjs');
  let basicToken;
  const connect=async withMedia=>{
   await db.prepare('UPDATE wx_limit SET minute=minute-1').run();
   assert.equal((await manage('disconnect')).status,200);
   const fresh=await register(redirect_uri);assert.equal(fresh.status,201);
   const {client_id}=await fresh.json();
   // Keep a different, valid text-only grant alive before the owner opts in.
   if(withMedia)basicToken=(await signIn('https://chatgpt.com/oauth/client.json')).access_token;
   const grant=await signIn(client_id,undefined,withMedia?'first':false,true);
   const tokens=await asJSON(await req('/token',form({client_id,
    grant_type:'refresh_token',refresh_token:grant.refresh_token,resource})));
   access=tokens.access_token;
  };
  const asBasic=async check=>{
   const current=access;
   access=basicToken;
   try{await check()}finally{access=current}
  };
  media=advancedHarness(msg);
  try{await media.run({connect,asBasic,manage,events,sub,call,rpc,tool,result,tick,db})}
  finally{if(violation)throw violation}
 }
}finally{await mf.dispose()}
