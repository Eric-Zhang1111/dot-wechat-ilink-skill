// No real checkout, hosting source, project ID or network is required.
// Model two approved templates and the starter using synthetic fingerprints
// inside a temporary copy. The real installer exposes no override switch.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from './bundle.mjs';

const temp=fs.mkdtempSync(join(tmpdir(),'dot-install-test-'));
const root=fileURLToPath(new URL('..',import.meta.url));
const project='fixture-test-project';
const original=join(root,'scripts/install.mjs');
const testInstaller=join(temp,'scripts/install.mjs');
const starter='export default {fetch(){return new Response("offline starter")}};\n';
const prior='// Simulated older Worker\nconst VER="1.1.0";\n';
const builder='#!/bin/sh\necho "Target scripts must never run"\nexit 1\n';
const sha=value=>createHash('sha256').update(value.trimEnd()).digest('hex');
const entry='worker/index.js', config='.openai/hosting.json', build='scripts/build.sh';
const migrated='drizzle/0000_bridge.sql';
const from=(dir,file)=>fs.readFileSync(join(dir,file),'utf8');
const put=(dir,file,data)=>fs.writeFileSync(join(dir,file),data);
const starterManifest=JSON.stringify({project_id:project,r2:null,d1:null});
function fresh(){
  const dir=fs.mkdtempSync(join(temp,'owner-'));
  for (const sub of ['worker','scripts','.openai']) fs.mkdirSync(join(dir,sub));
  put(dir,entry,starter);
  put(dir,config,starterManifest);
  put(dir,build,builder);
  return dir;
}
function snapshot(dir){
  const files={};
  for(const name of fs.readdirSync(dir,{recursive:true}).sort()) {
    const stat=fs.lstatSync(join(dir,name));
    files[name]=stat.isFile()?[sha(from(dir,name)),stat.mtimeMs,stat.ino]:null;
  }
  return files;
}
function cli(dir,args=[],error=null,script=testInstaller){
  const result=spawnSync(process.execPath,[script,dir,...args],{timeout:20000,encoding:'utf8'});
  const output=result.stderr+result.stdout;
  assert.ok(!output.includes(temp)&&!output.includes(project)&&!output.includes('fixture-private'));
  assert.equal(result.status,error?1:0,output);
  const report=JSON.parse(output);
  if(error)assert.equal(report.error,error);
  return report;
}
try {
  for (const dir of ['assets','scripts','references']) fs.mkdirSync(join(temp,dir));
  for(const file of ['scripts/prepare.mjs','scripts/bundle.mjs','assets/bridge.mjs','assets/inline.mjs',
    'assets/outbound-av.mjs','assets/outbound-zip.mjs','assets/outbound.mjs','assets/health.mjs','assets/media.mjs','assets/documents.mjs','assets/samples.mjs','assets/typing.mjs','assets/quotes.mjs','assets/audio.mjs','assets/voice-reply.mjs','assets/memory.mjs','assets/tasks.mjs','assets/notify.mjs','assets/page.html',
    'assets/cloud.mjs','assets/cloud-oauth.mjs','assets/provision.mjs','assets/timer.mjs','assets/qr.mjs','assets/schema.sql','references/qr-apache.txt','references/qr-mit.txt'])
    fs.copyFileSync(join(root,file),join(temp,file));
  const synthetic=fs.readFileSync(original,'utf8')
    .replace(/const starter='[0-9a-f]{64}';/,"const starter='"+sha(starter)+"';")
    .replace(/const builder='[0-9a-f]{64}';/,"const builder='"+sha(builder)+"';")
    .replace(/\['[0-9a-f]{64}','1\.1\.0'\]/,"['"+sha(prior)+"','1.1.0']");
  fs.writeFileSync(testInstaller,synthetic);
  const dir=fresh();
  const initial=snapshot(dir);
  cli(dir,['--apply','--new'],'custom_or_unknown_worker',original);
  cli(dir,['--apply'],'confirm_dedicated_with_new');
  cli(dir,['--force'],'usage');
  cli(dir,['--apply','--apply'],'usage');
  cli('relative',['--apply'],'absolute_path_required');
  const plan=cli(dir);
  assert.equal(plan.state,'fresh');
  assert.equal(plan.applied,false);
  assert.deepEqual(snapshot(dir),initial);
  assert.deepEqual(cli(dir,['--new','--apply']),{...plan,applied:true});
  assert.deepEqual(JSON.parse(from(dir,config)),{project_id:project,r2:null,d1:'DB',capabilities:['mcp']});
  assert.equal(from(dir,migrated),from(root,'assets/schema.sql'));
  assert.equal(from(dir,entry),bundle());
  // Re-reading a checkout with CRLF must neither alter the embedded HTML
  // nor cause an unnecessary upgrade of a site built on an LF checkout.
  for(const asset of ['assets/page.html','assets/bridge.mjs','assets/qr.mjs']){
    const text=from(temp,asset).replaceAll('\r\n','\n');
    put(temp,asset,text.replaceAll('\n','\r\n'));
  }
  assert.equal(cli(dir).state,'current');
  const installed=snapshot(dir);
  assert.equal(cli(dir,['--apply']).state,'current');
  assert.equal(cli(dir,['--new','--apply']).applied,false);
  assert.deepEqual(snapshot(dir),installed);

  put(dir,entry,prior);
  put(dir,'local-only.txt','fixture-private');
  put(dir,config,JSON.stringify({project_id:project,d1:'DB',capabilities:['mcp','custom'],other:'keep'}));
  const before=snapshot(dir);
  const upgrade={state:'upgrade',from:'1.1.0',files:[entry],applied:false};
  assert.deepEqual(cli(dir),upgrade);
  cli(dir,['--apply','--new'],'expected_new_site');
  assert.deepEqual(snapshot(dir),before);
  assert.deepEqual(cli(dir,['--apply']),{...upgrade,applied:true});
  const after=snapshot(dir);
  assert.equal(from(dir,entry),bundle());
  delete before[entry];delete after[entry];
  assert.deepEqual(after,before);
  assert.equal(cli(dir,['--apply']).applied,false);

  for (const [name,code] of [[entry,'custom_or_unknown_worker'],[build,'custom_build'],
    [migrated,'custom_schema'],[config,'invalid_manifest']]) {
    const old=from(dir,name);
    put(dir,name,old+'\n// fixture-private customization');
    const unchanged=snapshot(dir);
    cli(dir,['--apply'],code);
    assert.deepEqual(snapshot(dir),unchanged);
    put(dir,name,old);
  }
  for(const [name,data,error] of [
    [config,'{}','registered_worker_required'],
    [config,JSON.stringify({project_id:project,d1:'DB'}),'dedicated_starter_required'],
    [config,JSON.stringify({project_id:project,static:true}),'registered_worker_required'],
    [build,builder+'echo "modified"','modified_starter'],
    ['worker/custom.js','other app','custom_worker'],
    ['qr-mit.txt','unrelated notice','modified_starter']
  ]) {
    const test=fresh();
    put(test,name,data);
    const unchanged=snapshot(test);
    cli(test,['--new','--apply'],error);
    assert.deepEqual(snapshot(test),unchanged);
  }
  const hard=fresh();
  fs.linkSync(join(hard,entry),join(temp,'private-target'));
  cli(hard,['--new','--apply'],'unsafe_file');
  assert.equal(from(temp,'private-target'),starter);
  if(process.platform!=='win32'){
    const linked=fresh();
    fs.symlinkSync(temp,join(linked,'drizzle'),'dir');
    cli(linked,['--new','--apply'],'unsafe_layout');
    assert.ok(!fs.existsSync(join(temp,'0000_bridge.sql')));
    const elsewhere=fresh();
    fs.unlinkSync(join(elsewhere,entry));
    fs.symlinkSync(join(temp,'private-target'),join(elsewhere,entry));
    cli(elsewhere,['--new','--apply'],'unsafe_file');
  }
  console.log('OK: read-only plan, explicit starter, safe upgrade, idempotence, customization and link guards');
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
