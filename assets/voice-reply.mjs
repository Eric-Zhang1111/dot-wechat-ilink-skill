// Reply with a playable audio file. A successful iLink voice_item receipt
// does not prove that the message is visible on the owner's phone.
// https://github.com/Tencent/openclaw-weixin/issues/215
import {audioParseWav, audioMp3} from './audio.mjs';
import {mediaTransport} from './media.mjs';

const voiceReplyLimit=3*1024*1024;
function voiceReject(code,stage){
  throw Object.assign(Error(code),{safe:code,stage});
}

// File inputs may have no metadata. Any specific hints must agree with the
// validated stream. Never forward the filename, tags or attachment URL.
function voiceHint(file){
  const invalid=()=>voiceReject('invalid_voice','format');
  if(!file||typeof file!=='object'||Array.isArray(file)||
     Object.keys(file).some(k=>!['file_name','file_id','mime_type','download_url'].includes(k)))invalid();
  const {file_name:name='',mime_type:type=''}=file;
  if(typeof name!=='string'||name.length>180||name!==name.trim()||
     /[\p{C}<>:"/\\|?*]/u.test(name)||typeof type!=='string'||type.length>100)invalid();
  const ext=name?/^[^.]+\.(wav|mp3)$/i.exec(name)?.[1].toLowerCase():null;
  const mime=type.trim().toLowerCase();
  const format=['audio/wav','audio/x-wav','audio/wave'].includes(mime)?'wav':
    ['audio/mpeg','audio/mp3'].includes(mime)?'mp3':null;
  if((name&&!ext)||(mime&&mime!=='application/octet-stream'&&!format)||
     (ext&&format&&ext!==format))invalid();
  return ext||format;
}

export async function prepareVoiceReply({login,file,check,deadline,wx}){
  const owner=login?.owner;
  if(typeof owner!=='string'||!owner||typeof wx!=='function'||typeof check!=='function')
    voiceReject('invalid_voice','format');
  const guard=async()=>{
    await check();
    if(!Number.isFinite(deadline)||deadline-Date.now()<3000)voiceReject('voice_timeout','timeout');
  };
  const hint=voiceHint(file);
  await guard();
  let raw;
  try{
    raw=await mediaTransport.attachment(file,deadline,voiceReplyLimit);
  }catch(err){
    if(err?.stage==='size')voiceReject('invalid_voice','size');
    if(err?.stage==='timeout'||Date.now()>=deadline)voiceReject('voice_timeout','timeout');
    voiceReject('voice_attachment_failed','attachment');
  }
  if(raw.length>voiceReplyLimit)voiceReject('invalid_voice','size');
  const ext=raw.toString('latin1',0,4)==='RIFF'?'wav':'mp3';
  if(hint&&hint!==ext)voiceReject('invalid_voice','format');
  let clean;
  try{
    clean=ext==='wav'?audioParseWav(raw):audioMp3(raw);
  }catch(err){
    voiceReject('invalid_voice',['size','codec'].includes(err?.stage)?err.stage:'format');
  }

  await guard();
  let media,denied;
  try{
    media=await mediaTransport.upload(clean,owner,async(path,body)=>{
      const ticket=await wx(path,body);
      // The shared transport redacts ticket errors. Preserve local revocation
      // separately so it cannot be mistaken for a recoverable upload failure.
      try{await guard()}catch(err){denied=err;throw err}
      return ticket;
    },deadline);
  }catch(err){
    if(denied)throw denied;
    if(Date.now()>=deadline)voiceReject('voice_timeout','timeout');
    const stage=typeof err?.stage==='string'&&(['encrypt','ticket','upload_host','upload_receipt','upload_network',
      'upload_timeout','upload_stream','upload_incomplete'].includes(err.stage)||/^upload_http_[1-5][0-9]{2}$/.test(err.stage))?err.stage:'upload';
    voiceReject('voice_upload_failed',stage);
  }
  await guard();
  return {type:4,file_item:{media,file_name:'voice.'+ext,len:String(clean.length)}};
}
