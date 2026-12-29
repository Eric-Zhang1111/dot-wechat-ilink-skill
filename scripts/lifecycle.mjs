// Offline lifecycle exercise. A fresh worker import shares only the SQLite data and key.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { tick } from '../assets/timer.mjs';

const db = new DatabaseSync(':memory:');
let rejectWrite=false;
db.exec(readFileSync(new URL('../assets/schema.sql', import.meta.url), 'utf8'));
const env = {
  BRIDGE_KEY: Buffer.alloc(32, 7).toString('base64'),
  DB: { prepare(sql) {
    const q = db.prepare(sql);
    return { first: () => q.get(), bind: (...args) => ({run: () => {
      if(rejectWrite)throw Error('fixture DB write refused');
      return {meta:q.run(...args)};
    }}) };
  }}
};
const origin = 'https://demo.example.chatgpt.site';
const callback = 'https://connectors.api.openai.com/test';
const keys = [Buffer.alloc(32, 4), Buffer.alloc(32, 5)];
let clock = 1800000000000, generation = 0, worker;
let batch = [], status = 200, expired = false;
const created=new Map();
function enqueue(...ids){
 for(const id of ids)if(!created.has(id))created.set(id,clock);
 batch.push(...ids)
}
const events = [], cursors = [], sent = [], unknown = [];
const checks = [], verifyPlan = [], deliveryPlan = [];
const echo = body => Response.json({challenge:body.challenge});
const http = code => () => new Response(null,{status:code});
Date.now = () => clock;
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body || '{}');
  if (url === callback) {
    if (body.type === 'verification') {
      checks.push({body, headers:init.headers, raw:init.body});
      return (verifyPlan.shift() ?? echo)(body);
    }
    events.push({body, headers: init.headers, raw: init.body});
    return (deliveryPlan.shift() ?? http(status))(body);
  }
  switch (new URL(url).pathname) {
    case '/ilink/bot/get_bot_qrcode':
      return Response.json({qrcode:'offline', qrcode_img_content:'data:image/png;base64,AA=='});
    case '/ilink/bot/get_qrcode_status':
      return Response.json({status:'confirmed', bot_token:'mock', ilink_user_id:'owner', ilink_bot_id:'bot'});
    case '/ilink/bot/getupdates':
      cursors.push(body.get_updates_buf);
      if (expired) return Response.json({errcode:-14});
      return Response.json({get_updates_buf:'c'+cursors.length, msgs:batch.splice(0).map(id => ({
        message_id:id, create_time_ms:created.get(id), message_type:1, context_token:'ctx'+id, from_user_id:'owner', to_user_id:'bot',
        item_list:[{type:1,text_item:{text:'message '+id}}]
      }))});
    case '/ilink/bot/sendmessage':
      sent.push(body.msg);
      return Response.json({ret:0});
    default:
      unknown.push(url);
      throw Error('Unexpected offline request');
  }
};
async function restart() {
  worker = (await import('../assets/bridge.mjs?trial='+ ++generation)).default;
}
async function call(path, body = {}) {
  const r = await worker.fetch(new Request(origin+path, {
    method:'POST', headers:{origin, 'X-Dot-UI':'1', 'oai-authenticated-user-id':'me', 'Content-Type':'application/json'},
    body:JSON.stringify(body)
  }), env);
  const data = await r.json();
  assert.ok(r.ok, JSON.stringify(data));
  return data;
}
async function rpc(method, params) {
  const out = await call('/mcp', {jsonrpc:'2.0',id:1,method,params});
  assert.equal(out.error, undefined);
  return out.result;
}
const tool = (name, args) => rpc('tools/call', {name, arguments:args});
const sub = {name:'wechat.message.received',arguments:{},ttlMs:600000,
  delivery:{mode:'webhook',url:callback,secret:'whsec_'+keys[0].toString('base64')}};
