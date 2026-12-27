// No network, browser, credentials, or real QR. Exercise the actual static widget
// script against a fake parent frame and virtual timers.
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {inlineTools, inlineResource, inlineContent, inlineCall} from '../assets/inline.mjs';

const card = 'wechat_bind_card', begin = 'wechat_bind_begin', scan = 'wechat_bind_scan';
const nonce = '00000000-0000-4000-8000-000000000001';
const img = 'data:image/png;base64,' + Buffer.from('mock, not an image').toString('base64');
const privateValue = 'never-log-this';
let begins = 0, scans = 0;
const ctx = {
  status: {bound:false, paused:false, subscribed:true, token:privateValue},
  begin: async () => { begins++; return {nonce,img,other:privateValue}; },
  scan: async args => { scans++; assert.deepEqual(args, {nonce}); return {status:'confirmed', token:privateValue}; },
};
const invoke = async (name, args = {}, patch = {}) => {
  const out = await inlineCall(name, args, {...ctx, ...patch});
  const {_meta, ...visible} = out;
  for (const secret of [img, nonce, privateValue]) assert(!JSON.stringify(visible).includes(secret));
  assert(!JSON.stringify(out).includes(privateValue));
  return out;
};
let count = 0;
const pass = label => console.log('ok', ++count, label);
assert.equal(inlineResource.mimeType, 'text/html;profile=mcp-app');
assert.equal(inlineContent.uri, inlineResource.uri);
assert.equal(inlineContent.mimeType, inlineResource.mimeType);
assert.deepEqual(inlineContent._meta.ui.csp, {connectDomains:[], resourceDomains:[]});
assert.doesNotMatch(inlineContent.text, /https?:\/\/|\bfetch\s*\(|localStorage|sessionStorage|document\.cookie|console\.|innerHTML/);
assert.deepEqual(inlineTools.map(t => t.name), [card,begin,scan]);
for (const t of inlineTools) {
  assert.deepEqual(t._meta.ui.visibility, [t.name === card ? 'model' : 'app']);
  assert.equal(t._meta.ui.resourceUri, inlineResource.uri);
  assert.equal(t.inputSchema.additionalProperties, false);
}
const initial = await invoke(card);
assert.deepEqual(initial.structuredContent, {bound:false, subscribed:true, paused:false});
assert.equal(begins, 0);
pass('static app, isolated visibility, display does not start login');

for (const status of [{bound:true}, {paused:true, subscribed:true}, {subscribed:false}]) {
  for (const [name,args] of [[begin,{}], [scan,{nonce}]]) {
    assert.equal((await invoke(name, args, {status}))._meta.status, status.bound ? 'bound' : 'inactive');
  }
}
for (const [name,args] of [[begin,{reset:true}], [scan,{}], [scan,{nonce:privateValue}], [scan,{nonce,code:'0000'}], ['other',{}]]) {
  assert.equal((await invoke(name,args)).isError, true);
}
assert.equal(begins + scans, 0);
pass('no rebind, paused or unsubscribed access, verification input or unknown calls');
const started = await invoke(begin);
assert.deepEqual(started, {content:[], _meta:{status:'ready',img,nonce}});
assert.equal((await invoke(scan,{nonce}))._meta.status,'confirmed');
assert.equal(scans, 1);
assert.equal((await invoke(begin,{}, {begin:async()=>({nonce,img:'https://invalid.example'})})).isError,true);
assert.equal((await invoke(scan,{nonce}, {scan:async()=>({status:privateValue})})).isError,true);
for (const [safe,state] of [['timeout','wait'],['stale','expired'],['other','unavailable']]) {
  const out = await invoke(scan,{nonce},{scan:async()=>{throw Object.assign(new Error(privateValue), {safe});}});
  assert.equal(out._meta.status,state);
}
pass('only _meta carries the QR and nonce, errors and responses are sanitized');

const source = inlineContent.text.split('<script>')[1].split('</script>')[0];
function widget() {
  const events = {}, sent = [], timers = new Map(), elements = {};
  let id = 0;
  const origin = 'https://host.test';
  const parent = {postMessage(msg,target) {sent.push({msg:structuredClone(msg),target});}};
  const window = {parent, addEventListener(type,fn) {events[type] = fn;}};
  for (const name of ['qr','start','stop','hint']) {
    elements[name] = {hidden:name === 'qr' || name === 'stop',disabled:name === 'start',
      removeAttribute(attr) {delete this[attr];}};
  }
  const document = {getElementById: name=>elements[name]};
  runInNewContext(source, {
    window, document, setTimeout(fn,ms) {timers.set(++id,{fn,ms}); return id;},
    clearTimeout(key) {timers.delete(key);},
  });
  function fire(ms) {
    const timer = [...timers].find(([,v])=>v.ms === ms);
    assert(timer, 'expected pending timer '+ms);
    timers.delete(timer[0]);
    timer[1].fn();
  }
  const message = (data, other={}) => events.message({source:parent,origin,data:{jsonrpc:'2.0',...data},...other});
  const respond = result => message({id:sent.at(-1).msg.id,result});
  function init() {
    assert.equal(sent[0].msg.method,'ui/initialize');
    respond({protocolVersion:'2026-01-26'});
    assert.equal(sent.at(-1).msg.method,'ui/notifications/initialized');
    message({method:'ui/notifications/tool-result',params:initial});
    assert.equal(elements.start.disabled,false);
    assert.equal(sent.length,2);
  }
  function click() {
    init();
    elements.start.onclick();
    elements.start.onclick();
    assert.equal(sent.length,3);
    assert.equal(sent.at(-1).target, origin);
    assert.equal(sent.at(-1).msg.method,'tools/call');
    assert.deepEqual(sent.at(-1).msg.params,{name:begin,arguments:{}});
  }
  function start() {
    click(); respond(started);
    assert.equal(elements.qr.src,img);
    fire(1500);
    assert.deepEqual(sent.at(-1).msg.params,{name:scan,arguments:{nonce}});
  }
  function clean() {
    assert.equal(elements.qr.hidden,true);
    assert.equal(elements.qr.src,undefined);
    assert.equal(timers.size,0);
  }
  return {events, sent, fire, ...elements, message, respond, init, click, startFlow:start, clean};
}
const a = widget();
a.click();
for (const spoof of [{source:{}}, {origin:'https://other.test'}]) {
  a.message({id:a.sent.at(-1).msg.id, result:started}, spoof);
  assert.equal(a.qr.hidden,true);
}
a.respond(started); a.fire(1500);
a.respond({_meta:{status:'scanned'}});
assert.equal(a.qr.src,undefined);
a.fire(1500); a.respond({_meta:{status:'confirmed'}});
a.clean();
assert.match(a.hint.textContent,/已绑定/);
pass('handshake, explicit click, parent pinning, scan and successful cleanup');
for (const status of ['code','manual','expired','canceled','unknown']) {
  const frame=widget();
  frame.startFlow(); frame.respond({_meta:{status}}); frame.clean();
  if (['code','manual'].includes(status)) assert.match(frame.hint.textContent,/私有绑定页/);
}
pass('verification and expiration terminate the card without accepting a code');
for (const end of [f=>f.stop.onclick(), f=>f.events.pagehide(), f=>f.fire(43000), f=>f.fire(180000),
  f=>f.message({id:'bye',method:'ui/resource-teardown'})]) {
  const frame=widget();
  frame.click();
  const id=frame.sent.at(-1).msg.id;
  end(frame);
  frame.message({id,result:started});
  frame.clean();
}
const detached=widget();
detached.startFlow();
detached.message({id:'bye',method:'ui/resource-teardown'});
assert.deepEqual(detached.sent.at(-1).msg,{jsonrpc:'2.0',id:'bye',result:{}});
detached.clean();
pass('expiry, timeout, stop and teardown ignore late results and erase the image');
