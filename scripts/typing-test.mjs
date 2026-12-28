// No network or credentials. Exercise the real state machine and iLink fields.
import assert from 'node:assert/strict';
import {configureTyping,startTyping,stopTyping} from '../assets/typing.mjs';
const make=(enable=true)=>{
  let clock=1800000000000;
  const base_info={channel_version:'test',bot_agent:'mock'};
  const s={who:'site-owner',login:{generation:'binding-1',owner:'private-person',token:'private-token'},
    sub:{until:clock+300000,stream:'private-stream'},inbox:[]};
  if(enable)configureTyping(s,true,clock);
  clock+=5;
  const m={ref:'private-ref',ts:clock,context:'private-context',ack:true,
    typingEligible:true,state:'pending',stream:s.sub.stream,body:'private-message'};
  s.inbox.push(m);
  const calls=[];
  const deps={
    now:()=>clock,who:s.who,base_info,
    read:async()=>structuredClone(s),
    change:async fn=>structuredClone(fn(s)),
    wx:async (path,body,login,ms)=>{
      assert.deepEqual(login,s.login);
      assert.ok(ms>0&&ms<=850);
      assert.equal(body.ilink_user_id,'private-person');
      assert.deepEqual(body.base_info,base_info);
      calls.push({path,body});
      if(path==='getconfig')return {ret:0,typing_ticket:'cHJpdmF0ZQ=='};
      assert.equal(path,'sendtyping');
      return {};
    }
  };
  return {s,m,deps,calls,start:(ref=m.ref)=>startTyping(ref,deps),
    stop:(ref=m.ref)=>stopTyping(ref,deps),advance:ms=>clock+=ms,
    actions:()=>calls.map(c=>c.body.status||c.path)};
};
const privateStatus=f=>{
  assert.deepEqual(Object.keys(f.s.typingLast).sort(),['at','stage']);
  assert.doesNotMatch(JSON.stringify(f.s.typingLast),/private|cHJpdmF0ZQ==|https|error details/);
};
const disabled=make(false);
await disabled.start();await disabled.stop(null);
assert.equal(disabled.calls.length,0);
assert.throws(()=>configureTyping(disabled.s,'yes',1),/settings/);
const off=make();
const firstGrant=off.s.typingGrant;
configureTyping(off.s,true,off.deps.now());
assert.equal(off.s.typingGrant,firstGrant);
configureTyping(off.s,false,off.deps.now());
configureTyping(off.s,true,off.deps.now());
assert.notEqual(off.s.typingGrant,firstGrant);
await off.start();assert.equal(off.calls.length,0);
for(const invalidate of [
 f=>{f.s.who='someone'},f=>{delete f.s.login},f=>{delete f.s.login.owner},
 f=>{f.s.error='expired'},f=>{f.s.paused=true},f=>{delete f.s.sub},f=>{f.s.sub.until=f.deps.now()},
 f=>{f.m.stream='other'},f=>{delete f.m.typingEligible},f=>{delete f.m.ack},
 f=>{f.m.state='sending'},f=>{f.m.state='uncertain'},f=>{f.m.ts++},
 f=>{f.advance(120000)},f=>{f.m.context=''},f=>{f.s.inbox=[]},
 f=>{delete f.s.typingGrant},f=>{delete f.s.typingSince}
]){
  const f=make();invalidate(f);await f.start();
  assert.deepEqual(f.calls,[]);
}
for(const ref of [null,'',0,{},'somebody-else']){
  const f=make();await f.start(ref);assert.equal(f.calls.length,0);
}
console.log('OK: disabled by default, owner and fresh acknowledged event only, no history');
const shared=make();
await Promise.all([shared.start(),shared.start(),shared.start()]);
assert.deepEqual(shared.actions(),['getconfig',1]);
assert.deepEqual(shared.calls[0].body,{ilink_user_id:'private-person',context_token:'private-context',base_info:shared.deps.base_info});
assert.deepEqual(shared.calls[1].body,{ilink_user_id:'private-person',typing_ticket:'cHJpdmF0ZQ==',status:1,base_info:shared.deps.base_info});
assert.equal(shared.s.typingLast.stage,'requested');privateStatus(shared);
await shared.stop('wrong-ref');assert.equal(shared.calls.length,2);
shared.s.inbox=[]; // An accepted reply already removed the pending message.
await Promise.all([shared.stop(),shared.stop(),shared.stop(null)]);
assert.deepEqual(shared.actions(),['getconfig',1,2]);
assert.deepEqual(shared.calls[2].body,{...shared.calls[1].body,status:2});
assert.equal(shared.s.typingLast.stage,'stopped');privateStatus(shared);
assert.equal(shared.s.typingActive,undefined);
assert.ok(!JSON.stringify(shared.s).includes('cHJpdmF0ZQ=='));
console.log('OK: one typing call for repeated reads, one cancel after reply, no ticket in diagnostics');