const subscribe = () => rpc('events/subscribe', sub);
const timer = () => tick({SITE_ORIGIN:origin,SITE_SERVICE:'offline'},
  (url, opts) => worker.fetch(new Request(url, opts), env));
function signatures({headers:h, raw}, ...expected) {
  assert.ok(h['webhook-id']);
  assert.equal(h['webhook-timestamp'], String(Math.floor(clock/1000)));
  assert.equal(h['X-MCP-Subscription-Id'], initial.id);
  const data = [h['webhook-id'], h['webhook-timestamp'], raw].join('.');
  const sig = expected.map(key => 'v1,'+createHmac('sha256', key).update(data).digest('base64'));
  assert.equal(h['webhook-signature'], sig.join(' '));
}
let count = 0;
const pass = label => console.log('ok', ++count, label);

await restart();
const {nonce} = await call('/begin');
await call('/scan', {nonce});
enqueue('old');
assert.equal((await call('/poll')).pending, 1);
await restart();
const initial = await subscribe();
assert.ok(initial.id);
signatures(checks.at(-1),keys[0]);
assert.deepEqual((await call('/state')).renewal,
  {state:'active',until:clock+sub.ttlMs,refreshes:0,lastRefresh:0});
await timer();
assert.deepEqual(cursors, ['', 'c1']);
assert.equal((await call('/state')).timer, clock);
assert.equal((await call('/state')).replyQueue.blocked,1);
assert.equal(events.length, 0);
pass('cold worker restores login and cursor, timer excludes pre-subscription mail');

enqueue('new', 'new');
status = 503;
await timer();
assert.equal((await call('/state')).delivery, 503);
assert.equal((await call('/state')).replyQueue.waiting,1);
assert.equal(events.length, 1);
const ref = events[0].body.eventId;
assert.ok(ref);
assert.deepEqual(events[0].body.data, {ref});
signatures(events.at(-1),keys[0]);
await restart();
clock += 29000;
status = 200;
await timer();
assert.equal(events.length, 1);
clock += 2000;
await timer();
assert.equal(events.length, 2);
assert.deepEqual(events[1].body, events[0].body);
assert.equal((await call('/state')).ack, clock);
const queue=async()=> (await call('/state')).replyQueue;
assert.equal((await queue()).notified,1);
await tool('wechat_inbox',{});
await tool('wechat_inbox',{ref:'nonexistent'});
assert.equal((await queue()).opened,0);
rejectWrite=true;
const fallback=await tool('wechat_inbox',{ref});
rejectWrite=false;
assert.deepEqual(JSON.parse(fallback.content[0].text).messages.map(m=>m.body),['message new']);
assert.equal((await queue()).opened,0);
pass('503 retry survives restart and preserves event ID after backoff');

enqueue('new');
clock += 61000;
await timer();
assert.equal(events.length, 2);
const inbox = await tool('wechat_inbox', {ref});
assert.deepEqual(JSON.parse(inbox.content[0].text).messages.map(m => m.body), ['message new']);
await restart();
assert.deepEqual(await queue(),{waiting:0,notified:0,opened:1,blocked:1,exhausted:0,sending:0,uncertain:0,oldestAt:1800000000000});
assert.ok(!(JSON.stringify(await queue()).includes(ref)));
const replies = await Promise.all([1,2].map(() => tool('wechat_reply', {ref,text:'OK'})));
assert.equal(replies.filter(r => r.isError).length, 1);
assert.equal(sent.length, 1);
assert.equal(sent[0].context_token, 'ctxnew');
assert.equal((await call('/state')).sent, 1);
assert.equal((await queue()).opened,0);
pass('duplicate input, acknowledged event and concurrent replies stay idempotent');

const renewed = await subscribe();
assert.equal(renewed.id, initial.id);
assert.ok(Date.parse(renewed.refreshBefore) > Date.parse(initial.refreshBefore));
assert.equal(checks.length,1);
assert.deepEqual((await call('/state')).renewal,
  {state:'active',until:Date.parse(renewed.refreshBefore),refreshes:1,lastRefresh:clock});
