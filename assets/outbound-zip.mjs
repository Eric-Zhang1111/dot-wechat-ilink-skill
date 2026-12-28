// Private, owner-approved final deliverables only. Read a restricted ZIP
// subset in memory. No extraction, execution, content logging or network.
// Structure checks do not establish provenance or replace malware scanning.
import {Buffer as ZipBytes} from 'node:buffer';
import {inflateRawSync as zipInflate, crc32 as zipCRC} from 'node:zlib';
import {docValidate, documentTypes} from './documents.mjs';
import {mediaMime} from './media.mjs';
import {validAV} from './outbound-av.mjs';

const zipLimit=20*1024*1024;
const zipAV=new Set(['mp4','mov','webm','mp3','wav','ogg','flac','m4a']);
const zipImage=new Map([['jpeg','image/jpeg'],['jpg','image/jpeg'],['png','image/png']]);
function zipCheck(ok){
  if(!ok)throw Error('invalid_zip');
}

// Do not accept a second source of names, links, encryption or ZIP64 sizes.
// Recognize the ordinary time and uid/gid attributes emitted by ZIP writers.
function zipExtra(extra){
  const used=new Set();
  let p=0;
  while(p<extra.length){
    const id=extra.readUInt16LE(p),len=extra.readUInt16LE(p+2);
    p+=4;
    zipCheck(!used.has(id)&&p+len<=extra.length);
    used.add(id);
    if(id===0x5455)zipCheck([1,5,9,13].includes(len)&&!(extra[p]&~7));
    else if(id===0x000a)zipCheck(len===32&&extra.readUInt32LE(p)===0&&
      extra.readUInt16LE(p+4)===1&&extra.readUInt16LE(p+6)===24);
    else if(id===0x5855)zipCheck(len===8||len===12);
    else if(id===0x7875){
      const uid=extra[p+1],gid=extra[p+2+uid];
      zipCheck(extra[p]===1&&uid>=1&&uid<=8&&gid>=1&&gid<=8&&uid+gid+3===len);
    }else zipCheck(false);
    p+=len;
  }
}

function zipName(raw,flags,host,paths){
  zipCheck(flags&0x800 || raw.every(n=>n<128));
  let name=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
  // Legacy Windows writers sometimes use backslashes for every separator.
  if(name.includes('\\')){
    zipCheck((host===0||host===10)&&!name.includes('/'));
    name=name.replaceAll('\\','/');
  }
  const dir=name.endsWith('/');
  const pieces=(dir?name.slice(0,-1):name).split('/');
  zipCheck(pieces.length<=8);
  let key='';
  for(const [i,part] of pieces.entries()){
    const s=part.normalize('NFKC');
    zipCheck(s&&s.trim()===s&&!/^\.|\.$|[~%"<>:\/\\|?*\p{C}]/u.test(s)&&
      !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9]) *(?:\.|$)/i.test(s)&&
      !/\.(?:exe|dll|app|msi|com|bat|cmd|ps1|js|mjs|vbs|scr|lnk|sh|jar|hta|zip|rar|7z|tar|gz) *(?:\.|$)/i.test(s));
    key+='/'+s.toLowerCase().toUpperCase();
    // Reject duplicate names and file/directory shadowing, even if an
    // explicit directory entry occurs after the files inside it.
    const prev=paths.get(key);
    if(i===pieces.length-1){
      zipCheck(!prev||(prev==='parent'&&dir));
      paths.set(key,dir?'dir':'file');
    }else{
      zipCheck(prev!=='file');
      if(!prev)paths.set(key,'parent');
    }
  }
  if(dir)return '';
  const ext=/\.([a-z0-9]+)$/i.exec(pieces.at(-1))?.[1].toLowerCase();
  zipCheck(ext&&(Object.hasOwn(documentTypes,ext)||zipImage.has(ext)||zipAV.has(ext)));
  return ext;
}

