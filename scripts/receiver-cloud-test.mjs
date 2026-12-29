// Virtual clocks and in-memory SQLite. No network or live invocation.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {bundle} from './bundle.mjs';
import * as receiver from '../cloud/receiver.mjs';

const epoch = 1_800_000_000_000;
const env = {RECEIVER_ENABLED:'1', DB:{}, BRIDGE_KEY:'synthetic',
  get OWNER_KEY(){throw Error('Do not forward other bindings')}};
const ready = {bound:true, paused:false, subscribed:true, schedule:0,
  timer:epoch, timerSource:'worker', error:null};
assert.deepEqual(Object.keys(receiver), ['runWindow']);
async function run(plan, {enabled='1', due=0, oversleep=0}={}) {
  let clock = epoch, active = 0, retriesOff = 0;
  const starts = [];
  const event = {scheduledTime:epoch+due, noRetry(){retriesOff++}};
  const poll = async (bindings, background) => {
    assert.deepEqual(bindings, {DB:env.DB, BRIDGE_KEY:env.BRIDGE_KEY});
    assert.equal(background, true);
    assert.equal(++active, 1);
    const i = starts.length;
    starts.push(clock-epoch);
    await Promise.resolve();
    const {duration=0, result={}, received=false, error} = plan(i, clock);
    clock += duration;
    active--;
    if (error) throw error;
    return {...ready, timer:clock, received:received?clock:0, ...result};
  };
  const opts = {now:()=>clock, sleep:async ms=>{
    assert.equal(active, 0);
    assert(ms>0 && ms<=30_000);
    clock += ms + oversleep;
  }};
  const settings = Object.create(env);
  settings.RECEIVER_ENABLED = enabled;
  await receiver.runWindow(event, settings, poll, opts);
  assert.equal(active, 0);
  assert.equal(retriesOff, 1);
  return {starts, end:clock-epoch};
}

for (const enabled of [0,1,true,false,'0',null]){
  assert.deepEqual((await run(()=>({}), {enabled})).starts, []);
}
assert.deepEqual((await run(()=>({}), {due:-60_000})).starts, []);
assert.deepEqual((await run(()=>({duration:39_000}))).starts, [0,40_000]);
assert.deepEqual(await run(i=>({duration:i===0?1_000:39_000, received:i===0})),
  {starts:[0,2_000,42_000],end:81_000});
assert.deepEqual((await run(()=>({}))).starts, [0,15_000,30_000,45_000]);
assert.deepEqual((await run(()=>({received:true}))).starts,[0,1_000,2_000,3_000]);
assert.deepEqual((await run(()=>({received:true,result:{merge:true}}))).starts,[0,1_000,2_000]);
assert.deepEqual((await run(()=>({received:true,result:{typing:true}}))).starts,[0,1_000]);
assert.deepEqual((await run(()=>({}),{oversleep:59_999})).starts,[0]);
assert.deepEqual((await run(()=>({duration:1_000}),{due:-59_001})).starts,[0]);
assert.deepEqual((await run(()=>({duration:39_000}),{due:120_000})).starts,[0,40_000]);
console.log('OK: bounded Cron, no parallel polls, long-poll completion, late/early delivery and empty pacing');

const busy = {idle:true, receiver:{leaseUntil:epoch+48_000}};
for(const patch of [
  {paused:true},{bound:false},{subscribed:false},{error:'expired'},{schedule:epoch},
  {timerSource:'device'}, {receiver:{}}, {receiver:{leaseUntil:epoch}},
  {receiver:{leaseUntil:epoch+48_001}},{receiver:{leaseUntil:'tomorrow'}}
]) {
  const {starts} = await run(()=>({result:{...busy,...patch}}));
  assert.deepEqual(starts,[0]);
}
assert.deepEqual((await run(i=>({result:i?{...busy,receiver:{leaseUntil:epoch+49_000}}:busy}))).starts,[0,2_000]);
assert.deepEqual((await run(i=>i<2?{result:busy}:{duration:39_000})).starts,[0,2_000,6_000,46_000]);
assert.deepEqual((await run((i,now)=>now<epoch+48_000?{result:busy}:{duration:39_000})).starts,
  [0,2_000,6_000,14_000,26_000,38_000,48_050]);
