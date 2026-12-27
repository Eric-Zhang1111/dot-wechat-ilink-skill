// Supply --decoder /local/package for the additional offline SILK round trip.
// Default tests require no downloaded codec, external services or real messages.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createCipheriv} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {captureAudio,readAudio} from '../assets/audio.mjs';
const key=Buffer.alloc(16,9);
const media={encrypt_query_param:'private-AUDIO',aes_key:key.toString('base64')};
const note=(codec,extra={})=>({type:3,voice_item:{media,encode_type:codec,...extra}});
const file=(ext,extra={})=>({type:4,file_item:{file_name:'private.'+ext,media,...extra}});
const voice=(codec,extra)=>captureAudio(note(codec,extra));
const attachment=(ext,extra)=>captureAudio(file(ext,extra));
const pcmInputs={bits_per_sample:16,sample_rate:16000,playtime:100};
const pcm=Buffer.alloc(3200);
const synth=Buffer.from('AiMhU0lMS19WMwwApyt096juSeXgI3BDCwCnK3T3qZynot6/PwwApyt096mUM6ea5a2PDACnK3T3hDaUBZwq3bcLAKcrdPepnKei3r8/','base64');
// 100ms of synthetic zero samples encoded locally by silk-wasm 3.7.1.
const mp3=Buffer.alloc(108*5);
for(let p=0;p<mp3.length;p+=108)mp3.set([255,243,56,196],p);
const cap=3*1024*1024;
let requests=0,body=Buffer.alloc(0),transportError=false;
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
  requests++;
  assert.equal(url,'https://novac2c.cdn.weixin.qq.com/c2c/download?encrypted_query_param=private-AUDIO');
  assert.equal(options.redirect,'error');
  assert.equal(options.method,'GET');
  if(transportError)throw Error('private-AUDIO '+key.toString('base64'));
  const encoder=createCipheriv('aes-128-ecb',key,null);
  const encrypted=Buffer.concat([encoder.update(body),encoder.final()]);
  return new Response(encrypted,{headers:{'Content-Length':String(encrypted.length)}});
};
const read=async(desc,raw,mode='audio')=>{
  body=raw;
  const block=await readAudio(desc,Date.now()+4000,mode);
  assert.ok(!JSON.stringify(block).includes('private-AUDIO'));
  assert.ok(!JSON.stringify(block).includes('private.wav'));
  return block;
};
const reject=async(desc,raw,stage,mode)=>assert.rejects(read(desc,raw,mode),e=>
  e.safe==='audio_unavailable'&&e.message==='audio_unavailable'&&e.stage===stage&&
  !JSON.stringify(e).includes('private-AUDIO'));
