// Structural samples only. Never use as user deliverables.
import {crc32,deflateRawSync} from 'node:zlib';
const hex=s=>Buffer.from(s,'hex');
const cat=(...parts)=>Buffer.concat(parts.map(p=>Buffer.from(p)));
function box(tag,...parts){
  const data=cat(...parts),n=Buffer.alloc(4);
  n.writeUInt32BE(8+data.length);
  return cat(n,tag,data);
}
function track(isVideo){
  const fields=Buffer.alloc(isVideo?78:28);
  fields.writeUInt16BE(1,6);
  if(isVideo){
    fields.writeUInt16BE(16,24);fields.writeUInt16BE(16,26);
  }else fields.writeUInt16BE(2,16);
  const sample=box(isVideo?'avc1':'mp4a',fields);
  const table=box('stbl',box('stsd',Buffer.alloc(7),[1],sample));
  const handler=box('hdlr',Buffer.alloc(8),isVideo?'vide':'soun',Buffer.alloc(12));
  return box('trak',box('mdia',handler,box('minf',table)));
}
const iso=(brand,...tracks)=>cat(box('ftyp',brand,Buffer.alloc(4)),box('moov',...tracks),box('mdat',[1,2,3,4]));
const ebml=(id,...parts)=>{const b=cat(...parts);return cat(hex(id),[128+b.length],b)};
const webm=cat(ebml('1a45dfa3',ebml('4282','webm')),ebml('18538067',
  ebml('1654ae6b',ebml('ae',ebml('d7',[1]),ebml('83',[1]),ebml('86','V_VP9'))),
  ebml('1f43b675',ebml('a3',[129,0,0,128,1,2]))));
const frame=cat(hex('fffb9000'),Buffer.alloc(413));
const page=(num,flags,payload)=>cat('OggS',[0,flags],Buffer.alloc(12),[num],Buffer.alloc(7),[1,payload.length],payload);
const ogg=cat(page(0,2,cat('OpusHead',[1,1],Buffer.alloc(9))),
  page(1,0,cat('OpusTags',Buffer.alloc(8))),page(2,4,[248,255,254]));
// 44 samples of silence, one lossless frame including CRC.
const flac=hex('664c6143800000221200120000000c00000c0ac440f00000002cf2331152449c622545360f18dfdf0e2dfff86908002bcc0000007848');
const wav=cat('RIFF',[40,0,0,0],'WAVEfmt ',hex('1000000001000100803e0000007d000002001000'),'data',[4,0,0,0,0,0,0,0]);
const examples={mp4:iso('isom',track(true),track(false)),mov:iso('qt  ',track(true)),
  m4a:iso('M4A ',track(false)),webm,mp3:cat(frame,frame),ogg,flac,wav};
function archive(items){
  const data=[],index=[];
  let offset=0;
  for(const [path,body='x',opts={}] of items){
    const name=Buffer.from(path),raw=Buffer.from(body),extra=opts.extra||Buffer.alloc(0);
    const compressed=opts.stored?raw:deflateRawSync(raw);
    const payload=opts.junk?Buffer.concat([compressed,Buffer.from('junk')]):compressed;
    const local=Buffer.alloc(30),record=Buffer.alloc(46),info=Buffer.alloc(12);
    info.writeUInt32LE(crc32(raw));info.writeUInt32LE(payload.length,4);info.writeUInt32LE(opts.size??raw.length,8);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);
    local.writeUInt16LE((opts.flags??2048)|(opts.descriptor?8:0),6);local.writeUInt16LE(opts.stored?0:8,8);
    if(!opts.descriptor)info.copy(local,14);
    local.writeUInt16LE(name.length,26);local.writeUInt16LE(extra.length,28);
    record.writeUInt32LE(0x02014b50);record.writeUInt16LE(20+(opts.host??3)*256,4);
    local.copy(record,6,4,30);info.copy(record,16);
    record.writeUInt32LE(opts.attr??0,38);record.writeUInt32LE(offset,42);
    data.push(local,name,extra,payload);index.push(record,name,extra);
    offset+=30+name.length+extra.length+payload.length;
    if(opts.descriptor){
      if(opts.descriptor==='signed'){data.push(Buffer.from('504b0708','hex'));offset+=4}
      data.push(info);offset+=12;
    }
  }
  const directory=Buffer.concat(index),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(items.length,8);end.writeUInt16LE(items.length,10);
  end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...data,directory,end]);
}

export {examples,cat,box,hex,iso,track,frame,webm,ogg,flac,wav,archive};
