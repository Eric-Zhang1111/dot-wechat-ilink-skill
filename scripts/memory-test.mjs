// In-memory settings, clock and already authenticated synthetic owner DMs.
import assert from 'node:assert/strict';
import test from 'node:test';
import {configureDialog, dialogStatus, dialogMarker, dialogHistory, saveDialog,
        resetDialog, pruneDialog, excludeDialog} from '../assets/memory.mjs';

const start=1800000000000, day=86400000;
const text=value=>({type:1,text_item:{text:value}});
function fixture(mode){
 const state={who:'owner',login:{generation:'binding',owner:'wechat',bot:'bot'},
   inbox:[],sub:{stream:'events'}};
 configureDialog(state,true,mode,start);
 return state
}
function question(s,body,t,session='chat'){
 const m={session_id:session,create_time_ms:t,item_list:[text(body)]};
 return {ref:'private-ref',context:'private-token',body,stream:s.sub.stream,
   state:'pending',dialog:dialogMarker(s,m,t)}
}
function answer(s,m,body,t){
 m.state='sending';
 saveDialog(s,m,body,t)
}
function exchange(s,t,body='ask',reply='reply',session='chat'){
 answer(s,question(s,body,t,session),reply,t+1)
}
function history(s,t,session='chat'){
 return dialogHistory(s,question(s,'next',t,session),t)
}

test('legacy bindings retain only standard memory with no implicit extension',()=>{
 const s=fixture();
 delete s.memoryMode;delete s.dialog.mode;
 for(let i=1;i<=7;i++)exchange(s,start+i*10,'q'+i);
 const prior=structuredClone(s.dialog);
 configureDialog(s,true,undefined,start+100);
 pruneDialog(s,start+101);
 assert.deepEqual(s.dialog,prior);
 assert.deepEqual(dialogStatus(s),{mode:'standard',maxTurns:6,retentionHours:24,
   maxCharsPerMessage:500,historyChars:12000});
 assert.equal(history(s,start+102).length,12);
 assert.equal(history(s,start+102)[0].text,'q2');
 assert.doesNotMatch(JSON.stringify(s.dialog),/private-ref|private-token/);
 pruneDialog(s,start+70+day);
 assert.equal(s.dialog.turns.length,0)
});

test('explicit choice allows 24 confirmed turns for at most seven days',()=>{
 const s=fixture('extended');
 assert.deepEqual(dialogStatus(s),{mode:'extended',maxTurns:24,retentionHours:168,
   maxCharsPerMessage:500,historyChars:12000});
 for(let i=1;i<=25;i++)exchange(s,start+i*10,'q'+i,'a'+i);
 configureDialog(s,true,undefined,start+300);
 assert.equal(s.dialog.turns.length,24);
 const h=history(s,start+day*6);
 assert.equal(h.length,48);
 assert.deepEqual(h.slice(0,2),[{role:'user',text:'q2'},{role:'assistant',text:'a2'}]);
 assert.deepEqual(h.at(-1),{role:'assistant',text:'a25'});
 s.lastHistory={at:start+50,entries:2};
 pruneDialog(s,start+day*7+20);
 assert.equal(s.dialog.turns.length,23);
 pruneDialog(s,start+day*7+250);
 assert.equal(s.dialog.turns.length,0);
 assert.equal(s.lastHistory,undefined)
});

test('only complete recent pairs fit in the combined history budget',()=>{
 const s=fixture('extended');
 for(let i=1;i<=24;i++)exchange(s,start+i*10,String(i).padEnd(650,'x'),'y'.repeat(499)+'🙂');
 const h=history(s,start+300);
 assert.equal(h.length,24);
 assert.equal(h[0].text.trimEnd().slice(0,2),'13');
 assert.equal(h.at(-2).text.slice(0,2),'24');
 assert.equal(h.at(-1).text,'y'.repeat(499));
 assert.equal(h.reduce((n,x)=>n+x.text.length,0),11988);
 assert.ok(h.every((x,i)=>x.role===(i%2?'assistant':'user')&&x.text.length<=500));
 assert.doesNotMatch(JSON.stringify(dialogStatus(s)),/xxx|yyy|owner|chat|events/)
});

test('switching either way or clearing forbids backfill, including pending and delayed replies',()=>{
 const s=fixture();
 for(const mode of ['extended','standard','extended','clear']){
  const t=s.dialog.since;
  exchange(s,t+10);
  const old=question(s,'old',t+20),held=structuredClone(old);
  s.inbox.push(old);
  s.lastHistory={at:t+20,entries:2};
  if(mode==='clear')resetDialog(s,t+30);
  else configureDialog(s,true,mode,t+30);
  assert.equal(s.lastHistory,undefined);
  assert.equal(old.dialog,undefined);
  assert.equal(dialogHistory(s,held,t+40),undefined);
  answer(s,held,'delayed',t+50);
  assert.equal(question(s,'late arrival',t+30).dialog,undefined);
  assert.deepEqual(history(s,t+60),[])
 }
 assert.equal(dialogStatus(s).mode,'extended');
 const at=s.dialog.since;
 configureDialog(s,false,'extended',at+100);
 assert.equal(s.dialog,undefined);
 configureDialog(s,true,undefined,at+200);
 assert.equal(dialogStatus(s).mode,'standard');
 assert.equal(question(s,'disabled earlier',at+150).dialog,undefined)
});

test('reject invalid settings atomically and never promote standard history by state drift',()=>{
 const s=fixture();
 exchange(s,start+10);
 const prior=structuredClone(s);
 for(const [flag,mode] of [[true,'forever'],[true,null],[true,{}],['yes','extended'],[false,true]])
  assert.throws(()=>configureDialog(s,flag,mode,start+20),e=>e.safe==='settings');
 assert.deepEqual(s,prior);
 s.memoryMode='extended';
 assert.equal(history(s,start+30),undefined);
 pruneDialog(s,start+40);
 assert.equal(s.dialog.turns.length,0)
});

