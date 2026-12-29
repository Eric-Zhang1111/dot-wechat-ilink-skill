// Isolated full Site and scheduled Worker. SQLite instead of D1, mock only
// external services. No Wrangler, shell, credentials, account or real messages.
import {bundle} from './bundle.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const load=async src=>import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const {default:worker,read:inspect}=await load(bundle()+'\nexport {read};');
const origin='https://alpha.chatgpt.site', oauth='https://dash.cloudflare.com/oauth2/';
const a={id:'a'.repeat(32),name:'Alpha'},b={id:'b'.repeat(32),name:'Beta'};
const fakeToken='mock-cloud-token-not-real', siteService='mock-site-service-not-real';
const base={BRIDGE_KEY:Buffer.alloc(32,2).toString('base64'),CF_OAUTH_CLIENT_ID:'fake-client',
  CLOUD_SITE_ORIGIN:origin,CLOUD_SITE_SERVICE:siteService,CF_OAUTH_REDIRECT_URI:origin+'/'};
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../assets/schema.sql',import.meta.url),'utf8'));
const env={...base,DB:{prepare(sql){
  const q=db.prepare(sql);
  return {first:()=>q.get(),bind:(...args)=>({run:()=>({meta:q.run(...args)})})};
}}};
const sub={name:'wechat.message.received',arguments:{},delivery:{mode:'webhook',
  url:'https://chatgpt.com/test',secret:'whsec_'+Buffer.alloc(32,4).toString('base64')}};
const call=async(path,input={},who='me',from=origin,extra={})=>worker.fetch(new Request(origin+path,{
  method:'POST',headers:{...(who?{'oai-authenticated-user-id':who}:{}),origin:from,
    'X-Dot-UI':'1','Content-Type':'application/json',...extra},body:JSON.stringify(input)
}),env);
const post=async(...args)=>(await call(...args)).json();
const rpc=async(method,params={})=>post('/mcp',{jsonrpc:'2.0',method,params,id:1});
const tool=async(name,args={})=>(await rpc('tools/call',{name,arguments:args})).result;
const cloud=(action,body={},...rest)=>post('/cloud/'+action,body,...rest);
const start=()=>cloud('start',{approved:true});
const finishBody=({url,proof})=>({state:new URL(url).searchParams.get('state'),proof,code:'test-code'});
const finish=attempt=>cloud('finish',finishBody(attempt));
let accounts,channel,issue,revokeFail,armed,refs,delivered,msg,fail,challenge;
let events,scheduled,uploaded,lastAccount,onCreate;
const actualTime=Date.now;
let clock=actualTime();
Date.now=()=>clock;
const response=result=>Response.json({success:true,result,errors:[]});
const expectedName='dot-ilink-'+createHash('sha256').update(origin).digest('hex').slice(0,10);
const cfWorker={id:'c'.repeat(32),subdomain:{enabled:false,previews_enabled:false},name:expectedName};
globalThis.fetch=async(url,options)=>{
  const u=new URL(url),route=u.pathname;
  if(options.redirect!=='error')fail.push('redirect');
  if(u.origin==='https://chatgpt.com'){
    const body=JSON.parse(options.body);
    if(body.challenge)return Response.json({challenge:body.challenge});
    refs.push(body.data.ref);return Response.json({});
  }
  if(u.origin==='https://ilinkai.weixin.qq.com'){
    if(route.includes('get_bot_qrcode'))return Response.json({qrcode:'mock',qrcode_img_content:'https://weixin.qq.com/mock'});
    if(route.includes('get_qrcode_status'))return Response.json({status:'confirmed',bot_token:'wx-private',ilink_user_id:'owner',ilink_bot_id:'bot'});
    if(route.endsWith('/getupdates'))return Response.json({msgs:msg?[msg]:[],get_updates_buf:'same'});
    if(route.endsWith('/sendmessage')){
      const body=JSON.parse(options.body).msg;
      assert.equal(body.to_user_id,'owner');delivered++;return Response.json({ret:0});
    }
  }
  if(url===oauth+'token'){
    events.push('exchange');
    const data=new URLSearchParams(options.body);
    if(challenge!==createHash('sha256').update(data.get('code_verifier')).digest('base64url'))fail.push('challenge');
    if(data.get('redirect_uri')!==env.CF_OAUTH_REDIRECT_URI)fail.push('redirect_uri');
    if(issue==='exchange')return new Response(fakeToken,{status:401});
    return Response.json({access_token:fakeToken,token_type:'bearer',scope:'workers-scripts.write'});
  }
  if(url===oauth+'revoke'){
    events.push('revoke');
    return new Response('',{status:revokeFail?500:200});
  }
  if(u.origin!=='https://api.cloudflare.com'||options.headers.Authorization!=='Bearer '+fakeToken){
    fail.push('untrusted origin');throw Error('forbidden');
  }
  if(route==='/client/v4/accounts'){events.push('accounts');return response(accounts)}
  lastAccount=route.split('/')[4];
  const path=route.split('/workers/')[1], method=options.method;
  if(path==='workers'&&method==='POST'){
    events.push('create');if(onCreate)await onCreate();
    if(issue==='existing')return Response.json({success:false,errors:[{code:10040}]},{status:409});
    assert.equal(JSON.parse(options.body).name,expectedName);
    return response({...cfWorker,deployed_on:null});
  }
  if(route.endsWith('/versions')){
    events.push('upload');
    if(issue==='timeout')throw Error(fakeToken);
    uploaded=JSON.parse(options.body);
    assert.equal(uploaded.bindings[1].text,siteService);
    return response({id:'mock-version',bindings:[uploaded.bindings[0],{type:'secret_text',name:'SITE_SERVICE'}]});
  }
  if(route.endsWith('/schedules')){
    if(method==='PUT'){scheduled=JSON.parse(options.body);armed=true;events.push('cron')}
    return response({schedules:scheduled});
  }
  if(route.endsWith('/workers/'+cfWorker.id))return response({...cfWorker,deployed_on:'2026-12-29T00:00:00Z'});
  fail.push('unexpected endpoint');throw Error('blocked');
};
async function reset(){
  if(fail)assert.deepEqual(fail,[]);
  db.exec('DELETE FROM bridge');Object.assign(env,base);
  accounts=[a];issue='';refs=[];delivered=0;scheduled=[];fail=[];events=[];revokeFail=armed=false;
  onCreate=uploaded=lastAccount=msg=undefined;
  assert.ok((await rpc('events/subscribe',sub)).result.id);
  assert.equal((await cloud('start',{approved:true})).stage,'binding');
  const {nonce}=await post('/begin',{auto:true});
  assert.equal((await post('/scan',{nonce})).status,'confirmed');
  assert.equal((await cloud('status')).state,'ready');
}
function remember(attempt){
  assert.equal(attempt.state,'authorizing');
  const auth=new URL(attempt.url);
  assert.equal(auth.origin+auth.pathname,oauth+'auth');
  assert.equal(auth.searchParams.get('scope'),'workers-scripts.write');
  challenge=auth.searchParams.get('code_challenge');
  return attempt;
}
async function safe(){
  const dump=JSON.stringify([(await inspect(env)).s,await post('/state'),await tool('wechat_status'),await cloud('status')]);
  for(const text of [siteService,fakeToken,'test-code'])assert.ok(!dump.includes(text));
  assert.deepEqual(fail,[]);
}

