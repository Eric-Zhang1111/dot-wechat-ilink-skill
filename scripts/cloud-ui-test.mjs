// Real owner page, simulated browser, API and credentials. No outbound requests.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {setImmediate as settle} from 'node:timers/promises';

const html=readFileSync(new URL('../assets/page.html',import.meta.url),'utf8');
const script=html.split('<script>')[1].split('</script>')[0];
const key='dot-cloud-proof',proof='one-use-fixture',code='temporary-fixture';
const state='S'.repeat(43);
const url='https://dash.cloudflare.com/oauth2/auth?state='+state;
const flowId='browser-flow-fixture';
const start={state:'authorizing',url,proof,flowId};
const accountId='d'.repeat(32);
const select={state:'choose_account',flowId,accounts:[
 {name:'<script>fake</script>',id:'b'.repeat(32)},
 {name:'Personal',id:accountId}
]};
const ready={state:'ready'},pending={state:'deployed_unverified'};
const callback='#cloud-return='+new URLSearchParams({code,state});
const newTab=()=>new Map([[key,proof]]);
const error='do-not-render';
async function page({site={},hash='',responses={},tab=new Map(),frame=false,noStorage=false}={}){
 const data={bound:true,subscribed:true,paused:false,sent:0,timer:0,...site};
 const element=()=>({
  parentElement:{},children:[],focus(){},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},
  replaceChildren(...xs){this.children=xs},append(x){this.children.push(x)},
  set innerHTML(v){throw Error('unsafe rendering')}
 });
 const ui=Object.fromEntries([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)]
  .map(([tag,id])=>[id,{...element(),hidden:/\bhidden\b/.test(tag)}]));
 const document={getElementById:id=>ui[id],createElement:element,addEventListener(){}};
 const calls=[],nav=[],timers=[];
 const location={protocol:'https:',hash,pathname:'/',search:'',assign:u=>nav.push(u)};
 const history={replaceState(_data,_title,path){assert.equal(path,'/');location.hash=''}};
 const sessionStorage={setItem(k,v){if(noStorage)throw Error(error);tab.set(k,v)},
  getItem(k){if(noStorage)throw Error(error);return tab.get(k)},removeItem:k=>tab.delete(k)};
 const win={};
 let now=10;
 async function fetch(path,opts){
  const body=JSON.parse(opts.body);
  calls.push({path,body,hash:location.hash,redirect:opts.redirect,method:opts.method,proof:tab.get(key)});
  if(path==='/state'||path==='/poll')return Response.json(data);
  if(path==='/pause'){data.paused=true;return Response.json(data)}
  if(path==='/begin')return Response.json({nonce:'x',img:'fixture'});
  if(path==='/scan')return Response.json({status:'wait'});
  const stub=responses[path.slice('/cloud/'.length)];
  if(stub===undefined)return Response.json({error},{status:400});
  if(typeof stub==='function')return stub(body);
  return Response.json(stub)
 }
 class Clock extends Date{static now(){return now}}
 runInNewContext(script,{document,location,history,sessionStorage,window:win,top:frame?{}:win,Date:Clock,
  fetch,Blob,URL,URLSearchParams,TextEncoder,setTimeout:fn=>timers.push(fn)},
  {filename:'assets/page.html'});
 await settle();
 const cloud=()=>calls.filter(c=>c.path.startsWith('/cloud/'));
 const text=()=>Object.values(ui).map(x=>x.textContent||'').join(' ');
 const tick=async(ms=6000)=>{now+=ms;timers.shift()();await settle()};
 return {ui,calls,cloud,text,nav,data,tab,tick,location}
}

