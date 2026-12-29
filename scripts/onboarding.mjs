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

async function open(overrides = {}, active = false, hidden = false, hash = '') {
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
      if(state.changedElsewhere)return Response.json({error:'settings_changed'},{status:409});
      const {topics,...prefs}=JSON.parse(opts.body);
      return Response.json({...state,...prefs,memoryPolicy:{mode:prefs.memoryMode},
        taskStats:{enabled:prefs.taskCenter,active:0,total:0,updatedAt:0},notifications:{enabled:!!topics.length,topics}});
    }
    if (path === '/begin') return active ? Response.json({error:'qr_active'}, {status:400}) : Response.json(qr);
    if (path === '/scan') return Response.json({status:'wait'});
    return new Promise(() => {}); // Keep the bound page's long poll open.
  }
  const location={hash,pathname:'/',search:''};
  const history={replaceState(_data,_title,path){location.hash='';document.replacement=path}};
  const addEventListener=(name,fn)=>{document[name]=fn};
  runInNewContext(source, {document,fetch,DataView,Blob,URL,TextEncoder,location,history,addEventListener,navigator:{clipboard:{writeText:async value=>{document.copied=value}}}, confirm:text=>{document.confirmed=text;return !document.cancel}, setTimeout:fn => timers.push(fn)}, {filename:'page.html'});
  await settle();
  assert.deepEqual(calls[0], {path:'/state', method:'POST', body:{}});
  return {nodes, calls, timers, document, location, state, paths:() => calls.map(c => c.path)};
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
const deviceMode=await open({bound:true,sent:1,timerSource:'device',receiver:{state:'recent',background:'recent'}});
assert.equal(deviceMode.nodes.mode.textContent,'常开设备');
assert.match(deviceMode.nodes.hint.textContent,/设备.*唤醒/);
assert.ok(deviceMode.paths().every(p=>p==='/state'));
const scheduledMode=await open({bound:true,sent:1,schedule:Date.now(),receiver:{state:'foreground',background:'unseen'}});
assert.equal(scheduledMode.nodes.mode.textContent,'前台');
assert.equal(scheduledMode.nodes.lastSchedule.hidden,false);
assert.match(scheduledMode.nodes.lastSchedule.textContent,/任务查收.*核对/);
assert.ok(scheduledMode.paths().includes('/poll'));
assert.equal(deviceMode.nodes.lastSchedule.hidden,true);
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

// Fragments create an owner review. They are never a remote authorization.
const suggestion=(value,patch={})=>open({bound:true,settingsAt:11,...patch},false,false,'#setup='+value);
const writes=page=>page.calls.filter(c=>c.path==='/settings');
const linked=await suggestion('gallery,voice,tasks,memory-extended',{
 memory:true,memoryPolicy:{mode:'standard'},documents:true,rich:true,notifications:{topics:['Private name'],ready:true}
});
assert.equal(linked.document.replacement,'/');
assert.equal(linked.location.hash,'');
assert.equal(linked.nodes.features.open,true);
assert.equal(linked.nodes.review.hidden,false);
assert.equal(linked.nodes.handoff.hidden,true);
assert.match(linked.nodes.reviewText.textContent,/查看和回复微信图片/);
assert.match(linked.nodes.reviewText.textContent,/合并连发短句/);
assert.match(linked.nodes.reviewText.textContent,/语音转写/);
assert.match(linked.nodes.reviewText.textContent,/微信任务中心/);
assert.match(linked.nodes.reviewText.textContent,/24 轮，7 天.*清空/);
assert.doesNotMatch(linked.nodes.reviewText.textContent,/Private name|读取新语音/);
assert.ok(linked.calls.every(c=>['/state','/poll'].includes(c.path)&&!Object.keys(c.body).length));
assert.equal(linked.nodes.gallery.checked,false);
assert.equal(linked.nodes.voice.checked,false);
await linked.nodes.recheck.onclick();
assert.equal(linked.nodes.review.hidden,false);
await Promise.all([linked.nodes.confirmReview.onclick(),linked.nodes.confirmReview.onclick()]);
assert.equal(writes(linked).length,1);
const applied=writes(linked)[0].body;
assert.equal(applied.ifSettingsAt,11);
for(const k of ['gallery','images','merge','voice','taskCenter','memory','documents','rich'])assert.equal(applied[k],true);
for(const k of ['extended','quote','quoteCache','audio','generated','typing','voiceReply'])assert.equal(applied[k],false);
assert.equal(applied.memoryMode,'extended');
assert.deepEqual(applied.topics,['Private name']);
assert.match(linked.nodes.saved.textContent,/已保存.*核对来信任务权限/);
assert.equal(linked.document.copied,undefined);
assert.equal(linked.nodes.gallery.checked,true);
console.log('OK: fragment prepares a detached owner-only review, dependencies visible, existing grants retained');

