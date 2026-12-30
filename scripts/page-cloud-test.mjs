// Synthetic owner browser. No network, account, real credentials or browser storage.
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {landing} from '../cloud/page.mjs';

const html=landing('abc-def123_456');
assert.equal((html.match(/nonce="abc-def123_456"/g)||[]).length,2);
assert.throws(()=>landing('"><script>unsafe'));
assert.doesNotMatch(html,/innerHTML|sessionStorage|localStorage|document\.cookie|console\.|https?:\/\/(?!chatgpt\.com\/plugins)/);
const src=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
const origin='https://sample.example',secret='synthetic-password-manager-key';
const nonce='qr-session';
const img='data:image/svg+xml;base64,ZmFrZQ==';
const state={bound:false,subscribed:true,paused:false,error:null,timer:0,checkedAt:1000000,media:false,mediaAuthorized:false};
function browser(protocol='https:',hash='#sensitive'){
  const el={},timers=new Map(),seen=[],queue=[],copied=[],events={};
  let index=0;
  for(const m of html.matchAll(/<[^>]* id="([^"]+)"[^>]*>/g)){
    assert.ok(!el[m[1]]);
    el[m[1]]={hidden:m[0].includes(' hidden'),value:'',textContent:'',select(){},focus(){this.focused=true},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]}};
  }
  const context={
    location:{origin,protocol,search:'?ignored',hash},TextEncoder,
    document:{getElementById:id=>el[id]},
    window:{addEventListener:(type,handler)=>{events[type]=handler}},
    navigator:{clipboard:{writeText:async t=>copied.push(t)}},
    setTimeout(fn,ms){timers.set(++index,{fn,ms});return index},
    clearTimeout:id=>timers.delete(id),AbortController,
    fetch:async(url,opts)=>{
      seen.push({url,opts});
      const [data,code=200]=queue.shift();
      if(typeof data==='function')return data();
      return Response.json(data,{status:code});
    }
  };
  runInNewContext(src,context);
  const enqueue=(data,status)=>queue.push([data,status]);
  const submit=id=>el[id].onsubmit({preventDefault(){}});
  const login=(key=secret)=>{el.password.value=key;return submit('login')};
  const click=id=>el[id].onclick();
  async function fire(ms){
    const row=[...timers.entries()].find(([,t])=>t.ms===ms);
    assert.ok(row,'missing timer '+ms);
    timers.delete(row[0]);await row[1].fn();
  }
  function calls(...paths){
    assert.deepEqual(seen.map(c=>c.url),paths.map(p=>'/owner/'+p));
    for(const {opts:o} of seen){
      assert.deepEqual([o.method,o.mode,o.redirect,o.credentials,o.cache,o.headers['X-Dot-UI']],
        ['POST','same-origin','error','omit','no-store','1']);
      assert.equal(JSON.parse(o.body).key,secret);
    }
    assert.ok(!JSON.stringify([el,copied]).includes(secret));
  }
  return {el,events,context,copied,enqueue,login,click,submit,calls,fire,seen,timers};
}
{
  const b=browser();
  await b.click('copyUrl');await b.click('copyPrompt');
  assert.equal(b.copied[0],origin+'/mcp');
  b.click('preview');assert.equal(b.el.instruction.hidden,false);
  assert.equal(b.el.instruction.textContent,b.copied[1]);
  b.click('preview');assert.equal(b.el.instruction.hidden,true);
  for(const word of ['wechat_bind_card','wechat.message.received','wechat_inbox','wechat_reply',origin+'/mcp'])
    assert.ok(b.copied[1].includes(word));
  assert.doesNotMatch(b.copied[1],/ignored|sensitive|wechat_receive|OWNER_KEY/);
  b.context.navigator.clipboard=undefined;
  await b.click('copyPrompt');
  assert.equal(b.el.manual.value,b.copied[1]);
  assert.equal(b.el.manual.hidden,false);
  await b.login('short');await b.login('x'.repeat(129));b.calls();
  const unsafe=browser('http:');await unsafe.login();unsafe.calls();
  b.enqueue({error:secret},403);await b.login();
  assert.equal(b.el.session.hidden,true);b.calls('status');
}
{
  const b=browser();
  b.enqueue({...state,subscribed:false});await b.login();
  assert.ok(b.el.start.hidden);
  b.enqueue(state);await b.click('refresh');
  assert.equal(b.el.start.hidden,false);
  b.enqueue({img,nonce});await b.click('start');
  assert.equal(b.el.qr.src,img);
  b.enqueue({status:'scaned'});await b.fire(2200);
  b.enqueue({status:'code'});await b.fire(2200);
  assert.equal(b.el.verification.hidden,false);
  b.el.code.value='invalid';await b.submit('verification');
  b.el.code.value='012345';b.enqueue({status:'confirmed'});
  b.enqueue({...state,bound:true,timer:990000});await b.submit('verification');
  assert.deepEqual(JSON.parse(b.seen[5].opts.body),{key:secret,nonce,code:'012345'});
  assert.equal(b.el.qr.src,undefined);assert.equal(b.el.code.value,'');
  assert.ok(b.el.start.hidden);assert.match(b.el.message.textContent,/最近一次云端查收/);
  b.enqueue({...state,bound:true,paused:true});await b.click('pause');
  assert.match(b.el.pause.textContent,/恢复/);
  b.enqueue({...state,bound:true});await b.click('pause');
  b.click('disconnect');b.click('keep');await b.click('erase');
  b.calls('status','status','begin','scan','scan','scan','status','pause','resume');
  b.click('disconnect');b.enqueue({ok:true});await b.click('erase');
  b.calls('status','status','begin','scan','scan','scan','status','pause','resume','disconnect');
  assert.ok(b.el.session.hidden);assert.equal(b.timers.size,0);
}
{
  const b=browser();
  b.enqueue(state);await b.login();
  b.enqueue({img:'https://untrusted.invalid/image',nonce});await b.click('start');
  assert.equal(b.el.qr.src,undefined);
  b.enqueue({img,nonce});await b.click('start');
  await b.fire(180000);assert.equal(b.el.qr.src,undefined);
  await b.fire(300000);assert.ok(b.el.session.hidden);
  b.calls('status','begin','begin');
}
{
  const b=browser();let resolve;
  b.enqueue(state);await b.login();
  b.enqueue(()=>new Promise(r=>{resolve=r}));
  const waiting=b.click('start');b.events.pagehide();
  resolve(Response.json({img,nonce}));await waiting;
  assert.ok(b.el.session.hidden);
  assert.equal(b.el.qr.src,undefined);
  b.calls('status','begin');
}
{
  // Enable before first authorization. No credential, browser state or QR is
  // included in the instructions. Respond only on one granted message ref.
  const b=browser();
  assert.ok(b.el.mediaOptions.hidden);
  b.click('preferences');assert.ok(b.el.owner.open&&b.el.password.focused);
  await b.click('toggleMedia');await b.click('copyMedia');
  b.calls();assert.equal(b.copied.length,0);
  const initial={...state,subscribed:false};
  b.enqueue(initial);await b.login();
  assert.equal(b.el.mediaOptions.hidden,false);
  assert.ok(b.el.copyMedia.hidden);
  b.click('preferences');assert.ok(b.el.toggleMedia.focused);
  b.enqueue({...initial,media:true});await b.click('toggleMedia');
  assert.deepEqual(JSON.parse(b.seen.at(-1).opts.body),{key:secret,enabled:true});
  assert.match(b.el.mediaState.textContent,/待核对/);
  assert.match(b.el.mediaHelp.textContent,/重新授权/);
  assert.equal(b.el.copyMedia.hidden,false);
  await b.click('copyMedia');
  const prompt=b.copied[0];
  for(const name of ['mediaConsent','mediaAuthorized','subscriptionAuthorized','wechat_inbox','wechat_image','wechat_document','wechat_audio',
   'wechat_reply_voice','wechat_reply_document','wechat_reply_image','wechat_reply_generated_image','最多回复一次','不查历史','不执行附件','原地更新',origin+'/mcp'])
    assert.ok(prompt.includes(name),name);
  assert.doesNotMatch(prompt,/wechat_receive|wechat_notify|wechat_tasks|OWNER_KEY|ignored|sensitive/);
  await b.click('copyPrompt');
  assert.match(b.copied[1],/未开启多媒体时，只处理文字/);
  b.context.navigator.clipboard=undefined;
  await b.click('copyMedia');
  assert.equal(b.el.mediaManual.value,prompt);
  assert.equal(b.el.mediaManual.hidden,false);
  b.enqueue({...state,bound:true,media:true,mediaAuthorized:true});await b.click('refresh');
  assert.equal(b.el.mediaState.textContent,'已授权');
  assert.match(b.el.mediaHelp.textContent,/更新原任务/);
  assert.ok(b.el.start.hidden);
  assert.ok(b.el.mediaManual.hidden);
  b.enqueue({...state,bound:true});await b.click('toggleMedia');
  assert.deepEqual(JSON.parse(b.seen.at(-1).opts.body),{key:secret,enabled:false});
  assert.equal(b.el.mediaState.textContent,'已关闭');
  assert.ok(b.el.copyMedia.hidden);
  await b.click('copyMedia');assert.equal(b.el.mediaManual.value,'');
  b.calls('status','media','status','media');
}
{
  // No simultaneous mutations, stale authorization or visible prompts after lock.
  const b=browser();let resolve;
  const upgraded={...state,bound:true,media:true};
  b.enqueue({...state,bound:true});await b.login();
  b.enqueue(()=>new Promise(r=>{resolve=r}));
  const waiting=b.click('toggleMedia');
  assert.ok(b.el.toggleMedia.disabled);
  await b.click('toggleMedia');await b.click('copyMedia');
  b.click('lock');
  resolve(Response.json(upgraded));await waiting;
  assert.ok(b.el.mediaOptions.hidden);
  b.enqueue(upgraded);await b.login();
  assert.match(b.el.mediaHelp.textContent,/刷新原插件/);
  assert.match(b.el.mediaState.textContent,/待核对/);
  b.context.navigator.clipboard=undefined;
  await b.click('copyMedia');assert.ok(b.el.mediaManual.value.length);
  await b.fire(300000);
  assert.ok(b.el.mediaOptions.hidden&&b.el.mediaManual.hidden);
  assert.equal(b.el.mediaManual.value,'');
  b.calls('status','media','status');
}
{
  const b=browser();
  b.enqueue(state);await b.login();
  b.enqueue({img,nonce});await b.click('start');
  await b.click('toggleMedia');b.calls('status','begin');
  b.click('cancel');
  b.enqueue({...state,media:false});await b.click('toggleMedia');
  assert.ok(b.el.session.hidden);
  b.enqueue(state);await b.login();
  b.enqueue({error:'unavailable'},503);await b.click('toggleMedia');
  assert.ok(b.el.session.hidden);
  b.calls('status','begin','media','status','media');
}
console.log('OK: cloud page, copy prompts, owner-only QR, verification, pause, resume, disconnect and stale responses');
console.log('OK: media opt-in, authorization indicators, task update prompt, opt-out and locked state');

