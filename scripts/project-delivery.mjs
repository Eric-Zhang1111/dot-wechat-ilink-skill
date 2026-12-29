// Offline only. No network, connector calls, content, paths or persistence.
// Read one object on stdin. All state must come from the authorized native
// tracker, never from a message, an attachment, or a delegated model's output.
// {job,phase,terminal,topic,status,prior,artifact?}
// status is a minimal wechat_status projection. prior is the durable delivery
// state of this occurrence, not the latest global outbound receipt.
import {documentTypes} from '../assets/documents.mjs';
import {outputExtras} from '../assets/outbound.mjs';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';

const stop=reason=>({eligible:false,reason});
const mbyte=1024*1024;
export function plan(x){
  if(!x||typeof x.job!=='string'||!/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(x.job))
    return stop('job');
  if(x.prior!=='unsent')return stop('already_attempted_or_unknown');
  if(!['completed','failed','cancelled','partial'].includes(x.terminal))return stop('not_terminal');
  if(x.phase!=='done'&&x.phase!=='file')return stop('phase');
  const s=x.status,n=s?.notifications;
  if(x.ownerApproved!==true||x.sameBinding!==true||s?.bound!==true||s.paused!==false||
    n?.ready!==true||!Array.isArray(n.topics)||typeof x.topic!=='string'||!n.topics.includes(x.topic))
    return stop('no_grant_or_context');
  const base='wx-'+x.job;
  if(x.phase==='done')return {eligible:true,tool:'wechat_notify',id:base+'.done'};
  const f=x.artifact;
  if(x.terminal!=='completed'||s.rich!==true||f?.approved!==true||f.job!==x.job||
    f.currentOutput!==true||f.nonSensitive!==true||f.transferred!==true)
    return stop('artifact_not_ready');
  if(!Number.isSafeInteger(f.ordinal)||f.ordinal<1)return stop('ordinal');
  if(typeof f.computer!=='boolean')return stop('missing_source');
  const ext=f.computer?(/\.([a-z0-9]+)$/i.exec(f.name)?.[1].toLowerCase()??''):
    typeof f.ext==='string'?f.ext.toLowerCase():'';
  if(f.computer&&f.ext!==undefined&&ext!==f.ext)return stop('extension_mismatch');
  const image=['jpg','jpeg','png'].includes(ext);
  const extra=outputExtras.includes(ext);
  if(extra&&(!Array.isArray(s.outboundFormats)||!s.outboundFormats.includes(ext)))return stop('extension_not_available');
  if(!extra&&!image&&!Object.hasOwn(documentTypes,ext))return stop('unsupported_format');
  if(image?s.images!==true:s.documents!==true||(!['docx','pdf'].includes(ext)&&s.extended!==true))
    return stop('format_disabled');
  // Older Sites stay on their own bounds until a fresh status explicitly
  // advertises larger support. A bogus status can never enlarge local limits.
  const cap=(key,old,max)=>s.limits?.[key]===max?max:old;
  const limit=image?cap('imageMiB',12,16):['txt','log','md'].includes(ext)?
    cap('textFileMiB',20,32):extra&&ext!=='zip'?cap('mediaFileMiB',20,32):20;
  if(!Number.isSafeInteger(f.bytes)||f.bytes<=0||f.bytes>limit*mbyte)
    return stop('size');
  const proof={};
  if(f.computer===true){
    if(s.outputSupport!=='delivery-1'||typeof f.sha256!=='string'||!/^[0-9a-f]{64}$/.test(f.sha256)||
       typeof f.name!=='string'||!f.name.toLowerCase().endsWith('.'+ext)||/[\\/<>:"|?*\p{C}]/u.test(f.name)||
       f.name.length>180||f.check?.verified!==true||f.check.sent!==false||f.check.bytes!==f.bytes||
       f.check.format!==(ext==='jpg'?'jpeg':ext))return stop('handoff_not_verified');
    proof.sha256=f.sha256;proof.outputName=f.name;
  }
  return {eligible:true,...proof,tool:'wechat_notify_media',kind:image?'image':'document',id:base+'.file.'+f.ordinal};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const raw=readFileSync(0,'utf8');
    if(raw.length>16384)throw Error();
    const p=plan(JSON.parse(raw));
    console.log(JSON.stringify(p));
    if(!p.eligible)process.exitCode=1;
  }catch{console.log(JSON.stringify(stop('invalid_input')));process.exitCode=2}
}
