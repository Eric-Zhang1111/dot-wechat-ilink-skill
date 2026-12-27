// Run the real page script in isolation, with no network or live credentials.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';

const html = readFileSync(new URL('../assets/page.html', import.meta.url), 'utf8');
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const qr = {nonce:'offline', img:'data:image/png;base64,AA=='};

async function open(overrides = {}, active = false, hidden = false) {
  const state = {bound:false, subscribed:true, paused:false, pending:0, sent:0, ...overrides};
  const nodes = Object.fromEntries([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(([tag,id]) =>
    [id, {hidden:/\bhidden\b/.test(tag), removeAttribute(key) { delete this[key]; }}]));
  const document = {hidden, getElementById:id => nodes[id],
    addEventListener(name, cb) { this[name] = cb; }
  };
  const calls = [], timers = [];
  async function fetch(path, opts) {
    calls.push({path, method:opts.method, body:JSON.parse(opts.body)});
    if (path === '/state') return Response.json(state);
    if (path === '/settings') {
      const {topics,...prefs}=JSON.parse(opts.body);
      return Response.json({...state,...prefs,notifications:{enabled:!!topics.length,topics}});
    }
    if (path === '/begin') return active ? Response.json({error:'qr_active'}, {status:400}) : Response.json(qr);
    if (path === '/scan') return Response.json({status:'wait'});
    return new Promise(() => {}); // Keep the bound page's long poll open.
  }
  runInNewContext(source, {document, fetch,DataView,Blob,URL, navigator:{clipboard:{writeText:async value=>{document.copied=value}}}, confirm:()=>!document.cancel, setTimeout:fn => timers.push(fn)}, {filename:'page.html'});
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
setup.document.cancel=true;
await setup.nodes.save.onclick();
assert.deepEqual(setup.paths(), ['/state','/poll']);
setup.document.cancel=false;
await setup.nodes.save.onclick();
assert.deepEqual(setup.calls.at(-1),{path:'/settings',method:'POST',body:{images:true,merge:true,voice:false,documents:false,rich:false,quote:false,typing:false,extended:false,generated:false,audio:false,quoteCache:false,topics:['时间','进度']}});
assert.match(setup.nodes.saved.textContent,/已保存/);
console.log('OK: visible owner controls, defaults, cancellation, confirmation and saved settings');

const seen=await open({bound:true,images:true,outbound:{text:null,image:{at:Date.now(),stage:'accepted'},reminder:{at:Date.now(),stage:'uncertain'}},mediaTest:{stage:'http_400_parameter',uploaded:true}});
assert.equal(seen.nodes.receipts.hidden,false);
assert.match(seen.nodes.sentImage.textContent,/接口已接受/);
assert.match(seen.nodes.sentReminder.textContent,/勿重发/);
assert.match(seen.nodes.mediaCheck.textContent,/已上传/);
assert.equal(seen.nodes.sentText.textContent,'暂无');
console.log('OK: separate text, picture and reminder receipts, independent upload and readback');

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
for(const key of ['documents','voice','rich','quote','typing','extended','quoteCache','generated','audio'])assert.equal(extra.nodes[key].checked,false);
extra.nodes.rich.checked=true;extra.nodes.images.checked=false;
extra.nodes.rich.oninput();
await extra.nodes.save.onclick();
assert.match(extra.nodes.saved.textContent,/开启图片或文档/);
assert.ok(!extra.paths().includes('/settings'));
extra.nodes.documents.checked=true;extra.nodes.voice.checked=true;
await extra.nodes.save.onclick();
assert.deepEqual(extra.calls.at(-1).body,{topics:['Demo'],merge:false,images:false,voice:true,documents:true,rich:true,quote:false,typing:false,extended:false,generated:false,audio:false,quoteCache:false});
console.log('OK: attachment switch needs a topic and file permission, voice and document switches are independent');

extra.nodes.extended.checked=true;
extra.nodes.typing.checked=true;
extra.nodes.quote.checked=true;
extra.nodes.extended.oninput();
await extra.nodes.save.onclick();
assert.deepEqual(extra.calls.at(-1).body,{topics:['Demo'],merge:false,images:false,voice:true,documents:true,rich:true,quote:true,typing:true,extended:true,generated:false,audio:false,quoteCache:false});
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
