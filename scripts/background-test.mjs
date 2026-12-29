import assert from 'node:assert/strict';
import {background} from './background.mjs';
import {bundle} from './bundle.mjs';
const now=1800000000000;
const version=bundle().match(/\bVER='([^']+)'/)[1];
const status={version,bound:true,subscribed:true,paused:false,error:null,poll:now-1000,
  timer:0,timerSource:null,schedule:0,pending:0,uncertain:0,subscriptionCheck:{stage:'verified'},
  receiver:{checkedAt:now,background:'unseen',state:'foreground'}};
const connection={site:'existing',originalDot:true,ownerVerified:true,mode:'cloud',task:'matching',status};
const request={connection,schedules:'absent',noOtherReceiver:true,scheduleTool:true,
  ownerApproved:true,frequency:'hourly',timezone:'Asia/Shanghai',minute:5};
const run=patch=>background({...request,...patch},now);
const prepared=await run({});
assert.equal(prepared.next,'review_schedule');
assert.match(prepared.task.prompt,/wechat_receive\(\{\}\)/);
assert.doesNotMatch(prepared.task.prompt,/wechat_(?:check|inbox|notify|reply)|https:|site_id/);
assert.equal(prepared.task.schedule,'BEGIN:VEVENT\nRRULE:FREQ=HOURLY;BYMINUTE=5;BYSECOND=0\nEND:VEVENT');
assert.equal(prepared.task.timezone,'Asia/Shanghai');
assert.match((await run({frequency:'daily',hour:9})).task.schedule,/DAILY;BYHOUR=9;BYMINUTE=5/);
for(const patch of [{extra:'sensitive'},{schedules:'matching'},{schedules:'unknown'},
  {schedules:'conflict'},{noOtherReceiver:undefined},{ownerApproved:false},{scheduleTool:false},
  {hour:13},{frequency:'daily'}, {frequency:'daily',hour:25},{frequency:'minutely'},
  {minute:60},{minute:-1},{timezone:'Asia/Unknown'},{timezone:'UTC\nPRIVATE:1'}]){
  assert.equal((await run(patch)).task,undefined)
}
for(const patch of [{timer:now},{schedule:now-1},{schedule:undefined},{bound:false},{subscribed:false},
  {paused:true},{pending:1},{uncertain:1},{timerSource:'worker'},{error:'expired'},
  {receiver:{...status.receiver,checkedAt:now-131000}},{subscriptionCheck:null}]){
  assert.equal((await run({connection:{...connection,status:{...status,...patch}}})).task,undefined)
}
for(const patch of [{task:'absent'},{task:'unknown'},{originalDot:false},{ownerVerified:false},{mode:'basic'}])
  assert.equal((await run({connection:{...connection,...patch}})).task,undefined);
const old={...connection,status:{...status,schedule:now-140000}};
assert.equal((await run({connection:old})).next,'inspect_schedule');
assert.equal((await run({connection:{...old,scheduleInactive:true}})).next,'review_schedule');
console.log('OK: cloud schedule review, opt-in, owner, cadence, existing receiver and stale state');
