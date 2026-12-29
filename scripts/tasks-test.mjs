// Synthetic records only. Exercise the exact mutators the encrypted Worker uses.
import assert from 'node:assert/strict';
import {taskSchemas, configureTasks, pruneTasks, taskStatus, listTasks, updateTask} from '../assets/tasks.mjs';

const at=1800000000000;
const day=86400000;
const owner=()=>({
  who:'fixture-who',login:{owner:'fixture-owner',bot:'fixture-bot',generation:'fixture-binding',token:'fixture-login'},
  sub:{stream:'fixture-stream',secret:'fixture-secret'},inbox:[]
});
function start(){
  const s=owner();
  configureTasks(s,true,at);
  return s
}
function fresh(s,patch={}){
  const m={ref:crypto.randomUUID(),ts:at+2,stream:s.sub.stream,state:'pending',
    parts:1,taskSource:'any',body:'一条仅供测试的派工请求',context:'fixture-context',...patch};
  s.inbox.push(m);
  return m.ref
}
const initial=ref=>({ref,title:'测试说明',kind:'codex',device:'windows',status:'queued'});
const advance=(r,status,summary)=>({id:r.task.id,revision:r.task.revision,token:r.token,
  status,...(summary===undefined?{}:{summary})});
let checks=0;
function denied(s,fn,code){
  const before=structuredClone(s);
  assert.throws(fn,err=>err.safe===code&&err.message===code);
  assert.deepEqual(s,before);
  checks++
}
const fail=(s,args,code,now=at+10)=>denied(s,()=>updateTask(s,args,now),code);
const noRows={enabled:true,total:0,active:0,updatedAt:0};
assert.equal(taskSchemas.list.additionalProperties,false);
assert.equal(taskSchemas.update.additionalProperties,false);
const original=owner(), prior=fresh(original);
assert.deepEqual(taskStatus(original,at),{...noRows,enabled:false});
denied(original,()=>listTasks(original,{},at),'task_inactive');
fail(original,initial(prior),'task_inactive');
assert.deepEqual(configureTasks(original,true,at),noRows);
fail(original,initial(prior),'task_request');
for(const patch of [{ts:at},{ts:String(at+2)},{ts:at+11},{ts:at-day-1},{state:'sending'},{state:'uncertain'},
  {stream:'prior'},{parts:2},{taskSource:null},{truncated:true},{body:' '},{voice:{}},
  {mixedVoice:true},{audio:{}},{document:{}},{images:[{}]},{documentIssue:'size'},
  {quote:'hello'},{quoteStage:'unavailable'}]){
  fail(original,initial(fresh(original,patch)),'task_request')
}
const expired=start(), stale=initial(fresh(expired));
fail(expired,stale,'task_request',at+day+2);
expired.sub.until=at+10;
fail(expired,stale,'task_request');
const only=initial(fresh(original,{taskSource:'dot',body:'/dot review'}));
fail(original,only,'task_route');
fail(original,initial(fresh(original,{body:' ／Dot-only：test'})),'task_route');
fail(original,{...only,kind:'dot'},'task_input');
const delegated=updateTask(original,{ref:only.ref,kind:'dot',title:'并行复核',status:'running'},at+10);
assert.equal(delegated.task.device,undefined);
assert.equal(delegated.source,'dot_reported');
assert.ok(!JSON.stringify(original.taskBook).includes(delegated.token));
assert.ok(!JSON.stringify(original.taskBook).includes(only.ref));
assert.ok(!JSON.stringify(original.taskBook).includes('fixture-'));
console.log('OK: explicit opt-in, fresh current-stream plain text, no mixed inputs, Dot-only routing');

const s=start(), request=initial(fresh(s));
for(const change of [{device:'mobile'},{kind:'other'},{title:''},{title:'a'.repeat(49)},
  {summary:'a'.repeat(161)},{summary:null},{title:' 空格'},{status:'ok'},{taskId:'untrusted'},
  {thread:'unused'},{token:'private'},{revision:1},{title:['text']}]){
  fail(s,{...request,...change},'task_input')
}
for(const value of ['https://private.test/x','D:\\work\\secret','/home/user/report','／home／user／report',
  'Bob@example.test','原生 thread_id: a123','thread-1234','token=private','API Key hidden','密码 123','fixture-login',
  'fixture-owner','fixture-secret','fixture-context','多行\n内容','untrusted\u200btext',
  'credential '.concat('a'.repeat(25)),request.ref]){
  fail(s,{...request,summary:value},'task_private')
}
for(const args of [null,[],{id:''},{id:123},{kind:'work'},{device:'other'},{status:'done'},
  {offset:0.5},{offset:-1},{offset:51},{limit:11},{limit:0},{status:null},{extra:true}]){
  denied(s,()=>listTasks(s,args,at),'task_input')
}
const first=updateTask(s,request,at+3);
const {id}=first.task;
assert.match(id,/^T[0-9A-F]{6}$/);
assert.equal(first.task.revision,1);
assert.match(first.token,new RegExp(taskSchemas.update.properties.token.pattern));
assert.deepEqual(taskStatus(s,at+4),{enabled:true,total:1,active:1,updatedAt:at+3});
assert.deepEqual(updateTask(s,request,at+4),{task:first.task,source:'dot_reported',duplicate:true});
fail(s,{...request,title:'另一个任务'},'task_conflict');
assert.deepEqual(listTasks(s,{id:id.toLowerCase()},at+5).tasks,[first.task]);
const redacted=JSON.stringify([taskStatus(s,at+4),listTasks(s,{},at+4)]);
for(const value of [request.ref,first.token,s.taskBook.rows[0].digest,'fixture-',s.inbox[0].body]){
  assert.ok(!redacted.includes(value))
}
assert.ok(!JSON.stringify(taskStatus(s,at+4)).includes(first.task.title));
console.log('OK: strict input, common sensitive strings, no private ID or tracker credential in projections');

