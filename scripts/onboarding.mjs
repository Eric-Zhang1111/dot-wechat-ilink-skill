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
      const {images,merge,topics}=JSON.parse(opts.body);
      return Response.json({...state,images,merge,notifications:{enabled:!!topics.length,topics}});
    }
    if (path === '/begin') return active ? Response.json({error:'qr_active'}, {status:400}) : Response.json(qr);
    if (path === '/scan') return Response.json({status:'wait'});
    return new Promise(() => {}); // Keep the bound page's long poll open.
  }
  runInNewContext(source, {document, fetch, confirm:()=>!document.cancel, setTimeout:fn => timers.push(fn)}, {filename:'page.html'});
  await settle();
  assert.deepEqual(calls[0], {path:'/state', method:'POST', body:{}});
  return {nodes, calls, timers, document, paths:() => calls.map(c => c.path)};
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
assert.deepEqual(setup.calls.at(-1),{path:'/settings',method:'POST',body:{images:true,merge:true,topics:['时间','进度']}});
assert.match(setup.nodes.saved.textContent,/已保存/);
console.log('OK: visible owner controls, defaults, cancellation, confirmation and saved settings');

const seen=await open({bound:true,images:true,outbound:{text:null,image:{at:Date.now(),stage:'accepted'},reminder:{at:Date.now(),stage:'uncertain'}},mediaTest:{stage:'http_400_parameter',uploaded:true}});
assert.equal(seen.nodes.receipts.hidden,false);
assert.match(seen.nodes.sentImage.textContent,/接口已接受/);
assert.match(seen.nodes.sentReminder.textContent,/勿重发/);
assert.match(seen.nodes.mediaCheck.textContent,/已上传/);
assert.equal(seen.nodes.sentText.textContent,'暂无');
console.log('OK: separate text, picture and reminder receipts, independent upload and readback');
