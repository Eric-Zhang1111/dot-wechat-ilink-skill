// A fake private Site and virtual time. No real credentials, network or service.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {bundle} from './bundle.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {receive} from './receiver.mjs';
import {tick} from '../assets/timer.mjs';

const origin='https://fake.example.chatgpt.site',token='fixture-private-service-string';
const site={id:'fixture',status:'active',current_user_role:'owner',access_mode:'custom',
  current_live_url:origin,platform_live_url:origin,siwc_bypass_bearer_token:token,
  access_policy:{project_id:'fixture',access_mode:'custom',allowed_account_user_ids:['account'],
    allowed_users:[{role:'owner',account_user_id:'account',is_external:false}],external_visitor_count:0,
    allowed_editors:[],allowed_groups:[],allowed_workspace_group_ids:[],allowed_tenant_group_ids:[]}};
const input={site,approved:true,taskVerified:true,noOtherReceiver:true};
const start=1800000000000;
let tests=0;
const clean=x=>[origin,token,'fixture','account'].every(word=>!JSON.stringify(x).includes(word));
async function run(state,{change=()=>{},health={},tickPlan,healthPlan,limit=0}={}){
  const data=structuredClone(input);
  change(data);
  const ctrl=new AbortController(),requests=[],reports=[],sleeps=[];
  let now=start,active=0,peak=0,ticks=0,checks=0;
  const status={available:true,bound:true,subscribed:true,paused:false,timer:0,
    timerSource:null,poll:0,schedule:0,error:null,...health};
  const send=async(url,opts)=>{
    requests.push({url,opts});
    if(requests.length>100){ctrl.abort();throw Error('runaway')}
    peak=Math.max(peak,++active);
    try{
      await Promise.resolve();
      if(url.endsWith('/health')){
        checks++;
        const result=healthPlan?.(checks,status);
        if(result)return result;
        return Response.json({...status,receiver:{state:status.timer?'recent':'waiting',checkedAt:now,
          subscriptionUntil:now+86400000,...health.receiver}});
      }
      ticks++;
      if(tickPlan)return await tickPlan({index:ticks,status,ctrl,opts,now});
      Object.assign(status,{timer:now,poll:now,timerSource:'device'});
      return Response.json({ok:true,idle:false});
    }finally{active--}
  };
  const sleep=async ms=>{
    sleeps.push(ms);now+=ms;
    if(limit&&sleeps.length>=limit)ctrl.abort();
  };
  const result=await receive(data,{send,now:()=>now,sleep,signal:ctrl.signal,report:s=>reports.push(s)});
  assert(clean([result,reports]));
  assert.equal(result.state,state);
  assert(peak<=1);
  assert(requests.length<=100);
  for(const {url,opts} of requests){
    assert([origin+'/tick',origin+'/health'].includes(url));
    assert.equal(opts.method,'POST');
    assert.equal(opts.redirect,'error');
    assert(opts.signal instanceof AbortSignal);
    assert.equal(opts.body,undefined);
    assert.equal(opts.headers['X-Dot-Timer'],'1');
    assert.equal(opts.headers['OAI-Sites-Authorization'],'Bearer '+token);
    assert.equal(opts.headers['X-Dot-Source'],url.endsWith('/tick')?'device':undefined);
  }
  tests++;
  return {requests:requests.length,ticks,checks,reports,sleeps};
}
for(const change of [
  x=>x.approved=false,x=>x.taskVerified=false,x=>delete x.noOtherReceiver,
  x=>x.resumeDevice='yes',x=>x.site.current_user_role='editor',
  x=>x.site.access_mode='public',x=>x.site.access_policy.external_visitor_count=1,
  x=>x.site.access_policy.allowed_editors.push({}),x=>x.site.access_policy.allowed_users.push({}),
  x=>x.site.access_policy.project_id='wrong',x=>x.site.access_policy.allowed_tenant_group_ids.push('a'),
  x=>x.site.platform_live_url='https://different.chatgpt.site',
  x=>x.site.siwc_bypass_bearer_token=token+'\n',
  ...['https://fake.chatgpt.site.bad.invalid','http://fake.chatgpt.site',
      origin+'/other',origin+'?cookie',origin+'#fragment','https://-x.chatgpt.site'].map(
        url=>x=>x.site.current_live_url=x.site.platform_live_url=url)
])assert.equal((await run('private_approval_required',{change})).requests,0);
for(const health of [{paused:true},{subscribed:false},{bound:false},{error:token},
  {timer:-1},{timerSource:'worker'},{receiver:{state:'delivery_error'}},
  {receiver:{state:'unsubscribed'}},{receiver:{subscriptionUntil:start}},
  {receiver:{state:'queue_full'}}])
  assert.equal((await run('check_site',{health})).ticks,0);
