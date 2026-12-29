// No Site login, credentials, browser or network. Change known fingerprints
// only in an isolated installer copy as in install-test.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {connect} from './connect.mjs';
import {bundle} from './bundle.mjs';

globalThis.fetch=()=>{throw Error('unexpected_network')};
const root=fileURLToPath(new URL('..',import.meta.url));
const now=1800000000000;
const version=bundle().match(/\bVER='([^']+)'/)[1];
const status={version,bound:true,paused:false,subscribed:true,error:null,
  timer:0,poll:now-100,receiver:{checkedAt:now},subscriptionCheck:{stage:'verified'}};
const existing={ownerVerified:true,originalDot:true,site:'existing',task:'matching',status};
const unbound={...status,bound:false,poll:0};
const inactive={...unbound,subscribed:false,subscriptionCheck:null};
const earlier={...status,version:'1.1.0'};
const cloud={...existing,mode:'cloud',status:{...status,timer:now-200}};
const fake='fixture-private-data';
let cases=0;
async function check(name,input,operation='connect'){
  const result=await connect(input,{now,operation});
  assert.equal(result.next,name);
  assert.ok(result.instruction?.length);
  assert(!JSON.stringify(result).includes(fake));
  cases++;
}
await check('inspect_site',{});
for(const [name,delta] of [
  ['original_dot',{originalDot:false}],['owner',{ownerVerified:false}],
  ['inspect_task',{task:undefined}],['reconcile',{task:'conflict'}],
  ['reconcile',{task:'absent'}],['manual',{manualOnly:true}],
  ['inspect_status',{status:undefined}],['bind',{status:unbound}],
  ['verify_reply',{status:earlier}],['basic_ready',{replyVerified:true}],
  ['reconcile',{status:inactive}],['subscribe_once',{task:'absent',status:inactive}],
  ['reconcile',{task:'absent',status:{...inactive,subscriptionCheck:{stage:'failed'}}}],
  ['probe_background',{mode:'cloud',replyVerified:true,backgroundVerified:true}],
  ['inspect_schedule',{mode:'cloud',status:{...status,schedule:now-700000}}],
  ['probe_background',{mode:'cloud',status:{...status,schedule:now-700000},scheduleInactive:true}],
  ['checkout_new',{site:'starter',task:'absent',status:undefined}],
  ['register_site',{site:'absent',task:'absent',status:undefined}]
])await check(name,{...existing,...delta});
for(const [name,patch] of [
  ['resume',{paused:true}],['reconnect',{error:'expired'}],['reconnect',{paused:true,error:'expired'}],['reconcile',{subscriptionCheck:null}],
  ['check_wechat',{error:fake}],['review_inbox',{error:'full'}],
  ['wait_poll',{poll:0}],['check_callback',{delivery:500}],
  ['check_receiver',{timer:now-140000}],
  ['reconcile',{receiver:{checkedAt:now,subscriptionUntil:now-1}}],
  ['reconcile',{subscriptionCheck:{stage:'error'}}],
  ['inspect_status',{receiver:{checkedAt:now-130001}}],
  ['inspect_status',{receiver:{checkedAt:now+7000}}],
  ['inspect_status',{timer:fake}],
  ['check_task',{replyQueue:{opened:1}}],['wait_progress',{pending:1}],
  ['confirm_send',{uncertain:1}],['confirm_send',{replyQueue:{uncertain:1}}],
  ['check_pending',{replyQueue:{exhausted:1}}],
  ['verify_reply',{notifications:{topics:[fake]},messages:[{text:fake}],version:fake}]
])await check(name,{...existing,status:{...status,...patch}});
for(const state of ['unavailable','ready','choose_account','authorizing','partial','deployed_unverified','blocked','deploying']){
  const expected=state==='unavailable'?'probe_background':['ready','authorizing','choose_account'].includes(state)?'browser_setup':'inspect_cloud';
  await check(expected,{...existing,mode:'cloud',status:{...status,cloudSetup:{state}}});
}
await check('verify_background',cloud);
await check('verify_reply',{...cloud,backgroundVerified:true});
await check('cloud_ready',{...cloud,backgroundVerified:true,replyVerified:true});
await check('checkout_upgrade',{...existing,status:earlier},'upgrade');
await check('verify_upgrade',existing,'upgrade');
await check('upgrade_ready',{...existing,upgradeVerified:true},'upgrade');
await check('connected_ready',{...cloud,mode:'basic',replyVerified:true});
const verified={...existing,mode:'cloud',scheduleVerified:true,status:{...status,timerSource:null,schedule:now-200}};
await check('verify_reply',verified);
await check('scheduled_ready',{...verified,replyVerified:true});
await check('inspect_schedule',{...verified,status:{...verified.status,schedule:0}});
await check('inspect_schedule',{...verified,status:cloud.status});
await assert.rejects(connect({...verified,scheduleInactive:true}),/invalid_input/);
await assert.rejects(connect({...verified,backgroundVerified:true}),/invalid_input/);
await check('reconcile',{...existing,status:inactive,task:'absent',upgradeVerified:true},'upgrade');
for(const input of [null,[],{site:fake},{token:fake},{mode:fake},{ownerVerified:'true'}])
  await assert.rejects(connect(input),/invalid_input/);

