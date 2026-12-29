// Private iLink media transport. Keep descriptors and upload items inside the bridge.
// Wire format: https://github.com/Tencent/openclaw-weixin/blob/main/docs/protocol.md
import { Buffer } from 'node:buffer';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// These are project budgets, not promises by the chat host or WeChat.
const MEDIA_LIMIT = 16 * 1024 * 1024;
// Larger transfers require explicit opt-in by an eligible parser. Voice
// messages, PDF, Office, ZIP and structured text keep lower ceilings.
const LARGE_FILE_LIMIT = 32 * 1024 * 1024;
const FILE_LIMIT = 20 * 1024 * 1024;
const IMAGE_INLINE_LIMIT = 3 * 1024 * 1024;
const MEDIA_CDN = 'https://novac2c.cdn.weixin.qq.com/c2c/';
const MEDIA_HEX = /^[0-9a-fA-F]{32}$/;

function mediaRequire(condition) {
  if (!condition) throw new Error('invalid_media');
}
function mediaFailure(code, stage) {
  // Never forward decoder exceptions, remote error text, keys or signed URLs.
  return Object.assign(new Error(code), { safe: code, stage });
}
function mediaParam(value) {
  mediaRequire(typeof value === 'string' && value.length > 0 && value.length <= 2048 && /^[!-~]+$/.test(value));
  return value;
}
function mediaURL(action, full, param, fileKey) {
  const prefix = MEDIA_CDN + action + '?';
  if (full === undefined || full === null || full === '') {
    full = prefix + 'encrypted_query_param=' + encodeURIComponent(mediaParam(param));
    if (action === 'upload') full += '&filekey=' + fileKey;
  }
  // Accept only these two canonical endpoints, including for server-supplied URLs.
  mediaRequire(typeof full === 'string' && full.length <= 3072 && full.length > prefix.length &&
    full.startsWith(prefix) && /^[!-~]+$/.test(full) && !/[#\\]/.test(full));
  return full;
}
function mediaKey(image) {
  const direct = image.aeskey;
  if (direct != null && direct !== '') {
    mediaRequire(typeof direct === 'string' && MEDIA_HEX.test(direct));
    return direct;
  }
  const encoded = image.media.aes_key;
  if (encoded == null || encoded === '') return null;
  mediaRequire(typeof encoded === 'string' && encoded.length <= 44);
  const key = Buffer.from(encoded, 'base64');
  mediaRequire(key.toString('base64') === encoded);
  if (key.length === 16) return key.toString('hex');
  const hex = key.toString('latin1');
  mediaRequire(MEDIA_HEX.test(hex));
  return hex;
}

// Persist this small descriptor only in the encrypted inbox, never the image itself.
function mediaDescriptor(image) {
  try {
    if (!image?.media) return null;
    if (image.mid_size != null)
      mediaRequire(Number.isSafeInteger(image.mid_size) && image.mid_size >= 0 && image.mid_size <= MEDIA_LIMIT + 16);
    return {url:mediaURL('download',image.media.full_url,image.media.encrypt_query_param),key:mediaKey(image)};
  } catch { return null; }
}

export function captureImage(item) {
  if (item?.type !== 2 || !item.image_item) return null;
  const image=item.image_item;
  const full=mediaDescriptor(image);
  const thumb=mediaDescriptor({media:image.thumb_media,mid_size:image.thumb_size});
  // mid_size is the encrypted length. Even at the exact plaintext limit,
  // PKCS#7 can add a whole block. Never request a known-oversized original.
  if (Number.isSafeInteger(image.mid_size) && image.mid_size>MEDIA_LIMIT+16){
    const original=mediaDescriptor({...image,mid_size:null});
    return thumb && thumb.url!==original?.url ? {...thumb,thumbnail:true,reason:'size'} : {tooLarge:true};
  }
  if (!full) return thumb ? {...thumb,thumbnail:true} : null;
  // Only the thumbnail of this very same incoming item can serve as fallback.
  if (thumb && thumb.url!==full.url && full.url.length+thumb.url.length<=3072) full.thumb=thumb;
  return full;
}

function mediaDimensions(w, h) {
  if (!(w > 0 && h > 0 && w <= 8192 && h <= 8192 && w * h <= 16777216))
    throw mediaFailure('image_unavailable','dimensions');
}

// Conservative single-frame subset. Read the coded dimensions as well as the
// canvas and require consistency. Animation chunks are never forwarded.
// https://developers.google.com/speed/webp/docs/riff_container
function mediaWebP(buf){
  const end=8+buf.readUInt32LE(4);
  mediaRequire(end>=26 && end<=buf.length && !(end&1));
  let canvas,frame=false,alpha=false;
  const seen=new Set();
  for(let pos=12;pos<end;){
    mediaRequire(pos+8<=end);
    const tag=buf.toString('latin1',pos,pos+4), n=buf.readUInt32LE(pos+4), p=pos+8;
    const next=p+n+(n&1);
    mediaRequire(n>0 && next<=end && (!(n&1)||buf[p+n]===0) && !seen.has(tag));
    if(tag==='ANIM'||tag==='ANMF')mediaProblem('animation');
    if(tag==='VP8X'){
      mediaRequire(pos===12 && n===10);
      if(buf[p]&2)mediaProblem('animation');
      mediaRequire(!(buf[p]&0xc1) && buf.readUIntLE(p+1,3)===0);
      canvas={flags:buf[p],w:buf.readUIntLE(p+4,3)+1,h:buf.readUIntLE(p+7,3)+1};
      mediaDimensions(canvas.w,canvas.h);
    }else if(tag==='VP8 '||tag==='VP8L'){
      mediaRequire(!frame);
      let w,h;
      if(tag==='VP8L'){
        mediaRequire(!alpha && n>5 && buf[p]===47);
        const bits=buf.readUInt32LE(p+1);
        mediaRequire((bits>>>29)===0);
        w=(bits&16383)+1;h=((bits>>>14)&16383)+1;
      }else{
        mediaRequire(n>10 && buf.readUIntBE(p+3,3)===0x9d012a);
        const header=buf.readUIntLE(p,3), partition=header>>>5;
        mediaRequire((header&0x19)===0x10 && partition>0 && partition<=n-10);
        w=buf.readUInt16LE(p+6)&16383;h=buf.readUInt16LE(p+8)&16383;
      }
      mediaDimensions(w,h);
      mediaRequire(!canvas||(canvas.w===w && canvas.h===h));
      frame=true;
    }else if(tag==='ALPH'){
      mediaRequire(!frame && (canvas?.flags&16) && n>1 && !(buf[p]&0xe2));
      alpha=true;
    }else{
      const flag={'ICCP':32,'EXIF':8,'XMP ':4}[tag];
      mediaRequire((canvas?.flags&flag) && (tag==='ICCP'?!frame&&!alpha:frame));
    }
    seen.add(tag);pos=next;
  }
  mediaRequire(frame);
  return end;
}

// One raster, one trailer, bounded sub-block count. No application extensions,
// loop control, additional frames or plain-text rendering instructions.
function mediaGIF(buf){
  const w=buf.readUInt16LE(6),h=buf.readUInt16LE(8);
  mediaDimensions(w,h);
  const table=flags=>(flags&128)?3*(2<<(flags&7)):0;
  const global=table(buf[10]);
  let p=13+global,blocks=0,frame=false,control=false;
  function skip(){
    let bytes=0;
    while(p<buf.length && ++blocks<=65536){
      const n=buf[p++];
      if(!n)return bytes;
      mediaRequire(p+n<=buf.length);bytes+=n;p+=n;
    }
    throw Error('invalid_gif');
  }
  while(p<buf.length && ++blocks<=65536){
    const tag=buf[p++];
    if(tag===0x3b){mediaRequire(frame);return p}
    if(tag===0x21){
      const label=buf[p++];
      if(label===0xfe){skip();continue}
      if(label===0xff)mediaProblem('animation');
      mediaRequire(!frame && !control && label===0xf9 && p+6<=buf.length &&
        buf[p]===4 && !(buf[p+1]&0xe0) && buf[p+5]===0);
      p+=6;control=true;continue;
    }
    if(tag===0x2c && frame)mediaProblem('animation');
    mediaRequire(tag===0x2c && p+9<=buf.length);
    const width=buf.readUInt16LE(p+4),height=buf.readUInt16LE(p+6);
    mediaDimensions(width,height);
    mediaRequire(buf.readUInt16LE(p)+width<=w && buf.readUInt16LE(p+2)+height<=h);
    const local=table(buf[p+8]);
    mediaRequire((local||global) && !(buf[p+8]&24));
    p+=9+local;
    mediaRequire(buf[p]>=2 && buf[p]<=8);
    p++;mediaRequire(skip()>0);frame=true;
  }
  throw Error('invalid_gif');
}

// Bound container structure and dimensions before sending bytes to an image decoder.
// This is a format check, not a full pixel decoder.
export function mediaMime(buf, incoming=null) {
  // Stop only at a structural end marker reached by the parser, never a byte
  // pattern inside an EXIF thumbnail or a compressed segment. A phone may
  // append a second exposure or motion data. Never return that extra payload.
  function finish(pos,type) {
    if(incoming) incoming.end=pos;
    else mediaRequire(pos===buf.length);
    return type;
  }
  mediaRequire(buf.length >= 13 && buf.length <= MEDIA_LIMIT);
  // The ChatGPT input path can return these formats. Outgoing WeChat pictures
  // remain JPEG/PNG until the receiver's rendering is verified.
  if(incoming?.step==='webp')return finish(mediaWebP(buf),'image/webp');
  if(incoming?.step==='gif')return finish(mediaGIF(buf),'image/gif');
  if (buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
    mediaRequire(buf.readUInt32BE(8) === 13 && buf.toString('latin1', 12, 16) === 'IHDR');
    mediaDimensions(buf.readUInt32BE(16), buf.readUInt32BE(20));
    mediaRequire(buf[26] === 0 && buf[27] === 0 && buf[28] <= 1);
    const depths = {0:[1,2,4,8,16], 2:[8,16], 3:[1,2,4,8], 4:[8,16], 6:[8,16]};
    mediaRequire(depths[buf[25]]?.includes(buf[24]));
    let data = 0;
    for (let pos = 33, count = 0; pos + 12 <= buf.length && count++ < 4096;) {
      const size = buf.readUInt32BE(pos);
      const tag = buf.toString('latin1', pos + 4, pos + 8);
      pos += size + 12;
      mediaRequire(pos <= buf.length && tag!=='IHDR');
      if(['acTL','fcTL','fdAT'].includes(tag))mediaProblem('animation');
      if (tag === 'IDAT') data += size;
      if (tag === 'IEND') {
        mediaRequire(data > 0 && size === 0);
        return finish(pos,'image/png');
      }
    }
    throw new Error('invalid_png');
  }
  mediaRequire(buf.readUInt16BE(0) === 0xffd8);
  let frame = false, scan = false;
  if(incoming)incoming.step='jpeg_marker';
  for (let pos = 2, count = 0; pos < buf.length && count++ < 4096;) {
    mediaRequire(buf[pos++] === 0xff);
    while (buf[pos] === 0xff) pos++;
    const marker = buf[pos++];
    if (marker === 0xd9) {
      mediaRequire(scan);
      return finish(pos,'image/jpeg');
    }
    if(incoming)incoming.step='jpeg_segment';
    const length = buf.readUInt16BE(pos);
    mediaRequire(length >= 2 && pos + length <= buf.length);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if(incoming)incoming.step='jpeg_frame';
      mediaRequire(!frame && length >= 11 && buf[pos + 2] === 8);
      const channels = buf[pos + 7];
      mediaRequire([1, 3, 4].includes(channels) && length === 8 + 3 * channels);
      mediaDimensions(buf.readUInt16BE(pos + 5), buf.readUInt16BE(pos + 3));
      frame = true;
    } else if (marker === 0xda) {
      if(incoming)incoming.step='jpeg_scan';
      mediaRequire(frame && length >= 8 && length === 6 + 2 * buf[pos + 2]);
      scan = true;
      pos += length;
      const start = pos;
      if(incoming)incoming.step='jpeg_data';
      // Skip entropy data, stuffed bytes and restart markers, including progressive scans.
      for (;;) {
        pos = buf.indexOf(0xff, pos);
        mediaRequire(pos >= start && pos + 1 < buf.length);
        const next = buf[pos + 1];
        if (next !== 0 && (next < 0xd0 || next > 0xd7)) { mediaRequire(pos > start); break; }
        pos += 2;
      }
      continue;
    } else {
      if(incoming)incoming.step='jpeg_marker';
      mediaRequire((marker >= 0xe0 && marker <= 0xef) || [0xc4, 0xdb, 0xdd, 0xfe].includes(marker));
    }
    pos += length;
  }
  throw new Error('invalid_jpeg');
}

function mediaProblem(stage) { throw mediaFailure('image_unavailable',stage); }
// Normalize an already escaped parameter returned by some CDN endpoints only
// after the canonical URL has failed. Never change origin, path or other fields.
function mediaAlternative(url) {
  const prefix=MEDIA_CDN+'download?encrypted_query_param=';
  if(!url.startsWith(prefix))return null;
  const param=url.slice(prefix.length);
  if(!param || param.includes('&'))return null;
  try {
    const value=decodeURIComponent(param);
    if(!/%[a-f0-9]{2}/i.test(value))return null;
    const decoded=decodeURIComponent(value);
    if(!/^[a-z0-9+/_=-]+$/i.test(decoded))return null;
    return mediaURL('download',null,decoded);
  } catch {return null}
}
async function mediaDownload(url, limit, diagnostic=false, deadline=Infinity,decoder=null,sink=null) {
  if(Date.now()>=deadline)mediaProblem('timeout');
  const wechat=url.startsWith(MEDIA_CDN);
  const signal=AbortSignal.timeout(Math.max(1,Math.min(20000,deadline-Date.now())));
  const get=target=>fetch(target,{method:'GET',redirect:'error',signal,cache:'no-store',
    headers:wechat?{'Accept':'*/*','Accept-Encoding':'identity','User-Agent':'DotWeChat/1.4'}:{}});
  let response=await get(url);
  const alternative=wechat&&response.status===400&&mediaAlternative(url);
  if(alternative){
    await response.body?.cancel().catch(()=>{});
    response=await get(alternative);
  }
  if(response.status!==200) {
    let code='http_'+response.status;
    // For the fixed test object only, bucket an error without logging or
    // exposing provider text, signed URLs, or any part of a user's photo.
    if(diagnostic&&response.status===400){
      const reader=response.body?.getReader();
      let description=response.headers.get('x-error-message')||'';
      try {
        if(reader){
          const {value}=await reader.read();
          if(value)description+=' '+new TextDecoder().decode(value.subarray(0,1024));
        }
      } catch {} finally { if(reader) await reader.cancel().catch(()=>{}); }
      const why=[['length',/too (?:long|large)|length/i],['header',/header|host name|user.agent/i],
        ['parameter',/param|argument|query|parse|decode|invalid url/i],['expired',/expir|timeout/i],
        ['missing',/not found|not exist|missing/i],['policy',/denied|forbid|permission/i],
        ['proxy',/cloudflare|nginx|proxy/i],['generic',/bad request/i]];
      code+='_'+(why.find(([,re])=>re.test(description))?.[0]|| (description.trim()?'other':'empty'));
    }else await response.body?.cancel().catch(()=>{});
    mediaProblem(code);
  }
  const reader = response.body?.getReader();
  if (!reader) mediaProblem('empty');
  try {
    if(Number(response.headers.get('content-length')) > limit) mediaProblem('size');
    // A tiny thumbnail or a lexically small document must not reserve the full
    // attachment budget. The streamed count is authoritative even if a server
    // omits Content-Length or advertises a shorter response.
    const sizeHint=Number(response.headers.get('content-length'));
    const initial=!sink&&Number.isSafeInteger(sizeHint)&&sizeHint>0?sizeHint:0;
    // For chunked replies, resize one backing store where the runtime permits
    // it. A fixed-size fallback keeps compatibility with older edge runtimes.
    const grow=!sink&&typeof ArrayBuffer.prototype.resize==='function';
    const backing=grow?new ArrayBuffer(initial,{maxByteLength:limit}):null;
    let out=grow?new Uint8Array(backing):Buffer.alloc(initial);
    let size=0,wire=0;
    const add=part=>{
      const end=size+part.byteLength;
      if(end>limit)mediaProblem('size');
      if(sink){sink(part);size=end;return}
      if(end>out.length){
        const capacity=Math.min(limit,Math.max(65536,out.length*2,end));
        if(grow)backing.resize(capacity);
        else{
          const next=Buffer.alloc(capacity);
          next.set(out.subarray(0,size));out=next;
        }
      }
      out.set(part,size);size=end;
    };
    for (;;) {
      const { value,done }=await reader.read();
      if(done){
        // A file cannot be exposed until the final padding has been validated.
        if(decoder)add(decoder.final());
        if(sink)return size;
        if(grow){
          backing.resize(size);
          return Buffer.from(backing,0,size);
        }
        return out.subarray(0,size);
      }
      if((wire+=value.byteLength)>limit)mediaProblem('size');
      if(decoder){
        // Process encrypted documents inline. Keep a bounded scratch chunk
        // instead of holding full ciphertext and plaintext simultaneously.
        for(let i=0;i<value.byteLength;i+=131072)add(decoder.update(value.subarray(i,i+131072)));
      }else add(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function incomingImage(data,raw=false) {
  if (!data.length) mediaProblem('empty');
  if (data.length>MEDIA_LIMIT) mediaProblem('size');
  const jpg=data[0]===255 && data[1]===216;
  const webp=data.toString('latin1',0,4)==='RIFF' && data.toString('latin1',8,12)==='WEBP';
  const gif=/^GIF8[79]a$/.test(data.toString('latin1',0,6));
  const png=data.subarray(0,8).toString('hex')==='89504e470d0a1a0a';
  if(!jpg && !png && !webp && !gif)mediaProblem('format');
  const parts={step:jpg?'jpeg_header':png?'png':webp?'webp':'gif'};
  let mimeType;
  try {mimeType=mediaMime(data,parts)}
  catch (error) {
    if(error.stage==='dimensions'||error.stage==='animation')throw error;
    mediaProblem(parts.step);
  }
  const image=data.subarray(0,parts.end);
  return {type:'image',mimeType,data:raw?image:image.toString('base64')};
}

// Keep one output buffer and a bounded temporary cipher block. Concatenating
// a full update() and final() would transiently allocate another entire file.
function mediaTransform(input,cipher,encrypt){
  const out = Buffer.alloc(encrypt ? input.length + 16 - input.length%16 : input.length);
  let written=0;
  const put=part=>{out.set(part,written);written+=part.length};
  for(let i=0;i<input.length;i+=131072)put(cipher.update(input.subarray(i,i+131072)));
  put(cipher.final());
  mediaRequire(encrypt ? written===out.length : written<out.length);
  return out.subarray(0,written);
}

export async function readImage(descriptor,diagnostic=false,raw=false) {
  let stage='descriptor';
  try {
    if(descriptor?.tooLarge)mediaProblem('size');
    const { url, key } = descriptor;
    mediaRequire(key === null || (typeof key === 'string' && MEDIA_HEX.test(key)));
    const target=mediaURL('download',url);
    stage='download';
    let content = await mediaDownload(target, MEDIA_LIMIT + (key ? 16 : 0),diagnostic);
    if (!content.length) mediaProblem('empty');
    let data = content;
    if (key) {
      stage='decrypt';
      // Prefer the encrypted wire format. Accept a plaintext response only
      // when it independently passes the complete same image validation.
      try {
        const decoder=createDecipheriv('aes-128-ecb',Buffer.from(key,'hex'),null);
        data=mediaTransform(content,decoder,false);
      } catch {
        try { return incomingImage(content,raw); } catch (e) {
          if(['size','dimensions','animation'].includes(e.stage))throw e;
          mediaProblem('decrypt');
        }
      }
    }
    content=null; // Drop the encrypted buffer before Base64 and JSON serialization.
    stage='container';
    return incomingImage(data,raw);
  } catch (e) {
    const known=/^(?:empty|size|dimensions|format|decrypt|png|gif|webp|animation|jpeg_(?:header|frame|segment|marker|scan|data)|http_[1-5][0-9]{2}|http_400_(?:length|header|parameter|expired|missing|policy|proxy|generic|other|empty))$/;
    if (e?.name==='TimeoutError'||e?.name==='AbortError') stage='timeout';
    else if(typeof e?.stage==='string' && known.test(e.stage))stage=e.stage;
    throw mediaFailure('image_unavailable',stage);
  }
}

export async function uploadImage({ data, mimeType, owner, wx, deadline=Infinity }) {
  let raw;
  try {
    mediaRequire(typeof owner === 'string' && owner.length > 0 && typeof wx === 'function');
    // Only the checked file loader supplies a Buffer. Direct tool data stays
    // on the original 3 MiB JSON budget to limit base64 copies.
    if(Buffer.isBuffer(data)){
      raw=data;
      if(raw.length>MEDIA_LIMIT)mediaProblem('size');
    }else{
      mediaRequire(typeof data==='string');
      if(data.length>4*IMAGE_INLINE_LIMIT/3)mediaProblem('inline_size');
      raw=Buffer.from(data,'base64');
      mediaRequire(raw.toString('base64')===data);
    }
    mediaRequire(mediaMime(raw)===mimeType);
  } catch(e) { throw mediaFailure('invalid_image',e.stage); }
  const {media, encryptedSize}=await mediaUpload(raw,owner,wx,deadline,1);
  return {type:2,image_item:{media,mid_size:encryptedSize}};
}

// A Workers FixedLengthStream supplies the exact Content-Length needed by
// the CDN without allocating another full-size encrypted body. Keep
// the buffer path for small attachments and hosts without this stream.
// https://developers.cloudflare.com/workers/runtime-apis/streams/transformstream/#fixedlengthstream
async function mediaPost(url,raw,key,length,deadline){
  const signal=AbortSignal.timeout(Math.min(20000,Math.max(1,deadline-Date.now())));
  const timedOut=err=>signal.aborted||Date.now()>=deadline||
    err?.name==='TimeoutError'||err?.name==='AbortError';
  const post=async body=>{
    try{
      return await fetch(url,{method:'POST',body,
        headers:{'Content-Type':'application/octet-stream'},redirect:'error',signal});
    }catch(err){mediaProblem(timedOut(err)?'upload_timeout':'upload_network')}
  };
  const cipher=createCipheriv('aes-128-ecb',key,null);
  if(raw.length<=IMAGE_INLINE_LIMIT||typeof globalThis.FixedLengthStream!=='function')
    return post(mediaTransform(raw,cipher,true));
  let readable,writer;
  try{
    const stream=new globalThis.FixedLengthStream(length);
    readable=stream.readable;writer=stream.writable.getWriter();
  }catch{mediaProblem('upload_stream')}
  let finalQueued=false,finished=false;
  const transfer=(async()=>{
    try{
      for(let pos=0;pos<raw.length;pos+=131072){
        if(timedOut())mediaProblem('upload_timeout');
        await writer.write(cipher.update(raw.subarray(pos,pos+131072)));
      }
      if(timedOut())mediaProblem('upload_timeout');
      const last=writer.write(cipher.final());
      finalQueued=true;
      await last;
      await writer.close();
      finished=true;
    }catch(err){
      writer.abort().catch(()=>{});
      mediaProblem(timedOut(err)?'upload_timeout':'upload_stream');
    }
  })();
  transfer.catch(()=>{});
  try{
    const res=await post(readable);
    if(res.status===200){
      // A peer can answer after reading exactly Content-Length, before
      // write(last) and close() settle. Only accept after both succeed.
      // An early success that never drains the final write must not hang.
      let onAbort;
      try{
        if(timedOut())mediaProblem('upload_timeout');
        if(!finalQueued)mediaProblem('upload_incomplete');
        if(!finished)await Promise.race([transfer,new Promise((_,reject)=>{
          onAbort=()=>reject(mediaFailure('image_unavailable','upload_timeout'));
          signal.addEventListener('abort',onAbort,{once:true});
        })]);
      }catch(err){
        res.body?.cancel().catch(()=>{});
        throw err;
      }finally{
        if(onAbort)signal.removeEventListener('abort',onAbort);
      }
    }
    return res;
  }finally{
    if(!finished)writer.abort().catch(()=>{});
  }
}

async function mediaUpload(raw,owner,wx,deadline,mediaType) {
  let stage='encrypt';
  try {
    // iLink requires this checksum and cipher for CDN interoperability.
    const key = randomBytes(16);
    const encryptedSize=raw.length+16-raw.length%16;
    const filekey = randomBytes(16).toString('hex');
    stage='ticket';
    const ticket = await wx('getuploadurl', {
      filekey, media_type: mediaType, to_user_id: owner, rawsize: raw.length,
      rawfilemd5: createHash('md5').update(raw).digest('hex'),
      filesize: encryptedSize, no_need_thumb: true, aeskey: key.toString('hex')
    });
    stage='upload_host';
    const url = mediaURL('upload', ticket.upload_full_url, ticket.upload_param, filekey);
    stage='upload';
    if(Date.now()>=deadline)mediaProblem('upload_timeout');
    const response=await mediaPost(url,raw,key,encryptedSize,deadline);
    await response.body?.cancel().catch(() => {});
    if(response.status!==200){
      if(Number.isInteger(response.status)&&response.status>=100&&response.status<=599)
        stage='upload_http_'+response.status;
      mediaRequire(false);
    }
    stage='upload_receipt';
    const download = mediaParam(response.headers.get('x-encrypted-param'));
    mediaURL('download', null, download);
    return {
      media: {
        encrypt_query_param: download, aes_key: Buffer.from(key.toString('hex')).toString('base64'),
        encrypt_type: 1
      },
      encryptedSize
    };
  } catch(err) {
    if(stage==='upload'&&['upload_timeout','upload_network','upload_stream','upload_incomplete'].includes(err?.stage))
      stage=err.stage;
    throw mediaFailure(mediaType===1?'image_upload_failed':'document_upload_failed',stage);
  }
}

// Download a transient ChatGPT file input. Do not persist the link or forward it to iLink.
export async function readAttachment(file,deadline=Infinity,raw=false) {
  try {
    const mime=file.mime_type;
    mediaRequire(mime === undefined || mime === 'image/png' || mime === 'image/jpeg');
    const bytes=await mediaAttachment(file,deadline,MEDIA_LIMIT);
    const mimeType = mediaMime(bytes);
    mediaRequire(mime === undefined || mimeType === mime);
    return {data:raw?bytes:bytes.toString('base64'),mimeType};
  } catch(e) { throw mediaFailure('image_attachment_failed',e.stage); }
}

async function mediaAttachment(file,deadline,limit) {
  const { download_url: url, file_id: fileId } = file;
  mediaRequire(typeof fileId === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(fileId));
  // Validate the original authority before URL parsing can normalize a port or userinfo.
  mediaRequire(typeof url === 'string' && url.length <= 8192 && /^[!-~]+$/.test(url) &&
    /^https:\/\/(?:files|sdmntpr[a-z0-9-]*)\.oaiusercontent\.com\//.test(url) && !/[#\\]/.test(url));
  const target = new URL(url);
  mediaRequire(target.pathname !== '/' && target.hostname.split('.')[0].length <= 63);
  return mediaDownload(url, limit,false,deadline);
}

// A normal MCP JSON result with backpressure. Serialize a validated, authorized
// picture in multiples of three bytes, so only the final chunk needs Base64
// padding. Never concatenate the image into an additional full JSON string.
function mediaImageResponse(id,{content},headers,release) {
  const [image,...notes]=content;
  let picture=image.data;
  mediaRequire(Buffer.isBuffer(picture)&&image.type==='image'&&
    notes.every(x=>x.type==='text'&&typeof x.text==='string'));
  const encoder=new TextEncoder();
  const head=JSON.stringify({jsonrpc:'2.0',id}).slice(0,-1)+
    ',"result":{"resultType":"complete","content":[{"type":"image","mimeType":'+
    JSON.stringify(image.mimeType)+',"data":"';
  const tail='"}'+notes.map(n=>','+JSON.stringify(n)).join('')+']}}';
  let pos=0,timer;
  const finish=()=>{
    if(!picture)return;
    picture=null;
    clearTimeout(timer);
    release?.();
  };
  const body=new ReadableStream({
    start(c){
      c.enqueue(encoder.encode(head));
      timer=setTimeout(()=>{finish();c.error(new Error('image_stream_timeout'))},30000);
      timer?.unref?.();
    },
    pull(c){
      try{
        const next=Math.min(picture.length,pos+3*16384);
        c.enqueue(encoder.encode(picture.subarray(pos,next).toString('base64')));
        pos=next;
        if(pos===picture.length){
          c.enqueue(encoder.encode(tail));
          c.close();
          finish()
        }
      }catch(e){finish();throw e}
    },
    cancel:finish
  });
  return new Response(body,{headers:{...headers,'Content-Type':'application/json'}})
}

// Per-isolate memory guard. No user data, request objects or promises cross
// requests. A dropped request leaves only a short timeout, not a durable lock.
// The caller holds this through JSON serialization and releases in finally.
const mediaHeavyTools=new Set(['wechat_image','wechat_document','wechat_check_output',
  'wechat_notify_media','wechat_reply_image','wechat_reply_generated_image','wechat_reply_document']);
let mediaLease;
function mediaClaim(name) {
  if(!mediaHeavyTools.has(name))return null;
  const now=Date.now();
  if(mediaLease?.until>now)throw mediaFailure('media_busy','busy');
  const lease={until:now+90000};
  mediaLease=lease;
  return ()=>{if(mediaLease===lease)mediaLease=null};
}
function mediaBudget(limit) {
  mediaRequire(Number.isSafeInteger(limit)&&limit>0&&(limit<=FILE_LIMIT||limit===LARGE_FILE_LIMIT));
  return limit;
}

// Shared only inside the Site. Never expose the returned URL, key, or CDN ticket.
// Unlike pictures, iLink files must always carry an AES key.
export const mediaTransport = {
  limit:FILE_LIMIT,
  largeLimit:LARGE_FILE_LIMIT,
  claim:mediaClaim,
  readPicture:descriptor=>readImage(descriptor,false,true),
  imageResponse:mediaImageResponse,
  imageLimit:MEDIA_LIMIT,
  capture(media) {
    const descriptor=mediaDescriptor({media});
    return descriptor?.key ? descriptor : null;
  },
  async read({url,key},deadline,limit=FILE_LIMIT,sink=null) {
    mediaRequire(typeof key==='string' && MEDIA_HEX.test(key) && Date.now()<deadline);
    mediaBudget(limit);
    const decoder=createDecipheriv('aes-128-ecb',Buffer.from(key,'hex'),null);
    // A sink is an internal staging buffer only. Its partial data must not be
    // released before the entire protected object and byte count pass.
    mediaRequire(sink===null||typeof sink==='function'&&limit===LARGE_FILE_LIMIT);
    const plain=await mediaDownload(mediaURL('download',url),limit+16-limit%16,false,deadline,decoder,sink);
    const count=sink?plain:plain.length;
    if(count>limit)mediaProblem('size');
    mediaRequire(count>0);
    return plain;
  },
  async attachment(file,deadline,limit=FILE_LIMIT) {
    return mediaAttachment(file,deadline,mediaBudget(limit));
  },
  async upload(raw,owner,wx,deadline,limit=FILE_LIMIT) {
    mediaRequire(Buffer.isBuffer(raw) && raw.length>0 && raw.length<=mediaBudget(limit));
    const uploaded=await mediaUpload(raw,owner,wx,deadline,3);
    return uploaded.media;
  }
};
