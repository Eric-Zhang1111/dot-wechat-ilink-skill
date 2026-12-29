// No network. Test the private-state classifier and its public projection.
import assert from 'node:assert/strict';
import {receiverHealth, replyQueue} from '../assets/health.mjs';

const now = 1800000000000;
const secret = 'private-fixture';
const active = {
  who:secret, login:{token:secret,host:secret,owner:secret,cursor:secret},
  sub:{stream:secret,url:secret,secret,until:now+60000},
  poll:now-100, timer:now-200, delivery:202, lease:{nonce:secret,until:now+900},
  inbox:[{ref:secret,context:secret,body:secret,images:[{url:secret,key:secret}]}],
  notifications:{context:secret,topics:[secret]}, error:null
};
const original = structuredClone(active);
const check = (patch,state,action,background='recent') => {
  const result = receiverHealth({...active,...patch},now);
  assert.deepEqual([result.state,result.action,result.background],[state,action,background]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
  assert.equal(JSON.stringify(result).includes(secret),false);
  return result;
};
assert.deepEqual(check({},'recent','verify_reply'),{
  state:'recent',action:'verify_reply',background:'recent',checkedAt:now,
  pollAt:now-100,timerAt:now-200,leaseUntil:now+900,subscriptionUntil:now+60000
});
check({login:null,paused:true,error:secret},'unbound','bind');
check({paused:true,error:'expired'},'expired','reconnect');
check({paused:true,error:secret},'paused','resume');
check({error:'full'},'queue_full','review_inbox');
check({inbox:Array(50).fill({body:secret})},'queue_full','review_inbox');
check({error:secret},'poll_error','check_wechat');
check({sub:null,delivery:410},'unsubscribed','check_subscription');
check({sub:{until:now}},'unsubscribed','check_subscription');
check({sub:{until:secret}},'unsubscribed','check_subscription');
for (const delivery of [199,300,410,429,500,'network',secret])
  check({delivery},'delivery_error','check_callback');
check({timer:now-129999},'recent','verify_reply');
check({timer:now-130000},'stale','check_receiver','stale');
check({timer:now+1},'stale','check_receiver','stale');
check({timer:now,poll:0},'stale','check_receiver','stale');
check({timer:0},'foreground','keep_open','unseen');
check({timer:0,poll:now-130000},'waiting','wait_poll','unseen');
check({timer:0,poll:0,lease:{until:now+48000}},'waiting','wait_poll','unseen');
assert.equal(check({lease:{until:now-1}},'recent','verify_reply').leaseUntil,0);
assert.equal(check({lease:{until:now+48001}},'recent','verify_reply').leaseUntil,0);
const invalid = check({timer:secret,poll:Infinity,lease:{until:secret}},'stale','check_receiver','stale');
assert.deepEqual([invalid.timerAt,invalid.pollAt,invalid.leaseUntil],[0,0,0]);
assert.equal(receiverHealth(null,NaN).state,'unbound');
assert.deepEqual(active,original);
console.log('OK: receiver states, precedence, stale heartbeat, privacy and timing boundaries');

const pending={...active.inbox[0],stream:secret,state:'pending',ts:now-100};
const queue={...active,inbox:[
  pending,{...pending,ack:true},{...pending,ack:true,opened:true},
  {...pending,stream:'other',ts:now-900},{...pending,tries:5},
  {...pending,tries:5,dispatchUntil:now+1000},
  {...pending,state:'sending',sendingAt:now-59999},
  {...pending,state:'sending',sendingAt:now-60000},
  {...pending,state:'sending'},{...pending,state:'uncertain'}
]};
const before=structuredClone(queue);
assert.deepEqual(replyQueue(queue,now),{waiting:2,notified:1,opened:1,blocked:1,exhausted:1,
  sending:1,uncertain:3,oldestAt:now-900});
assert.equal(replyQueue(queue,now+1000).exhausted,2);
assert.equal(replyQueue(queue,now+1000).uncertain,4);
assert.equal(replyQueue({...queue,paused:true},now).blocked,4);
assert.equal(replyQueue({...queue,sub:null},now).blocked,4);
assert.ok(!JSON.stringify(replyQueue(queue,now)).includes(secret));
assert.deepEqual(queue,before);
console.log('OK: reply queue counters, in-flight and interrupted sends, no identifiers or write effects');
