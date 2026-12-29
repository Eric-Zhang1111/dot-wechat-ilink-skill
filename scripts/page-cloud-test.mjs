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
function browser(protocol='https:'){
  const el={},timers=new Map(),seen=[],queue=[],copied=[],events={};
  let index=0;
  for(const m of html.matchAll(/<[^>]* id="([^"]+)"[^>]*>/g)){
    assert.ok(!el[m[1]]);
    el[m[1]]={hidden:m[0].includes(' hidden'),value:'',textContent:'',select(){},focus(){this.focused=true},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]}};
  }
  const context={
    location:{origin,protocol,search:'?ignored',hash:'#sensitive'},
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
