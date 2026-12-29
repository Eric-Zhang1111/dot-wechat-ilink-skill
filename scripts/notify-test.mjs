// Offline only. Simulate optimistic state retries and persistence between Worker calls.
import assert from 'node:assert/strict';
import {configureNotifications, noteIncoming, notificationStatus, notify, notifyMedia} from '../assets/notify.mjs';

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
    send:(args = {}, mock = {}) => notify({...reminder,...args},{...deps,...mock}),
    media:(input,prepare,overrides = {}) => notifyMedia(input,{...deps,prepare,...overrides})
  };
}

const f = fixture();
f.incoming('before');
assert.deepEqual(f.status(), {enabled:false, topics:[], ready:false});
assert.ok(!JSON.stringify(f.state).includes('before'));
await assert.rejects(f.send(), safe('notify_inactive'));
for (const topics of [null, '喝水', ['a','a'], [' '], ['a '], ['*'], ['a'.repeat(33)],
  [2], Array(2), ['x',null]]) assert.throws(() => f.settings(topics), safe('notify_topics'));
assert.throws(() => configureNotifications({},['喝水'],start), safe('notify_inactive'));

// Limits follow the serialized bytes, including quotes, separators and UTF-8.
const wide = fixture();
const wideNames = Array.from({length:256},(_,i)=>String(i).padStart(29,'A'));
wideNames[0] = wideNames[0].slice(1);
assert.equal(Buffer.byteLength(JSON.stringify(wideNames)),8192);
wide.settings(wideNames);
assert.equal(wide.status().topics.length,256);
wide.incoming('current');
await wide.send({topic:wideNames[255],id:'last'});
wide.settings([...wideNames].reverse());
assert.equal(wide.status().ready,true);
const large = [...wideNames];
large[0] += 'X';
assert.throws(()=>wide.settings(large),safe('notify_topics'));
assert.throws(()=>wide.settings(Array.from({length:100},(_,i)=>String(i).padStart(32,'中'))),safe('notify_topics'));
assert.equal(wide.status().ready,true);
wide.settings(['甲','乙','丙','丁','戊','己','𠀋'.repeat(32)]);
assert.equal(wide.status().ready,false);
assert.throws(()=>wide.settings(['𠀋'.repeat(33)]),safe('notify_topics'));
await assert.rejects(wide.send({topic:'己',id:'sixth'}),safe('notify_context'));
wide.incoming('fresh');
await wide.send({topic:'己',id:'sixth'});
await assert.rejects(wide.send({topic:'*',id:'star'}),safe('notify_input'));
wide.settings([]);
await assert.rejects(wide.send({topic:'己',id:'seventh'}),safe('notify_inactive'));
console.log('OK: 256 topics at 8192 bytes, 8193 rejected, UTF-8, renewal and revocation');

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

// Rich reminders require the separate opt-in and matching media permission.
// Neither the file contents nor the attachment descriptor belongs in state.
const attachment = {
  file_id:'file_test_1', download_url:'https://files.oaiusercontent.com/test?signature=private-link',
  mime_type:'image/png', file_name:'private-name.png'
};
const photo = {topic:reminder.topic, id:reminder.id, kind:'image', file:attachment};
const doc = {...photo, kind:'document', file:{file_id:'file_test_2',download_url:'https://sdmntpr-01.oaiusercontent.com/doc'}};
const imgItem = {type:2, image_item:{media:{encrypt_query_param:'private-ticket'}}};
const docItem = {type:4, file_item:{file_name:'private-name.pdf'}};
const rich = () => {
  const f = fixture();
  f.settings([reminder.topic]);
  f.incoming('context-1');
  Object.assign(f.state,{rich:true, richGrant:'r1', images:true, imageGrant:'i1', documents:true, documentGrant:'d1'});
  return f;
};
const prepared = [];
async function prepare({kind, file, login, check}) {
  assert.equal(login.owner,'wx-owner');
  assert.equal(typeof check,'function');
  await check();
  prepared.push({kind,file});
  return kind === 'image' ? imgItem : docItem;
}
const locked = fixture();
await assert.rejects(locked.media(photo,prepare),safe('notify_inactive'));
locked.settings([reminder.topic]);
await assert.rejects(locked.media(photo,prepare),safe('notify_context'));
locked.incoming('context');
await assert.rejects(locked.media(photo,prepare),safe('notify_media_disabled'));
for (const [input,field] of [[photo,'rich'],[doc,'richGrant'],[photo,'images'],[doc,'documents'],
  [photo,'imageGrant'],[doc,'documentGrant']]) {
  const f=rich();
  delete f.state[field];
  await assert.rejects(f.media(input,prepare),safe('notify_media_disabled'));
  assert.deepEqual(f.state.notifications.ids,[]);
  assert.equal(f.sent.length,0);
}
for (const bad of [null, {...photo,kind:'text'}, {...photo,topic:''}, {...photo,topic:' * '}, {...photo,id:'bad id'},
  {...photo, to:'other'}, {...photo, ref:'unrelated'}, {...photo,text:'caption'}, {...photo, sample:'green'},
  {...photo,url:attachment.download_url}, {...photo, data:'bytes'}, {...photo, file:attachment.download_url},
  {...photo, file:null}, {...photo,file:[attachment]}, {...photo,file:{...attachment,unknown:'unsafe'}},
  {...photo,file:{...attachment,file_id:''}}, {...photo,file:{...attachment,file_name:2}},
  {...photo,file:{...attachment,mime_type:null}}, {...photo,file:{...attachment,download_url:'https://example.test/doc'}},
  {...photo,file:{...attachment,download_url:'https://files.oaiusercontent.com.example.test/x'}},
  {...photo,file:{...attachment,download_url:'https://files.oaiusercontent.com:443/doc'}},
  {...photo,file:{...attachment,download_url:'https://files.oaiusercontent.com/../'}},
  {...photo,file:{...attachment,download_url:'https://files.oaiusercontent.com/doc#name'}},
  {...photo,file:{...attachment,download_url:'https://username@files.oaiusercontent.com/x'}}]) {
  const f=rich();
  await assert.rejects(f.media(bad,prepare),safe('notify_input'));
  assert.equal(f.state.notifications.ids.length,0);
}
assert.equal(prepared.length,0);

