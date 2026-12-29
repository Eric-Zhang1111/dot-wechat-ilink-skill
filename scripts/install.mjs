// Local Site source only. Never invoke a target script, touch D1 or publish.
// Before applying, verify the registered project's identity and owner in Sites.
import fs from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {isAbsolute,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from './bundle.mjs';

const entry='worker/index.js', manifest='.openai/hosting.json';
const build='scripts/build.sh', migration='drizzle/0000_bridge.sql';
const notices=['qr-mit.txt','qr-apache.txt'];
const copyMigration='\ncp -r "$project_root/drizzle" "$dist_root/drizzle"';
const normalize=s=>s.replaceAll('\r\n','\n').trimEnd();
const hash=s=>createHash('sha256').update(normalize(s)).digest('hex');
// Fingerprint the complete starter and the generated Workers. A version string,
// page title or marker comment alone cannot identify a safe upgrade target.
const starter='911587622ca3759ce2db3ffce335e9f850f14496559a39ff41c26c71d2ec7e0d';
const builder='5baea93aee881d80823ca4643bd4bddd4c2c91fbd2357a420d5e478ae4a93895';
const known=new Map([
  ['087682d66668a352a4224909c46a5900316cbe966c786b9ae7f35e643ab183da','1.8.0'],
  ['bf573a306d9d67279068c60c03c6c9de939dd93b2c3c72b0f6f4114b6a3e2a7c','1.8.0-preview.1'],
  // Older bundles escaped CRLF inside the embedded page. Match those full
  // fingerprints explicitly. Arbitrary edits still require a manual review.
  ['2708166e039dac736b27cfc4a3b982db06bcf0b2736086205acc427a6d363323','1.8.0-preview.1'],
  ['adfa0aae6e4d048b0c0dd8d5a93b9005a0e11f866212024e9c2163cc6fbfec3c','1.7.0'],
  ['d1b167451d351c8c967a0f2f2eabef080e443833e30c3533139375114593be69','1.7.0-preview.2'],
  ['32cd11e7cdffe04269791d82f2dbaf2d067ab75135bd5faa3e1a8d888587216e','1.7.0-preview.1'],
  ['f289f6de04e606f3c52de151089d7396399c07ea85b97a76f6acb0dac2d6fb89','1.6.0'],
  ['c6c10cece368c03bd0487021e05f50fef89e699fe043da224e4ed5792ce329ee','1.6.0-rc.1'],
  ['44f8e178ca0214d4b0bd98c4397d29a0c77f299625662997cee3d2ad21268b72','1.6.0-rc.2'],
  ['c9879be5bae4f57fc214597ab1001a489c78a7628b6ee05c16e36ef29419be94','1.5.0'],
  // Canonical LF releases.
  ['91d393111017da16543f6f315cc7bf2fc28cafaff509e9a143cbd2f92a848f84','1.7.0'],
  ['92cf4713386367e5d64cc41c93d7aff511e066ad2ce80d8259c804143e39b5c4','1.7.0-preview.2'],
  ['6d94a4b238d0bed1f1e151cd372a02059578ba4244f3b3adfaf3273e09e87f17','1.7.0-preview.1'],
  ['31893f7e12a2363563eee6a9003bbb3032e9932be141e1d292e07bbafb12048b','1.6.0'],
  ['1aaf99266e18df8f80f2f094c08d2cf110730a3cf189120c326f547ce7556778','1.6.0-rc.2'],
  ['77b5f161b5554db9d0bebb33ac10ce180ace7dab98e29142aee12864c3a6bfa1','1.6.0-rc.1'],
  ['982e4d98703e32d7f81d0307a5c25034efafb907012c4b5198d69f36ffe56296','1.5.0'],
  ['ba4ac4806445631d0883128e3a76071d33de7ead3a2fb2b0b781dd4aa0f3ff1d','1.5.0-rc.1'],
  ['91035d3626e47369f9400aa8d69f1ef8bcfc708d1970a2eb3bb4f3d999e755af','1.4.0+delivery-1'],
  ['914cb6ac238db90dc9628406aa58505ff964d9efe49ce3343a21d8826df0b448','1.4.0'],
  ['3df1f9efb2efd4fdb15ac05540e3008d2d67c69c108faf4f8a971aacc21d06be','0.1.0'],
  ['b4ccfed9b1fce703d949ab1d3a0413eaee4ed1ff792513a7a9df2d4c0afce171','0.1.1'],
  ['e6732c255a6f896d674315c4689ff5a5c36eba76ec3aa7a117ea7a1b4107ddb5','1.0.0'],
  ['d20264636eb926ade3999fd99657d09a2228046f19dbd885ccfe2db7959a0351','1.1.0-preview.1'],
  ['55a225cb02af74c518811ed5fb9a5379c2ae9d264e7973be1b4aefa86726d7be','1.1.0-preview.2'],
  ['43998ecc1d95337045cf1c1580058ee3f7c5d996c8cb5b16b8f70e69d8852327','1.1.0-preview.3'],
  ['b1bcec783acfd0638ce72aad03ad92864a840551aa0a2641a4821f272a5a2f38','1.1.0'],
  ['6a2a10984078938eef0ea5c59c721bf58340c5d8a5821381f489cd3042b61ffc','1.2.0-preview.1'],
  ['953610156796b107a7d0df16d4ff5f16cd18cdf51c1a43c1c2bbb8494a33c811','1.2.0'],
  ['99949dc8d03bb19229fb1744ed6721d2438fc279b000bf4189b70ba22ba86f30','1.3.0-preview.1'],
  ['701672b2103839d26a7d4bd1c9800a3602e3e872b85fe1b51dfd94734ae48193','1.3.0-preview.2'],
  ['609c038505ff819d0af40cd0d27e15ebc7100ce972ad4aa983e62cfede84778e','1.4.0-preview.1'],
  ['12b6bbb310c46c9282afb4d6b3beeee4ea56a5113df1d073c1644321beb5be7c','1.4.0-preview.2']
]);

class InstallError extends Error {}
function requireSite(test,reason='unrecognized_site') {
  if (!test) throw new InstallError(reason);
}

function inspect(root,source) {
  const stat=name=>fs.lstatSync(join(root,name),{throwIfNoEntry:false});
  for(const dir of ['.openai','worker','scripts']) requireSite(stat(dir)?.isDirectory(),'unsafe_layout');
  requireSite(fs.readdirSync(join(root,'worker')).length===1,'custom_worker');
  const file=name=>{
    const s=stat(name);
    requireSite(s?.isFile() && s.nlink===1 && s.size<=2*1024*1024,'unsafe_file');
    return fs.readFileSync(join(root,name),'utf8');
  };
  const raw=file(manifest);
  let project;
  try {project=JSON.parse(raw)} catch {throw new InstallError('invalid_manifest')}
  requireSite(typeof project?.project_id==='string' && /^[a-zA-Z0-9_.-]{1,192}$/.test(project.project_id) &&
    (project.static==null||project.static===false),'registered_worker_required');
  const worker=file(entry), script=file(build);
  const digest=hash(worker);
  const fresh=digest===starter;
  const current=digest===hash(source);
  requireSite(fresh||current||known.has(digest),'custom_or_unknown_worker');
  const schema=stat('drizzle');
  requireSite(!schema||schema.isDirectory(),'unsafe_layout');
  const migrations=schema?fs.readdirSync(join(root,'drizzle')):[];
  if (fresh) {
    requireSite(Object.keys(project).every(k=>['project_id','static','d1','r2','capabilities'].includes(k)) &&
      project.d1==null && project.r2==null &&
      (project.capabilities==null || (Array.isArray(project.capabilities)&&!project.capabilities.length)),
      'dedicated_starter_required');
    requireSite(hash(script)===builder && !migrations.length && !notices.some(stat),'modified_starter');
  } else {
    requireSite(project.d1==='DB' && Array.isArray(project.capabilities) &&
      project.capabilities.includes('mcp'),'missing_bindings');
    const original=normalize(script);
    requireSite(original.endsWith(copyMigration) && hash(original.slice(0,-copyMigration.length))===builder,
      'custom_build');
    requireSite(migrations.length===1 && hash(file(migration))===
      hash(fs.readFileSync(new URL('../assets/schema.sql',import.meta.url),'utf8')),'custom_schema');
  }
  return {state:fresh?'fresh':current?'current':'upgrade',from:known.get(digest)??null,
    files:fresh?[migration,...notices,build,manifest,entry]:current?[]:[entry],
    before:{[entry]:worker,[build]:script,[manifest]:raw},schema:!!schema,project};
}

// Use prepare.mjs only inside a disposable, synthetic starter. The real project
// ID and configuration never go into this staging area or the child process.
function prepare(plan,source) {
  const dir=fs.mkdtempSync(join(tmpdir(),'dot-install-'));
  try {
    for(const sub of ['worker','.openai','scripts']) fs.mkdirSync(join(dir,sub));
    fs.writeFileSync(join(dir,manifest),'{"project_id":"offline"}');
    fs.writeFileSync(join(dir,build),plan.before[build]);
    const script=fileURLToPath(new URL('./prepare.mjs',import.meta.url));
    const p=spawnSync(process.execPath,[script,dir],{cwd:dir,env:{},stdio:'ignore',timeout:15000});
    requireSite(p.status===0,'prepare_failed');
    const result=Object.fromEntries(plan.files.map(name=>[name,fs.readFileSync(join(dir,name),'utf8')]));
    requireSite(result[entry]===source,'source_changed');
    const {d1,capabilities}=JSON.parse(result[manifest]);
    requireSite(d1==='DB'&&capabilities.length===1&&capabilities[0]==='mcp','prepare_failed');
    result[manifest]=JSON.stringify({...plan.project,d1,capabilities},null,2)+'\n';
    return result;
  } finally {fs.rmSync(dir,{recursive:true,force:true})}
}

// Publish local files by same-directory rename. Never follow a destination
// symlink, overwrite a new file or restore over an intervening edit.
function replace(root,name,previous,data) {
  const path=join(root,name);
  const stat=fs.lstatSync(path,{throwIfNoEntry:false});
  if (previous===undefined) requireSite(!stat,'site_changed');
  else requireSite(stat?.isFile()&&stat.nlink===1&&fs.readFileSync(path,'utf8')===previous,'site_changed');
  if(data===undefined) return fs.unlinkSync(path);
  const tmp=path+'.'+randomUUID()+'.tmp';
  try {
    fs.writeFileSync(tmp,data,{flag:'wx',mode:stat?stat.mode&0o777:0o600});
    if (stat) fs.renameSync(tmp,path);
    else fs.linkSync(tmp,path);
  } finally {fs.rmSync(tmp,{force:true})}
}

export function install(target,{apply=false,fresh=false}={}) {
  requireSite(typeof target==='string'&&isAbsolute(target),'absolute_path_required');
  requireSite(fs.lstatSync(target).isDirectory(),'unsafe_layout');
  const root=fs.realpathSync(target);
  const source=bundle();
  const plan=inspect(root,source);
  const {state,from,files}=plan;
  const report={state,from,files,applied:false};
  if (state==='current') return report;
  if (fresh) requireSite(state==='fresh','expected_new_site');
  if (!apply) return report;
  requireSite(state!=='fresh'||fresh,'confirm_dedicated_with_new');
  const output=state==='fresh'?prepare(plan,source):{[entry]:source};
  const latest=inspect(root,source);
  requireSite(JSON.stringify(latest)===JSON.stringify(plan),'site_changed');
  const written=[];
  let created=false;
  try {
    if(state==='fresh'&&!plan.schema){fs.mkdirSync(join(root,'drizzle'));created=true}
    for(const name of files){
      replace(root,name,plan.before[name],output[name]);
      written.push(name);
    }
    requireSite(inspect(root,source).state==='current','verification_failed');
    return {...report,applied:true};
  } catch (e) {
    try {
      for(const name of written.reverse())replace(root,name,output[name],plan.before[name]);
      if(created)fs.rmdirSync(join(root,'drizzle'));
    } catch {throw new InstallError('inspect_partial_changes')}
    throw e;
  }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const [target,...flags]=process.argv.slice(2);
    requireSite(target && new Set(flags).size===flags.length &&
      flags.every(f=>['--apply','--new'].includes(f)),'usage');
    console.log(JSON.stringify(install(target,{apply:flags.includes('--apply'),fresh:flags.includes('--new')})));
  } catch (error) {
    console.error(JSON.stringify({error:error instanceof InstallError?error.message:'check_project_files'}));
    process.exitCode=1;
  }
}