assert.deepEqual((await run(i=>i?{result:{...busy,paused:true}}:{result:busy})).starts,[0,2_000]);
assert.deepEqual((await run(()=>({result:{paused:true}}))).starts,[0]);
assert.deepEqual((await run(()=>({result:{timer:0}}))).starts,[0]);
console.log('OK: previous minute lease reclaimed only by the bridge, inactive and competing receivers exit');

for (const failure of [{error:Error('sensitive')},{result:{error:'sensitive'}}]) {
  let count = 0;
  await assert.rejects(run(()=>{count++;return failure}), err=>
    err.message==='WeChat receiver check failed' && !err.cause && !err.stack.includes('sensitive'));
  assert.equal(count,1);
}
console.log('OK: provider failures are sanitized and never looped');

// Exercise a real overlapping lease and cursor in a synthetic, isolated DB.
// The first invocation receives a message while the next one is already due.
const src = bundle()+'\nexport {change,poll,read};';
const bridge = await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../assets/schema.sql',import.meta.url),'utf8'));
let queries=0;
const bindings={RECEIVER_ENABLED:'1',BRIDGE_KEY:Buffer.alloc(32,7).toString('base64'),DB:{
  prepare(sql){
    const q=db.prepare(sql);
    return {first(){queries++;return q.get()},bind:(...v)=>({run(){queries++;return {meta:q.run(...v)}}})};
  }
}};
const oldFetch=globalThis.fetch, oldNow=Date.now;
let clock=epoch, starts=[], cursors=[], events=[], release, first, reached;
const overlap=new Promise(r=>{reached=r});
const message={message_type:1,message_id:'synthetic-id',from_user_id:'owner',to_user_id:'bot',
  create_time_ms:epoch+60_000,context_token:'synthetic-context',item_list:[{type:1,text_item:{text:'synthetic'}}]};
const endpoint='https://chatgpt.com/mock-only';
try{
  Date.now=()=>clock;
  globalThis.fetch=async(url,request)=>{
    if(url===endpoint){
      events.push(JSON.parse(request.body).data);
      return Response.json({});
    }
    assert.equal(url,'https://ilinkai.weixin.qq.com/ilink/bot/getupdates');
    starts.push(clock-epoch);
    cursors.push(JSON.parse(request.body).get_updates_buf);
    if(starts.length===2){
      clock=epoch+60_000;
      reached();
      await new Promise(resolve=>{release=resolve});
    }else clock+=30_000;
    return Response.json({msgs:starts.length===1?[]:[message],get_updates_buf:'cursor-'+starts.length});
  };
  await bridge.change(bindings,s=>{
    s.login={owner:'owner',bot:'bot',generation:'synthetic',token:'not-real',cursor:''};
    s.sub={stream:'test',id:'local',checked:epoch,url:endpoint,until:epoch+600_000,
      secret:'whsec_'+Buffer.alloc(32,3).toString('base64')};
  });
  first=receiver.runWindow({scheduledTime:epoch},bindings,bridge.poll,{sleep:async ms=>{clock+=ms}});
  await Promise.race([overlap,first.then(()=>{throw Error('expected overlap')})]);
  const second=receiver.runWindow({scheduledTime:epoch+60_000},bindings,bridge.poll,{sleep:async ms=>{
    if(clock===epoch+60_000){
      assert.equal(ms,2_000);
      clock+=1_000;
      release();
      await first;
      clock+=1_000;
    }else clock+=ms;
  }});
  await Promise.all([first,second]);
  const {s}=await bridge.read(bindings);
  assert.deepEqual(starts,[0,31_000,62_000,93_000]);
  assert.deepEqual(cursors,['','cursor-1','cursor-2','cursor-3']);
  assert.equal(s.login.cursor,'cursor-4');
  assert.equal(s.timer,epoch+123_000);
  assert.equal(s.timerSource,'worker');
  assert.equal(s.lease,undefined);
  assert.equal(s.inbox.length,1);
  assert.deepEqual(events,[{ref:s.inbox[0].ref}]);
  assert(queries<50);
  console.log('OK: two Cron windows share a real SQLite lease, ordered cursors, one callback for duplicate updates');
}finally{
  globalThis.fetch=oldFetch;
  Date.now=oldNow;
  db.close();
}