await run('unsupported_site',{health:{timerSource:undefined}});
const previous={timer:start-140000,poll:start-140000,timerSource:'device'};
for(const health of [previous,{...previous,timerSource:'worker'},
   {...previous,timerSource:null},{schedule:start-1}]){
  assert.equal((await run('existing_receiver',{health})).ticks,0);
}
const resume=x=>x.resumeDevice=true;
await run('existing_receiver',{change:resume,health:{...previous,timerSource:'worker'}});
await run('existing_receiver',{change:resume,health:{...previous,timer:start-130000,poll:start-130000}});
await run('stopped',{change:resume,health:previous,limit:3});
const ok=await run('stopped',{limit:35});
assert.equal(ok.ticks,35);assert.equal(ok.checks,3);
assert.deepEqual(ok.reports,['polling_unverified']);
assert(ok.sleeps.every(x=>x===2000));
const idle=await run('busy',{tickPlan:()=>Response.json({ok:true,idle:true})});
assert.deepEqual(idle.sleeps,[3000,6000,12000,12000,12000,12000,12000]);
assert.equal(idle.ticks,8);
assert.equal(idle.reports.length,0);
await run('existing_receiver',{tickPlan:({status,now})=>{
  status.timer=now;status.poll=now;status.timerSource='device';return Response.json({ok:true,idle:true});
}});
for(const patch of [{timerSource:'worker'},{schedule:start}]){
  await run('existing_receiver',{healthPlan:(n,s)=>{if(n===2)Object.assign(s,patch)}});
}
assert.equal((await run('check_site',{healthPlan:(n,s)=>{if(n===3)s.paused=true}})).ticks,31);
await run('check_site',{tickPlan:()=>Response.json({ok:true})});
for(const code of [401,403])
  assert.equal((await run('check_access',{tickPlan:()=>new Response(token,{status:code})})).ticks,1);