sub.delivery.secret = 'whsec_'+keys[1].toString('base64');
assert.equal((await subscribe()).id, initial.id);
signatures(checks.at(-1),keys[1],keys[0]);
enqueue('rotate');
await timer();
signatures(events.at(-1),keys[1],keys[0]);
clock += 120001;
enqueue('after');
await timer();
signatures(events.at(-1),keys[1]);
pass('subscription renewal and two-minute signature rollover');

status = 503;
enqueue('abandoned');
await timer();
assert.equal(events.length, 5);
await rpc('events/unsubscribe', sub);
assert.equal((await call('/state')).subscribed, false);
status = 200;
enqueue('gap');
const gapStart=cursors.length;
assert.equal((await timer()).idle,true);
assert.equal(cursors.length,gapStart);
clock++;
await subscribe();
batch.push('unverifiable-gap'); // no timestamp
clock += 31000;
await timer();
assert.equal(events.length, 5);
enqueue('fresh');
await timer();
assert.equal(events.length, 6);
pass('unsubscribe and resubscribe isolate old retries and gap messages');

clock += sub.ttlMs+1;
enqueue('late');
assert.equal((await timer()).idle,true);
assert.equal((await call('/state')).subscribed, false);
assert.equal(events.length, 6);
clock++;
await subscribe();
clock++;
status = 410;
enqueue('gone');
await timer();
assert.equal(events.length, 7);
assert.equal((await call('/state')).subscribed, false);
pass('TTL expiry and callback 410 end subscriptions');

// The host sends events/subscribe. Ticks and successful deliveries must not
// manufacture a renewal when the host never calls back.
const requestSub = (params=sub) => call('/mcp',{jsonrpc:'2.0',id:1,method:'events/subscribe',params});
const cancelSub = () => rpc('events/unsubscribe',sub);
const renewal = async () => (await call('/state')).renewal;
assert.equal((await renewal()).state,'expired');
status = 200;
const beforeInvalid = checks.length;
for (const ttlMs of [0,-1,0.1,1.5,'60000',false,Number.MAX_SAFE_INTEGER+1]) {
  const {error} = await requestSub({...sub,ttlMs});
  assert.equal(error.code,-32602);
  assert.equal(error.message,'ttl');
  assert.equal((await call('/state')).subscribed,false);
}
assert.equal(checks.length,beforeInvalid);
for (const ttlMs of [undefined,Number.MAX_SAFE_INTEGER,86400000]) {
  const {result} = await requestSub({...sub,ttlMs});
  assert.equal(Date.parse(result.refreshBefore),clock+86400000);
  await cancelSub();
}
const shortLease = (await requestSub({...sub,ttlMs:1})).result;
assert.equal(Date.parse(shortLease.refreshBefore),clock+60000);
const beforeDue = checks.length;
clock += 47999;
assert.equal((await renewal()).state,'active');
clock++;
assert.equal((await renewal()).state,'due');
enqueue('near-expiry');
await timer();
assert.equal((await call('/state')).ack,clock);
assert.equal((await renewal()).until,clock+12000);
clock += 12000;
const deliveredBeforeExpiry = events.length;
enqueue('at-expiry');
await timer();
assert.equal(events.length,deliveredBeforeExpiry);
assert.equal(checks.length,beforeDue);
assert.deepEqual(await renewal(),{state:'expired',until:0,refreshes:0,lastRefresh:0});
pass('TTL validation, one-minute floor, one-day ceiling, due threshold and expiry without host renewal');

