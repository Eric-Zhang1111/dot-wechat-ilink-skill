// Local fixtures only. Exercise the supported read-only service route and CLI.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {doctor} from './doctor.mjs';

const now=1800000000000;
const secret='sample-credential-test-only';
const origin='https://fixture-owner.example.chatgpt.site';
const site={
  id:'s1',current_user_role:'owner',status:'active',access_mode:'custom',
  current_live_url:origin,platform_live_url:origin,siwc_bypass_bearer_token:secret,
  access_policy:{
    project_id:'s1',access_mode:'custom',allowed_account_user_ids:['u1'],
    allowed_users:[{account_user_id:'u1',role:'owner',is_external:false}],
    allowed_editors:[],allowed_groups:[],allowed_workspace_group_ids:[],
    allowed_tenant_group_ids:[],external_visitor_count:0
  }
};
const status={available:true,bound:true,subscribed:true,paused:false,error:null,timer:now-900,poll:now-900};
const clean=value=>{
  const text=JSON.stringify(value);
  for (const privateData of [secret,origin,'fixture-author','fixture-private-text','fixture-private-receiver'])
    assert.ok(!text.includes(privateData));
};
let calls=0;
const noNetwork=()=>{calls++;throw Error('Unexpected request');};
globalThis.fetch=noNetwork;
const anonymous=await doctor();
assert.equal(anonymous.source,'local');
assert.deepEqual(anonymous.local,{node:true,files:true});
assert.equal(anonymous.receiver,null);
assert.ok(anonymous.missing.includes('inspect_site'));
assert.match(anonymous.prompt,/基础/);
assert.ok(anonymous.prompt.includes('/tree/v1.8.0 '));
const offline=async (change={},mode='basic',taskVerified=true)=>{
  const data=await doctor({status:{...status,...change},mode,taskVerified},{now});
  clean(data);
  assert.equal(data.source,'snapshot');
  assert.equal(data.steps.length,data.missing.length);
  assert.ok(data.steps.every(s=>typeof s==='string'&&s.length));
  return data;
};
assert.deepEqual((await offline()).missing,['verify_reply']);
assert.deepEqual((await offline({replyQueue:{uncertain:1,exhausted:2,opened:1,body:secret}})).missing,
  ['confirm_send','check_pending','check_task']);
assert.deepEqual((await offline({replyQueue:{uncertain:secret,exhausted:0,notified:1}})).missing,
  ['check_task']);
assert.deepEqual((await offline({replyQueue:{waiting:1,sending:1}})).missing,['wait_progress']);
assert.deepEqual((await offline({},'cloud')).missing,['verify_background','verify_reply']);
assert.deepEqual((await offline({timer:0})).missing,['keep_open','verify_reply']);
assert.deepEqual((await offline({timer:0},'cloud')).missing,['inspect_receiver']);
assert.deepEqual((await offline({timer:0,schedule:now-1500},'cloud')).missing,['inspect_schedule']);
assert.deepEqual((await offline({timer:0,replyQueue:{blocked:1}},'cloud')).missing,['check_pending']);
assert.deepEqual((await offline({timer:0,pending:1},'cloud')).missing,['wait_progress']);
assert.deepEqual((await offline({timer:0,replyQueue:{},pending:1},'cloud')).missing,['wait_progress']);
assert.deepEqual((await offline({timer:0,replyQueue:{},uncertain:1},'cloud')).missing,['confirm_send']);
assert.deepEqual((await offline({timer:0,uncertain:1},'cloud')).missing,['confirm_send']);
assert.deepEqual((await offline({timer:0,poll:0})).missing,['wait_poll','verify_reply']);
assert.deepEqual((await offline({timer:now-131000},'cloud')).missing,['check_receiver']);
assert.deepEqual((await offline({paused:true})).missing,['resume']);
assert.deepEqual((await offline({paused:true,error:'expired'})).missing,['reconnect']);
assert.deepEqual((await offline({delivery:403})).missing,['check_callback']);
assert.deepEqual((await offline({receiver:{state:'delivery_error',action:secret}})).missing,['check_callback']);
assert.deepEqual((await offline({receiver:{state:'queue_full'}})).missing,['review_inbox']);
assert.deepEqual((await offline({receiver:{subscriptionUntil:now-1}})).missing,['check_subscription']);
assert.deepEqual((await offline({bound:false,subscribed:false},'basic',false)).missing,
  ['verify_task','check_subscription','bind']);
