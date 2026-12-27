// Offline only. Simulate optimistic state retries and persistence between Worker calls.
import assert from 'node:assert/strict';
import {configureNotifications, noteIncoming, notificationStatus, notify} from '../assets/notify.mjs';

const hour = 3600000, start = 1800000000000;
const owner = () => ({who:'site-owner', login:{generation:'binding', owner:'wx-owner', token:'secret'}});
const reminder = {topic:'喝水', id:'day-01:0900', text:'private reminder body'};
const safe = code => e => e instanceof Error && e.safe === code && e.message === code;
function fixture() {
  let s = owner(), time = start;
  const sent = [];
  const change = fn => {
    fn(structuredClone(s)); // Simulate a lost optimistic write.
    const draft = structuredClone(s), out = fn(draft);
    s = JSON.parse(JSON.stringify(draft));
    return out;
  };
  const deps = {change, now:() => time, send:async job => {sent.push(job); return true;}};
  return {
    get state() { return s; }, sent,
    advance:ms => { time += ms; },
    settings:topics => configureNotifications(s,topics,time),
    status:() => notificationStatus(s,time),
    incoming:context => noteIncoming(s,context,time),
    send:(args = {}, mock = {}) => notify({...reminder,...args},{...deps,...mock})
  };
}

const f = fixture();
f.incoming('before');
assert.deepEqual(f.status(), {enabled:false, topics:[], ready:false, expiresAt:0, remaining:0});
assert.ok(!JSON.stringify(f.state).includes('before'));
await assert.rejects(f.send(), safe('notify_inactive'));
for (const topics of [null, '喝水', ['a','a'], [' '], ['a '], ['*'], ['a'.repeat(33)],
  ['a','b','c','d','e','f'], [2]]) assert.throws(() => f.settings(topics), safe('notify_topics'));
assert.throws(() => configureNotifications({},['喝水'],start), safe('notify_inactive'));

const names = ['喝水','Walk 1','a-b','c_d','5'];
f.settings(names);
names[0] = 'tampered';
f.status().topics.pop();
assert.equal(f.status().topics.length, 5);
await assert.rejects(f.send(), safe('notify_context'));
f.incoming('first');
f.incoming('newest');
assert.equal(f.status().expiresAt, start + 4*hour);
assert.equal(f.status().ready,true);
assert.ok(!JSON.stringify(f.status()).match(/owner|secret|binding|newest/));
await assert.rejects(f.send({topic:'tampered'}), safe('notify_topic'));
for (const args of [{id:''},{id:'x'.repeat(81)},{text:' '},{text:'a'.repeat(501)},{text:'a\0b'},
  {to:'other'},{context:'other'},{login:{owner:'other'}}]) await assert.rejects(f.send(args), safe('notify_input'));
assert.equal(f.sent.length,0);

const race = await Promise.allSettled([f.send(),f.send()]);
assert.deepEqual(race.find(r => r.status === 'fulfilled').value,{accepted:true});
assert.ok(safe('notify_duplicate')(race.find(r => r.status === 'rejected').reason));
assert.equal(f.sent.length,1);
const [job] = f.sent;
assert.equal(job.login.owner,'wx-owner');
assert.equal(job.context,'newest');
assert.equal(job.text,reminder.text);
assert.ok(job.clientId);
for (const raw of [reminder.text,reminder.id]) assert.ok(!JSON.stringify(f.state).includes(raw));
await f.send({topic:'Walk 1'}); // Same ID, distinct approved topic.
assert.notEqual(f.sent[1].clientId, job.clientId);
f.settings([]);
f.incoming('disabled');
assert.equal(f.status().enabled,false);
assert.ok(!JSON.stringify(f.state).match(/newest|disabled/));
f.settings(['喝水']);
await assert.rejects(f.send({id:'fresh'}), safe('notify_context'));
f.incoming('after');
await assert.rejects(f.send(), safe('notify_duplicate'));
assert.equal(f.status().remaining,1);
await f.send({id:'third'});
await assert.rejects(f.send({id:'fourth'}),safe('notify_limit'));
assert.equal(f.status().ready,false);
f.advance(hour);
await f.send({id:'fourth'});
f.advance(3*hour);
assert.equal(f.status().ready,false);
await assert.rejects(f.send({id:'late'}),safe('notify_context'));
await assert.rejects(f.send(),safe('notify_duplicate'));

const g = fixture();
g.settings(['喝水']);
g.incoming('a');
g.settings(['喝水','散步']);
assert.equal(g.status().ready,false);
g.incoming('b');
g.state.paused = true;
g.incoming(null);
await assert.rejects(g.send(),safe('notify_inactive'));
g.state.paused = false;
await assert.rejects(g.send(),safe('notify_context'));
g.incoming('resume');
g.advance(-1);
await assert.rejects(g.send(),safe('notify_context'));
g.advance(1);
for (const edit of [s => s.who = 'other',s => s.login.owner = 'other',
  s => s.login.generation = 'other',s => delete s.login]) {
  const denied = structuredClone(g.state);
  edit(denied);
  noteIncoming(denied,'stale',start);
  assert.equal(notificationStatus(denied,start).enabled,false);
  await assert.rejects(g.send({}, {change:fn => fn(denied)}),safe('notify_inactive'));
}
assert.equal(g.sent.length,0);

let attempts = 0;
for (const id of ['false','thrown']) {
  const send = async () => {
    attempts++;
    if (id === 'thrown') throw Object.assign(new Error('private response'),{safe:'leak'});
    return false;
  };
  await assert.rejects(g.send({id},{send}),safe('uncertain'));
  await assert.rejects(g.send({id},{send}),safe('notify_duplicate'));
}
assert.equal(attempts,2);
await assert.rejects(g.send({}, {change:() => {throw Error('private database error');}}),safe('notify_unavailable'));
assert.equal(g.sent.length,0);
g.state.notifications.ids = Array(4096).fill('occupied');
await assert.rejects(g.send(),safe('notify_capacity'));
assert.equal(g.status().ready,false);
console.log('OK: opt-in, owner, context, replay, rate, concurrency, redaction and ambiguous sends');