test('commands, task messages, attachments, quotes and unavailable replies stay outside memory',()=>{
 const s=fixture('extended');
 exchange(s,start+10);
 for(const command of ['/task 1','/tasks',' /dot 请分工','／codex','/other','a\n  /tasks']){
  const m=question(s,command,start+20);
  assert.equal(m.dialog,undefined);
  assert.equal(dialogHistory(s,m,start+21),undefined);
  answer(s,m,'task data',start+22)
 }
 const task=question(s,'有哪些任务在运行',start+30);
 excludeDialog(task);
 assert.equal(dialogHistory(s,task,start+30),undefined);
 answer(s,task,'private summary',start+40);
 for(const item of [{type:2},{type:3},{type:4},{...text('hi'),ref_msg:{}},text('/tasks')])
  assert.equal(dialogMarker(s,{item_list:[text('a'),item],create_time_ms:start+42},start+45),undefined);
 for(const state of ['pending','uncertain'])
  saveDialog(s,{...question(s,'unknown',start+50),state},'unknown',start+51);
 answer(s,{...question(s,'long',start+50),truncated:true},'long',start+52);
 assert.equal(s.dialog.turns.length,1);
 // The previous version could have retained a slash request.
 s.dialog.turns[0].user='/dot prior';
 pruneDialog(s,start+60);
 assert.deepEqual(history(s,start+70),[])
});

test('scope is limited to the same binding, subscription, session and causal past',()=>{
 const s=fixture('extended'),earlier=question(s,'first',start+10);
 exchange(s,start+20,'second','fast');
 const before=question(s,'third',start+25);
 answer(s,earlier,'slow',start+30);
 assert.deepEqual(dialogHistory(s,before,start+31).map(x=>x.text),['second','fast']);
 assert.deepEqual(history(s,start+35).map(x=>x.text),['first','slow','second','fast']);
 assert.deepEqual(history(s,start+36,'another'),[]);
 for(const change of [a=>a.who='other',a=>a.login.generation='new',a=>a.login.bot='new',
                      a=>a.login.owner='other',a=>a.paused=true,a=>a.sub.stream='new']){
  const other=structuredClone(s);
  change(other);
  assert.equal(dialogHistory(other,before,start+40),undefined)
 }
 s.paused=true;
 pruneDialog(s,start+50);
 assert.equal(s.dialog,undefined)
});

test('long memory is opt-in, capped at 100 pairs and expires at 30 days',()=>{
 const s=fixture('long');
 assert.equal(dialogStatus(s).retentionHours,720);
 for(let i=1;i<=102;i++)exchange(s,start+10*i,'q'+i,'a'+i);
 const h=history(s,start+29*day);
 assert.equal(h.length,200);
 assert.equal(h[0].text,'q3');
 assert.equal(h.at(-1).text,'a102');
 pruneDialog(s,start+30*day+50);
 assert.equal(s.dialog.turns.length,97);
 pruneDialog(s,start+30*day+1100);
 assert.equal(s.dialog.turns.length,0);
 configureDialog(s,true,'standard',start+31*day);
 assert.equal(dialogStatus(s).maxTurns,6)
});

test('long memory byte limit and pagination preserve pairs and private session scope',()=>{
 const s=fixture('long');
 for(let i=1;i<=100;i++)exchange(s,start+i*10,('问'+i).padEnd(500,'文'),'答'.repeat(500));
 assert.ok(s.dialog.turns.length<100&&s.dialog.turns.length>30);
 assert.ok(Buffer.byteLength(JSON.stringify(s.dialog.turns))<=256*1024);
 const m=question(s,'follow up',start+1100);
 exchange(s,start+1150,'future');
 exchange(s,start+1160,'other','reply','another');
 const paged=[];let page={offset:0};
 while(page.offset!==undefined){
   const rows=dialogHistory(s,m,start+1200,page);
   assert.equal(rows.length%2,0);
   assert.ok(rows.length>0&&rows.length<=24);
   paged.unshift(...rows);
   if(page.next!==undefined)assert.equal(page.next,page.offset+rows.length/2);
   page={offset:page.next}
 }
 assert.deepEqual(paged.filter(x=>x.role==='user').map(x=>x.text),s.dialog.turns.slice(0,-2).map(x=>x.user));
 assert.equal(dialogHistory(s,m,start+1200,{offset:-1}),undefined);
 resetDialog(s,start+1210);
 assert.equal(dialogHistory(s,m,start+1220,{offset:12}),undefined)
});

test('long mode retains the whole eligible message without splitting a pair over pages',()=>{
 const s=fixture('long');
 assert.equal(dialogStatus(s).maxCharsPerMessage,3500);
 const q='a'.repeat(3499)+'Q',a='b'.repeat(3499)+'A';
 exchange(s,start+10,q,a);
 exchange(s,start+20,'x'.repeat(3499)+'😄',a);
 const m=question(s,'go back',start+50),page={};
 const recent=dialogHistory(s,m,start+51,page);
 assert.equal(recent.length,2);
 assert.equal(recent[0].text,'x'.repeat(3499));
 assert.equal(page.next,1);
 assert.deepEqual(dialogHistory(s,m,start+51,{offset:page.next}).map(x=>x.text),[q,a]);
 for(const mode of ['standard','extended']){
  const short=fixture(mode);
  exchange(short,start+10,q,a);
  assert.deepEqual(history(short,start+50).map(x=>x.text.length),[500,500])
 }
});
