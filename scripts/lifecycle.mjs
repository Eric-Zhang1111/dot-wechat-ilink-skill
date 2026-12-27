// Offline lifecycle exercise. A fresh worker import shares only the SQLite data and key.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { tick } from '../assets/timer.mjs';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../assets/schema.sql', import.meta.url), 'utf8'));
const env = {
  BRIDGE_KEY: Buffer.alloc(32, 7).toString('base64'),
  DB: { prepare(sql) {
    const q = db.prepare(sql);
    return { first: () => q.get(), bind: (...args) => ({run: () => ({meta: q.run(...args)})}) };
  }}
};
const origin = 'https://demo.example.chatgpt.site';
const callback = 'https://connectors.api.openai.com/test';
const keys = [Buffer.alloc(32, 4), Buffer.alloc(32, 5)];
let clock = 1800000000000, generation = 0, worker;
let batch = [], status = 200, expired = false;
const events = [], cursors = [], sent = [], unknown = [];
Date.now = () => clock;
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body || '{}');
  if (url === callback) {
    if (body.type === 'verification') return Response.json({challenge: body.challenge});
    events.push({body, headers: init.headers, raw: init.body});
    return new Response(null, {status});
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
        message_id:id, message_type:1, context_token:'ctx'+id, from_user_id:'owner', to_user_id:'bot',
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
function signatures(...expected) {
  const {headers:h, raw} = events.at(-1);
  const data = [h['webhook-id'], h['webhook-timestamp'], raw].join('.');
  const sig = expected.map(key => 'v1,'+createHmac('sha256', key).update(data).digest('base64'));
  assert.equal(h['webhook-signature'], sig.join(' '));
}
let count = 0;
const pass = label => console.log('ok', ++count, label);

await restart();
const {nonce} = await call('/begin');
await call('/scan', {nonce});
batch.push('old');
assert.equal((await call('/poll')).pending, 1);
await restart();
const initial = await subscribe();
assert.ok(initial.id);
await timer();
assert.deepEqual(cursors, ['', 'c1']);
assert.equal((await call('/state')).timer, clock);
assert.equal(events.length, 0);
pass('cold worker restores login and cursor, timer excludes pre-subscription mail');

batch.push('new', 'new');
status = 503;
await timer();
assert.equal((await call('/state')).delivery, 503);
assert.equal(events.length, 1);
const ref = events[0].body.eventId;
assert.ok(ref);
assert.deepEqual(events[0].body.data, {ref});
signatures(keys[0]);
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
pass('503 retry survives restart and preserves event ID after backoff');

batch.push('new');
clock += 61000;
await timer();
assert.equal(events.length, 2);
const inbox = await tool('wechat_inbox', {ref});
assert.deepEqual(JSON.parse(inbox.content[0].text).messages.map(m => m.body), ['message new']);
const replies = await Promise.all([1,2].map(() => tool('wechat_reply', {ref,text:'OK'})));
assert.equal(replies.filter(r => r.isError).length, 1);
assert.equal(sent.length, 1);
assert.equal(sent[0].context_token, 'ctxnew');
assert.equal((await call('/state')).sent, 1);
pass('duplicate input, acknowledged event and concurrent replies stay idempotent');

const renewed = await subscribe();
assert.equal(renewed.id, initial.id);
assert.ok(Date.parse(renewed.refreshBefore) > Date.parse(initial.refreshBefore));
sub.delivery.secret = 'whsec_'+keys[1].toString('base64');
assert.equal((await subscribe()).id, initial.id);
batch.push('rotate');
await timer();
signatures(keys[1], keys[0]);
clock += 120001;
batch.push('after');
await timer();
signatures(keys[1]);
pass('subscription renewal and two-minute signature rollover');

status = 503;
batch.push('abandoned');
await timer();
assert.equal(events.length, 5);
await rpc('events/unsubscribe', sub);
assert.equal((await call('/state')).subscribed, false);
status = 200;
batch.push('gap');
await timer();
await subscribe();
clock += 31000;
await timer();
assert.equal(events.length, 5);
batch.push('fresh');
await timer();
assert.equal(events.length, 6);
pass('unsubscribe and resubscribe isolate old retries and gap messages');

clock += sub.ttlMs+1;
batch.push('late');
await timer();
assert.equal((await call('/state')).subscribed, false);
assert.equal(events.length, 6);
await subscribe();
status = 410;
batch.push('gone');
await timer();
assert.equal(events.length, 7);
assert.equal((await call('/state')).subscribed, false);
pass('TTL expiry and callback 410 end subscriptions');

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
db.close();