try{
  assert.equal(captureAudio({type:2}),null);
  assert.equal(attachment('pdf'),null);
  assert.deepEqual(voice(1),{issue:'format'});
  assert.deepEqual(voice(1,{...pcmInputs,sample_rate:100}),{issue:'format'});
  assert.deepEqual(voice(1,{...pcmInputs,bits_per_sample:32}),{issue:'format'});
  assert.deepEqual(voice(6,{playtime:60001}),{issue:'size'});
  assert.deepEqual(voice(3),{issue:'codec'});
  assert.deepEqual(voice(6,{media:{...media,aes_key:undefined}}),{issue:'descriptor'});
  assert.deepEqual(voice(6,{media:{...media,full_url:'https://example.invalid/not-cdn'}}),{issue:'descriptor'});
  assert.deepEqual(attachment('wav',{file_name:'../voice.wav'}),{issue:'format'});
  assert.deepEqual(attachment('mp3',{len:cap+1}),{issue:'size'});
  assert.equal(attachment('WAV').format,'wav');
  assert.equal(voice(undefined).format,'auto');
  assert.equal(voice(1,pcmInputs).rate,16000);
  assert.ok(!JSON.stringify(voice(6,{text:'private transcript'})).includes('private transcript'));
  await reject(voice(6),synth,'silk');
  await reject(voice(3),pcm,'codec');
  await reject(attachment('WAV'),pcm,'descriptor','url');
  await reject(attachment('wav',{len:cap+1}),pcm,'size');
  assert.equal(requests,0);
  console.log('OK: classified owner audio descriptors, unavailable codecs, CDN scope and no speculative fetch');

  const mapped=await read(voice(1,pcmInputs),pcm);
  assert.equal(mapped.type,'audio');assert.equal(mapped.mimeType,'audio/wav');
  const wav=Buffer.from(mapped.data,'base64');
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.readUInt32LE(24),16000);
  assert.equal(wav.readUInt32LE(40),pcm.length);
  assert.deepEqual(wav.subarray(44),pcm);
  const tag=Buffer.from('4c49535406000000736563726574','hex');
  const tagged=Buffer.concat([wav.subarray(0,36),tag,wav.subarray(36)]);
  tagged.writeUInt32LE(tagged.length-8,4);
  assert.deepEqual(await read(attachment('wav',{len:String(tagged.length)}),tagged),mapped);
  assert.deepEqual(await read(voice(undefined),wav),mapped);
  await reject(voice(1,pcmInputs),Buffer.alloc(3120),'format');
  await reject(voice(1,pcmInputs),Buffer.concat([synth,pcm]).subarray(0,3200),'format');
  await reject(attachment('wav',{len:12}),wav,'size');
  await reject(attachment('wav'),wav.subarray(0,-1),'format');
  const compressed=Buffer.from(wav);compressed.writeUInt16LE(6,20);
  await reject(attachment('wav'),compressed,'codec');
  const longNote=Buffer.alloc(60*16000*2);
  assert.equal(Buffer.from((await read(voice(1,{...pcmInputs,playtime:60000}),longNote)).data,'base64').length,longNote.length+44);
  await reject(voice(1,{...pcmInputs,playtime:60000}),Buffer.alloc(longNote.length+2),'size');
  console.log('OK: PCM16 to WAV, sanitized metadata, MIME match, sample lengths and one-minute boundary');

  const mp3Tags=Buffer.concat([Buffer.from([73,68,51,4,0,0,0,0,0,6]),Buffer.from('secret'),
    mp3,Buffer.from('TAG'),Buffer.alloc(125)]);
  const mp3Result=await read(voice(7),mp3Tags);
  assert.deepEqual(mp3Result,{type:'audio',mimeType:'audio/mpeg',data:mp3.toString('base64')});
  assert.deepEqual(await read(attachment('mp3'),mp3),mp3Result);
  assert.deepEqual(await read(voice(undefined),mp3),mp3Result);
  await reject(attachment('mp3'),mp3.subarray(0,-1),'format');
  await reject(voice(7),Buffer.concat([mp3,Buffer.from('ignored')]),'format');
  await reject(attachment('mp3'),wav,'format');
  await reject(attachment('wav'),mp3,'format');
  await reject(voice(undefined),Buffer.from('private-AUDIO'),'codec');
  console.log('OK: MP3 frame validation and tag removal without mislabeling');

  const before=requests;
  for(const desc of [voice(6),attachment('silk')])await reject(desc,synth,'silk','analysis');
  for(const desc of [voice(7),attachment('mp3')])await reject(desc,mp3,'codec','analysis');
  assert.equal(requests,before);
  await reject(voice(undefined),mp3,'codec','analysis');
  await reject(voice(undefined),synth,'silk','analysis');
  await reject(attachment('wav'),compressed,'codec','analysis');
  await reject(attachment('wav'),wav.subarray(0,-1),'format','analysis');
  const analyze=async(desc,input)=>{
    const block=await read(desc,input,'analysis');
    assert.deepEqual(Object.keys(block).sort(),['text','type']);
    assert.equal(block.type,'text');assert.ok(block.text.length<4000);
    const result=JSON.parse(block.text);
    assert.equal(result.kind,'signal_activity');
    assert.match(result.note,/不能据此识别/);
    return result;
  };
  const silent=await analyze(voice(1,pcmInputs),pcm);
  assert.equal(silent.durationMs,100);
  assert.equal(silent.activityCount,0);
  assert.equal(silent.longestPause,null);
  assert.deepEqual(silent.segments,[]);
  assert.deepEqual(await analyze(attachment('wav'),tagged),silent);
  assert.deepEqual(await analyze(voice(undefined),wav),silent);

  // Deterministic versions of page.html randomKnocks. The duration, filename
  // and encoded length are constant. Cover every possible count / gap pair.
  function knocks(count,gap){
    const rate=16000,signal=Buffer.alloc(rate*6*2);
    let start=rate/2,seed=count*173+gap;
    function random(){
      seed=Math.imul(seed,1664525)+1013904223>>>0;
      return seed/2**32;
    }
    for(let i=1;i<=count;i++){
      let sample=0;
      for(let j=0;j<1800;j++){
        sample=sample*.68+(random()-.5)*.64;
        signal.writeInt16LE(Math.round(24000*sample*Math.exp(-j/540)),2*(start+j));
      }
      start+=i===gap?2*rate:rate/2;
    }
    return signal;
  }
  const makeWav=(signal,channels=1,rate=16000)=>{
    const data=Buffer.concat([wav.subarray(0,44),signal]);
    data.writeUInt32LE(data.length-8,4);data.writeUInt16LE(channels,22);
    data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*channels*2,28);
    data.writeUInt16LE(channels*2,32);data.writeUInt32LE(signal.length,40);
    return data;
  };
  const pcm6=voice(1,{...pcmInputs,playtime:6000});
  for(let count=3;count<=6;count++)for(let gap=1;gap<count;gap++){
    const signal=knocks(count,gap),result=await analyze(attachment('wav'),makeWav(signal));
    assert.deepEqual(await analyze(pcm6,signal),result);
    assert.equal(result.durationMs,6000);
    assert.equal(result.sampleRateHz,16000);assert.equal(result.channels,1);
    assert.equal(result.activityCount,count);
    assert.equal(result.segments.length,count);assert.equal(result.truncated,false);
    assert.equal(result.longestPause.afterSegment,gap);
    assert.equal(result.longestPause.beforeSegment,gap+1);
    assert.equal(result.longestPause.startMs,result.segments[gap-1].endMs);
    assert.equal(result.longestPause.endMs,result.segments[gap].startMs);
    assert.ok(result.longestPause.durationMs>=1850&&result.longestPause.durationMs<2000);
    for(const [index,{startMs,endMs}] of result.segments.entries()){
      assert.equal(startMs,500*(1+index)+(index>=gap?1500:0));
      assert.ok(endMs>startMs+40&&endMs<=startMs+120);
    }
  }

  // Opposite phases cancel in a naive mono downmix, but both channels are active.
  const mono=knocks(4,2),stereo=Buffer.alloc(mono.length*2);
  for(let i=0;i<mono.length;i+=2){
    stereo.writeInt16LE(mono.readInt16LE(i),2*i);
    stereo.writeInt16LE(-mono.readInt16LE(i),2*i+2);
  }
  assert.deepEqual(await analyze(attachment('wav'),makeWav(stereo,2)),{...await analyze(pcm6,mono),channels:2});
  const flat=Buffer.alloc(22050*2,42);
  assert.equal((await analyze(attachment('wav'),makeWav(flat,1,22050))).activityCount,0);
  const single=await analyze(pcm6,knocks(1,1));
  assert.equal(single.activityCount,1);assert.equal(single.longestPause,null);
  const dense=Buffer.alloc(16000*20);
  for(let i=0;i<100;i++)mono.copy(dense,i*3200,16000,16960);
  const many=await analyze(attachment('wav'),makeWav(dense));
  assert.equal(many.activityCount,100);assert.equal(many.segments.length,64);assert.equal(many.truncated,true);
  console.log('OK: bounded PCM/WAV activity estimates, all 14 random-knock patterns, pauses, silence, stereo, no known MP3/SILK download');

  const resource=await read(voice(6),synth,'resource');
  assert.equal(resource.type,'resource');
  assert.equal(resource.resource.mimeType,'application/octet-stream');
  assert.match(resource.resource.uri,/^wechat-audio:\/\/private\/[\da-f-]+\/voice\.silk$/);
  assert.equal(resource.resource.blob,synth.toString('base64'));
  const wavRes=await read(attachment('wav'),wav,'resource');
  assert.equal(wavRes.resource.mimeType,'audio/wav');assert.equal(wavRes.resource.blob,mapped.data);
  await reject(voice(undefined),synth,'silk');
  await reject(voice(6),synth.subarray(0,-1),'format','resource');
  await reject(attachment('silk'),mp3,'format','resource');
  assert.equal((await read(attachment('silk'),synth.subarray(1),'resource')).resource.blob,synth.subarray(1).toString('base64'));
  await reject(attachment('wav'),Buffer.alloc(cap+44),'size');
  transportError=true;
  await reject(attachment('wav'),wav,'download');
  console.log('OK: raw SILK only by explicit resource request, bounded downloads and sanitized diagnostics');
}finally{globalThis.fetch=originalFetch}

const cli=fileURLToPath(new URL('silk-to-wav.mjs',import.meta.url));
const invoke=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:15000});
const work=mkdtempSync(join(tmpdir(),'wechat-audio-test-'));
try{
  const input=join(work,'fixture.silk'),output=join(work,'recording.wav');
  writeFileSync(input,synth);
  const decoder=process.argv[2]==='--decoder'?process.argv[3]:null;
  assert.equal(invoke('--decoder',work,input,output).status,2);
  assert.equal(invoke('--allow-local-audio','--decoder',work,input,output).status,1);
  assert.equal(existsSync(output),false);
  if(decoder){
    const run=()=>invoke('--allow-local-audio','--decoder',decoder,input,output);
    const converted=run();
    assert.equal(converted.status,0,converted.stderr);
    const wav=readFileSync(output);
    assert.equal(wav.length,44+3200);assert.equal(wav.readUInt32LE(24),16000);
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(run().status,1);assert.deepEqual(readFileSync(output),wav);
    console.log('OK: optional local SILK decode and no overwrite');
  }else console.log('OK: offline decoder requires explicit permission and a pinned local package');
}finally{rmSync(work,{recursive:true,force:true})}
