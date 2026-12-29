// Run the real page script in isolation, with no network or live credentials.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';

const html = readFileSync(new URL('../assets/page.html', import.meta.url), 'utf8');
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const ids = [...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(([,id]) => id);
assert.equal(new Set(ids).size,ids.length,'every page control must have its own identifier');
assert.doesNotMatch(html, /<details[^>]+\bopen\b/);
assert.equal((html.match(/<details class="group" name="preferences">/g)||[]).length,5);
const qr = {nonce:'offline', img:'data:image/png;base64,AA=='};

async function open(overrides = {}, active = false, hidden = false) {
  const state = {bound:false, subscribed:true, paused:false, pending:0, sent:0, ...overrides};
  const nodes = Object.fromEntries([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(([tag,id]) =>
    [id, {parentElement:{}, focus(){document.activeElement=this}, setAttribute(k,v){this[k]=v}, replaceChildren(...children){this.children=children;this.textContent=children.map(x=>x.textContent).join('')}, hidden:/\bhidden\b/.test(tag), removeAttribute(key) { delete this[key]; }}]));
  const document = {hidden, getElementById:id => nodes[id],
    createElement:tag=>({tag,append(child){this.child=child}}),
    addEventListener(name, cb) { this[name] = cb; }
  };
  const calls = [], timers = [];
  async function fetch(path, opts) {
    calls.push({path, method:opts.method, body:JSON.parse(opts.body)});
    if (path === '/state') return Response.json(state);
    if (path === '/tasks/clear') return Response.json({...state,taskStats:{enabled:true,active:0,total:0,updatedAt:0}});
    if (path === '/memory/clear') return Response.json({...state,memoryCount:0});
    if (path === '/pause'||path === '/resume') return Response.json({...state,paused:path==='/pause',memoryCount:0});
    if (path === '/settings') {
      const {topics,...prefs}=JSON.parse(opts.body);
      return Response.json({...state,...prefs,memoryPolicy:{mode:prefs.memoryMode},
        taskStats:{enabled:prefs.taskCenter,active:0,total:0,updatedAt:0},notifications:{enabled:!!topics.length,topics}});
    }
    if (path === '/begin') return active ? Response.json({error:'qr_active'}, {status:400}) : Response.json(qr);
    if (path === '/scan') return Response.json({status:'wait'});
    return new Promise(() => {}); // Keep the bound page's long poll open.
  }
  runInNewContext(source, {document, fetch,DataView,Blob,URL, navigator:{clipboard:{writeText:async value=>{document.copied=value}}}, confirm:text=>{document.confirmed=text;return !document.cancel}, setTimeout:fn => timers.push(fn)}, {filename:'page.html'});
  await settle();
  assert.deepEqual(calls[0], {path:'/state', method:'POST', body:{}});
  return {nodes, calls, timers, document, state, paths:() => calls.map(c => c.path)};
}

function checkQR(page, auto) {
  assert.deepEqual(page.paths(), ['/state','/begin','/scan']);
  assert.ok(page.calls.every(c => c.method === 'POST'));
  if (auto) assert.deepEqual(page.calls[1].body, {auto:true});
  else assert.notEqual(page.calls[1].body.auto, true);
  assert.equal(page.calls[2].body.nonce, qr.nonce);
  assert.equal(page.nodes.qr.src, qr.img);
  assert.equal(page.nodes.qr.hidden, false);
}

checkQR(await open(), true);
assert.deepEqual((await open({bound:true})).paths(), ['/state','/poll']);
assert.deepEqual((await open({paused:true})).paths(), ['/state']);

const manual = await open({subscribed:false});
assert.deepEqual(manual.paths(), ['/state']);
assert.equal(manual.nodes.start.hidden, false);
assert.ok(!manual.nodes.start.disabled);
manual.nodes.start.onclick();
await settle();
checkQR(manual, false);

const busy = await open({}, true);
for (const resume of busy.timers.slice()) resume();
await settle();
assert.deepEqual(busy.paths(), ['/state','/begin']);
assert.equal(busy.nodes.qr.hidden, true);
const background = await open({}, false, true);
assert.deepEqual(background.paths(), ['/state']);
background.document.hidden = false;
background.document.visibilitychange();
await settle();
assert.deepEqual(background.paths(), ['/state','/state','/begin','/scan']);
console.log('OK: auto QR, bound, paused, manual fallback, existing QR preserved, hidden tab');

const setup = await open({bound:true});
assert.equal(manual.nodes.features.hidden,true);
assert.equal(setup.nodes.features.hidden,false);
assert.equal(setup.nodes.images.checked,false);
setup.nodes.images.checked=true;
setup.nodes.merge.checked=true;
setup.nodes.topics.value='时间， 进度';
setup.nodes.topics.oninput();
await setup.nodes.save.onclick();
assert.match(setup.nodes.reviewText.textContent,/时间、进度/);
setup.nodes.cancelReview.onclick();
assert.deepEqual(setup.paths(), ['/state','/poll']);
await setup.nodes.save.onclick();
await setup.nodes.confirmReview.onclick();
assert.deepEqual(setup.calls.at(-1),{path:'/settings',method:'POST',body:{images:true,merge:true,voice:false,documents:false,rich:false,quote:false,typing:false,extended:false,generated:false,audio:false,quoteCache:false,memory:false,gallery:false,voiceReply:false,taskCenter:false,memoryMode:'standard',topics:['时间','进度']}});
assert.match(setup.nodes.saved.textContent,/已保存/);
console.log('OK: visible owner controls, defaults, cancellation, confirmation and saved settings');

const seen=await open({bound:true,images:true,outbound:{text:null,image:{at:Date.now(),stage:'accepted'},reminder:{at:Date.now(),stage:'uncertain'}},mediaTest:{stage:'http_400_parameter',uploaded:true}});
assert.equal(seen.nodes.receipts.hidden,false);
assert.match(seen.nodes.sentImage.textContent,/接口已接受/);
assert.match(seen.nodes.sentReminder.textContent,/勿重发/);
assert.match(seen.nodes.mediaCheck.textContent,/已上传/);
assert.equal(seen.nodes.sentText.parentElement.hidden,true);
assert.match(seen.nodes.reminderKind.textContent,/未分类/);
console.log('OK: separate text, picture and reminder receipts, independent upload and readback');

// The old uncertain count includes messages that may still be in flight.
const queue=await open({bound:true,pending:3,uncertain:1,sent:4,replyQueue:{waiting:1,notified:1,opened:1,
 blocked:0,exhausted:0,sending:1,uncertain:0,oldestAt:Date.now()-10000}});
assert.match(queue.nodes.pending.textContent,/发送中 1/);
assert.match(queue.nodes.queue.textContent,/等待通知 1.*事件已接收 1.*已读取待回复 1.*发送中 1.*最早待回复/);
assert.doesNotMatch(queue.nodes.queue.textContent,/待核对|已回复/);
assert.equal(queue.nodes.queueAdvice.textContent,'');
queue.state.replyQueue={exhausted:1,blocked:2,sending:0,uncertain:0};
await queue.nodes.recheck.onclick();
assert.match(queue.nodes.queue.textContent,/无匹配订阅 2.*通知失败 1/);
assert.match(queue.nodes.queueAdvice.textContent,/核对订阅/);
queue.state.replyQueue={uncertain:1};
await queue.nodes.recheck.onclick();
assert.match(queue.nodes.pending.textContent,/待核对 1/);
assert.match(queue.nodes.queueAdvice.textContent,/勿重复/);
queue.state.replyQueue={uncertain:0};
queue.state.pending=0;
await queue.nodes.recheck.onclick();
assert.equal(queue.nodes.queue.textContent,'');
assert.equal(queue.nodes.queueAdvice.textContent,'');
assert.match(queue.nodes.pending.textContent,/已回复 4/);
assert.equal(queue.nodes.receipts.hidden,true);
assert.equal(queue.nodes.subscriptionLog.hidden,true);
assert.ok(queue.paths().every(p=>['/state','/poll'].includes(p)));
const pausedQueue=await open({bound:true,paused:true,pending:1,replyQueue:{blocked:1}});
assert.match(pausedQueue.nodes.queue.textContent,/暂停通知/);
assert.doesNotMatch(pausedQueue.nodes.pending.textContent,/无匹配订阅/);
const firstMessage=await open({bound:true,pending:1,sent:0,replyQueue:{notified:1}});
assert.match(firstMessage.nodes.hint.textContent,/已收到来信/);
assert.doesNotMatch(firstMessage.nodes.hint.textContent,/你好/);
console.log('OK: pending stages, active sends and uncertain results shown separately, gaps never trigger another send');

const at=Date.now();
const history=[{at,stage:'accepted',format:'wav',verified:true},{at:at-1000,stage:'uncertain',format:'mp4',verified:true},
 {at:at-2000,stage:'output_mismatch',format:'zip'},{at:at-3000,stage:'notify_context_changed'}];
const delivery=await open({bound:true,outbound:{textReminder:{at:at-5000,stage:'uncertain'},
 reminder:{at,stage:'accepted'},mediaReminder:{at,stage:'accepted'}},outputHistory:history});
assert.equal(delivery.nodes.reminderKind.textContent,'文字提醒');
assert.match(delivery.nodes.sentReminder.textContent,/勿重发/);
assert.match(delivery.nodes.sentRich.textContent,/WAV.*校验一致.*接口已接受/);
assert.equal(delivery.nodes.outputLog.hidden,false);
assert.match(delivery.nodes.outputCount.textContent,/4 条/);
const items=delivery.nodes.outputList.children;
assert.equal(items.length,4);
assert.match(items[1].textContent,/MP4.*勿重发/);
assert.match(items[2].textContent,/ZIP.*原件不一致/);
assert.match(items[3].textContent,/无法安全确认会话/);
assert.ok(items.every(i=>i.tag==='li'&&i.child.tag==='small'&&i.child.textContent));
delivery.nodes.outputLog.open=true;
delivery.state.outputHistory=Array.from({length:15},(_,i)=>({...history[0],at:at-i*1000}));
await delivery.nodes.recheck.onclick();
assert.equal(delivery.nodes.outputList.children.length,12);
assert.equal(delivery.nodes.outputLog.open,true);
delivery.state.outbound.textReminder=null;
delivery.state.outputHistory=history.slice(0,1);
await delivery.nodes.recheck.onclick();
assert.equal(delivery.nodes.sentReminder.parentElement.hidden,true);
assert.equal(delivery.nodes.outputLog.hidden,true);
assert.equal(delivery.nodes.outputLog.open,false);
assert.equal(delivery.nodes.outputList.children.length,0);
delivery.state.bound=false;
await delivery.nodes.recheck.onclick();
assert.equal(delivery.nodes.receipts.hidden,true);
assert.equal(delivery.nodes.sentRich.textContent,'');
console.log('OK: text reminders stay independent, file receipts collapse, cap at 12 and clear on disconnect');

const expiredLogin=await open({bound:true,paused:true,error:'expired',receiver:{state:'expired'}});
assert.match(expiredLogin.nodes.healthTitle.textContent,/登录已过期/);
assert.doesNotMatch(expiredLogin.nodes.mode.textContent,/暂停/);
assert.equal(expiredLogin.nodes.alert.textContent,'');
assert.equal(expiredLogin.nodes.resume.hidden,true);
assert.equal(expiredLogin.nodes.recheck.hidden,false);
assert.deepEqual(expiredLogin.paths(),['/state']);
const expiredSub=await open({bound:true,subscribed:true,images:true,renewal:{state:'expired'}});
assert.match(expiredSub.nodes.sub.textContent,/到期/);
assert.equal(expiredSub.nodes.sub.className,'');
assert.match(expiredSub.nodes.healthTitle.textContent,/订阅已到期/);
assert.equal(expiredSub.nodes.handoff.hidden,true);
assert.equal(expiredSub.nodes.subscriptionLog.hidden,false);
const expiredBeforeBind=await open({subscribed:true,renewal:{state:'expired'}});
assert.deepEqual(expiredBeforeBind.paths(),['/state']);
assert.match(expiredBeforeBind.nodes.journey.textContent,/第 1 步/);
console.log('OK: expired login overrides pause, expired subscription prompts review and never starts an automatic QR');

const waiting=await open({subscribed:false});
waiting.state.subscribed=true;
waiting.timers.shift()();
await settle();
assert.deepEqual(waiting.paths(),['/state','/state','/state','/begin','/scan']);
const timerPage=await open({bound:true,receiver:{state:'recent',background:'recent'}});
assert.ok(timerPage.paths().every(p=>p==='/state'));
timerPage.state.receiver={state:'stale',background:'stale'};
timerPage.timers.shift()();
await settle();
assert.match(timerPage.nodes.healthTitle.textContent,/130/);
assert.equal(timerPage.nodes.recheck.hidden,false);
timerPage.timers.shift()();
await settle();
assert.equal(timerPage.paths().at(-1),'/poll');
await timerPage.nodes.recheck.onclick();
assert.equal(timerPage.paths().at(-1),'/state');
assert.equal(timerPage.paths().filter(p=>p==='/poll').length,1);
console.log('OK: subscription arriving after page open, stale background yields to one foreground loop');

const extra=await open({bound:true,notifications:{topics:['Demo'],enabled:true,ready:true},images:true});
for(const key of ['documents','voice','rich','quote','typing','extended','quoteCache','generated','audio','memory','gallery','voiceReply'])assert.equal(extra.nodes[key].checked,false);
extra.nodes.rich.checked=true;extra.nodes.images.checked=false;
extra.nodes.rich.oninput();
await extra.nodes.save.onclick();
assert.match(extra.nodes.saved.textContent,/开启图片或文档/);
assert.ok(!extra.paths().includes('/settings'));
extra.nodes.documents.checked=true;extra.nodes.voice.checked=true;
await extra.nodes.save.onclick();
assert.deepEqual(extra.calls.at(-1).body,{topics:['Demo'],merge:false,images:false,voice:true,documents:true,rich:true,quote:false,typing:false,extended:false,generated:false,audio:false,quoteCache:false,memory:false,gallery:false,voiceReply:false,taskCenter:false,memoryMode:'standard'});
console.log('OK: attachment switch needs a topic and file permission, voice and document switches are independent');

extra.nodes.extended.checked=true;
extra.nodes.typing.checked=true;
extra.nodes.quote.checked=true;
extra.nodes.extended.oninput();
await extra.nodes.save.onclick();
assert.deepEqual(extra.calls.at(-1).body,{topics:['Demo'],merge:false,images:false,voice:true,documents:true,rich:true,quote:true,typing:true,extended:true,generated:false,audio:false,quoteCache:false,memory:false,gallery:false,voiceReply:false,taskCenter:false,memoryMode:'standard'});
extra.nodes.documents.checked=false;
extra.nodes.documents.oninput();
assert.equal(extra.nodes.extended.checked,false);
extra.nodes.extended.checked=true;
await extra.nodes.save.onclick();
assert.match(extra.nodes.saved.textContent,/扩展格式需要文档权限/);
console.log('OK: extended formats require document access, quoting and typing start off');

const original=await open({bound:true,quote:true,images:true,voice:true,notifications:{topics:[]}});
for(const key of ['generated','audio','quoteCache']){
 assert.equal(original.nodes[key].checked,false);
 original.nodes[key].checked=true;
 original.nodes[key].oninput();
}
await original.nodes.save.onclick();
assert.equal(original.calls.at(-1).body.generated,true);
assert.equal(original.calls.at(-1).body.audio,true);
assert.equal(original.calls.at(-1).body.quoteCache,true);
assert.equal(original.nodes.handoff.hidden,false);
assert.equal(original.document.copied,undefined);
await original.nodes.copyPrompt.onclick();
assert.ok(original.document.copied.includes('wechat_reply_generated_image'));
assert.ok(original.document.copied.includes('wechat_audio'));
assert.ok(original.document.copied.split('\n').length>=6);
original.nodes.noise.onclick();
const link=original.nodes.noiseFile.href;
const bytes=Buffer.from(await (await fetch(link)).arrayBuffer());
URL.revokeObjectURL(link);
assert.equal(bytes.length,44+16000*12);
assert.equal(bytes.toString('ascii',0,4),'RIFF');
const bursts=[];
for(let i=0;i<12;i++)if(bytes.subarray(44+i*16000,44+(i+1)*16000).some(x=>x!==0))bursts.push(i);
const gap=bursts.findIndex((v,i)=>i>0&&v-bursts[i-1]===4);
assert.ok(gap>=1&&bursts.length>=3&&bursts.length<=6);
assert.ok(original.nodes.answer.textContent.includes(bursts.length+' 声，第 '+gap+' 和第 '+(gap+1)));
assert.ok(!original.document.copied.includes('仅供自己核对'));
for(const [control,dependent] of [['images','generated'],['quote','quoteCache']]){
 original.nodes[control].checked=false;
 original.nodes[control].oninput();
 assert.equal(original.nodes[dependent].checked,false)
}
assert.equal(original.nodes.audio.checked,true);
console.log('OK: generated images and cache follow opt-outs, audio has independent consent');

assert.equal(original.nodes.handoff.hidden,true);
const partial=await open({bound:true,quote:true,quoteCache:true,notifications:{topics:['sample-private']}});
await partial.nodes.copyPrompt.onclick();
assert.ok(partial.document.copied.includes('quoteStage'));
assert.ok(!/generated_image|wechat_audio|sample-private/.test(partial.document.copied));
console.log('OK: per-feature setup prompt copies only saved scopes, blind test uses local randomized audio');

const context=await open({bound:true,memory:true,memoryCount:8,notifications:{topics:['private-topic']},
  receiver:{state:'recent',background:'recent'},sent:4,poll:Date.now()});
assert.equal(context.nodes.overview.hidden,false);
assert.equal(context.nodes.health.hidden,true);
assert.equal(context.nodes.mode.textContent,'云端');
assert.equal(context.nodes.title.textContent,'微信已绑定');
assert.match(context.nodes.memoryCheck.textContent,/8 条/);
assert.equal(context.nodes.forget.hidden,false);
await context.nodes.copyPrompt.onclick();
assert.match(context.document.copied,/history/);
assert.doesNotMatch(context.document.copied,/wechat_audio|private-topic|wechat_reply_voice|wechat_image/);
context.nodes.voiceReply.checked=true;
context.nodes.voiceReply.oninput();
assert.equal(context.nodes.instructions.value,'');
assert.equal(context.nodes.handoff.hidden,true);
context.timers.shift()();
await settle();
assert.equal(context.nodes.voiceReply.checked,true);
assert.equal(context.nodes.activeCount.textContent,'尚未保存');
assert.ok(context.paths().every(p=>p==='/state'));
context.document.cancel=true;
await context.nodes.forget.onclick();
assert.ok(context.paths().every(p=>p==='/state'));
context.document.cancel=false;
await context.nodes.forget.onclick();
assert.equal(context.nodes.forget.hidden,true);
assert.equal(context.nodes.memory.checked,true);
assert.equal(context.nodes.voiceReply.checked,true);
assert.match(context.nodes.memoryCheck.textContent,/已清空/);
assert.deepEqual(context.calls.at(-1),{path:'/memory/clear',method:'POST',body:{}});
await context.nodes.save.onclick();
assert.equal(context.calls.at(-1).body.memory,true);
assert.equal(context.calls.at(-1).body.voiceReply,true);
assert.equal(context.calls.at(-1).body.audio,false);
await context.nodes.copyPrompt.onclick();
assert.match(context.document.copied,/wechat_reply_voice/);
assert.doesNotMatch(context.document.copied,/wechat_audio|private-topic/);
console.log('OK: permission changes survive refresh, memory clear needs confirmation and never saves unrelated changes');

const short=await open({bound:true,memory:true,memoryCount:8});
assert.equal(short.nodes.memoryMode.value,'standard');
assert.equal(short.nodes.memoryOptions.hidden,false);
await short.nodes.copyPrompt.onclick();
assert.match(short.document.copied,/6 轮，24 小时/);
assert.doesNotMatch(short.document.copied,/wechat_task|24 轮/);
short.nodes.memoryMode.value='extended';
short.nodes.memoryMode.oninput();
assert.equal(short.nodes.instructions.value,'');
await short.nodes.save.onclick();
assert.match(short.nodes.reviewText.textContent,/24 轮，7 天.*清空/);
short.nodes.cancelReview.onclick();
assert.ok(!short.paths().includes('/settings'));
await short.nodes.save.onclick();
await short.nodes.confirmReview.onclick();
assert.equal(short.calls.at(-1).body.memoryMode,'extended');
assert.equal(short.calls.at(-1).body.memory,true);
assert.equal(short.calls.at(-1).body.extended,false);
await short.nodes.copyPrompt.onclick();
assert.match(short.document.copied,/24 轮，7 天/);
short.nodes.memoryMode.value='standard';
short.nodes.memoryMode.oninput();
await short.nodes.save.onclick();
assert.match(short.nodes.reviewText.textContent,/6 轮，24 小时.*清空/);
short.nodes.cancelReview.onclick();
assert.equal(short.calls.at(-1).body.memoryMode,'extended');
const longer=await open({bound:true,memory:true,memoryPolicy:{mode:'extended'}});
assert.equal(longer.nodes.memoryMode.value,'extended');
longer.nodes.typing.checked=true;
longer.nodes.typing.oninput();
await longer.nodes.save.onclick();
assert.equal(longer.document.confirmed,undefined);
assert.equal(longer.calls.at(-1).body.memoryMode,'extended');
longer.nodes.memory.checked=false;
longer.nodes.memory.oninput();
assert.equal(longer.nodes.memoryOptions.hidden,true);
await longer.nodes.save.onclick();
assert.match(longer.nodes.reviewText.textContent,/关闭.*清空/);
await longer.nodes.confirmReview.onclick();
assert.equal(longer.calls.at(-1).body.memoryMode,'standard');
assert.equal(longer.nodes.instructions.value,'');
console.log('OK: standard memory on upgrade, confirmation before retention changes and reset on opt-out');

const task=await open({bound:true});
assert.equal(task.nodes.memoryOptions.hidden,true);
assert.equal(task.nodes.taskCenter.checked,false);
assert.equal(task.nodes.taskOptions.hidden,true);
assert.equal(task.nodes.handoff.hidden,true);
task.nodes.taskCenter.checked=true;
task.nodes.taskCenter.oninput();
assert.equal(task.nodes.taskOptions.hidden,false);
assert.equal(task.nodes.instructions.value,'');
await task.nodes.save.onclick();
assert.match(task.nodes.reviewText.textContent,/50 条、30 天/);
assert.ok(!task.paths().includes('/settings'));
task.nodes.cancelReview.onclick();
await task.nodes.save.onclick();
await task.nodes.confirmReview.onclick();
assert.ok(task.calls.at(-1).body.taskCenter);
assert.ok(!task.calls.at(-1).body.memory);
assert.ok(!task.calls.at(-1).body.rich);
await task.nodes.copyPrompt.onclick();
assert.match(task.document.copied,/\/tasks、\/task 短号.*wechat_tasks.*原生任务记录.*wechat_task_update.*不授权派工或发件/);
assert.doesNotMatch(task.document.copied,/history|wechat_audio|wechat_image/);
task.nodes.taskCenter.checked=false;
task.nodes.taskCenter.oninput();
await task.nodes.save.onclick();
assert.match(task.nodes.reviewText.textContent,/删除本站任务记录/);
assert.equal(task.calls.filter(c=>c.path==='/settings').length,1);
task.nodes.cancelReview.onclick();
await task.nodes.save.onclick();
await task.nodes.confirmReview.onclick();
assert.equal(task.calls.at(-1).body.taskCenter,false);
assert.equal(task.nodes.instructions.value,'');
console.log('OK: task center is optional, saved settings alone control the scoped clipboard prompt');

// One visible confirmation, even when the embedded browser suppresses window.confirm.
const combined=await open({bound:true,memory:true,memoryCount:12});
combined.document.cancel=true;
const controls=combined.nodes;
assert.match(controls.policyState.textContent,/标准记忆.*任务中心关闭/);
controls.memoryMode.value='extended';
controls.memoryMode.oninput();
controls.taskCenter.checked=true;
controls.taskCenter.oninput();
assert.match(controls.policyDraft.textContent,/待保存.*扩展记忆.*任务中心已开/);
await controls.save.onclick();
assert.equal(controls.review.hidden,false);
assert.equal(controls.save['aria-expanded'],'true');
assert.equal(combined.document.activeElement,controls.reviewTitle);
assert.match(controls.reviewText.textContent,/24 轮，7 天.*清空.*\n.*50 条、30 天/);
assert.equal(combined.document.confirmed,undefined);
controls.cancelReview.onclick();
assert.equal(controls.review.hidden,true);
assert.equal(controls.save['aria-expanded'],'false');
assert.equal(combined.document.activeElement,controls.save);
assert.match(controls.saved.textContent,/已取消/);
assert.match(controls.policyState.textContent,/标准记忆.*任务中心关闭/);
await controls.confirmReview.onclick();
await controls.save.onclick();
controls.typing.checked=true;
controls.typing.oninput();
assert.equal(controls.review.hidden,true);
await controls.confirmReview.onclick();
await controls.save.onclick();
controls.typing.checked=false; // Autofill-like change with no input event.
await controls.confirmReview.onclick();
assert.match(controls.saved.textContent,/重新核对/);
assert.equal(controls.review.hidden,true);
await controls.save.onclick();
await controls.recheck.onclick();
assert.equal(controls.review.hidden,false);
assert.ok(!combined.paths().includes('/settings'));
await Promise.all([controls.confirmReview.onclick(),controls.confirmReview.onclick()]);
assert.equal(combined.calls.filter(c=>c.path==='/settings').length,1);
assert.equal(combined.calls.at(-1).body.memoryMode,'extended');
assert.equal(combined.calls.at(-1).body.taskCenter,true);
assert.equal(combined.calls.at(-1).body.typing,false);
assert.match(controls.policyState.textContent,/扩展记忆.*任务中心已开/);
assert.equal(controls.policyDraft.textContent,'');
assert.match(controls.saved.textContent,/已保存/);
assert.equal(controls.review.hidden,true);
assert.equal(controls.reviewText.textContent,'');
assert.equal(controls.save.hidden,false);
assert.equal(controls.save.disabled,false);
assert.equal(combined.document.activeElement,controls.save);
assert.equal(combined.document.confirmed,undefined);
console.log('OK: one inline review covers both opt-ins, cancellation, stale edits and duplicate clicks');

const drift=await open({bound:true,memory:true});
drift.nodes.taskCenter.checked=true;
drift.nodes.taskCenter.oninput();
await drift.nodes.save.onclick();
drift.state.memoryPolicy={mode:'extended'};
await drift.nodes.recheck.onclick();
assert.equal(drift.nodes.review.hidden,true);
await drift.nodes.confirmReview.onclick();
assert.ok(!drift.paths().includes('/settings'));
await drift.nodes.save.onclick();
assert.match(drift.nodes.reviewText.textContent,/6 轮，24 小时.*清空/);
await drift.nodes.pause.onclick();
assert.equal(drift.nodes.review.hidden,true);
await drift.nodes.confirmReview.onclick();
assert.ok(!drift.paths().includes('/settings'));
console.log('OK: changed server policy or pause invalidates the open review without a write');

const stats={enabled:true,total:50,active:2,updatedAt:1000,title:'private-title',token:'private-token'};
const center=await open({bound:true,taskCenter:true,taskStats:stats,memory:true,memoryCount:4});
assert.match(center.nodes.taskCheck.textContent,/未结束 2.*50 条.*更新于/);
await center.nodes.copyPrompt.onclick();
assert.doesNotMatch(center.nodes.taskCheck.textContent+center.document.copied,/private-title|private-token/);
assert.equal(center.nodes.forgetTasks.hidden,false);
center.nodes.audio.checked=true;
center.nodes.audio.oninput();
center.document.cancel=true;
await center.nodes.forgetTasks.onclick();
assert.ok(!center.paths().includes('/tasks/clear'));
center.document.cancel=false;
await center.nodes.forgetTasks.onclick();
assert.deepEqual(center.calls.at(-1),{path:'/tasks/clear',method:'POST',body:{}});
assert.match(center.nodes.taskCheck.textContent,/已清空/);
assert.equal(center.nodes.forgetTasks.hidden,true);
assert.equal(center.nodes.taskCenter.checked,true);
assert.equal(center.nodes.audio.checked,true);
assert.match(center.nodes.memoryCheck.textContent,/4 条/);
assert.equal(center.nodes.handoff.hidden,true);
assert.ok(!center.paths().includes('/settings'));
const sleeping=await open({bound:true,paused:true,taskCenter:true,taskStats:stats});
assert.equal(sleeping.nodes.forgetTasks.hidden,true);
assert.equal(sleeping.nodes.instructions.value,'');
console.log('OK: only task totals appear on the page and clearing task records leaves other settings untouched');

for(const key of ['merge','images']){
 const gallery=await open({bound:true,gallery:false,images:key!=='images',merge:key!=='merge'});
 gallery.nodes.gallery.checked=true;
 gallery.nodes.gallery.oninput();
 await gallery.nodes.save.onclick();
 assert.match(gallery.nodes.saved.textContent,/多图需要/);
 assert.ok(!gallery.paths().includes('/settings'));
 gallery.nodes[key].checked=true;
 gallery.nodes[key].oninput();
 await gallery.nodes.save.onclick();
 assert.equal(gallery.calls.at(-1).body.gallery,true);
 await gallery.nodes.copyPrompt.onclick();
 assert.match(gallery.document.copied,/wechat_image.*index/);
 assert.doesNotMatch(gallery.document.copied,/history|wechat_reply_voice|wechat_audio|wechat_reply_generated_image/);
 gallery.nodes[key].checked=false;
 gallery.nodes[key].oninput();
 assert.equal(gallery.nodes.gallery.checked,false);
 assert.equal(gallery.nodes.handoff.hidden,true);
}
console.log('OK: a gallery requires both prerequisites, disabling either one revokes the dependent option');

const voiceOnly=await open({bound:true,voiceReply:true,
  outbound:{voice:{at:Date.now(),stage:'uncertain'}},
  lastQuote:{stage:'ambiguous'},lastQuoteReply:{stage:'collision'}});
assert.match(voiceOnly.nodes.sentVoice.textContent,/勿重发/);
assert.match(voiceOnly.nodes.quoteCheck.textContent,/多条引用/);
assert.match(voiceOnly.nodes.quoteReplyCheck.textContent,/编号重复/);
await voiceOnly.nodes.copyPrompt.onclick();
assert.match(voiceOnly.document.copied,/voiceReplyEligible.*wechat_reply_voice/);
assert.doesNotMatch(voiceOnly.document.copied,/wechat_audio|wechat_image|history|语音转写/);
const waveOnly=await open({bound:true,audio:true,lastAudio:{stage:'analysis'}});
await waveOnly.nodes.copyPrompt.onclick();
assert.match(waveOnly.document.copied,/wechat_audio.*analysis/);
assert.doesNotMatch(waveOnly.document.copied,/wechat_reply_voice/);
assert.match(waveOnly.nodes.audioCheck.textContent,/波形分析/);
console.log('OK: voice file replies, wave analysis and transcripts are independent, ambiguous quotes shown');

for(const [state,match] of [['active',/有效/],['due',/等待/],['retry',/重试/],['expired',/到期/],['inactive',/尚未/]]){
 const sub=await open({bound:true,renewal:{state,refreshes:2,lastRefresh:Date.now(),until:Date.now()+60000}});
 assert.equal(sub.nodes.renewRow.hidden,false);
 assert.equal(sub.nodes.untilRow.hidden,false);
 assert.equal(sub.nodes.refreshRow.hidden,false);
 assert.match(sub.nodes.renewal.textContent,match);
 assert.match(sub.nodes.renewal.textContent,/2 次/);
 assert.deepEqual(sub.paths(),['/state','/poll']);
}
await voiceOnly.nodes.pause.onclick();
assert.equal(voiceOnly.nodes.resume.hidden,false);
assert.equal(voiceOnly.nodes.primaryActions.hidden,false);
assert.equal(voiceOnly.nodes.handoff.hidden,true);
assert.equal(voiceOnly.nodes.save.disabled,true);
assert.equal(voiceOnly.nodes.health.hidden,false);
await voiceOnly.nodes.resume.onclick();
assert.equal(voiceOnly.nodes.resume.hidden,true);
assert.equal(voiceOnly.nodes.handoff.hidden,false);
assert.equal(voiceOnly.nodes.save.disabled,false);
assert.deepEqual(voiceOnly.paths(),['/state','/poll','/pause','/resume']);
console.log('OK: renewal status is read-only, pausing hides task grants and keeps resume on the main screen');

const receipts14=await open({bound:true,version:'1.4.0',memory:true,images:true,gallery:true,merge:true,
  lastHistory:{entries:4,at:1000},lastGallery:{at:1000,slots:['original','thumbnail','failed'],reply:'accepted'},
  lastQuote:{at:1000,stage:'non_text'},outbound:{generated:{at:1000,stage:'upload_incomplete'}}});
assert.match(receipts14.nodes.historyCheck.textContent,/4 条历史文字/);
assert.match(receipts14.nodes.galleryCheck.textContent,/图 1 原图.*图 2 缩略图.*图 3 失败.*回复已接受/);
assert.match(receipts14.nodes.quoteCheck.textContent,/旧版记录/);
assert.match(receipts14.nodes.sentGenerated.textContent,/未确认完整上传/);
assert.equal(receipts14.nodes.checks.hidden,false);
const current14=await open({bound:true,version:'1.4.0',lastQuote:{version:'1.4.0',at:2000,stage:'cached'}});
assert.doesNotMatch(current14.nodes.quoteCheck.textContent,/旧版记录/);
assert.match(current14.nodes.quoteCheck.textContent,/已按编号匹配/);
assert.equal(current14.nodes.historyCheck.textContent,'');
console.log('OK: separate dated gallery and history receipts, older quotes labeled and transfer failures explained');
for(const [lookup,label] of [['empty','短期记录为空'],['no_session_rows','本次对话暂无'],['unknown_id','引用编号未命中']]){
 const missing=await open({bound:true,version:'1.4.0',lastQuote:{version:'1.4.0',at:2000,stage:'cache_miss',detail:'placeholder',lookup}});
 assert.ok(missing.nodes.quoteCheck.textContent.includes(label));
}
console.log('OK: reference misses explain a missing cache, session and message separately');

const burst=await open({bound:true,merge:true,mergeHistory:[{at,groups:1,parts:[3]}]});
assert.match(burst.nodes.combined.textContent,/1 组.*3 条消息/);