for(const tickPlan of [()=>new Response(token,{status:503}),()=>{throw Error(token)}]){
  const result=await run('check_transport',{tickPlan});
  assert.equal(result.ticks,4);
  assert.deepEqual(result.sleeps,[3000,6000,12000]);
}
await run('check_transport',{healthPlan:()=>new Response(token,{status:302})});
await run('check_transport',{healthPlan:()=>new Response(token)});
await run('check_transport',{tickPlan:()=>Response.json({ok:false,secret:token})});
await run('stopped',{tickPlan:({opts,ctrl})=>new Promise((_,reject)=>{
  opts.signal.addEventListener('abort',()=>reject(Error(token)),{once:true});
  ctrl.abort();
})});
// Existing Worker code must retain its original request headers.
await tick({SITE_ORIGIN:origin,SITE_SERVICE:token},async(url,opts)=>{
  assert.equal(opts.headers['X-Dot-Source'],undefined);
  return Response.json({ok:true});
});
const script=fileURLToPath(new URL('./receiver.mjs',import.meta.url));
function cli(state,args,options){
  const p=spawnSync(process.execPath,[script,...args],{encoding:'utf8',timeout:5000,...options});
  const out=p.stdout+p.stderr;
  assert(clean(out));assert.equal(p.status,1);
  assert.equal(JSON.parse(out).state,state);tests++;
}
cli('protected_pipe_required',['--token',token],{input:''});
cli('invalid_input',[],{input:token});
cli('invalid_input',[],{input:' '.repeat(65537)});
cli('private_approval_required',[],{input:JSON.stringify({...input,approved:false})});
const fd=fs.openSync(script,'r');
try{cli('protected_pipe_required',[],{stdio:[fd,'pipe','pipe']})}
finally{fs.closeSync(fd)}
// Run the actual private Site bundle with SQLite and a simulated WeChat
// transport. A device poll must leave exactly one event and no chat payload
// on the receiver side. A second process must observe the device heartbeat.
const worker=(await import('data:text/javascript;base64,'+Buffer.from(bundle()).toString('base64'))).default;
const db=new DatabaseSync(':memory:');
db.exec(fs.readFileSync(new URL('../assets/schema.sql',import.meta.url),'utf8'));
const env={BRIDGE_KEY:Buffer.alloc(32,3).toString('base64'),DB:{prepare(sql){
  const q=db.prepare(sql);
  return {first:()=>q.get(),bind:(...args)=>({run:()=>({meta:q.run(...args)})})}
}}};
const post=async(path,value={})=>(await worker.fetch(new Request(origin+path,{
  method:'POST',headers:{origin,'X-Dot-UI':'1','oai-authenticated-user-id':'owner'},
  body:JSON.stringify(value)
}),env)).json();
const callback='https://chatgpt.com/fixture';
const previousFetch=globalThis.fetch;
let events=0;
globalThis.fetch=async(url,opts)=>{
  if(url===callback){
    const body=JSON.parse(opts.body);
    if(body.type==='verification')return Response.json({challenge:body.challenge});
    assert.deepEqual(Object.keys(body.data),['ref']);
    events++;
    return Response.json({});
  }
  const path=new URL(url).pathname;
  if(path.endsWith('/get_bot_qrcode'))return Response.json({qrcode:'test',qrcode_img_content:'data:image/png;base64,AA=='});
  if(path.endsWith('/get_qrcode_status'))return Response.json({status:'confirmed',ilink_user_id:'owner',ilink_bot_id:'bot',bot_token:'offline'});
  if(path.endsWith('/getupdates'))return Response.json({msgs:[{message_type:1,message_id:'test-id',
    from_user_id:'owner',to_user_id:'bot',context_token:'offline',create_time_ms:Date.now(),
    item_list:[{type:1,text_item:{text:'fixture-private-message'}}]}],get_updates_buf:'next'});
  throw Error('Unexpected transport');
};
try{
  const body=await post('/mcp',{jsonrpc:'2.0',id:1,method:'events/subscribe',
    params:{name:'wechat.message.received',arguments:{},delivery:{
      mode:'webhook',url:callback,secret:'whsec_'+Buffer.alloc(32,1).toString('base64')}}});
  assert(body.result?.id);
  const {nonce}=await post('/begin',{auto:true});
  assert.equal((await post('/scan',{nonce})).status,'confirmed');
  const service=async(url,opts)=>{
    const response=await worker.fetch(new Request(url,opts),env);
    assert(clean(await response.clone().json()));
    return response;
  };
  const ctrl=new AbortController();
  const result=await receive(input,{send:service,signal:ctrl.signal,sleep:async()=>{},report:()=>ctrl.abort()});
  assert.equal(result.state,'stopped');
  assert.equal(events,1);
  const current=await post('/state');
  assert.equal(current.timerSource,'device');
  assert(current.timer>0);
  assert.equal(current.schedule,0);
  assert.equal((await receive(input,{send:service})).state,'existing_receiver');
  assert.equal(events,1);
  tests++;
}finally{
  globalThis.fetch=previousFetch;
  db.close();
}
console.log('OK:',tests,'device receiver checks, private input, serialized requests, heartbeat, backoff and shutdown');