await reset();
assert.equal((await call('/cloud/start',{approved:true},'')).status,403);
assert.equal((await call('/cloud/start',{approved:true},'me','https://example.org')).status,403);
assert.equal((await cloud('start',{approved:true},'other')).error,'identity');
assert.equal((await cloud('start')).stage,'consent');
assert.equal((await cloud('start',{approved:true,target:'evil'})).stage,'consent');
for(const [key,value] of [['CF_OAUTH_CLIENT_ID',''],['CLOUD_SITE_SERVICE',''],['CLOUD_SITE_ORIGIN','https://other.chatgpt.site'],['CF_OAUTH_REDIRECT_URI','http://example.org/cloud-return']]){
  env[key]=value;
  assert.equal((await cloud('status')).state,'unavailable');
  assert.equal((await start()).stage,'setup');env[key]=base[key];
}
const clicked=await Promise.all([start(),start()]);
assert.equal(clicked.filter(r=>r.url).length,1);
const attempt=remember(clicked.find(r=>r.url));
for(const patch of [{proof:'x'.repeat(43)},{state:'y'.repeat(43)},{accountId:a.id}]){
  assert.equal((await cloud('finish',{...finishBody(attempt),...patch})).stage,'stale');
}
assert.equal((await cloud('cancel',{flowId:'stale'})).stage,'stale');
assert.deepEqual(events,[]);
assert.equal((await cloud('cancel',{flowId:attempt.flowId})).state,'ready');
assert.equal((await finish(attempt)).stage,'stale');
const expired=remember(await start());
clock+=600001;
assert.equal((await finish(expired)).stage,'expired');
const deny=remember(await start());
assert.equal((await cloud('finish',{...finishBody(deny),error:'denied'})).stage,'consent');
assert.deepEqual(events,[]);
console.log('OK: click, owner, origin, permissions, expiry, tab proof, stale cancel and consent refusal');

