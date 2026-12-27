// Private original audio, separately opted in for new owner DMs only.
// https://github.com/Tencent/openclaw-weixin/blob/main/src/api/types.ts
// https://modelcontextprotocol.io/specification/2025-06-18/server/tools#tool-result
// No codec service, transcription API, persistent media or remote file URL.
import {Buffer as AudioBytes} from 'node:buffer';
import {mediaTransport} from './media.mjs';

const audioMax=3*1024*1024, audioSeconds=60;
const audioRates=[8000,12000,16000,22050,24000,32000,44100,48000];
function audioAssert(ok,stage='format'){
  if(!ok)throw Object.assign(Error('audio_unavailable'),{safe:'audio_unavailable',stage});
}
function audioStage(err,fallback){
  return ['size','format','silk','codec','descriptor','download'].includes(err?.stage)?err.stage:fallback;
}

// Return null for unrelated items. Persist only the validated descriptor in
// the sealed inbox, never a voice transcript, filename or raw audio here.
export function captureAudio(item){
  const file=item?.type===4?item.file_item:null;
  const voice=item?.type===3?item.voice_item:null;
  const name=file?.file_name;
  const ext=typeof name==='string'?/\.(wav|mp3|silk)$/i.exec(name)?.[1].toLowerCase():null;
  if(!voice&&!ext)return null;
  try{
    const descriptor=mediaTransport.capture((file||voice).media);
    audioAssert(descriptor,'descriptor');
    if(file){
      audioAssert(name.length<=180&&name===name.trim()&&!/^[. ]|[\p{C}<>:"/\\|?*]/u.test(name));
      let size=null;
      if(file.len!=null){
        audioAssert(['number','string'].includes(typeof file.len)&&/^[1-9]\d{0,11}$/.test(String(file.len)));
        size=Number(file.len);
        audioAssert(size<=audioMax,'size');
      }
      return {...descriptor,format:ext,size};
    }
    const ms=voice.playtime??0;
    audioAssert(Number.isSafeInteger(ms)&&ms>=0);
    audioAssert(ms<=audioSeconds*1000,'size');
    const codec=voice.encode_type??0;
    audioAssert(Number.isSafeInteger(codec)&&[0,1,6,7].includes(codec),'codec');
    if(codec===1){
      // Do not invent a sample rate, bit depth, or raw PCM from unknown bytes.
      audioAssert(voice.bits_per_sample===16&&audioRates.includes(voice.sample_rate)&&ms>0,'format');
      return {...descriptor,format:'pcm',rate:voice.sample_rate,ms};
    }
    return {...descriptor,format:codec===6?'silk':codec===7?'mp3':'auto'};
  }catch(err){return {issue:audioStage(err,'descriptor')}}
}

// Strip metadata and emit a canonical PCM16 RIFF instead of forwarding
// ancillary chunks, tags, or file names from an input attachment.
function audioWav(pcm,rate,channels){
  const frame=channels*2;
  audioAssert(audioRates.includes(rate)&&[1,2].includes(channels));
  audioAssert(pcm.length>=frame&&pcm.length%frame===0);
  audioAssert(pcm.length<=rate*frame*audioSeconds&&pcm.length+44<=audioMax,'size');
  const out=AudioBytes.alloc(44+pcm.length);
  out.write('RIFF',0);out.writeUInt32LE(36+pcm.length,4);out.write('WAVEfmt ',8);
  out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(channels,22);
  out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*frame,28);
  out.writeUInt16LE(frame,32);out.writeUInt16LE(16,34);out.write('data',36);
  out.writeUInt32LE(pcm.length,40);out.set(pcm,44);
  return out;
}
export function audioParseWav(bytes){
  audioAssert(bytes.length>=44&&bytes.toString('latin1',0,4)==='RIFF'&&
    bytes.readUInt32LE(4)===bytes.length-8&&bytes.toString('latin1',8,12)==='WAVE');
  let pcm,channels,rate,count=0;
  for(let p=12;p<bytes.length;){
    audioAssert(p+8<=bytes.length&&++count<=64);
    const tag=bytes.toString('latin1',p,p+4),n=bytes.readUInt32LE(p+4);p+=8;
    audioAssert(p+n+(n&1)<=bytes.length);
    if(tag==='fmt '){
      audioAssert(!channels&&(n===16||n===18&&bytes.readUInt16LE(p+16)===0));
      audioAssert(bytes.readUInt16LE(p)===1&&bytes.readUInt16LE(p+14)===16,'codec');
      channels=bytes.readUInt16LE(p+2);rate=bytes.readUInt32LE(p+4);
      audioAssert([1,2].includes(channels)&&audioRates.includes(rate)&&
        bytes.readUInt32LE(p+8)===rate*channels*2&&bytes.readUInt16LE(p+12)===channels*2);
    }else if(tag==='data'){
      audioAssert(channels&&!pcm&&n>0);
      pcm=bytes.subarray(p,p+n);
    }else audioAssert(['fact','JUNK','LIST','ID3 ','id3 ','bext','iXML','PAD '].includes(tag));
    p+=n+(n&1);
  }
  audioAssert(pcm);
  return audioWav(pcm,rate,channels);
}

// Check the entire Layer III frame chain, including VBR streams. This is
// structural validation, not a decoder. Discard leading and trailing ID3.
export function audioMp3(bytes){
  let p=0,end=bytes.length;
  if(bytes.toString('latin1',0,3)==='ID3'){
    const version=bytes[3],flags=bytes[5];
    audioAssert(bytes.length>=10&&[2,3,4].includes(version)&&bytes[4]!==255);
    audioAssert(!(flags&(version===4?15:version===3?31:63)));
    let size=0;
    for(let i=6;i<=9;i++){audioAssert(bytes[i]<128);size=size*128+bytes[i]}
    p=10+size+(version===4&&(flags&16)?10:0);
    audioAssert(p<end);
  }
  const start=p;
  let frames=0,hz=0,samples=0;
  while(p<end){
    if(end-p===128&&bytes.toString('latin1',p,p+3)==='TAG'){end=p;break}
    audioAssert(p+4<=end&&bytes[p]===255&&(bytes[p+1]&0xe0)===0xe0);
    const v=(bytes[p+1]>>3)&3, layer=(bytes[p+1]>>1)&3;
    const k=bytes[p+2]>>4, r=(bytes[p+2]>>2)&3, pad=(bytes[p+2]>>1)&1;
    audioAssert(v!==1&&layer===1&&k>0&&k<15&&r<3&&(bytes[p+3]&3)!==2);
    const rate=[44100,48000,32000][r]/(v===3?1:v===2?2:4);
    audioAssert(!hz||hz===rate);hz=rate;
    const kbps=(v===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:
      [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[k];
    const length=Math.floor((v===3?144000:72000)*kbps/rate)+pad;
    audioAssert(length>=24&&p+length<=end);
    samples+=v===3?1152:576;
    // Allow up to 200 ms of encoder delay and final frame padding.
    audioAssert(samples<=hz*(audioSeconds+0.2),'size');
    p+=length;frames++;
  }
  audioAssert(frames>=2&&p===end);
  return bytes.subarray(start,end);
}
function audioSilkStart(bytes){
  const start=bytes[0]===2?1:0;
  return bytes.toString('latin1',start,start+9)==='#!SILK_V3'?start+9:0;
}
function audioSilk(bytes){
  let p=audioSilkStart(bytes),frames=0;
  audioAssert(p);
  while(p<bytes.length){
    audioAssert(p+2<=bytes.length);
    const n=bytes.readUInt16LE(p);p+=2;
    if(n===65535&&p===bytes.length)break;
    audioAssert(n>0&&n<=1024&&p+n<=bytes.length);
    audioAssert(++frames<=3000,'size');
    p+=n;
  }
  audioAssert(frames>0);
}

// A bounded, local energy measurement for models without audio input. Use
// independent channel energies so opposite-phase stereo does not disappear.
// Only pass in a canonical WAV produced by audioWav / audioParseWav.
function audioActivity(bytes){
  const sampleRateHz=bytes.readUInt32LE(24),channels=bytes.readUInt16LE(22);
  const frames=(bytes.length-44)/(channels*2);
  const durationMs=Math.round(frames*1000/sampleRateHz);
  const signal=new DataView(bytes.buffer,bytes.byteOffset+44,bytes.length-44);
  const energy=new Float64Array(Math.ceil(frames*100/sampleRateHz));
  let peak=0,from=0;
  for(let i=0;i<energy.length;i++){
    // 10 ms windows, including fractional frame boundaries at 22.05 kHz.
    const to=Math.min(frames,Math.floor((i+1)*sampleRateHz/100)),n=to-from;
    let sum=0;
    for(let ch=0;ch<channels;ch++){
      let squares=0,total=0;
      for(let j=from*channels+ch;j<to*channels;j+=channels){
        const x=signal.getInt16(2*j,true);
        total+=x;squares+=x*x;
      }
      sum+=squares/n-(total/n)**2; // Remove DC offset per channel.
    }
    energy[i]=sum/channels;
    peak=Math.max(peak,energy[i]);from=to;
  }

  // Approximate activity, not event or speech recognition. Suppress the
  // floor below -50 dBFS and energy more than 26 dB below the peak window.
  const threshold=Math.max(32768**2*1e-5,peak/400);
  const segments=[];
  let first=-1,last=-1,active=0,previousEnd=0,activityCount=0,longestPause=null;
  const finish=()=>{
    if(active<2)return;
    const startMs=first*10,endMs=Math.min(durationMs,(last+1)*10);
    const gap=startMs-previousEnd;
    if(activityCount&&gap>(longestPause?.durationMs||0)){
      longestPause={afterSegment:activityCount,beforeSegment:activityCount+1,
        startMs:previousEnd,endMs:startMs,durationMs:gap};
    }
    if(segments.length<64)segments.push({startMs,endMs});
    activityCount++;previousEnd=endMs;
  };
  for(let i=0;i<energy.length;i++){
    if(energy[i]<threshold)continue;
    if(first<0||i-last>7){ // Bridge quiet gaps of at most 60 ms.
      finish();first=i;active=0;
    }
    active++;last=i;
  }
  finish();
  return {type:'text',text:JSON.stringify({kind:'signal_activity',durationMs,sampleRateHz,channels,
    activityCount,segments,truncated:activityCount>segments.length,longestPause,
    note:'仅估算音量明显的区段与区段间停顿，序号从 1 开始。弱声或背景噪声可能影响结果。不能据此识别声音来源、语义、音色或情绪。'})};
}

export async function readAudio(descriptor,deadline=Infinity,mode='audio'){
  let stage='descriptor';
  try{
    if(descriptor?.issue)audioAssert(false,audioStage({stage:descriptor.issue},stage));
    audioAssert(descriptor&&['audio','resource','analysis'].includes(mode)&&
      ['wav','pcm','mp3','silk','auto'].includes(descriptor.format),'descriptor');
    let {format}=descriptor;
    // With a known SILK source, only fetch on an explicit resource request.
    if(format==='silk'&&mode!=='resource')audioAssert(false,'silk');
    if(format==='mp3'&&mode==='analysis')audioAssert(false,'codec');
    stage='download';
    const raw=await mediaTransport.read(descriptor,deadline,audioMax);
    stage='format';
    audioAssert(raw.length>0&&raw.length<=audioMax,'size');
    if(descriptor.size!=null)audioAssert(descriptor.size===raw.length,'size');
    const silk=audioSilkStart(raw),riff=raw.toString('latin1',0,4)==='RIFF';
    const mpeg=raw.toString('latin1',0,3)==='ID3'||(raw[0]===255&&(raw[1]&0xe0)===0xe0);
    if(format==='auto')format=silk?'silk':riff?'wav':mpeg?'mp3':'unknown';
    let bytes,mimeType;
    if(format==='silk'){
      audioSilk(raw);
      audioAssert(mode==='resource','silk');
      mimeType='application/octet-stream';bytes=raw;
    }else if(format==='wav'){
      bytes=audioParseWav(raw);mimeType='audio/wav';
    }else if(format==='pcm'){
      audioAssert(!silk&&!riff&&raw.toString('latin1',0,3)!=='ID3'&&
        raw.toString('latin1',0,4)!=='OggS'&&!raw.toString('latin1',0,5).startsWith('#!AMR'));
      const {rate,ms}=descriptor;
      audioAssert(Number.isSafeInteger(ms)&&ms>0&&Math.abs(raw.length*500/rate-ms)<=1);
      bytes=audioWav(raw,rate,1);mimeType='audio/wav';format='wav';
    }else if(format==='mp3'){
      audioAssert(mode!=='analysis','codec');
      bytes=audioMp3(raw);mimeType='audio/mpeg';
    }else audioAssert(false,'codec');
    if(mode==='analysis')return audioActivity(bytes);
    const data=bytes.toString('base64');
    if(mode==='audio')return {type:'audio',mimeType,data};
    const uri='wechat-audio://private/'+crypto.randomUUID()+'/voice.'+format;
    return {type:'resource',resource:{uri,mimeType,blob:data}};
  }catch(err){audioAssert(false,audioStage(err,stage))}
}