for(const value of ['','tasks,tasks','tasks,memory,memory-extended','images,','all','rich','topic','project','topics=Private',
 'audio,voice%2Creply','voice,constructor','__proto__','voice&invite=secret','images,not-a-feature','#images','x'.repeat(500)]){
 const bad=await suggestion(value);
 assert.equal(bad.nodes.review.hidden,true);
 assert.match(bad.nodes.saved.textContent,/无效/);
 assert.doesNotMatch(bad.nodes.saved.textContent,/Private|secret/);
 assert.equal(bad.nodes.images.checked,false);
 await bad.nodes.confirmReview.onclick();
 assert.equal(writes(bad).length,0);
 assert.ok(bad.calls.every(c=>!Object.keys(c.body).length));
}
for(const unavailable of [{bound:false},{paused:true},{subscribed:false},{renewal:{state:'expired'}},{error:'expired'}]){
 const blocked=await suggestion('images,voice',unavailable);
 assert.equal(blocked.nodes.review.hidden,true);
 assert.ok(blocked.paths().every(p=>['/state','/poll'].includes(p)));
}
const same=await suggestion('memory,images',{memory:true,memoryPolicy:{mode:'extended'},images:true});
assert.match(same.nodes.saved.textContent,/已开启/);
assert.equal(same.nodes.memoryMode.value,'extended');
assert.equal(same.nodes.review.hidden,true);
assert.equal(writes(same).length,0);
console.log('OK: malformed, conflicting, unavailable and already active requests cannot change settings');

const skip=await suggestion('quote-cache,generated,audio,voice-reply,formats,typing');
assert.match(skip.nodes.reviewText.textContent,/24 小时后过期/);
assert.match(skip.nodes.reviewText.textContent,/图片额度/);
skip.nodes.cancelReview.onclick();
assert.equal(skip.nodes.instructions.value,'');
assert.equal(skip.nodes.generated.checked,false);
assert.equal(writes(skip).length,0);
skip.location.hash='#setup=quote-cache,generated,audio,voice-reply,formats,typing';
skip.document.hashchange();
await skip.nodes.confirmReview.onclick();
assert.equal(writes(skip).length,1);
for(const k of ['images','quote','quoteCache','generated','audio','voiceReply','documents','extended','typing'])
 assert.equal(writes(skip)[0].body[k],true);
for(const k of ['voice','taskCenter','memory','merge','gallery','rich'])
 assert.equal(writes(skip)[0].body[k],false);
const manualEdit=await suggestion('images,audio');
manualEdit.nodes.typing.checked=true;
manualEdit.nodes.typing.oninput();
await manualEdit.nodes.confirmReview.onclick();
assert.equal(writes(manualEdit).length,0);
manualEdit.location.hash='#setup=voice';
manualEdit.document.hashchange();
assert.match(manualEdit.nodes.saved.textContent,/尚未|未保存/);
await manualEdit.nodes.save.onclick();
assert.equal(writes(manualEdit).length,1);
assert.equal(writes(manualEdit)[0].body.typing,true);
for(const k of ['voice','images','audio'])assert.equal(writes(manualEdit)[0].body[k],false);
const restored=await open({bound:true,settingsAt:1,documents:true,notifications:{topics:['Existing']}});
restored.nodes.documents.checked=false;
restored.nodes.topics.value='Autofill';
restored.nodes.audio.checked=true;
restored.location.hash='#setup=images';
restored.document.hashchange();
await restored.nodes.confirmReview.onclick();
assert.equal(writes(restored)[0].body.images,true);
assert.equal(writes(restored)[0].body.audio,false);
assert.equal(writes(restored)[0].body.documents,true);
assert.deepEqual(writes(restored)[0].body.topics,['Existing']);
const changed=await suggestion('audio');
changed.state.settingsAt=12;
changed.state.voice=true;
await changed.nodes.recheck.onclick();
await changed.nodes.confirmReview.onclick();
assert.equal(writes(changed).length,0);
assert.equal(changed.nodes.voice.checked,true);
assert.equal(changed.nodes.audio.checked,false);
const race=await suggestion('images',{changedElsewhere:true});
await race.nodes.confirmReview.onclick();
assert.match(race.nodes.saved.textContent,/其他页面.*刷新/);
assert.equal(race.nodes.images.checked,false);
assert.equal(writes(race).length,1);
console.log('OK: rejected, edited, paused and stale link suggestions never apply silently');