await reset();
const first=remember(await start());
onCreate=async()=>{
  if((await post('/disconnect')).error!=='cloud_busy')fail.push('disconnect');
  if((await cloud('status')).state!=='deploying')fail.push('busy');
};
const result=await Promise.all([finish(first),finish(first)]);
assert.deepEqual(result.map(x=>x.state).sort(),['blocked','deployed_unverified']);
assert.equal((await cloud('status')).state,'deployed_unverified');
assert.equal((await post('/state')).timer,0);
assert.equal((await start()).stage,'stale');
assert.deepEqual(events,['exchange','accounts','create','upload','cron','revoke']);
assert.ok(armed);
assert.equal(lastAccount,a.id);
assert.deepEqual(scheduled,[{cron:'* * * * *'}]);
await safe();

// Run the actual module from the captured version body, without a page.
// Emulate the private edge consuming the service credential before dispatch.
const timer=await load(Buffer.from(uploaded.modules[0].content_base64,'base64').toString('utf8'));
const opts=Object.fromEntries(uploaded.bindings.map(x=>[x.name,x.text]));
const trigger=async()=>timer.tick(opts,async(url,init)=>{
  assert.equal(url,origin+'/tick');
  assert.equal(init.headers['OAI-Sites-Authorization'],'Bearer '+siteService);
  return call('/tick',{},'',origin,{'X-Dot-Timer':'1'});
});
msg={message_type:1,message_id:'t1',from_user_id:'owner',to_user_id:'bot',context_token:'mock-context',
  item_list:[{type:1,text_item:{text:'synthetic'}}]};
await trigger();
const receipt=await post('/state');
assert.equal(receipt.receiver.background,'recent');assert.equal(refs.length,1);
const {messages}=JSON.parse((await tool('wechat_inbox',{ref:refs[0]})).content[0].text);
assert.equal(messages[0].body,'synthetic');
await tool('wechat_reply',{ref:refs[0],text:'mock reply'});
clock+=121000;await trigger();
assert.ok((await post('/state')).timer>=receipt.timer+120000);
assert.equal(delivered,1);assert.equal(refs.length,1);
assert.equal((await cloud('status')).state,'existing');
assert.equal((await start()).stage,'schedule');
console.log('OK: one deployment, cron readback, two time-separated timer polls, one event, one reply, no foreground polling');

await reset();accounts=[a,b];env.CF_OAUTH_REDIRECT_URI='https://auth.example.org/cloud-return';
const more=remember(await start());
assert.ok(finishBody(more).state.startsWith(Buffer.from(origin).toString('base64url')+'.'));
const choice=await finish(more), flowId=choice.flowId;
assert.deepEqual(choice.accounts,[a,b]);
const summary=JSON.parse((await tool('wechat_status')).content[0].text);
assert.deepEqual(summary.cloudSetup,{state:'choose_account'});
assert.ok(!JSON.stringify(summary).includes(a.id));
assert.deepEqual(events,['exchange','accounts','revoke']);
await safe();
assert.equal((await cloud('select',{flowId,accountId:'e'.repeat(32)})).stage,'stale');
assert.equal((await cloud('select',{flowId:'old',accountId:b.id})).stage,'stale');
const second=remember(await cloud('select',{flowId,accountId:b.id}));
assert.notEqual(second.flowId,flowId);
assert.equal((await finish(second)).state,'deployed_unverified');
assert.equal(lastAccount,b.id);
assert.equal(events.filter(x=>x==='revoke').length,2);
await safe();
await reset();accounts=[a,b];
const choice2=await finish(remember(await start()));
accounts=[a];
assert.equal((await finish(remember(await cloud('select',{flowId:choice2.flowId,accountId:b.id})))).stage,'oauth_accounts');
assert.ok(!events.includes('create'));
console.log('OK: reauthorization after account selection, no persisted grant, changed access rejected');

for(const [cause,status,stage] of [['existing','existing','worker_create'],['timeout','partial','worker_version'],['exchange','blocked','oauth_exchange']]){
  await reset();issue=cause;revokeFail=true;
  const r=await finish(remember(await start()));
  assert.equal(r.state,status);assert.equal(r.stage,stage);
  assert.equal((await cloud('status')).stage,stage);
  if(cause!=='exchange'){
    assert.ok((await cloud('status')).revokeFailed);
    assert.equal(events.at(-1),'revoke');
    assert.equal((await start()).stage,'stale');
  }
  await safe();
}
await reset();
const x=remember(await start());
await post('/pause');assert.equal((await finish(x)).stage,'stale');
assert.deepEqual(events,[]);
await post('/resume');await post('/disconnect');
assert.equal((await call('/cloud/finish',finishBody(x))).status,403);
assert.deepEqual(events,[]);
console.log('OK: ambiguous writes, conflicts, revocation failures, pause and disconnect');