const media = rich();
assert.deepEqual(await media.media(photo,prepare),{accepted:true});
assert.deepEqual(prepared[0],{kind:'image',file:attachment});
assert.deepEqual(media.sent[0].item,imgItem);
assert.deepEqual(Object.keys(media.sent[0]).sort(),['clientId','context','item','login']);
assert.equal(media.sent[0].context,'context-1');
await assert.rejects(media.media(doc,prepare),safe('notify_duplicate'));
await assert.rejects(media.send(),safe('notify_duplicate'));
await media.send({id:'text-slot'});
await assert.rejects(media.media({...photo,id:'text-slot'},prepare),safe('notify_duplicate'));
media.advance(12*hour);
await media.media({...doc,id:'next-day'},prepare);
assert.deepEqual(media.sent.at(-1).item,docItem);
assert.equal(media.sent.at(-1).context,'context-1');
assert.equal(prepared.length,2);
assert.doesNotMatch(JSON.stringify([media.state,media.status()]),/private-|file_test|oaiusercontent|day-01/);
const simultaneous = rich();
const jobs = await Promise.allSettled([simultaneous.media(photo,prepare),simultaneous.media(doc,prepare),simultaneous.send()]);
assert.equal(jobs.filter(r=>r.status==='fulfilled').length,1);
assert.equal(jobs.filter(r=>safe('notify_duplicate')(r.reason)).length,2);
assert.equal(simultaneous.sent.length,1);

// Ongoing private conversation should not consume a delivery without sending
// it. Check after download, after upload, and once more just before sending.
for (const [input,item] of [[photo,imgItem],[doc,docItem]]) {
  const f=rich();
  let preparations=0;
  const result=await f.media(input,async ({check})=>{
    preparations++;
    f.advance(1);
    f.incoming('during-download');
    assert.equal(await check(),undefined);
    await assert.rejects(f.send(),safe('notify_duplicate'));
    await f.send({id:'independent-progress'});
    f.advance(1);
    f.incoming('during-upload');
    await check();
    f.advance(1);
    f.incoming('latest-private');
    noteIncoming(f.state,'delayed',start+1);
    return item;
  });
  assert.deepEqual(result,{accepted:true});
  assert.equal(preparations,1);
  assert.equal(f.sent.length,2);
  assert.equal(f.sent[0].context,'during-download');
  assert.equal(f.sent[1].context,'latest-private');
  assert.equal(f.sent[1].login.owner,'wx-owner');
  assert.deepEqual(f.sent[1].item,item);
  assert.notEqual(f.sent[1].clientId,f.sent[0].clientId);
  await assert.rejects(f.media(input,prepare),safe('notify_duplicate'));
  assert.doesNotMatch(JSON.stringify(f.status()),/during-|latest-private|delayed/);
}
const conflict=rich();
let raceCheck=false;
await conflict.media(doc,async ({check})=>{
  conflict.advance(2);
  conflict.incoming('committed');
  raceCheck=true;
  await check();
  return docItem;
},{
  change:fn=>{
    if (raceCheck) {
      raceCheck=false;
      const lost=structuredClone(conflict.state);
      noteIncoming(lost,'never-committed',start+3);
      conflict.advance(1);
      fn(lost);
    }
    return fn(conflict.state);
  }
});
assert.equal(conflict.sent[0].context,'committed');
const rollback=rich();
await assert.rejects(rollback.media(photo,async ({check})=>{
  rollback.advance(2);
  rollback.incoming('newer');
  await check();
  Object.assign(rollback.state.notifications,{at:start+1,context:'older'});
  return imgItem;
}),safe('notify_context_changed'));
assert.equal(rollback.sent.length,0);