// Equivalent to two writers racing on one database revision. Only the first
// may update the record. A replay of its exact state must be a no-op.
const running=advance(first,'running','Codex：已执行本地测试');
const rival=advance(first,'failed','并发的过时回执');
const sent=updateTask(s,running,at+6);
assert.equal(sent.task.revision,2);
assert.equal(sent.token,undefined);
assert.equal(sent.task.summary,running.summary);
const postCommit=structuredClone(s);
assert.equal(updateTask(s,running,at+7).duplicate,true);
assert.deepEqual(s,postCommit);
fail(s,rival,'task_conflict');
fail(s,{...running,token:delegated.token},'task_unknown');
fail(s,{...running,revision:2,status:'queued'},'task_transition');
fail(s,{...running,revision:2,status:'blocked'},'task_conflict',at+5);
fail(s,{...running,revision:2,title:'replace'},'task_input');
fail(s,{...running,revision:2,summary:first.token},'task_private');
const hold=updateTask(s,{...running,revision:2,status:'blocked',summary:'等待确认'},at+8);
assert.equal(hold.task.revision,3);
assert.equal(taskStatus(s,at+9).active,1);
s.inbox=[]; // A real completion occurs after the original DM has been answered.
const doneArgs={...running,revision:3,status:'completed',summary:'测试已完成'};
const done=updateTask(s,doneArgs,at+9);
assert.equal(done.task.revision,4);
assert.equal(done.task.summary,doneArgs.summary);
assert.equal(taskStatus(s,at+10).active,0);
assert.equal(updateTask(s,doneArgs,at+10).duplicate,true);
fail(s,{...running,revision:4},'task_finished');
fail(s,running,'task_conflict');
assert.equal(listTasks(s,{status:'active'},at+12).total,0);
assert.equal(listTasks(s,{status:'completed'},at+12).total,1);
assert.equal(listTasks(s,{kind:'dot'},at+12).total,0);
assert.equal(listTasks(s,{device:'windows'},at+12).total,1);
assert.equal(listTasks(s,{device:'mac'},at+12).total,0);
assert.deepEqual(configureTasks(s,true,at+13),{enabled:true,total:1,active:0,updatedAt:at+9});
console.log('OK: per-task capability, exact replay, stale writer rejection and immutable terminal states');

for(const changed of [x=>{x.login.owner='a'},x=>{x.who='b'},x=>{x.login.bot='c'},
  x=>{x.login.generation='d'},x=>{delete x.login}]){
  const other=structuredClone(s);
  changed(other);
  denied(other,()=>listTasks(other,{},at+10),'task_inactive');
  fail(other,running,'task_inactive');
  assert.deepEqual(taskStatus(other,at+10),{...noRows,enabled:false});
  pruneTasks(other,at+10);
  assert.equal(other.taskBook,undefined);
  assert.equal(other.taskCenter,false)
}
const pause=start();
const ref=fresh(pause);
pause.paused=true;
fail(pause,initial(ref),'task_inactive');
denied(pause,()=>listTasks(pause,{},at+10),'task_inactive');
pruneTasks(pause,at+10);
pause.paused=false;
fail(pause,initial(ref),'task_request');
const copy=structuredClone(original);
configureTasks(copy,false,at+11);
assert.equal(copy.taskBook,undefined);
assert.equal(copy.inbox.some(m=>m.registration||m.taskSource),false);
configureTasks(copy,true,at+12);
fail(copy,advance(delegated,'completed'),'task_unknown',at+13);
assert.equal(taskStatus(s,at+30*day+2).total,1);
assert.equal(listTasks(s,{},at+30*day+3).total,0);
pruneTasks(s,at+30*day+3);
assert.equal(s.taskBook.rows.length,0);
console.log('OK: binding isolation, pause, clear, old token invalidation and 30-day expiry');

const many=start();
const runs=Array.from({length:50},(_,i)=>updateTask(many,initial(fresh(many)),at+3+i));
const next=initial(fresh(many));
fail(many,next,'task_full',at+60);
assert.equal(listTasks(many,{},at+60).tasks.length,5);
const firstPage=listTasks(many,{limit:10},at+60);
const secondPage=listTasks(many,{offset:firstPage.nextOffset,limit:10},at+60);
assert.equal(firstPage.total,50);
assert.equal(firstPage.tasks[0].id,runs[49].task.id);
assert.equal(secondPage.tasks[0].id,runs[39].task.id);
assert.equal(listTasks(many,{offset:45,limit:10},at+60).nextOffset,null);
updateTask(many,advance(runs[4],'partial'),at+61);
updateTask(many,advance(runs[0],'cancelled'),at+62);
updateTask(many,next,at+63);
assert.equal(listTasks(many,{id:runs[4].task.id},at+64).total,0);
assert.equal(listTasks(many,{id:runs[0].task.id},at+64).total,1);
assert.equal(listTasks(many,{},at+64).total,50);
assert.equal(taskStatus(many,at+64).active,49);
console.log('OK: stable pagination, full active set preserved, oldest terminal record evicted, '+checks+' negative checks');
