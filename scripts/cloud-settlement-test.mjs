// After cloud-build.mjs. Exercise the generated bridge and its real guard,
// with a fresh in-memory row and a strictly local transport for every case.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {change,read,rpc,view,noteIncoming} from '../cloud/bridge.generated.mjs';
import {attach,disableMedia,ensureCurrent,mutate,pause} from '../cloud/features.mjs';

function fixtureDB(){
 let row;
 return {prepare(sql){
  return {bind(...values){
   return {
    async first(){
     assert.ok(sql.startsWith('SELECT rev,sealed FROM wx_state'));
     assert.equal(values[0],'fixture-epoch');
     return row;
    },
    async run(){
     const [sealed,epoch,rev]=values;
     assert.equal(epoch,'fixture-epoch');
     if(row?rev!==row.rev:rev!==undefined)return {meta:{changes:0}};
     row={rev:(rev||0)+1,sealed};
     return {meta:{changes:1}};
    }
   };
  }};
 }};
}

const reply={ref:'fixture-ref',text:'fixture-reply'};
const reminder={topic:'fixture',id:'once',text:'fixture-reminder'};
const originalFetch=globalThis.fetch;
async function session(media=false){
 const ctrl={DB:fixtureDB(),BRIDGE_KEY:randomBytes(32).toString('base64'),epoch:'fixture-epoch',owner:'fixture-owner',
  ensureCurrent:()=>{}};
 const e={...ctrl,userCall:true,grant:'fixture-grant',stream:'fixture-stream',advancedSince:Date.now()-1000,
  active:async()=>true,ensureCurrent:s=>ensureCurrent(s,e)};
 await change(ctrl,s=>{
  Object.assign(s,{who:e.owner,login:{owner:'fixture-account',generation:'fixture-login'},
   sub:{checked:1,grant:e.grant,stream:e.stream,until:Date.now()+3600000}});
  if(media)e.mediaRevision=s.mediaRevision='fixture-media';
  attach(s,e,false);
  const settings={images:media,voice:false,audio:false,documents:false,extended:false,gallery:false,
   generated:false,voiceReply:false,merge:false,memory:true,memoryMode:'standard',taskCenter:false,
   quote:true,quoteCache:true,typing:false,topics:[reminder.topic],rich:false};
  mutate(s,'/owner/settings',{ifSettingsAt:s.settingsAt,settings});
  noteIncoming(s,'fixture-context',Date.now());
  s.inbox.push({state:'pending',ref:reply.ref,stream:e.stream,ts:Date.now(),body:'fixture-question',
   context:'fixture-context',ack:true});
 });
 const edit=fn=>change(ctrl,fn);
 const state=async()=>(await read(ctrl)).s;
 const calls=[];
 const run=async(name,args,duringSend=async()=>{},confirmed=true)=>{
  e.advancedRequest=name==='wechat_notify';
  e.mediaRequest=name==='wechat_reply_image';
  e.pendingRef=args.ref;
  let mockError;
  globalThis.fetch=async(url,init)=>{
   calls.push(url);
   try{
    assert.equal(new URL(url).pathname,'/ilink/bot/sendmessage');
    assert.equal(JSON.parse(init.body).msg.context_token,'fixture-context');
    await duringSend();
   }catch(error){mockError=error;throw error}
   if(!confirmed)throw Error('simulated transport interruption');
   return Response.json({ret:0});
  };
  try{
   const res=await rpc(e,{id:1,method:'tools/call',params:{name,arguments:args}},e.owner,{});
   if(mockError)throw mockError;
   return (await res.json()).result;
  }finally{globalThis.fetch=originalFetch}
 };
 return {e,edit,state,calls,run};
}

for(const confirmed of [true,false]){
 const {edit,state,calls,run}=await session();
 const outcome=await run('wechat_reply',reply,async()=>{
  assert.equal((await state()).inbox[0].state,'sending');
  await edit(s=>pause(s,true));
 },confirmed);
 const held=await state();
 assert.ok(held.paused);
 assert.equal(held.sent,confirmed?1:0);
 assert.equal(held.outbound?.text?.stage,confirmed?'accepted':'uncertain');
 assert.equal(view(held).replyQueue.sending,0);
 assert.equal(view(held).replyQueue.uncertain,confirmed?0:1);
 assert.equal(view(held).memoryCount,0);
 if(confirmed)assert.equal(JSON.parse(outcome.content[0].text).accepted,true);
 else assert.equal(outcome.content[0].text,'uncertain');
 assert.ok((await run('wechat_reply',reply)).isError);
 await edit(s=>pause(s,false));
 assert.ok((await run('wechat_reply',reply)).isError);
 assert.equal(calls.length,1,'never repeat an accepted or ambiguous send');
}
console.log('OK: pause during reply records acceptance or uncertainty once, without reopening the ref');

for(const replace of [
 s=>{s.who='different'},
 s=>{s.login.generation='different'},
 s=>{s.sub.grant='different'},
 s=>{s.sub.stream='different'},
 s=>{s.inbox[0].stream='different'},
 s=>{s.inbox[0].state='pending'},
 s=>{s.inbox[0].ref='different'}
]){
 const {edit,state,calls,run}=await session();
 let replacement;
 await run('wechat_reply',reply,async()=>{
  await edit(replace);
  replacement=await state();
 });
 const after=await state();
 for(const field of ['inbox','outbound','sent'])
  assert.deepEqual(after[field],replacement[field],'a stale receipt must not modify a different operation');
 assert.equal(calls.length,1);
}
console.log('OK: reply settlement respects owner, binding, grant, stream, ref and in-flight state');

{
 const {e,edit,state,calls,run}=await session(true);
 let checks=0;
 e.active=async()=>{
  checks++;
  await edit(disableMedia);
  return true;
 };
 const blocked=await run('wechat_reply_image',{ref:reply.ref,sample:'green'});
 assert.ok(blocked.isError);
 assert.equal(checks,1);
 const current=await state();
 assert.equal(calls.length,0);
 assert.equal(current.images,false);
 assert.equal(current.inbox[0].state,'pending','unsent media must not lock the text ref');
 assert.equal(current.outbound?.image,undefined);
 assert.equal(view(current).replyQueue.sending,0);
}
console.log('OK: media opt-out before upload releases the unchanged text ref, without a send or receipt');

{
 const {e,edit,state,calls,run}=await session();
 let checks=0;
 e.active=async()=>{
  checks++;
  await edit(s=>pause(s,true));
  await edit(s=>pause(s,false));
  return true;
 };
 assert.ok(view(await state()).notifications.ready);
 const blocked=await run('wechat_notify',reminder);
 assert.equal(checks,1);
 assert.ok(blocked.isError);
 const resumed=await state();
 assert.equal(view(resumed).notifications.ready,false);
 assert.equal(resumed.outbound?.textReminder,undefined);
 assert.equal(resumed.outbound?.reminder,undefined);
 assert.equal(calls.length,0,'pause and resume invalidate the original reminder context');
}
{
 const {edit,state,calls,run}=await session();
 const outcome=await run('wechat_notify',reminder,()=>edit(s=>pause(s,true)));
 assert.equal(JSON.parse(outcome.content[0].text).accepted,true);
 const held=await state();
 assert.ok(held.paused);
 assert.equal(held.outbound?.textReminder?.stage,'accepted');
 assert.equal(calls.length,1);
}
console.log('OK: invalidated reminder context prevents sending, pause during transport preserves receipt');
