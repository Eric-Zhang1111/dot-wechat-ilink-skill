// Optional local conversion of ONE explicitly authorized private SILK file.
// Never imported into the Worker. Check references/audio.md before use.
// No installation, network, provider, credentials, or automatic conversion.
import {createHash} from 'node:crypto';
import {closeSync,constants,fstatSync,lstatSync,mkdtempSync,openSync,readSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const usage='Usage: node scripts/silk-to-wav.mjs --allow-local-audio --decoder <silk-wasm-package-directory> <input.silk> <new-output.wav>';
// SHA-256 of the individual files in silk-wasm 3.7.1 from npm, MIT.
const pinned=[
  ['LICENSE',1085,'3b1585c0e6d9d501e86383948fc0d1734bcb86517a13111d97749c65ad2bfb74'],
  ['lib/index.mjs',23840,'1a95755169e70de059b47a7e7d81a2c3e4f0f0d2ac8d26a8d1d90eaeaac4f937'],
  ['lib/silk.wasm',234626,'88152af59af535b8056ac806710824b2259a361027451b494f175f48fb39c807']
];
function check(ok){if(!ok)throw Error('invalid')}
function localFile(file,max){
  const expected=lstatSync(file);
  check(expected.isFile()&&expected.size>0&&expected.size<=max);
  const fd=openSync(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0)|(constants.O_NONBLOCK||0));
  try{
    const info=fstatSync(fd);
    check(info.isFile()&&info.size===expected.size&&info.ino===expected.ino&&info.dev===expected.dev);
    const bytes=Buffer.alloc(info.size);
    for(let n=0;n<bytes.length;){
      const got=readSync(fd,bytes,n,bytes.length-n,n);
      check(got>0);n+=got;
    }
    return bytes;
  }finally{closeSync(fd)}
}
function decoderFiles(root){
  return pinned.map(([name,size,digest])=>{
    const bytes=localFile(join(root,name),size);
    check(bytes.length===size&&createHash('sha256').update(bytes).digest('hex')===digest);
    return bytes;
  });
}
function validate(source){
  const offset=source[0]===2?1:0;
  check(source.toString('latin1',offset,offset+9)==='#!SILK_V3');
  let count=0;
  for(let p=offset+9;p<source.length;){
    check(p+2<=source.length);
    const n=source.readUInt16LE(p);p+=2;
    if(n===65535&&p===source.length)break;
    check(n>0&&n<=1024&&p+n<=source.length&&++count<=3000);
    p+=n;
  }
  check(count>0);
}
async function decodeLocal(files,source){
  // Load only verified bytes, avoiding the decoder's package entry points.
  // No user media is written to the temporary directory.
  const temporary=mkdtempSync(join(tmpdir(),'wechat-silk-'));
  try{
    const path=join(temporary,'index.mjs');
    writeFileSync(join(temporary,'LICENSE'),files[0],{flag:'wx',mode:0o600});
    writeFileSync(path,files[1],{flag:'wx',mode:0o600});
    writeFileSync(join(temporary,'silk.wasm'),files[2],{flag:'wx',mode:0o600});
    const {decode}=await import(pathToFileURL(path).href);
    const {data}=await decode(source,16000);
    check(data instanceof Uint8Array&&data.length>=2&&data.length<=60*32000&&data.length%2===0);
    return data;
  }finally{rmSync(temporary,{recursive:true,force:true})}
}
function wave16k(pcm){
  const wav=Buffer.alloc(44+pcm.length);
  wav.write('RIFF',0);wav.writeUInt32LE(36+pcm.length,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);
  wav.writeUInt32LE(pcm.length,40);wav.set(pcm,44);
  return wav;
}
const [consent,option,root,source,target,...other]=process.argv.slice(2);
if(consent!=='--allow-local-audio'||option!=='--decoder'||!root||!source||!target||
  !/\.silk$/i.test(source)||!/\.wav$/i.test(target)||other.length||
  [root,source,target].some(x=>/^(?:[a-z]+:)?[\\/]{2}/i.test(x)||x.includes('://'))){
  console.error(usage);process.exitCode=2;
}else{
  let step='verify silk-wasm 3.7.1 files';
  try{
    const files=decoderFiles(resolve(root));
    step='validate private SILK input';
    const bytes=localFile(resolve(source),3*1024*1024);
    validate(bytes);
    step='decode media locally';
    const wav=wave16k(await decodeLocal(files,bytes));
    step='write a new WAV file without overwriting existing data';
    writeFileSync(resolve(target),wav,{flag:'wx',mode:0o600});
    console.log('Converted one local recording to mono PCM16 WAV at 16000 Hz.');
  }catch{
    console.error('Could not '+step+'. See references/audio.md.');
    process.exitCode=1;
  }
}
