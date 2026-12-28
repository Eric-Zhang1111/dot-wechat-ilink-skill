// All network operations are replaced locally. Only synthetic test data.
import assert from 'node:assert/strict';
import {createDecipheriv} from 'node:crypto';
import {prepareVoiceReply} from '../assets/voice-reply.mjs';

const limit=3*1024*1024;
function silence(size=3200,rate=16000){
  const data=Buffer.alloc(44+size);
  data.write('RIFF');data.writeUInt32LE(size+36,4);data.write('WAVEfmt ',8);
  data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);
  data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*2,28);
  data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);
  data.write('data',36);data.writeUInt32LE(size,40);
  return data;
}
function frames(n){
  const data=Buffer.alloc(108*n);
  for(let i=0;i<n;i++)data.set([255,243,56,196],i*108);
  return data;
}
const wav=silence(),mp3=frames(5);
const taggedWav=Buffer.concat([wav.subarray(0,36),Buffer.from('LIST\x06\0\0\0secret'),wav.subarray(36)]);
taggedWav.writeUInt32LE(taggedWav.length-8,4);
const taggedMp3=Buffer.concat([Buffer.from('ID3\x04\0\0\0\0\0\x06secret'),mp3,Buffer.from('TAGsecret'),Buffer.alloc(119)]);
const file={file_id:'file-private',download_url:'https://files.oaiusercontent.com/private?token=secret'};
const login={owner:'owner'};
const revoked=Object.assign(Error('not_pending'),{safe:'not_pending'});
const original=globalThis.fetch;
let calls,ticket,uploaded;
async function prepare(data,{metadata={},revoke,fail,deadline=Date.now()+15000,headers}={}){
  calls=[];ticket=null;uploaded=null;
  const check=async()=>{if(calls.length===revoke)throw revoked};
  const wx=async(path,body)=>{
    calls.push(path);
    if(fail==='ticket')throw Error('secret');
    ticket=body;
    if(fail==='host')return {upload_full_url:'https://example.invalid/secret'};
    return {upload_param:'ticket+'};
  };
  const source={...file,...metadata};
  globalThis.fetch=async(url,options)=>{
    calls.push(options.method);
    assert.equal(options.redirect,'error');
    if(options.method==='GET'){
      assert.equal(url,source.download_url);
      assert.equal(options.cache,'no-store');
      if(fail==='attachment')throw Error('secret');
      return new Response(data,{headers});
    }
    assert.equal(options.method,'POST');
    assert.equal(url,'https://novac2c.cdn.weixin.qq.com/c2c/upload?encrypted_query_param=ticket%2B&filekey='+ticket.filekey);
    assert.equal(options.body.length,ticket.filesize);
    const dec=createDecipheriv('aes-128-ecb',Buffer.from(ticket.aeskey,'hex'),null);
    uploaded=Buffer.concat([dec.update(options.body),dec.final()]);
    if(fail==='upload')return new Response('secret',{status:400});
    if(fail==='receipt')return new Response(null);
    return new Response(null,{headers:{'x-encrypted-param':'example+'}});
  };
  return prepareVoiceReply({login,file:source,check,deadline,wx});
}
const steps=['GET','getuploadurl','POST'];
async function verify(data,format,expected,metadata){
  const item=await prepare(data,{metadata});
  assert.deepEqual(calls,steps);
  assert.equal(ticket.media_type,3);
  assert.equal(ticket.to_user_id,login.owner);
  assert.equal(ticket.rawsize,expected.length);
  assert.deepEqual(uploaded,expected);
  assert.deepEqual(item,{type:4,file_item:{file_name:'voice.'+format,len:String(expected.length),
    media:{encrypt_query_param:'example+',aes_key:Buffer.from(ticket.aeskey).toString('base64'),encrypt_type:1}}});
}
async function reject(data,options,count,safe,stage){
  await assert.rejects(prepare(data,options),err=>err.safe===safe&&err.message===safe&&err.stage===stage&&
    !JSON.stringify(err).includes('secret')&&!JSON.stringify(err).includes('private'));
  assert.deepEqual(calls,steps.slice(0,count));
}
try{
  await verify(taggedWav,'wav',wav,{file_name:'private.WAV',mime_type:'audio/x-wav'});
  await verify(taggedMp3,'mp3',mp3,{file_name:'私密.mp3',mime_type:'audio/mpeg'});
  await verify(wav,'wav',wav,{file_name:'',mime_type:'application/octet-stream'});
  await verify(mp3,'mp3',mp3,{download_url:'https://sdmntpr1.oaiusercontent.com/secret'});
  const max=silence(limit-44,32000);
  await verify(max,'wav',max);
  const minute=silence(60*32000);
  await verify(minute,'wav',minute);
  console.log('OK: file-only WAV/MP3 replies, canonical bytes, tag removal, owner scope, 3 MiB and 60 s boundaries');

  for(const metadata of [
    {file_name:'voice.exe.wav'},{file_name:'../private.wav'},{file_name:'test\n.mp3'},
    {file_name:'note.silk'},{file_name:'test.mp3',mime_type:'audio/wav'},
    {mime_type:'text/plain'},{mime_type:'audio/ogg'},{mime_type:42},{data:'not-a-file'}
  ])await reject(wav,{metadata},0,'invalid_voice','format');
  for(const metadata of [
    {file_id:''},{file_id:'secret+id'},{download_url:'https://example.invalid/secret'},
    {download_url:'https://files.oaiusercontent.com.evil.invalid/secret'},
    {download_url:'http://files.oaiusercontent.com/secret'},
    {download_url:'https://files.oaiusercontent.com@evil.invalid/secret'}
  ])await reject(wav,{metadata},0,'voice_attachment_failed','attachment');
  for(const data of [wav.subarray(1),mp3.subarray(0,-1),frames(1),Buffer.alloc(0),
    Buffer.from('#!SILK_V3'),Buffer.from('ID3'),Buffer.from('RIFF')])
    await reject(data,{},1,'invalid_voice','format');
  await reject(wav,{metadata:{mime_type:'audio/mp3'}},1,'invalid_voice','format');
  await reject(mp3,{metadata:{file_name:'secret.wav'}},1,'invalid_voice','format');
  const unsupported=Buffer.from(wav);unsupported.writeUInt16LE(3,20);
  await reject(unsupported,{},1,'invalid_voice','codec');
  await reject(silence(60*32000+2),{},1,'invalid_voice','size');
  await reject(frames(1673),{},1,'invalid_voice','size');
  await reject(Buffer.alloc(limit+1),{headers:{'Content-Length':'100'}},1,'invalid_voice','size');
  await reject(wav,{headers:{'Content-Length':String(limit+1)}},1,'invalid_voice','size');
  console.log('OK: reject malformed attachments, URLs, stream lengths, codecs, containers and overlong recordings');

  for(let revoke=0;revoke<=3;revoke++){
    await assert.rejects(prepare(wav,{revoke}),err=>err===revoked);
    assert.deepEqual(calls,steps.slice(0,revoke));
  }
  for(const deadline of [Infinity,Date.now()+2000,0])
    await reject(wav,{deadline},0,'voice_timeout','timeout');
  await reject(wav,{fail:'attachment'},1,'voice_attachment_failed','attachment');
  await reject(wav,{fail:'ticket'},2,'voice_upload_failed','ticket');
  await reject(wav,{fail:'host'},2,'voice_upload_failed','upload_host');
  await reject(wav,{fail:'upload'},3,'voice_upload_failed','upload_http_400');
  await reject(wav,{fail:'receipt'},3,'voice_upload_failed','upload_receipt');
  console.log('OK: revocation before/after download, ticket and upload, deadlines, redaction, no retries or sends');
}finally{
  globalThis.fetch=original;
}
