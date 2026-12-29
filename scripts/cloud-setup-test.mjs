// No real accounts, network or credentials. The old installer is read-only.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {setup,privateOrigin} from './cloud-setup.mjs';

const origin = 'https://demo.example.chatgpt.site';
const fixture = {
  site: {
    id:'s1',current_user_role:'owner',status:'active',access_mode:'custom',
    current_live_url:origin,platform_live_url:origin,
    access_policy:{
      project_id:'s1',access_mode:'custom',allowed_account_user_ids:['u1'],
      allowed_users:[{account_user_id:'u1',role:'owner',is_external:false}],
      allowed_editors:[],allowed_groups:[],allowed_workspace_group_ids:[],
      allowed_tenant_group_ids:[],external_visitor_count:0
    }
  },
  status:{bound:true,subscribed:true,paused:false,error:null,timer:0},
  taskVerified:true
};
const blocked = /Legacy deployment is disabled/;
let touches=0;
function forbidden() { touches++;throw Error('unexpected access'); }
globalThis.fetch=forbidden;
const options={deploy:true,get run(){return forbidden();},get health(){return forbidden();}};
await assert.rejects(setup(new Proxy({}, {get:forbidden}), options),blocked);
await assert.rejects(setup(null, {deploy:true}),blocked);
await assert.rejects(setup({...fixture,allowServiceSecret:true}, {deploy:true,run:forbidden}),blocked);

const guarded = structuredClone(fixture);
Object.defineProperty(guarded.site,'siwc_bypass_bearer_token',{get:forbidden});
Object.defineProperty(guarded,'accountId',{get:forbidden});
Object.defineProperty(guarded,'allowServiceSecret',{get:forbidden});
assert.equal(privateOrigin(guarded.site),origin);
assert.deepEqual(await setup(guarded,{deploy:false,run:forbidden,health:forbidden}),{state:'inspection_only'});
assert.equal(touches,0);

for (const edit of [
  i=>i.site.current_user_role='editor',i=>i.site.access_mode='public',
  i=>i.site.access_policy.allowed_account_user_ids.push('u2'),
  i=>i.site.access_policy.allowed_editors.push({}),i=>i.site.access_policy.external_visitor_count++,
  i=>i.site.access_policy.project_id='other',i=>i.site.current_live_url='https://other.chatgpt.site',
  i=>i.status.bound=false,i=>i.status.subscribed=false,i=>i.status.paused=true,
  i=>i.status.error='expired',i=>i.status.timer=-1,i=>i.taskVerified=false
]) {
  const snapshot=structuredClone(fixture);
  edit(snapshot);
  await assert.rejects(setup(snapshot));
}
const inspect=(status,scheduleInactive)=>setup({...fixture,status:{...fixture.status,...status},scheduleInactive});
const at=2_000_000;
const scheduled=age=>({schedule:at-age,receiver:{checkedAt:at}});
const old=scheduled(130_001);
assert.deepEqual(await inspect({timer:1}),{state:'existing'});
for (const status of [scheduled(130_000),scheduled(-1),{schedule:1},{schedule:'0'},{schedule:-1}])
  assert.deepEqual(await inspect(status,true),{state:'inspect_schedule'});
for (const flag of [undefined,'yes',false])
  assert.deepEqual(await inspect(old,flag),{state:'inspect_schedule'});
assert.deepEqual(await inspect(old,true),{state:'inspection_only'});

const path=fileURLToPath(new URL('./cloud-setup.mjs',import.meta.url));
// Leave stdin open with no bytes. Waiting for, parsing or draining input would
// block until timeout, even if the result would ultimately be an error.
const child=spawn(process.execPath,[path,'--deploy'],{stdio:'pipe',timeout:5000});
let stderr='',stdout='';
child.stderr.on('data',buf=>stderr+=buf);
child.stdout.on('data',buf=>stdout+=buf);
const [code,signal]=await once(child,'close');
assert.equal(signal,null);
assert.equal(code,1);
assert.equal(stdout,'');
assert.match(stderr,blocked);

const cli=(args,input)=>spawnSync(process.execPath,[path,...args],{encoding:'utf8',input,timeout:5000});
const invalid=cli(['--check','--deploy'],'malformed private input');
assert.equal(invalid.status,1);
assert.equal(invalid.stdout,'');
assert.match(invalid.stderr,blocked);
assert.ok(!invalid.stderr.includes('malformed'));
for (const args of [[],['--check']]) {
  const result=cli(args,JSON.stringify(fixture));
  assert.equal(result.status,0);
  assert.equal(result.stderr,'');
  assert.deepEqual(JSON.parse(result.stdout),{state:'inspection_only'});
}
assert.equal(touches,0);
console.log('OK: legacy deployment disabled before stdin and all adapters, offline status inspection only');