for(const site of [{bound:false},{subscribed:false},{paused:true},{error:'expired'},{timer:1},{renewal:{state:'expired'}}]){
 const p=await page({site,hash:'#cloud'});
 assert.equal(p.cloud().length,0);
 assert.ok(p.ui.cloudPanel.hidden)
}
const embedded=await page({frame:true,hash:'#cloud'});
assert.equal(embedded.cloud().length,0);
assert.equal(embedded.ui.cloudTab.hidden,false);
const setup={state:'unavailable',stage:'setup'};
const unavailable=await page({responses:{status:setup}});
assert.ok(unavailable.ui.cloudPanel.hidden);
const explicit=await page({hash:'#cloud',responses:{status:setup}});
assert.match(explicit.ui.cloudInfo.textContent,/未配置/);
assert.ok(explicit.ui.cloudAction.hidden);
console.log('OK: no extra receiver on a bound timer, paused or unverified connection, or in an iframe');

const fresh=await page({responses:{status:ready,start}});
assert.deepEqual(fresh.cloud().map(x=>x.path),['/cloud/status']);
assert.match(fresh.ui.cloudInfo.textContent,/写入.*无公网.*Secret.*额度/);
assert.match(fresh.ui.cloudAction.textContent,/授权 Cloudflare/);
const click=fresh.ui.cloudAction.onclick;
await Promise.all([click(),click()]);
assert.deepEqual(fresh.cloud().map(x=>x.body),[{}, {approved:true}]);
assert.deepEqual(fresh.nav,[url]);
assert.deepEqual([...fresh.tab],[[key,proof]]);
for(const bad of ['https://dash.cloudflare.com.example.org/oauth2/auth','https://user@dash.cloudflare.com/oauth2/auth',
 'http://dash.cloudflare.com/oauth2/auth','https://dash.cloudflare.com/other']){
 const p=await page({responses:{status:ready,start:{...start,url:bad+'?state='+state}}});
 await p.ui.cloudAction.onclick();
 assert.deepEqual(p.nav,[]);assert.equal(p.tab.size,0);
}
const noStorage=await page({responses:{status:ready,start},noStorage:true});
await noStorage.ui.cloudAction.onclick();
assert.equal(noStorage.nav.length,0);
assert.doesNotMatch(noStorage.text(),/do-not-render/);
const draft=await page({responses:{status:ready,start}});
draft.ui.images.checked=true;
draft.ui.images.oninput();
await draft.ui.cloudAction.onclick();
assert.match(draft.ui.alert.textContent,/先保存/);
assert.equal(draft.nav.length,0);
assert.equal(draft.cloud().length,1);
console.log('OK: explicit click once, fixed Cloudflare origin, tab stores only the one-time proof');

const direct='code='+code+'&state='+state;
for(const hash of [callback,'#'+direct,'#state='+state+'&code='+code,'#iss=https%3A%2F%2Fdash.cloudflare.com&'+direct]){
 const p=await page({hash,responses:{finish:pending},tab:newTab()});
 assert.ok(p.calls.every(c=>!c.hash&&!c.proof&&c.method==='POST'&&c.redirect==='error'));
 assert.equal(p.cloud().length,1);
 assert.equal(p.cloud()[0].path,'/cloud/finish');
 assert.deepEqual(p.cloud()[0].body,{state,proof,code});
 assert.equal(p.tab.size,0);
 assert.doesNotMatch(p.text(),/temporary-fixture|one-use-fixture/);
 assert.match(p.ui.cloudTitle.textContent,/等待首次查收/);
 assert.equal(p.ui.mode.textContent,'前台');
 assert.ok(p.ui.cloudAction.hidden);
 await p.tick();
 assert.ok(!p.calls.some(x=>x.path==='/poll'));
 await p.tick(135000);
 assert.equal(p.calls.at(-1).path,'/poll');
 p.data.timer=1234;p.data.receiver={background:'recent'};
 await p.tick();
 assert.equal(p.ui.mode.textContent,'云端');
 assert.ok(p.ui.cloudPanel.hidden);
 assert.equal(p.cloud().length,1)
}
const denied=await page({hash:'#error=access_denied&state='+state+'&error_description='+error,
 tab:newTab(),responses:{finish:{state:'blocked',stage:'consent'}}});
