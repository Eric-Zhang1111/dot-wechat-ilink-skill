// No live requests. Test every attempted mutation and the real timer module.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {provisionReceiver} from '../assets/provision.mjs';

globalThis.fetch = () => assert.fail('Unexpected network access');
const accountId = 'a'.repeat(32), id = 'b'.repeat(32);
const origin = 'https://demo.example.chatgpt.site', name = 'dot-ilink-8bc1e99f0e';
const service = 'synthetic-site-secret-only', token = 'synthetic-cloudflare-grant';
const source = readFileSync(new URL('../assets/timer.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n');
const fixture = {token,accountId,name,origin,service,source};
const worker = {id,name,subdomain:{enabled:false,previews_enabled:false},deployed_on:null};
const version = {id:'2ae3c69f-1aab-42ea-8f7a-5b3c7ce9ad23',bindings:[
  {name:'SITE_SERVICE',type:'secret_text'}, {name:'SITE_ORIGIN',type:'plain_text',text:origin}
]};
const current = {...worker,deployed_on:'2026-12-29T00:00:00Z'};
const cron = [{cron:'* * * * *'}];
const root = 'https://api.cloudflare.com/client/v4/accounts/'+accountId+'/workers/';
const schedule = 'scripts/'+name+'/schedules';
const plan = [
  ['worker_create','POST','workers',worker],
  ['worker_version','POST','workers/'+id+'/versions?deploy=true',version],
  ['cron_check','GET',schedule,{schedules:[]}],
  ['worker_verify','GET','workers/'+id,current],
  ['cron_create','PUT',schedule, {schedules:cron}],
  ['cron_verify','GET',schedule, {schedules:cron}]
];

async function check({change={}, fail=-1, error, expected}={}) {
  const calls=[];
  const actual = await provisionReceiver({...fixture,...change}, async (url,opts)=>{
    const i=calls.push({url,opts})-1;
    if (i===fail) return error();
    return Response.json({success:true,result:plan[i][3],errors:[]});
  });
  const count = expected?.state==='blocked' && fail===-1 ? 0 : fail===-1 ? plan.length : fail+1;
  assert.equal(calls.length,count);
  assert.deepEqual(actual,expected ?? {state:'deployed_unverified'});
  for (const secret of [service,token,origin,name,accountId,id]) assert.ok(!JSON.stringify(actual).includes(secret));
  for (const [i,{url,opts}] of calls.entries()) {
    const [,method,path] = plan[i];
    assert.equal(url,root+path);
    assert.equal(opts.method,method);
    assert.equal(opts.redirect,'error');
    assert.ok(opts.signal instanceof AbortSignal);
    assert.equal(opts.headers.Authorization,'Bearer '+token);
    assert.ok(!JSON.stringify(opts.headers).includes(service));
    assert.ok(!url.includes(service) && !url.includes(token));
    if (method==='GET') { assert.equal(opts.body,undefined); continue; }
    assert.equal(opts.headers['Content-Type'],'application/json');
    assert.ok(!opts.body.includes(token));
    const data = JSON.parse(opts.body);
    if (i===0) {
      assert.deepEqual(data,{name,subdomain:worker.subdomain,logpush:false,observability:{enabled:false}});
    } else if (i===1) {
      assert.deepEqual(data,{main_module:'timer.mjs',compatibility_date:'2026-12-22',
        modules:[{name:'timer.mjs',content_type:'application/javascript+module',content_base64:Buffer.from(source).toString('base64')}],
        bindings:[{name:'SITE_ORIGIN',type:'plain_text',text:origin},{name:'SITE_SERVICE',type:'secret_text',text:service}]});
    } else assert.deepEqual(data,cron);
  }
}

await check();
await check({change:{source:source.replaceAll('\n','\r\n')}});
for (const change of [{name:'unrelated'}, {name:name+'/../../'}, {accountId:'../other'},
  {origin:'https://evil.test'}, {origin:origin+'/'}, {origin:origin+'.evil.test'}, {origin:'https://user@'+origin.slice(8)},
  {token:service},{token:'x'},{token:token+'\r\n'},{service:'missing'}])
  await check({change,expected:{state:'blocked',stage:'input'}});
for (const altered of [null, '',source+'/* changed */'])
  await check({change:{source:altered},expected:{state:'blocked',stage:'timer_source'}});

const rejected = (status,code=7003) => ()=>Response.json({success:false,result:null,
  errors:[{code,message:service+token}]},{status});
for (const [status,code,state] of [[409,10040,'existing'],[409,7003,'partial'],
  [400,10040,'blocked'],[403,7003,'blocked'],[500,7003,'partial']])
  await check({fail:0,error:rejected(status,code),expected:{state,stage:'worker_create',http:status}});

for (const [fail,[stage]] of plan.entries()) {
  await check({fail,error:()=>{throw Error(token+service);},expected:{state:'partial',stage}});
  await check({fail,error:()=>new Response(service+token),expected:{state:'partial',stage,http:200}});
  await check({fail,error:rejected(503),expected:{state:'partial',stage,http:503}});
  await check({fail,error:()=>Response.redirect('https://example.invalid'),expected:{state:'partial',stage,http:302}});
}

for (const [fail,result] of [
  [0,{...worker,name:'somebody-else'}], [0,{...worker,id:'../other'}],
  [0,{...worker,subdomain:{enabled:false,previews_enabled:true}}],
  [0,{...worker,subdomain:{enabled:true,previews_enabled:false}}],
  [0,{...worker,references:{domains:[{}]}}], [0,current],
  [1,{...version,bindings:[version.bindings[1]]}],
  [1,{...version,bindings:[{name:'SITE_SERVICE',type:'plain_text'},version.bindings[1]]}],
  [1,{...version,bindings:[version.bindings[0],{...version.bindings[1],text:'https://other.chatgpt.site'}]}],
  [2,{}],[2,{schedules:cron}],
  [3,{...current,id:'c'.repeat(32)}], [3,{...current,name:'renamed'}], [3,worker],
  [3,{...current,subdomain:{enabled:false,previews_enabled:true}}],
  [5,{schedules:[]}],[5,{schedules:[...cron,...cron]}],[5,{schedules:[{cron:'0 * * * *'}]}]
]) await check({fail,error:()=>Response.json({success:true,result}),
  expected:{state:'partial',stage:plan[fail][0],http:200}});
console.log('OK: terminal-free Worker creation, pinned code, private bindings, conflict handling, cron verification and redacted failures');
