// Synthetic Sites snapshots. No online lookup, write, deployment or real secrets.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {cloudConfig} from './cloud-config.mjs';
import {receiverHealth} from '../assets/health.mjs';

const projectId='demo', origin='https://demo.example.chatgpt.site', caller='owner-demo';
const service='fake-site-service-ONLY', clientId='test-client.example', now=Date.now();
const entries=[{key:'BRIDGE_KEY',is_secret:true,value:null},{key:'OTHER',is_secret:false,value:'untouched'}];
const sample={
  projectId,clientId,privateVerified:true,taskVerified:true,ownerApproved:true,noOtherReceiver:true,
  site:{
    id:projectId,current_user_role:'owner',access_mode:'custom',status:'active',
    platform_live_url:origin+'/',current_live_url:origin+'/',siwc_bypass_bearer_token:service,
    source_repository_credential:{token:'DO-NOT-COPY'},
    access_policy:{project_id:projectId,access_mode:'custom',allowed_account_user_ids:[caller],
      allowed_users:[{role:'owner',account_user_id:caller,is_external:false}],allowed_editors:[],
      allowed_groups:[],allowed_workspace_group_ids:[],allowed_tenant_group_ids:[],external_visitor_count:0}
  },
  environment:{project_id:projectId,revision:3,entries},
  status:{bound:false,subscribed:true,subscriptionCheck:{stage:'verified'},pending:0,uncertain:0,
    paused:false,error:null,timer:0,timerSource:null,schedule:0,
    receiver:receiverHealth({sub:{until:now+600000}},now)}
};
const names=['CLOUD_SITE_SERVICE','CLOUD_SITE_ORIGIN','CF_OAUTH_CLIENT_ID','CF_OAUTH_REDIRECT_URI'];
const external='https://auth.example.org/cloud-return';
const expected = redirect=>({project_id:projectId,set_values:[service,origin,clientId,redirect]
  .map((value,i)=>({key:names[i],value,is_secret:true}))});
for (const bound of [false,true]) {
  for (const redirectUri of [undefined,origin+'/',external]) {
    const input=structuredClone(sample);
    input.status.bound=bound;
    if (bound) {
      input.status.receiver=receiverHealth({login:{},poll:now-20,sub:{until:now+600000}},now);
      input.site.current_live_url=input.site.platform_live_url=origin;
    }
    if (redirectUri) input.redirectUri=redirectUri;
    const before=structuredClone(input);
    const result=cloudConfig(input);
    assert.deepEqual(result,expected(redirectUri??origin+'/'));
    assert.deepEqual(input,before);
  }
}