// Additional shared expansion budget for the ZIP containers inside Office
// documents. Their parts, main type, XML and CRCs are checked by docValidate.
function zipMember(raw,ext,budget){
  if(zipImage.has(ext))zipCheck(mediaMime(raw)===zipImage.get(ext));
  else if(zipAV.has(ext))zipCheck(validAV(raw,ext));
  else{
    if(['docx','xlsx','pptx'].includes(ext)){
      const end=raw.length-22;
      zipCheck(end>=30&&raw.readUInt32LE(end)===0x06054b50&&raw.readUInt16LE(end+10)<=256);
      let p=raw.readUInt32LE(end+16);
      for(let i=0;i<raw.readUInt16LE(end+10);i++){
        zipCheck(p+46<=end&&(budget.office-=raw.readUInt32LE(p+24))>=0);
        p+=46+raw.readUInt16LE(p+28)+raw.readUInt16LE(p+30)+raw.readUInt16LE(p+32);
      }
      zipCheck(p===end);
    }
    zipCheck(!/^#![ \t]*\//.test(raw.toString('latin1',0,80)));
    docValidate(raw,documentTypes[ext]);
  }
}

export function validZip(bytes){
  try{
    zipCheck(bytes instanceof Uint8Array&&bytes.length>=22&&bytes.length<=zipLimit);
    const buf=ZipBytes.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=p=>buf.readUInt16LE(p),u32=p=>buf.readUInt32LE(p);
    const end=buf.length-22,count=u16(end+10),central=u32(end+16);
    zipCheck(u32(end)===0x06054b50&&!u32(end+4)&&!u16(end+20)&&
      count>=1&&count<=128&&count===u16(end+8)&&central+u32(end+12)===end);
    const entries=[],paths=new Map(),budget={office:zipLimit};
    let p=central,left=24*1024*1024;
    for(let i=0;i<count;i++){
      zipCheck(p+46<=end&&u32(p)===0x02014b50);
      const flags=u16(p+8),method=u16(p+10),packed=u32(p+20),size=u32(p+24);
      const nameLen=u16(p+28),extraLen=u16(p+30),start=p+46,next=start+nameLen+extraLen;
      zipCheck(next<=end&&nameLen>=1&&nameLen<=240&&extraLen<=512&&!u16(p+32)&&!u16(p+34));
      zipCheck(u16(p+6)<=20&&!(flags&~0x080e)&&
        (method===8||(method===0&&!(flags&6)&&packed===size))&&
        size<=zipLimit&&(left-=size)>=0&&size<=packed*200);
      const name=buf.subarray(start,start+nameLen);
      const ext=zipName(name,flags,buf[p+5],paths);
      zipExtra(buf.subarray(start+nameLen,next));
      const attr=u32(p+38),kind=attr>>>28;
      // Regular files and directories only. Reject Unix links/devices and
      // Windows volume labels, reparse points and conflicting type metadata.
      zipCheck(!(attr&0x448)&&(!kind||kind===(ext?8:4))&&(ext?size>0&&!(attr&16):!size));
      if(ext)zipCheck(!((attr>>>16)&0o7111)); // No executable or privileged file mode.
      entries.push({name,ext,flags,method,packed,size,crc:u32(p+16),local:u32(p+42),at:p});
      p=next;
    }
    zipCheck(p===end&&entries.some(e=>e.ext));
    p=0;
    for(const {name,ext,flags,method,packed,size,crc,local,at} of entries.sort((a,b)=>a.local-b.local)){
      zipCheck(p===local&&p+30<=central&&u32(p)===0x04034b50&&
        buf.subarray(p+4,p+14).equals(buf.subarray(at+6,at+16))&&u16(p+26)===name.length);
      const extra=u16(p+28),start=p+30+name.length;
      zipCheck(extra<=512&&start+extra+packed<=central&&buf.subarray(p+30,start).equals(name));
      zipExtra(buf.subarray(start,start+extra));
      const match=q=>u32(q)===crc&&u32(q+4)===packed&&u32(q+8)===size;
      zipCheck(match(p+14)||((flags&8)&&!u32(p+14)&&!u32(p+18)&&!u32(p+22)));
      const data=buf.subarray(start+extra,start+extra+packed);
      p=start+extra+packed;
      if(flags&8){
        if(u32(p)===0x08074b50)p+=4;
        zipCheck(p+12<=central&&match(p));
        p+=12;
      }
      let raw=data;
      if(method===8){
        const inflated=zipInflate(data,{info:true,maxOutputLength:Math.max(1,size)});
        zipCheck(inflated.engine.bytesWritten===packed);
        raw=inflated.buffer;
      }
      zipCheck(raw.length===size&&zipCRC(raw)===crc);
      if(ext)zipMember(raw,ext,budget);
    }
    return p===central;
  }catch{return false}
}