assert.deepEqual((await offline({error:secret,who:'fixture-author',messages:[{body:'fixture-private-text'}]}))
  .missing,['check_wechat']);
const report=await doctor({site,taskVerified:true,mode:'cloud'},{
  check:true,now,
  send:async (url,opts)=>{
    calls++;
    assert.equal(url,origin+'/health');
    assert.equal(opts.method,'POST');
    assert.equal(opts.redirect,'error');
    assert.ok(opts.signal);
    assert.deepEqual(opts.headers,{'X-Dot-Timer':'1','OAI-Sites-Authorization':'Bearer '+secret});
    assert.equal(opts.body,undefined);
    return Response.json({...status,hidden:secret,receiver:{action:'fixture-private-receiver'}});
  }
});
assert.equal(calls,1);
assert.equal(report.source,'health');
assert.equal(report.receiver.state,'recent');
assert.match(report.prompt,/进阶/);
clean(report);

function rejected(data,code,send=noNetwork) {
  return assert.rejects(doctor(data,{check:true,now,send}),err=>{
    clean([err.message,err.stack]);
    return err.message===code;
  });
}
for(const mutate of [
  s=>s.access_mode='public',s=>s.current_user_role='editor',s=>s.status='disabled',
  s=>s.access_policy.allowed_users.push({role:'viewer'}),s=>s.access_policy.allowed_editors.push({}),
  s=>s.access_policy.external_visitor_count++,s=>s.access_policy.allowed_groups.push('g'),
  s=>s.access_policy.allowed_workspace_group_ids.push('w'),s=>s.access_policy.allowed_tenant_group_ids.push('t'),
  s=>s.access_policy.project_id='other',s=>s.current_live_url='https://elsewhere.chatgpt.site',
  s=>s.current_live_url=s.platform_live_url=origin+'/unsafe',
  s=>s.current_live_url=s.platform_live_url=origin+'.untrusted.test'
]){
  const copy=structuredClone(site);
  mutate(copy);
  await rejected({site:copy},'owner_private_site_required');
}
for (const token of ['',null,'short',secret+'\nHeader'])
  await rejected({site:{...site,siwc_bypass_bearer_token:token}},'protected_credential_required');
await rejected({site,mode:secret},'invalid_input');
assert.equal(calls,1);
for(const [http,code] of [[403,'health_access_denied'],[401,'health_access_denied'],[302,'health_http_error'],
  [503,'health_http_error'],[200,'health_invalid']])
  await rejected({site},code,()=>new Response(secret,{status:http}));
for(const patch of [{available:false},{poll:'1'},{timer:-1},{paused:null},{error:{}},{bound:1}])
  await rejected({site},'health_invalid',()=>Response.json({...status,...patch,extra:secret}));
await rejected({site},'health_unreachable',()=>{throw Error(secret)});
await rejected({site},'health_timeout',()=>{throw Object.assign(Error(secret),{name:'TimeoutError'})});

const cli=fileURLToPath(new URL('./doctor.mjs',import.meta.url));
function invoke(args,input='',expected=0) {
  const result=spawnSync(process.execPath,[cli,...args],{input,encoding:'utf8',timeout:15000});
  clean([result.stdout,result.stderr]);
  assert.equal(result.status,expected);
  return JSON.parse(expected ? result.stderr : result.stdout);
}
assert.equal(invoke([],secret).source,'local');
assert.equal(invoke(['--offline'],JSON.stringify({mode:'cloud',status:{...status,timer:0,error:secret}}))
  .receiver.state,'poll_error');
assert.equal(invoke(['--offline'],secret,1).error,'invalid_input');
assert.equal(invoke(['--check'],'{}',1).error,'owner_private_site_required');
assert.equal(invoke(['--deploy'],secret,1).error,'usage');
console.log('OK: local setup, snapshot diagnosis, protected /health, owner policy, CLI and redaction');