// Same code works in an ECMAScript-only isolate. The return value is a
// transient tool argument, never a site config file or an executable command.
const src=readFileSync(new URL('./cloud-config.mjs',import.meta.url),'utf8');
assert.doesNotMatch(src,/\b(?:console\.|fetch\(|process\.|import\s|require\(|globalThis\.)/);
const restricted=runInNewContext(src.replaceAll('export ','')+'\ncloudConfig',Object.create(null));
assert.deepEqual(structuredClone(restricted(sample)),expected(origin+'/'));

function refuses(reason,edit) {
  const input=structuredClone(sample);
  edit(input);
  if (!['service','input'].includes(reason)) {
    Object.defineProperty(input.site,'siwc_bypass_bearer_token',{get(){ throw Error(service); }});
  }
  assert.throws(()=>cloudConfig(input),e=>e.message==='cloud_config_'+reason &&
    !e.stack.includes(service) && !e.stack.includes('DO-NOT-COPY'));
}
for(const key of ['privateVerified','taskVerified','ownerApproved','noOtherReceiver']){
  for(const value of [false,undefined,'true',1]) refuses('consent',i=>i[key]=value);
}
for(const edit of [i=>i.projectId='other',i=>i.site.id='other',i=>i.environment.project_id='other',
  i=>i.site.access_policy.project_id='other']) refuses('project',edit);
for(const edit of [s=>s.status='suspended',s=>s.current_user_role='editor',s=>s.access_mode='public',
  s=>s.access_policy.access_mode='workspace_all',s=>s.access_policy.allowed_users[0].role='editor',
  s=>s.access_policy.allowed_users[0].is_external=true,s=>s.access_policy.allowed_users[0].pending=true,
  s=>s.access_policy.allowed_account_user_ids=[caller,'x'],s=>s.access_policy.allowed_account_user_ids=['x'],
  s=>s.access_policy.allowed_users.push({role:'viewer'}),s=>s.access_policy.external_visitor_count=1,
  s=>delete s.access_policy.allowed_editors]) refuses('private',i=>edit(i.site));
for(const key of ['allowed_editors','allowed_groups','allowed_workspace_group_ids','allowed_tenant_group_ids'])
  refuses('private',i=>i.site.access_policy[key].push('x'));
refuses('origin',i=>i.site.current_live_url='https://other.chatgpt.site');
for(const url of ['https://other.test','https://u@demo.chatgpt.site','https://demo.chatgpt.site.test',
  origin+'/x',origin+'?x',origin+'#x',origin+':443','http://demo.chatgpt.site','https://-bad.chatgpt.site'])
  refuses('origin',i=>i.site.current_live_url=i.site.platform_live_url=url);
for(const uri of [null,'https://example.org/',external+'?secret',external+'#extra',
  'https://u@example.org/cloud-return','http://example.org/cloud-return','https://example.org:123/cloud-return'])
  refuses('oauth',i=>i.redirectUri=uri);
for(const value of [null,'','bad id',clientId+'?x',clientId+'\n'])
  refuses('oauth',i=>i.clientId=value);
for(const change of [{bound:null},{subscribed:false},{subscriptionCheck:null},{pending:1},{uncertain:1},
  {paused:true},{error:'expired'},{timer:1},{timerSource:'worker'},{schedule:1},{schedule:undefined}])
  refuses('status',i=>Object.assign(i.status,change));
for(const change of [{checkedAt:now-180000},{checkedAt:now+50000},{subscriptionUntil:now-1},
  {timerAt:1},{background:'recent'},{state:'delivery_error'},{state:'waiting'}]) refuses('status',i=>Object.assign(i.status.receiver,change));
refuses('environment',i=>delete i.environment.entries);
refuses('environment',i=>delete i.environment.revision);
refuses('environment',i=>i.environment.entries.push(i.environment.entries[0]));
refuses('bridge',i=>i.environment.entries=[]);
refuses('bridge',i=>i.environment.entries[0].is_secret=false);
for(const key of names) refuses('partial',i=>i.environment.entries.push({key,is_secret:true,value:null}));
for(const allSecrets of [true,false]) refuses(allSecrets?'exists':'partial',i=>{
  i.environment.entries.push(...names.map(key=>({key,is_secret:allSecrets,value:null})));
});
for(const value of [null,'','short',service+'\n','bad value with blanks'])
  refuses('service',i=>i.site.siwc_bypass_bearer_token=value);
refuses('input',i=>Object.defineProperty(i.site,'siwc_bypass_bearer_token',{get(){throw Error(service);}}));
console.log('OK: terminal-free owner-only Site secret handoff before and after QR, no clobber or disclosure');

const enable=runInNewContext(src.replaceAll('export ','')+'\nenableCloud',Object.create(null));
const plan={clientId,projectId,versionId:'v2',commitSha:'a'.repeat(40),ownerApproved:true,taskVerified:true,
  privateVerified:true,noOtherReceiver:true,republishApproved:true};
async function attempt(fault='',options=plan){
  let writes=0,publishes=0;
  const active={...sample.site,latest_version_number:2};
  const saved={project_id:projectId,revision:4,entries:[...entries,...names.map(key=>({key,is_secret:true,value:null}))]};
  const deployment={id:'old',project_id:projectId,version_id:'v2',env_set_revision:3,type:'publish',
    status:'succeeded',url:origin,has_mcp:true};
  const result=await enable(options,{
    async get_site_version(){return {id:'v2',project_id:projectId,deployment_id:'old',version_number:2,
      source:{commit_sha:fault==='sha'?'wrong':plan.commitSha}}},
    async get_deployment_status(){return deployment},
    async get_site(){return writes && fault==='shared'?{...active,access_mode:'public'}:active},
    async wechat_status(){return {...sample.status,version:fault==='version'?'1.8.0':'2.0.0-alpha.1'}},
    async get_environment_variables(){
      if(!writes)return sample.environment;
      return fault==='revision'?{...saved,revision:5}:saved;
    },
    async update_environment_variables(args){
      writes++;
      assert.deepEqual(structuredClone(args),expected(origin+'/'));
      if(fault==='lost')throw Error(service);
      return saved;
    },
    async deploy_private_site_version(args){
      publishes++;
      assert.deepEqual(structuredClone(args),{project_id:projectId,version_id:'v2'});
      if(fault==='publish')throw Error(service);
      return {...deployment,id:'new',env_set_revision:4,status:fault==='pending'?'pending':'succeeded'};
    }
  });
  assert.ok(!JSON.stringify(result).includes(service));
  return [result.state,writes,publishes];
}
assert.deepEqual(await attempt(),['verify_private_site',1,1]);
assert.deepEqual(await attempt('pending'),['wait_for_private_site',1,1]);
for(const cause of ['version','sha'])assert.deepEqual(await attempt(cause),['blocked',0,0]);
for(const cause of ['shared','revision','lost'])assert.deepEqual(await attempt(cause),['inspect',1,0]);
assert.deepEqual(await attempt('publish'),['inspect',1,1]);
assert.deepEqual(await attempt('',{...plan,republishApproved:false}),['blocked',0,0]);
console.log('OK: no-shell setup orchestrator, exact saved version, rotated revision, permission loss and uncertain write');