const tmp=fs.mkdtempSync(join(tmpdir(),'wechat-connect-'));
const site=join(tmp,'local');
const starter='// isolated starter';
const builder='#!/bin/sh\nexit 1';
const previous='// known offline release';
const digest=s=>createHash('sha256').update(s).digest('hex');
const put=(path,data)=>fs.writeFileSync(join(site,path),data);
const get=path=>fs.readFileSync(join(site,path),'utf8');
const entry='worker/index.js',manifest='.openai/hosting.json';
const fresh={site:'starter',ownerVerified:true,originalDot:true,task:'absent'};
const prior={...existing,status:earlier};
function run(name,input,args=[],ok=true){
  const refreshed=structuredClone(input);
  if(refreshed?.status?.receiver)refreshed.status.receiver.checkedAt=Date.now();
  const proc=spawnSync(process.execPath,[join(tmp,'scripts/connect.mjs'),...args],{
    input:typeof input==='string'?input:JSON.stringify(refreshed),timeout:15000,encoding:'utf8'
  });
  const raw=proc.stdout+proc.stderr;
  assert(!raw.includes(tmp)&&!raw.includes(fake));
  assert.equal(proc.status,ok?0:1,raw);
  const result=JSON.parse(raw);
  assert.equal(result.next??result.error,name);
  cases++;
  return result;
}
try{
  for(const sub of ['assets','scripts','references','local','local/.openai','local/worker','local/scripts'])
    fs.mkdirSync(join(tmp,sub));
  for(const dir of ['assets','scripts','references']){
    for(const name of fs.readdirSync(join(root,dir))){
      if(dir==='scripts'&&!['connect','doctor','cloud-setup','install','prepare','bundle','timer-config'].includes(name.replace(/\.mjs$/,'')))continue;
      if(dir==='references'&&!/^qr-(mit|apache)\.txt$/.test(name))continue;
      if(dir==='assets'&&!/\.(mjs|html|sql)$/.test(name))continue;
      fs.copyFileSync(join(root,dir,name),join(tmp,dir,name));
    }
  }
  const stagedBundle=(await import(pathToFileURL(join(tmp,'scripts/bundle.mjs')).href)).bundle();
  const installer=join(tmp,'scripts/install.mjs');
  fs.writeFileSync(installer,fs.readFileSync(installer,'utf8')
    .replace(/const starter='[0-9a-f]{64}';/,"const starter='"+digest(starter)+"';")
    .replace(/const builder='[0-9a-f]{64}';/,"const builder='"+digest(builder)+"';")
    .replace(/\['[0-9a-f]{64}','1\.1\.0'\]/,"['"+digest(previous)+"','1.1.0']"));
  put(entry,starter);
  put(manifest,JSON.stringify({project_id:fake}));
  put('scripts/build.sh',builder);
  const create=[site,'--new'],upgrade=[site,'--upgrade'],apply=[...upgrade,'--apply'];
  run('inspect_site','');
  run('invalid_input','{'+fake,[],false);
  run('invalid_input',' '.repeat(32769),[],false);
  run('usage',{},['--force'],false);
  run('invalid_input',fresh,[site,'--apply'],false);
  run('invalid_input',fresh,['relative','--new'],false);
  run('usage',fresh,[...create,'--upgrade'],false);
  run('owner',{...fresh,ownerVerified:false},[...create,'--apply'],false);
  assert.equal(run('plan',fresh,create).source.applied,false);
  assert.equal(get(entry),starter);
  assert(run('publish_new',fresh,[...create,'--apply']).source.applied);
  assert.equal(digest(get(entry)),digest(stagedBundle));
  assert.equal(run('check_publication',fresh,[...create,'--apply']).source.applied,false);
  put(entry,previous);
  const config=get(manifest),build=get('scripts/build.sh'),schema=get('drizzle/0000_bridge.sql');
  run('confirm_source',fresh,[...create,'--apply'],false);
  run('confirm_source',existing,apply,false);
  run('inspect_task',{...prior,task:'unknown'},apply,false);
  run('resume',{...prior,status:{...earlier,paused:true}},apply,false);
  run('reconcile',{...prior,task:'absent'},apply,false);
  assert.deepEqual(run('plan',prior,upgrade).source.files,[entry]);
  assert.equal(get(entry),previous);
  assert(run('publish_upgrade',prior,apply).source.applied);
  assert.equal(digest(get(entry)),digest(stagedBundle));
  assert.equal(get(manifest),config);
  assert.equal(get('scripts/build.sh'),build);
  assert.equal(get('drizzle/0000_bridge.sql'),schema);
  assert.equal(run('check_publication',prior,apply).source.applied,false);
  assert.equal(run('verify_upgrade',existing,apply).source.applied,false);
  put(entry,previous+fake);
  run('confirm_source',prior,apply,false);
  assert.equal(get(entry),previous+fake);
  console.log('OK:',cases,'offline setup decisions and local CLI checks, private starter, upgrade and repeat.');
}finally{
  fs.rmSync(tmp,{recursive:true,force:true});
}