const flags=['images','voice','audio','documents','extended','gallery','generated','voiceReply','merge','memory','taskCenter','quote','quoteCache','typing','rich'];
const disabled=Object.fromEntries(flags.map(k=>[k,false]));
const ready={...state,...disabled,bound:true,settingsAt:5,advancedAuthorized:true,advanced:true,
  memoryPolicy:{mode:'standard'},notifications:{topics:[]}};
const mediaReady={...ready,media:true,mediaAuthorized:true};
const allOn={...mediaReady,...Object.fromEntries(flags.map(k=>[k,true])),settingsAt:10,
  memoryPolicy:{mode:'long'},memoryCount:8,taskStats:{total:5,active:2},notifications:{topics:['早报','项目 2'],ready:true}};
function edit(b,id,value){
  const field=b.el[id];
  assert.ok(!field.disabled,id);
  field[typeof value==='boolean'?'checked':'value']=value;
  field.oninput();
}
{
  // Revocation must remain reachable when no active subscription or login
  // exists. Controls that can enable features stay locked in those states.
  for(const bound of [true,false])for(const paused of [true,false]){
    const b=browser();
    const prior={...allOn,bound,paused,subscribed:false,advanced:true,advancedAuthorized:false,mediaAuthorized:false};
    b.enqueue(prior);await b.login();
    assert.ok(b.el.controls.hidden&&b.el.copyAdvanced.hidden&&!b.el.disableAdvanced.hidden);
    b.click('disableAdvanced');assert.equal(b.el.decision.hidden,false);
    b.click('back');await b.click('apply');b.calls('status');
    b.enqueue({...ready,bound,paused,subscribed:false,advanced:false,advancedAuthorized:false});
    b.click('disableAdvanced');await b.click('apply');
    assert.ok(b.el.disableAdvanced.hidden&&b.el.copyAdvanced.hidden&&b.el.controls.hidden);
    assert.deepEqual(JSON.parse(b.seen.at(-1).opts.body),{key:secret});
    b.calls('status','advanced/disable');
  }
}
{
  // Permissions are conjunctive. An OAuth checkbox alone cannot edit policy.
  for(const override of [{advancedAuthorized:false,advanced:false},{bound:false},{paused:true},{subscribed:false},{error:'expired'},{settingsAt:null}]){
    const b=browser();
    b.enqueue({...ready,...override});await b.login();
    assert.ok(b.el.controls.hidden&&b.el.copyAdvanced.hidden);
    b.click('review');await b.click('apply');await b.click('copyAdvanced');
    b.calls('status');assert.equal(b.copied.length,0);
  }
  const b=browser();
  b.enqueue(ready);await b.login();
  assert.equal(b.el.controls.hidden,false);
  for(const k of ['images','voice','audio','voiceReply','gallery','generated','documents','extended','rich'])assert.equal(b.el[k].disabled,true,k);
  assert.equal(b.el.quoteCache.disabled,true);
  b.el.images.checked=true; // stale browser form restore cannot grant access
  edit(b,'quote',true);edit(b,'quoteCache',true);edit(b,'quote',false);
  assert.ok(!b.el.quoteCache.checked&&b.el.quoteCache.disabled&&!b.el.images.checked);
  edit(b,'memory',true);edit(b,'memoryMode','extended');
  b.click('review');assert.match(b.el.question.textContent,/24 轮/);
  b.enqueue({...ready,settingsAt:6,memory:true,memoryPolicy:{mode:'extended'}});
  await b.click('apply');
  assert.deepEqual(JSON.parse(b.seen.at(-1).opts.body),{key:secret,ifSettingsAt:5,settings:{...disabled,memory:true,memoryMode:'extended',topics:[]}});
  assert.match(b.el.saved.textContent,/已保存/);
  b.calls('status','settings');
}
{
  const b=browser();
  b.enqueue(mediaReady);await b.login();
  edit(b,'images',true);
  assert.ok(b.el.gallery.disabled);
  edit(b,'merge',true);edit(b,'gallery',true);edit(b,'generated',true);
  edit(b,'images',false);
  assert.ok(!b.el.gallery.checked&&!b.el.generated.checked&&b.el.gallery.disabled);
  for(const k of ['images','gallery','generated','documents','extended','voice','audio','voiceReply','typing','memory','taskCenter','quote','quoteCache'])edit(b,k,true);
  edit(b,'memoryMode','long');
  assert.ok(b.el.rich.disabled);
  for(const t of ['早报，早报','bad:name','早'.repeat(33),Array.from({length:1800},(_,i)=>'提醒'+i).join(',')]){
    edit(b,'topics',t);b.click('review');await b.click('apply');
    assert.match(b.el.saved.textContent,/主题/);
  }
  edit(b,'topics','早报，项目 2 \n');edit(b,'rich',true);
  b.click('review');assert.equal(b.el.decision.hidden,false);
  assert.match(b.el.question.textContent,/100 轮/);
  await b.click('copyAdvanced');assert.equal(b.copied.length,0);
  edit(b,'typing',false);await b.click('apply');b.calls('status');
  edit(b,'typing',true);b.click('review');
  b.el.topics.value='changed without input';await b.click('apply');b.calls('status');
  assert.match(b.el.saved.textContent,/重新检查/);
  edit(b,'topics','早报，项目 2');b.click('review');b.enqueue(allOn);await b.click('apply');
  const data=JSON.parse(b.seen.at(-1).opts.body);
  assert.deepEqual(data,{key:secret,ifSettingsAt:5,settings:{...Object.fromEntries(flags.map(k=>[k,true])),memoryMode:'long',topics:['早报','项目 2']}});
  assert.match(b.el.saved.textContent,/已保存/);
  assert.equal(b.el.memoryMode.value,'long');
  assert.equal(b.el.topics.value,'早报\n项目 2');
  assert.match(b.el.memoryInfo.textContent,/8 条/);
  assert.match(b.el.taskInfo.textContent,/5 条.*2 条/);
  assert.match(b.el.reminderInfo.textContent,/已取得/);
  await b.click('copyAdvanced');
  for(const word of [origin+'/mcp','原地更新','advancedAuthorized','wechat_task_update','wechat_tasks','不授予','/dot','最多回复一次','另行授权','wechat_inbox','wechat_reply_image'])assert.ok(b.copied[0].includes(word),word);
  assert.doesNotMatch(b.copied[0],/sensitive|ignored|早报|项目 2|OWNER_KEY|wechat_check|wechat_receive/);
  b.context.navigator.clipboard=undefined;
  await b.click('copyAdvanced');assert.equal(b.el.advancedManual.value,b.copied[0]);
  edit(b,'memoryMode','standard');edit(b,'taskCenter',false);
  b.click('review');assert.match(b.el.question.textContent,/记忆将清空.*摘要将清空/);
  b.click('discard');await b.click('apply');
  b.calls('status','settings');
  assert.equal(b.el.memoryMode.value,'long');
  b.click('clearMemory');b.click('back');await b.click('apply');
  b.calls('status','settings');
  const cleared={...allOn,memoryCount:0,settingsAt:11};
  b.enqueue(cleared);b.click('clearMemory');await b.click('apply');
  assert.deepEqual(JSON.parse(b.seen.at(-1).opts.body),{key:secret,ifSettingsAt:10});
  assert.ok(b.el.clearMemory.hidden);
  b.enqueue({...cleared,settingsAt:12,taskStats:{total:0,active:0}});
  b.click('clearTasks');await b.click('apply');
  assert.deepEqual(JSON.parse(b.seen.at(-1).opts.body),{key:secret,ifSettingsAt:11});
  assert.ok(b.el.clearTasks.hidden);
  b.click('disableAdvanced');b.enqueue({...mediaReady,settingsAt:13,advancedAuthorized:false,advanced:false});await b.click('apply');
  assert.deepEqual(JSON.parse(b.seen.at(-1).opts.body),{key:secret});
  assert.ok(b.el.disableAdvanced.hidden&&b.el.controls.hidden&&b.el.copyAdvanced.hidden&&!b.el.copyMedia.hidden);
  assert.equal(b.el.topics.value,'');
  b.calls('status','settings','memory/clear','tasks/clear','advanced/disable');
}
{
  // Display labels from a closed set and never echo arbitrary response text.
  const b=browser('https:','#setup=gallery,quote-cache,memory-long,tasks');
  assert.ok(b.el.owner.open);
  b.enqueue({...ready,pending:2,sent:15,replyQueue:{opened:1,blocked:1,uncertain:1},renewal:{state:'active',refreshes:3},
    outbound:{text:{stage:'accepted',at:300},image:{stage:secret,at:100}},
    outputHistory:[{at:200,stage:'accepted',format:'zip',verified:true}],lastQuote:{stage:'cached'},
    lastAudio:{stage:secret},lastHistory:{entries:4},lastGallery:{slots:['original','thumbnail']}});
  await b.login();
  assert.match(b.el.suggestion.textContent,/多图.*合并.*长记忆.*未更改/);
  assert.ok(b.el.features.open&&!b.el.merge.checked&&!b.el.memory.checked);
  assert.match(b.el.stats.textContent,/待回复 2.*已回复 15/);
  assert.match(b.el.connectionInfo.textContent,/已续订 3/);
  assert.match(b.el.queueInfo.textContent,/待核对 1/);
  assert.match(b.el.receipts.textContent,/ZIP 已校验/);
  assert.match(b.el.readInfo.textContent,/已匹配缓存/);
  b.click('review');await b.click('apply');b.calls('status');
  const x=browser('https:','#setup=tasks,'+secret);
  x.enqueue(ready);await x.login();assert.match(x.el.suggestion.textContent,/无效/);x.calls('status');
  b.events.pagehide();
  assert.ok(b.el.records.hidden);
  assert.equal(b.el.queueInfo.textContent,'');assert.equal(b.el.receipts.textContent,'');
}
{
  const b=browser();let resolve;
  b.enqueue(allOn);await b.login();
  edit(b,'typing',false);b.click('review');b.enqueue({error:'settings_changed'},409);await b.click('apply');
  assert.match(b.el.saved.textContent,/刷新/);
  await b.click('apply');b.calls('status','settings');
  b.enqueue(allOn);await b.click('refresh');
  b.context.navigator.clipboard=undefined;
  await b.click('copyAdvanced');
  b.enqueue(()=>new Promise(r=>{resolve=r}));
  b.click('clearTasks');const waiting=b.click('apply');
  assert.ok(b.el.controls.disabled);
  await b.click('copyAdvanced');await b.click('apply');
  await b.fire(300000);
  resolve(Response.json({...allOn,settingsAt:11}));await waiting;
  assert.ok(b.el.session.hidden&&b.el.controls.hidden&&b.el.advancedManual.hidden);
  assert.equal(b.el.topics.value,'');assert.equal(b.el.advancedManual.value,'');
  assert.doesNotMatch(JSON.stringify(b.el),/项目 2/);
  b.calls('status','settings','status','tasks/clear');
}
console.log('OK: scoped settings, complete feature form, topic budget, confirmation, stale writes, history clearing, revocation, diagnostics and setup hints');