// Exercise the real signing and verification path with mock callbacks. The
// second attempt must use a new challenge and request ID, signed the same way.
const failedVerification = async (reason,...steps) => {
  const before = checks.length;
  verifyPlan.push(...steps);
  const {error} = await requestSub();
  assert.equal(error.code,-32015);
  assert.equal(error.data.reason,reason==='callback_timeout'?'timeout':'challenge_failed');
  assert.equal(checks.length,before+steps.length);
  assert.equal(verifyPlan.length,0);
  const snapshot = await call('/state');
  assert.equal(snapshot.subscriptionCheck.reason,reason);
  assert.ok(!JSON.stringify(snapshot).includes(sub.delivery.secret));
  for (const check of checks.slice(before)) {
    signatures(check,keys[1]);
    assert.ok(!JSON.stringify(snapshot).includes(check.body.challenge));
  }
  return snapshot;
};
assert.equal((await failedVerification('callback_http',http(503))).subscribed,false);
const restored = await subscribe();
clock += 300001;
status = 503;
enqueue('before-refresh');
await timer();
status = 200;
const pending = events.at(-1);
const refreshAfter = async step => {
  const before = checks.length;
  verifyPlan.push(step,echo);
  const result = await subscribe();
  assert.equal(result.id,restored.id);
  assert.equal(checks.length,before+2);
  const [a,b] = checks.slice(before);
  signatures(a,keys[1]); signatures(b,keys[1]);
  assert.notEqual(a.body.challenge,b.body.challenge);
  assert.notEqual(a.headers['webhook-id'],b.headers['webhook-id']);
  assert.equal(Date.parse(result.refreshBefore),clock+sub.ttlMs);
};
await refreshAfter(http(503));
assert.deepEqual(await renewal(),{state:'active',until:clock+sub.ttlMs,refreshes:1,lastRefresh:clock});
await restart();
clock += 30001;
const countBeforeRetry = events.length;
await timer();
assert.equal(events.length,countBeforeRetry+1);
assert.deepEqual(events.at(-1).body,pending.body);
signatures(events.at(-1),keys[1]);
for (const step of [http(502),http(504),()=>{throw Error('mock network failure')}]) {
  clock += 300001;
  await refreshAfter(step);
}
assert.equal((await renewal()).refreshes,4);
pass('one fresh signed retry for a transient renewal failure, old stream and pending delivery survive restart');

clock += 300001;
const originalLease = await renewal();
for (const [reason,...steps] of [
  ['callback_http',http(503),http(503)],
  ['callback_http',http(403)],
  ['callback_json',()=>new Response('not JSON')],
  ['challenge_failed',()=>Response.json({challenge:'wrong'})],
  ['callback_timeout',()=>{throw Object.assign(Error('mock timeout'),{name:'TimeoutError'})}]
]) {
  const state = await failedVerification(reason,...steps);
  assert.ok(state.subscribed);
  assert.deepEqual(state.renewal,{...originalLease,state:'retry'});
}
await restart();
assert.equal((await renewal()).state,'retry');
await subscribe();
assert.equal((await renewal()).state,'active');
assert.equal((await renewal()).refreshes,originalLease.refreshes+1);
clock = (await renewal()).until-8000;
const almostExpired = await failedVerification('callback_http',http(503));
assert.equal(almostExpired.renewal.until,clock+8000);
const revoked = await failedVerification('expired',http(410));
assert.ok(!revoked.subscribed);
assert.equal(revoked.renewal.state,'expired');
pass('refusals, malformed challenge, timeout and short lease cannot extend validity, 410 stops refresh');

// Hold one callback in flight until an independent owner request changes
// the subscription. No sleeps or live webhooks are needed for these races.
async function hold(plan,start) {
  const arrived = Promise.withResolvers(), reply = Promise.withResolvers();
  plan.push(body => {arrived.resolve(body); return reply.promise});
  const operation = start();
  const body = await Promise.race([arrived.promise,operation.then(()=>assert.fail('callback not reached'))]);
  return respond => {reply.resolve(respond(body)); return operation};
}
for (const transition of ['cancel','replace','expire']) {
  const previous = await subscribe();
  clock += 300001;
  const finish = await hold(verifyPlan,requestSub);
  if (transition==='expire') clock = Date.parse(previous.refreshBefore);
  else {
    await cancelSub();
    if (transition==='replace') {
      const replacement = await subscribe();
      assert.equal(replacement.id,previous.id);
    }
  }
  const expected = await call('/state');
  assert.equal(expected.renewal.state,{cancel:'inactive',replace:'active',expire:'expired'}[transition]);
  const {error} = await finish(echo);
  assert.equal(error.message,'subscription_changed');
  await restart();
  const after = await call('/state');
  assert.equal(after.subscribed,transition==='replace');
  assert.deepEqual(after.renewal,expected.renewal);
  assert.deepEqual(after.subscriptionCheck,expected.subscriptionCheck);
  if (transition==='replace') await cancelSub();
}
pass('late valid challenges cannot resurrect a canceled, superseded or expired subscription');

