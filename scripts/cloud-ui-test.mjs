// Exercise the actual browser script offline. No real data, jobs or messages.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {setImmediate as settle} from 'node:timers/promises';

const html=readFileSync(new URL('../assets/page.html',import.meta.url),'utf8');
const script=html.split('<script>')[1].split('</script>')[0];
assert.doesNotMatch(html,/Cloudflare|OAuth|sessionStorage|cloud-return|cloud\//i);
async function open(site={},hash='#cloud',denyCopy=false){
 const state={bound:true,subscribed:true,paused:false,timer:0,schedule:0,sent:0,
  notifications:{topics:['private-topic']},...site};
 const ui=Object.fromEntries([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(([tag,id])=>[id,{
  hidden:/\bhidden\b/.test(tag),parentElement:{},focus(){},select(){this.selected=true},setAttribute(k,v){this[k]=v},
  removeAttribute(k){delete this[k]},replaceChildren(){}
 }]));
 const document={getElementById:id=>ui[id],createElement:()=>({append(){}})};
 const calls=[],copied=[],events={};
 const location={hash,pathname:'/',search:'',origin:'https://private-site.invalid'};
 const navigator={clipboard:{async writeText(value){if(denyCopy)throw Error('denied');copied.push(value)}}};
 async function fetch(path,opts){
  calls.push({path,body:JSON.parse(opts.body)});
  if(path==='/state')return Response.json(state);
  if(path==='/begin')return Response.json({nonce:'fixture',img:'qr'});
  if(path==='/scan'){state.bound=true;return Response.json({status:'confirmed'})}
  return new Promise(()=>{})
 }
 runInNewContext(script,{document,navigator,location,fetch,TextEncoder,URL,Blob,
  setTimeout(){},addEventListener:(name,fn)=>{events[name]=fn}},{filename:'assets/page.html'});
 await settle();
 return {ui,calls,copied,events,state,location,paths:()=>calls.map(c=>c.path)}
}

const initial=await open({bound:false});
assert.deepEqual(initial.paths(),['/state','/begin','/scan','/state','/poll']);
assert.deepEqual(initial.copied,[]);
assert.equal(initial.ui.cloudPanel.hidden,false);
assert.equal(initial.ui.cloudAction.hidden,false);
assert.match(initial.ui.cloudInfo.textContent,/每小时.*延迟.*额度/);
await initial.ui.cloudAction.onclick();
assert.equal(initial.copied.length,1);
assert.match(initial.copied[0],/私有站点.*来信订阅.*已有定时任务.*不重复.*wechat_receive.*每小时.*额度.*等我确认.*仅调用一次.*原订阅/);
assert.doesNotMatch(initial.copied[0],/private-topic|private-site|fixture|https?:\/\//);
assert.deepEqual(initial.paths(),['/state','/begin','/scan','/state','/poll']);
console.log('OK: new owner can scan and copy a consent-first request without a new network call');

const current=await open({},'');
assert.equal(current.ui.cloudPanel.hidden,true);
assert.deepEqual(current.paths(),['/state','/poll']);
current.location.hash='#cloud';
current.events.hashchange();
assert.equal(current.ui.cloudAction.hidden,false);
assert.deepEqual(current.copied,[]);
current.location.hash='#other';
current.events.hashchange();
await current.ui.cloudAction.onclick();
assert.deepEqual(current.copied,[]);
assert.equal(current.ui.cloudPanel.hidden,true);
assert.deepEqual(current.paths(),['/state','/poll']);
const manual=await open({},'#cloud',true);
await manual.ui.cloudAction.onclick();
assert.equal(manual.ui.cloudText.hidden,false);
assert.ok(manual.ui.cloudText.selected);
assert.equal(manual.ui.cloudText.value,initial.copied[0]);
manual.state.timer=1000;
await manual.ui.recheck.onclick();
assert.equal(manual.ui.cloudText.hidden,true);
assert.equal(manual.ui.cloudText.value,'');
console.log('OK: optional exact fragment, no automatic writes, fallback text cleared if reception changes');

for(const site of [{paused:true},{subscribed:false},{error:'expired'},{error:'network'},{renewal:{state:'expired'}},
 {timer:1},{timer:100,timerSource:'device',receiver:{background:'recent'}},
 {timer:100,timerSource:'worker',receiver:{background:'recent'}}]){
 const p=await open(site);
 assert.ok(p.ui.cloudAction.hidden);
 await p.ui.cloudAction.onclick();
 assert.deepEqual(p.copied,[]);
 assert.ok(p.paths().every(path=>path==='/state'||path==='/poll'));
 if(site.timerSource){
  assert.match(p.ui.cloudInfo.textContent,site.timerSource==='worker'?/沿用现有收信器/:/保持设备在线/);
  assert.deepEqual(p.paths(),['/state','/state'])
 }
}
const recorded=await open({schedule:1234});
assert.match(recorded.ui.cloudInfo.textContent,/仍需核对/);
await recorded.ui.cloudAction.onclick();
assert.match(recorded.copied[0],/只核对.*不要新建或修改/);
assert.doesNotMatch(recorded.copied[0],/wechat_receive/);
assert.deepEqual(recorded.paths(),['/state','/poll']);
console.log('OK: existing receivers stay unchanged and a prior check prompts review, never a duplicate task');
