// Offline policy and duplicate handling. No live data.
import assert from 'node:assert/strict';
import {plan} from './project-delivery.mjs';
import {documentTypes} from '../assets/documents.mjs';
const status={paused:false,bound:true,rich:true,documents:true,images:true,extended:true,
  notifications:{ready:true,topics:['项目']}};
const done={job:'g91a',ownerApproved:true,sameBinding:true,terminal:'completed',
  topic:'项目',phase:'done',status,prior:'unsent'};
const file={...done,phase:'file',artifact:{job:done.job,computer:false,ordinal:1,ext:'pdf',bytes:100,
  approved:true,currentOutput:true,nonSensitive:true,transferred:true}};
const calls=[];
function check(x,expect){
  const p=plan(x);
  assert.equal(p.eligible,expect);
  calls.push(p);
  return p;
}
const text=check(done,true);
assert.equal(text.id,'wx-g91a.done');
for(const terminal of ['failed','cancelled','partial']){
  check({...done,terminal},true);
  check({...file,terminal},false);
}
for(const patch of [{job:'../private'},{prior:'accepted'},{prior:'uncertain'},
 {prior:'preparation_failed'},{prior:undefined},{prior:'duplicate'},{terminal:'running'},
 {terminal:'awaiting_approval'},{sameBinding:false},{ownerApproved:false},{topic:'wrong'},{phase:'start'}])
  check({...done,...patch},false);
for(const patch of [{bound:false},{paused:true},{images:false,rich:false},{documents:false},
 {notifications:{ready:false,topics:['项目']}}])
  check({...file,status:{...status,...patch}},false);
for(const patch of [{job:'other'},{ordinal:0},{ext:'zip'},{ext:'exe'},{ext:'__proto__'},
 {ext:'html'},{ext:'gif'},{bytes:0},{bytes:20*1024*1024+1},{ext:'jpg',bytes:12*1024*1024+1},
 {approved:false},{currentOutput:false},{transferred:false},{nonSensitive:false}])
  check({...file,artifact:{...file.artifact,...patch}},false);
const ids=new Set([text.id]);
for(const [i,ext] of [...Object.keys(documentTypes),'jpeg','png'].entries()){
  const img=['jpeg','png'].includes(ext);
  const artifact={...file.artifact,ext,ordinal:i+1,bytes:(img?12:20)*1024*1024};
  const p=check({...file,artifact},true);
  assert(!ids.has(p.id));ids.add(p.id);
  assert.equal(p.kind,img?'image':'document');
  assert.deepEqual(plan({...file,artifact}),p);
  check({...file,artifact,status:{...status,extended:false}},img||['docx','pdf'].includes(ext));
}
assert.equal(ids.size,13);
assert.deepEqual(plan({...file,artifact:{...file.artifact,ext:'PNG'},status:{...status,images:false}}).eligible,false);
const extra=['zip','mov','mp4','webm','m4a','wav','ogg','flac','mp3'];
const enabled={...status,outputSupport:'delivery-1',outboundFormats:extra};
for(const ext of extra){
  const artifact={...file.artifact,computer:true,check:{format:ext,verified:true,sent:false,bytes:100},sha256:'a'.repeat(64),name:'demo.'+ext,ext:undefined};
  const task={...file,artifact,status:enabled};
  assert.equal(check(task,true).outputName,artifact.name);
  for(const patch of [{name:'../evil.'+ext},{computer:undefined},{check:{verified:false}},{check:{...artifact.check,bytes:101}},{check:{...artifact.check,format:'other'}},{check:{...artifact.check,sent:true}},{sha256:'invalid'},{transferred:false}])
    check({...task,artifact:{...artifact,...patch}},false);
  for(const patch of [{extended:false},{outboundFormats:[]},{outputSupport:undefined}])
    check({...task,status:{...enabled,...patch}},false);
}
const limits={imageMiB:16,documentMiB:20,textFileMiB:32,mediaFileMiB:32};
for(const [ext,miB] of Object.entries({png:16,jpg:16,jpeg:16,txt:32,md:32,log:32,
  csv:20,tsv:20,json:20,zip:20,pdf:20,docx:20,webm:32,mp4:32,mov:32,wav:32,mp3:32,flac:32,m4a:32,ogg:32})){
  const artifact={...file.artifact,ext,bytes:miB*1024*1024};
  const withLimit={...file,artifact,status:{...enabled,limits}};
  check(withLimit,true);
  check({...withLimit,artifact:{...artifact,bytes:artifact.bytes+1}},false);
  if(miB!==20){
    check({...withLimit,status:enabled},false);
    check({...withLimit,status:{...enabled,limits:{imageMiB:999,textFileMiB:999,mediaFileMiB:999}}},false);
  }
}
console.log(calls.length+' offline delivery checks passed');