await subscribe();
clock += 300001;
const finishLateFailure = await hold(verifyPlan,requestSub);
await subscribe();
const latest = await call('/state');
assert.equal((await finishLateFailure(http(410))).error.code,-32015);
const afterLateFailure = await call('/state');
assert.deepEqual(afterLateFailure.renewal,latest.renewal);
assert.deepEqual(afterLateFailure.subscriptionCheck,latest.subscriptionCheck);
pass('late verification refusal cannot replace a more recent successful renewal');

enqueue('old-stream-blocked');
const finishDelivery = await hold(deliveryPlan,timer);
const oldRef = events.at(-1).body.data.ref;
await cancelSub();
await subscribe();
const newLease = await renewal();
await finishDelivery(http(410));
assert.deepEqual(await renewal(),newLease);
assert.equal((await call('/state')).ack,0);
clock += 31000;
const beforeNew = events.length;
enqueue('new-stream-only');
await timer();
assert.equal(events.length,beforeNew+1);
assert.notEqual(events.at(-1).body.data.ref,oldRef);
assert.equal((await call('/state')).ack,clock);
assert.deepEqual([verifyPlan,deliveryPlan],[[],[]]);
await cancelSub();
pass('a late delivery 410 from a retired stream cannot terminate the replacement or replay old events');

assert.equal((await timer()).idle,true);
await subscribe();
expired = true;
await assert.rejects(timer(), /poll status/);
const state = await call('/state');
assert.equal(state.error, 'expired');
assert.equal(state.paused, true);
const polls = cursors.length;
await timer();
assert.equal(cursors.length, polls);
assert.ok(state.pending > 0);
clock += 86400001;
assert.equal((await call('/state')).pending, 0);
assert.deepEqual(unknown, []);
pass('expired iLink session pauses polling and stale inbox entries age out');

// A first subscription can be requested before QR login, with no binding
// generation available to distinguish an old callback after disconnect.
await call('/disconnect');
const finishInitial = await hold(verifyPlan,requestSub);
await call('/disconnect');
assert.equal((await finishInitial(echo)).error?.message,'subscription_changed');
const disconnected = await call('/state');
assert.equal(disconnected.subscribed,false);
assert.equal(disconnected.subscriptionCheck,null);
assert.equal(disconnected.renewal.state,'inactive');
pass('disconnect invalidates a pending first subscription even before QR login');
expired=false;
const fresh=await call('/begin');
await call('/scan',{nonce:fresh.nonce});
await subscribe();
enqueue('delayed-callback');
const scheduled=[];
let finish;
const waiting=new Promise(resolve=>{finish=resolve});
deliveryPlan.push(()=>waiting);
const n=events.length;
const tickResult=await tick({SITE_ORIGIN:origin,SITE_SERVICE:'offline'},
 (url,opts)=>worker.fetch(new Request(url,opts),env,{waitUntil:p=>scheduled.push(p)}));
assert.equal(tickResult.idle,false);
assert.equal(scheduled.length,1);
assert.equal((await call('/state')).pending,1);
finish(new Response(null,{status:200}));
await Promise.all(scheduled);
assert.equal((await queue()).notified,1);
await timer();
assert.equal(events.length,n+1);
pass('background tick commits the queue before detached delivery and does not duplicate the event');
db.close();
