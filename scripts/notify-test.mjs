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
assert.deepEqual(f.status(), {enabled:false, topics:[], ready:false});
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
assert.deepEqual(f.status(), {enabled:true, topics:['喝水','Walk 1','a-b','c_d','5'], ready:true});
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
for (const id of ['third','fourth','fifth','sixth']) await f.send({id});
assert.equal(f.sent.length,6);
assert.equal(f.status().ready,true);
f.advance(10*hour);
await f.send({id:'next-morning'});
assert.equal(f.sent.at(-1).context,'after');
f.advance(90*24*hour);
await f.send({id:'long-idle'});
assert.equal(f.sent.at(-1).context,'after');
await assert.rejects(f.send(),safe('notify_duplicate'));

// A legacy record can contain a full quota and a context older than 4h. Keep
// its ID history while dropping the old quota and accepting an eligible send.
const legacy = fixture();
legacy.state.notifications = {
  generation:'binding', owner:'wx-owner', who:'site-owner', topics:['喝水','散步'],
  at:start - 10*hour, context:'overnight', ids:[f.state.notifications.ids[0]],
  times:[start-60000,start-30000,start-10000]
};
assert.equal(legacy.status().ready,true);
await assert.rejects(legacy.send(),safe('notify_duplicate'));
await legacy.send({id:'post-upgrade'});
assert.equal(legacy.sent.at(-1).context,'overnight');
assert.ok(!('times' in legacy.state.notifications));
legacy.settings(['散步','喝水']); // Reorder or change only unrelated UI settings.
assert.equal(legacy.status().ready,true);
legacy.incoming('newest');
noteIncoming(legacy.state,'delayed',start-1);
await legacy.send({id:'after-edit'});
assert.equal(legacy.sent.at(-1).context,'newest');
legacy.settings(['散步']);
assert.equal(legacy.status().ready,false);
await assert.rejects(legacy.send(),safe('notify_topic'));
await assert.rejects(legacy.send({topic:'散步'}),safe('notify_context'));
legacy.settings(['喝水','散步']);
await assert.rejects(legacy.send({id:'no-recovery-from-history'}),safe('notify_context'));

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
const reserved = g.state.notifications.ids;
g.state.notifications.ids = [...Array.from({length:4094},(_,i)=>String(i)), ...reserved];
await g.send();
assert.equal(g.state.notifications.ids.length,4096);
assert.equal(g.state.notifications.ids[0],'1');
assert.deepEqual(g.state.notifications.ids.slice(-3,-1),reserved);
assert.equal(g.status().ready,true);
await assert.rejects(g.send({id:'thrown'}),safe('notify_duplicate'));
await assert.rejects(g.send(),safe('notify_duplicate'));
console.log('OK: opt-in, owner, overnight and long idle, no hourly cutoff, migration, bounded replay history, concurrency, redaction and ambiguous sends');