const topicsPage=await open({bound:true});
const topicNames=Array.from({length:256},(_,i)=>String(i).padStart(29,'A'));
const editor=topicsPage.nodes.topics;
editor.value=topicNames.join('\n');editor.oninput();
assert.match(topicsPage.nodes.topicBudget.textContent,/8193 \/ 8192/);
await topicsPage.nodes.save.onclick();
assert.match(topicsPage.nodes.saved.textContent,/超过 8192/);
assert.equal(writes(topicsPage).length,0);
topicNames[0]=topicNames[0].slice(1);
editor.value=topicNames.join('，');editor.oninput();
assert.match(topicsPage.nodes.topicBudget.textContent,/8192 \/ 8192/);
await topicsPage.nodes.save.onclick();
assert.equal(topicsPage.nodes.review.hidden,false);
await topicsPage.nodes.confirmReview.onclick();
assert.deepEqual(writes(topicsPage)[0].body.topics,topicNames);
editor.value='工作，工作';editor.oninput();
await topicsPage.nodes.save.onclick();
assert.match(topicsPage.nodes.saved.textContent,/重复/);
assert.equal(writes(topicsPage).length,1);
console.log('OK: topic editor checks UTF-8 bytes and duplicates without truncating pasted lists');

const longMemory=await suggestion('memory-long',{memory:true,memoryPolicy:{mode:'extended'},memoryCount:18});
assert.equal(longMemory.nodes.memoryMode.value,'extended');
assert.equal(longMemory.nodes.longHint.hidden,true);
assert.match(longMemory.nodes.reviewText.textContent,/100 轮，30 天，256 KiB.*清空/);
assert.match(longMemory.nodes.reviewText.textContent,/3,500 字.*12,000 字.*完整问答/);
assert.equal(writes(longMemory).length,0);
longMemory.nodes.cancelReview.onclick();
assert.equal(longMemory.nodes.memoryMode.value,'extended');
assert.equal(writes(longMemory).length,0);
longMemory.nodes.memoryMode.value='long';
longMemory.nodes.memoryMode.oninput();
assert.equal(longMemory.nodes.longHint.hidden,false);
await longMemory.nodes.save.onclick();
assert.match(longMemory.nodes.reviewText.textContent,/100 轮.*清空/);
assert.equal(writes(longMemory).length,0);
await longMemory.nodes.confirmReview.onclick();
assert.equal(writes(longMemory)[0].body.memoryMode,'long');
assert.match(longMemory.nodes.policyState.textContent,/已保存.*长记忆/);
await longMemory.nodes.copyPrompt.onclick();
assert.match(longMemory.document.copied,/100 轮.*messages\[0\].*historyOffset:nextHistoryOffset/);
const optIn=await suggestion('memory-long');
assert.equal(writes(optIn).length,0);
await optIn.nodes.confirmReview.onclick();
assert.equal(writes(optIn)[0].body.memory,true);
assert.equal(writes(optIn)[0].body.memoryMode,'long');
const enabledLong={memory:true,memoryPolicy:{mode:'long'}};
const keepLong=await suggestion('memory',enabledLong);
assert.match(keepLong.nodes.saved.textContent,/已开启/);
assert.equal(keepLong.nodes.memoryMode.value,'long');
assert.equal(keepLong.nodes.review.hidden,true);
keepLong.nodes.images.checked=true;
keepLong.nodes.images.oninput();
await keepLong.nodes.save.onclick();
assert.equal(writes(keepLong)[0].body.memoryMode,'long');
const independent=await suggestion('images,memory',enabledLong);
assert.doesNotMatch(independent.nodes.reviewText.textContent,/清空/);
await independent.nodes.confirmReview.onclick();
assert.equal(writes(independent)[0].body.memoryMode,'long');
const downgrade=await suggestion('memory-extended',enabledLong);
assert.match(downgrade.nodes.reviewText.textContent,/24 轮.*清空/);
assert.equal(writes(downgrade).length,0);
for(const value of ['memory,memory-long','memory-extended,memory-long','tasks,memory-long,memory-extended','memory-long,memory-long']){
 const bad=await suggestion(value,enabledLong);
 assert.match(bad.nodes.saved.textContent,/无效/);
 assert.equal(bad.nodes.review.hidden,true);
 assert.equal(bad.nodes.memoryMode.value,'long');
 assert.equal(writes(bad).length,0)
}
console.log('OK: long memory needs explicit consent, survives unrelated changes, conflicts fail closed');