for(const response of [null,{},false,{typing_ticket:'abc'}, {ret:1,typing_ticket:'abc'},
  {ret:0,errcode:1,typing_ticket:'abc'}, {ret:0,typing_ticket:'x'.repeat(4097)},
  {ret:0,typing_ticket:'invalid ticket'}, {ret:0,typing_ticket:'https://not-a-ticket.invalid'}]){
  const f=make();const wx=f.deps.wx;
  f.deps.wx=async(...args)=>{await wx(...args);return response};
  await f.start();await f.start();
  assert.deepEqual(f.actions(),['getconfig']);
  assert.equal(f.s.typingLast.stage,'unavailable');
  assert.equal(f.s.typingActive,undefined);
  privateStatus(f);
}
for(const fault of ['timeout','deadline','signal','cancel']){
  const f=make(),wx=f.deps.wx;
  f.deps.wx=async(...args)=>{
    const res=await wx(...args);
    if(fault==='deadline')f.advance(1700);
    if(fault==='timeout'||(fault==='signal'&&args[1].status===1)||(fault==='cancel'&&args[1].status===2))
      throw Object.assign(Error('private error details'),{safe:'timeout'});
    return res;
  };
  await f.start();await f.stop();await f.start();
  assert.equal(f.s.typingActive,undefined);
  assert.equal(f.s.typingLast.stage,fault==='cancel'?'cancel_failed':fault==='signal'?'unconfirmed':'timeout');
  assert.deepEqual(f.actions(),['timeout','deadline'].includes(fault)?['getconfig']:['getconfig',1,2]);
  privateStatus(f);
}
console.log('OK: config validation, deadlines, ambiguous start cleanup and failed cancellation');

for(const at of ['getconfig',1,2]){
  for(const event of ['pause','off','reply','unsubscribe','rebind','expired']){
    const f=make(),wx=f.deps.wx;
    const transition=async()=>{
      if(event==='pause')f.s.paused=true;
      if(event==='off')configureTyping(f.s,false,f.deps.now());
      if(event==='reply')f.s.inbox=[];
      if(event==='unsubscribe')delete f.s.sub;
      if(event==='rebind')f.s.login.generation='binding-2';
      if(event==='expired')f.s.error='expired';
      await f.stop(event==='reply'?f.m.ref:null)
    };
    f.deps.wx=async(...args)=>{
      const r=await wx(...args);
      if((args[1].status||args[0])===at&&at!==2)await transition();
      return r;
    };
    await f.start();
    if(at===2)await transition();
    const stale=['rebind','expired'].includes(event);
    assert.deepEqual(f.actions(),at==='getconfig'?['getconfig']:stale?['getconfig',1]:['getconfig',1,2]);
    if(!stale)assert.equal(f.s.typingActive,undefined);
    if(event==='off')assert.equal(f.s.typingLast,undefined);
  }
}
const stale=make();
await stale.start();stale.advance(45000);await stale.stop();
assert.deepEqual(stale.actions(),['getconfig',1]);
for(const phase of ['read','change']){
  const f=make();f.deps[phase]=async()=>{throw Error('private storage')};
  await f.start();await f.stop();assert.equal(f.calls.length,0)
}
console.log('OK: reply races, disabling, pausing, lost subscription, stale credentials and isolated failures');
