// Private iLink media transport. Keep descriptors and upload items inside the bridge.
// Wire format: https://github.com/Tencent/openclaw-weixin/blob/main/docs/protocol.md
import { Buffer } from 'node:buffer';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const MEDIA_LIMIT = 3 * 1024 * 1024;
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
  if (!full) return thumb ? {...thumb,thumbnail:true} : null;
  // Only the thumbnail of this very same incoming item can serve as fallback.
  if (thumb && thumb.url!==full.url && full.url.length+thumb.url.length<=3072) full.thumb=thumb;
  return full;
}

function mediaDimensions(w, h) {
  if (!(w > 0 && h > 0 && w <= 8192 && h <= 8192 && w * h <= 16777216))
    throw mediaFailure('image_unavailable','dimensions');
}

// Bound container structure and dimensions before sending bytes to an image decoder.
// This is a format check, not a full pixel decoder.
function mediaMime(buf, incoming=null) {
  // Stop only at a structural end marker reached by the parser, never a byte
  // pattern inside an EXIF thumbnail or a compressed segment. A phone may
  // append a second exposure or motion data. Never return that extra payload.
  function finish(pos,type) {
    if(incoming) incoming.end=pos;
    else mediaRequire(pos===buf.length);
    return type;
  }
  mediaRequire(buf.length >= 32 && buf.length <= MEDIA_LIMIT);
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
      mediaRequire(pos <= buf.length && !['acTL', 'fcTL', 'fdAT', 'IHDR'].includes(tag));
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
async function mediaDownload(url, limit, diagnostic=false, deadline=Infinity) {
  const wechat=url.startsWith(MEDIA_CDN);
  const signal=AbortSignal.timeout(Math.max(1,Math.min(20000,deadline-Date.now())));
  const get=target=>fetch(target,{method:'GET',redirect:'error',signal,cache:'no-store',
    headers:wechat?{'Accept':'*/*','Accept-Encoding':'identity','User-Agent':'DotWeChat/1.1'}:{}});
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
    const out = Buffer.alloc(limit);
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return out.subarray(0, size);
      if(size + value.byteLength > limit) mediaProblem('size');
      out.set(value, size);
      size += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function incomingImage(data) {
  if (!data.length) mediaProblem('empty');
  if (data.length>MEDIA_LIMIT) mediaProblem('size');
  const jpg=data[0]===255 && data[1]===216;
  if (!jpg && data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a') mediaProblem('format');
  const parts={step:jpg?'jpeg_header':'png'};
  let mimeType;
  try {mimeType=mediaMime(data,parts)}
  catch (error) {
    if(error.stage==='dimensions')throw error;
    mediaProblem(parts.step);
  }
  return {type:'image',mimeType,data:data.subarray(0,parts.end).toString('base64')};
}

export async function readImage(descriptor,diagnostic=false) {
  let stage='descriptor';
  try {
    const { url, key } = descriptor;
    mediaRequire(key === null || (typeof key === 'string' && MEDIA_HEX.test(key)));
    const target=mediaURL('download',url);
    stage='download';
    const content = await mediaDownload(target, MEDIA_LIMIT + (key ? 16 : 0),diagnostic);
    if (!content.length) mediaProblem('empty');
    let data = content;
    if (key) {
      stage='decrypt';
      // Prefer the encrypted wire format. Accept a plaintext response only
      // when it independently passes the complete same image validation.
      try {
        const decoder=createDecipheriv('aes-128-ecb',Buffer.from(key,'hex'),null);
        data=Buffer.concat([decoder.update(content),decoder.final()]);
      } catch {
        try { return incomingImage(content); } catch { mediaProblem('decrypt'); }
      }
    }
    stage='container';
    return incomingImage(data);
  } catch (e) {
    const known=/^(?:empty|size|dimensions|format|decrypt|png|jpeg_(?:header|frame|segment|marker|scan|data)|http_[1-5][0-9]{2}|http_400_(?:length|header|parameter|expired|missing|policy|proxy|generic|other|empty))$/;
    if (e?.name==='TimeoutError'||e?.name==='AbortError') stage='timeout';
    else if(typeof e?.stage==='string' && known.test(e.stage))stage=e.stage;
    throw mediaFailure('image_unavailable',stage);
  }
}

export async function uploadImage({ data, mimeType, owner, wx, deadline=Infinity }) {
  let raw;
  try {
    mediaRequire(typeof owner === 'string' && owner.length > 0 && typeof wx === 'function');
    mediaRequire(typeof data === 'string' && data.length <= 4 * MEDIA_LIMIT / 3);
    raw = Buffer.from(data, 'base64');
    mediaRequire(raw.toString('base64') === data && mediaMime(raw) === mimeType);
  } catch { throw mediaFailure('invalid_image'); }
  const {media, encryptedSize}=await mediaUpload(raw,owner,wx,deadline,1);
  return {type:2,image_item:{media,mid_size:encryptedSize}};
}

async function mediaUpload(raw,owner,wx,deadline,mediaType) {
  let stage='encrypt';
  try {
    // iLink requires this checksum and cipher for CDN interoperability.
    const key = randomBytes(16);
    const encoder = createCipheriv('aes-128-ecb', key, null);
    const encrypted = Buffer.concat([encoder.update(raw), encoder.final()]);
    const filekey = randomBytes(16).toString('hex');
    stage='ticket';
    const ticket = await wx('getuploadurl', {
      filekey, media_type: mediaType, to_user_id: owner, rawsize: raw.length,
      rawfilemd5: createHash('md5').update(raw).digest('hex'),
      filesize: encrypted.length, no_need_thumb: true, aeskey: key.toString('hex')
    });
    stage='upload_host';
    const url = mediaURL('upload', ticket.upload_full_url, ticket.upload_param, filekey);
    stage='upload';
    mediaRequire(Date.now()<deadline);
    const response = await fetch(url, {
      method: 'POST', body: encrypted, headers: { 'Content-Type': 'application/octet-stream' },
      redirect: 'error', signal: AbortSignal.timeout(Math.min(20000,Math.max(1,deadline-Date.now())))
    });
    await response.body?.cancel().catch(() => {});
    if(response.status!==200){stage='upload_http_'+response.status;mediaRequire(false)}
    stage='upload_receipt';
    const download = mediaParam(response.headers.get('x-encrypted-param'));
    mediaURL('download', null, download);
    return {
      media: {
        encrypt_query_param: download, aes_key: Buffer.from(key.toString('hex')).toString('base64'),
        encrypt_type: 1
      },
      encryptedSize: encrypted.length
    };
  } catch { throw mediaFailure(mediaType===1?'image_upload_failed':'document_upload_failed',stage); }
}

// Download a transient ChatGPT file input. Do not persist the link or forward it to iLink.
export async function readAttachment(file,deadline=Infinity) {
  try {
    const mime=file.mime_type;
    mediaRequire(mime === undefined || mime === 'image/png' || mime === 'image/jpeg');
    const bytes=await mediaAttachment(file,deadline);
    const mimeType = mediaMime(bytes);
    mediaRequire(mime === undefined || mimeType === mime);
    return { data: bytes.toString('base64'), mimeType };
  } catch { throw mediaFailure('image_attachment_failed'); }
}

async function mediaAttachment(file,deadline) {
  const { download_url: url, file_id: fileId } = file;
  mediaRequire(typeof fileId === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(fileId));
  // Validate the original authority before URL parsing can normalize a port or userinfo.
  mediaRequire(typeof url === 'string' && url.length <= 8192 && /^[!-~]+$/.test(url) &&
    /^https:\/\/(?:files|sdmntpr[a-z0-9-]*)\.oaiusercontent\.com\//.test(url) && !/[#\\]/.test(url));
  const target = new URL(url);
  mediaRequire(target.pathname !== '/' && target.hostname.split('.')[0].length <= 63);
  return mediaDownload(url, MEDIA_LIMIT,false,deadline);
}

// Shared only inside the Site. Never expose the returned URL, key, or CDN ticket.
// Unlike pictures, iLink files must always carry an AES key.
export const mediaTransport = {
  limit:MEDIA_LIMIT,
  capture(media) {
    const descriptor=mediaDescriptor({media});
    return descriptor?.key ? descriptor : null;
  },
  async read({url,key},deadline) {
    mediaRequire(typeof key==='string' && MEDIA_HEX.test(key) && Date.now()<deadline);
    const raw=await mediaDownload(mediaURL('download',url),MEDIA_LIMIT+16,false,deadline);
    const decoder=createDecipheriv('aes-128-ecb',Buffer.from(key,'hex'),null);
    const plain=Buffer.concat([decoder.update(raw),decoder.final()]);
    mediaRequire(plain.length>0 && plain.length<=MEDIA_LIMIT);
    return plain;
  },
  attachment:mediaAttachment,
  async upload(raw,owner,wx,deadline) {
    const uploaded=await mediaUpload(raw,owner,wx,deadline,3);
    return uploaded.media;
  }
};