// Try cancellation before upload and after preparation. Returning to the same
// authorization flags must not resurrect an operation from an earlier grant.
for (const [mutate, reason] of [
  [f=>{f.state.paused=true},'notify_inactive'],
  [f=>{delete f.state.login},'notify_inactive'],
  [f=>{f.state.login.generation='rebound'},'notify_inactive'],
  [f=>{f.state.login.owner='other'},'notify_inactive'],
  [f=>{f.state.who='visitor'},'notify_inactive'],
  [f=>{f.state.rich=false},'notify_media_disabled'],
  [f=>{f.state.richGrant='r2'},'notify_inactive'],
  [f=>{f.state.imageGrant='i2'},'notify_inactive'],
  [f=>{f.state.images=false},'notify_media_disabled'],
  [f=>{f.state.notifications.ids=[]},'notify_inactive'],
  [f=>{f.state.notifications.sequence+=4096},'notify_inactive'],
  [f=>{f.settings([])},'notify_inactive'],
  [f=>{f.settings(['changed']);f.incoming('context-1')},'notify_topic'],
  [f=>{f.settings([]);f.settings([reminder.topic]);f.incoming('context-1')},'notify_inactive'],
  [f=>{f.incoming(null)},'notify_context'],
  [f=>{f.incoming(null);f.advance(1);f.incoming('fresh')},'notify_context_changed'],
  [f=>{f.state.paused=true;f.incoming(null);f.state.paused=false;f.incoming('context-1')},'notify_context_changed'],
  [f=>{f.advance(1);f.incoming('newer');f.incoming('ambiguous')},'notify_context_changed'],
  [f=>{f.advance(-1)},'notify_context'],
  [f=>{f.incoming('context-2')},'notify_context_changed']
]) {
  for (const beforeUpload of [true,false]) {
    const f=rich();
    let uploaded=false;
    await assert.rejects(f.media(photo,async ({check})=>{
      if (beforeUpload) mutate(f);
      await check();
      uploaded=true;
      if (!beforeUpload) mutate(f);
      return imgItem;
    }),safe(reason));
    assert.equal(uploaded,!beforeUpload);
    assert.equal(f.sent.length,0);
  }
}
const revokedDoc=rich();
await assert.rejects(revokedDoc.media(doc,async ()=>{
  revokedDoc.state.documentGrant='d2';
  return docItem;
}),safe('notify_inactive'));
assert.equal(revokedDoc.sent.length,0);
await assert.rejects(revokedDoc.send(),safe('notify_duplicate'));

for (const build of [async ()=>undefined,async ()=>docItem,async ()=>({type:2}),
  async ()=>{throw Object.assign(new Error('private-link'),{safe:'private-ticket'})}]) {
  const f=rich();
  await assert.rejects(f.media(photo,build),safe('notify_prepare'));
  await assert.rejects(f.media(doc,prepare),safe('notify_duplicate'));
  await assert.rejects(f.send(),safe('notify_duplicate'));
  assert.equal(f.sent.length,0);
}
const fail = rich();
await assert.rejects(fail.media(photo,prepare,{change:()=>{throw Error('private failure')}}),safe('notify_unavailable'));
let sendCount = 0;
await assert.rejects(fail.media(doc,prepare,{send:async ()=>{
  sendCount++;
  fail.advance(1);
  fail.incoming('after-send-begins');
  throw Error('private response');
}}),safe('uncertain'));
await assert.rejects(fail.media(doc,prepare),safe('notify_duplicate'));
await assert.rejects(fail.send(),safe('notify_duplicate'));
assert.equal(sendCount,1);
console.log('OK: rich opt-in, file shape, owner context refresh, cross-kind replay, revocation before and after upload, sanitized failures');