assert.deepEqual(denied.cloud()[0].body,{state,proof,error:'access_denied'});
assert.doesNotMatch(denied.text(),/do-not-render/);
for(const hash of [callback+'&code=second',callback+'&error=no',callback+'&state=x','#code=no_state',
 '#iss=https://dash.cloudflare.com.evil.org&'+direct,callback+'&iss=https://dash.cloudflare.com&iss=https://dash.cloudflare.com']){
 const rejected=await page({hash,tab:newTab()});
 assert.equal(rejected.location.hash,'');
 assert.equal(rejected.cloud().length,0)
}
const replay=await page({hash:callback});
assert.equal(replay.cloud().length,0);
console.log('OK: fragments cleared before state, no accidental replay, only a real timer switches reception mode');

const second={...start,proof:'another-fixture',url:url.replace(state,'B'.repeat(43))};
const multi=await page({hash:callback,tab:newTab(),responses:{finish:select,select:second}});
assert.equal(multi.ui.cloudAccounts.children.length,2);
assert.match(multi.ui.cloudAccounts.children[0].textContent,/^<script>/);
assert.deepEqual(multi.cloud().map(x=>x.path),['/cloud/finish']);
await multi.ui.cloudAccounts.children[1].onclick();
assert.deepEqual(multi.cloud().at(-1).body,{flowId,accountId});
assert.deepEqual(multi.nav,[second.url]);
assert.deepEqual([...multi.tab],[[key,second.proof]]);
const done=await page({hash:'#code=retry&state='+'B'.repeat(43),tab:multi.tab,responses:{finish:pending}});
assert.deepEqual(done.cloud()[0].body,{state:'B'.repeat(43),proof:second.proof,code:'retry'});
assert.match(done.ui.cloudTitle.textContent,/等待首次查收/);
const cancel=await page({responses:{status:select,cancel:ready}});
await cancel.ui.cloudCancel.onclick();
assert.equal(cancel.cloud().at(-1).path,'/cloud/cancel');
assert.deepEqual(cancel.cloud().at(-1).body,{flowId});
assert.equal(cancel.ui.cloudAccounts.children.length,0);
assert.ok(!cancel.ui.cloudAction.hidden);
const waiting=await page({responses:{status:{state:'authorizing',flowId},cancel:ready}});
await waiting.ui.cloudCancel.onclick();
assert.deepEqual(waiting.cloud().at(-1).body,{flowId});
const stale=await page({responses:{status:select,select:{state:'blocked',stage:'stale'}}});
await stale.ui.cloudAccounts.children[0].onclick();
await stale.ui.cloudAction.onclick();
assert.deepEqual(stale.cloud().map(x=>x.path),['/cloud/status','/cloud/select','/cloud/status']);
for(const phase of ['existing','partial','deployed_unverified']){
 const p=await page({responses:{status:{state:phase,revokeFailed:true}}});
 assert.ok(!p.ui.cloudWarning.hidden);
 assert.ok(p.ui.cloudAction.hidden&&p.ui.cloudCancel.hidden);
 assert.equal(p.ui.mode.textContent,'前台')
}
const opaque=await page({hash:callback,tab:newTab(),responses:{status:ready}});
assert.doesNotMatch(opaque.text(),/do-not-render/);
await opaque.ui.cloudAction.onclick();
assert.deepEqual(opaque.cloud().map(x=>x.path),['/cloud/finish','/cloud/status']);
let resolve;
const late=await page({responses:{status:ready,start:()=>new Promise(r=>{resolve=r})}});
const first=late.ui.cloudAction.onclick();
await late.ui.pause.onclick();
resolve(Response.json(start));
await first;
assert.equal(late.nav.length,0);
assert.equal(late.ui.cloudPanel.hidden,true);
console.log('OK: account selection, cancel, ambiguous state, revocation warning and late response after pause');
