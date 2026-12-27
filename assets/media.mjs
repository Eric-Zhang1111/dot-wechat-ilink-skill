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
function mediaFailure(code) {
  // Never forward decoder exceptions, remote error text, keys or signed URLs.
  return Object.assign(new Error(code), { safe: code });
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
export function captureImage(item) {
  try {
    if (item?.type !== 2 || !item.image_item?.media) return null;
    const image = item.image_item;
    if (image.mid_size != null) {
      mediaRequire(Number.isSafeInteger(image.mid_size) && image.mid_size >= 0 && image.mid_size <= MEDIA_LIMIT + 16);
    }
    return {
      url: mediaURL('download', image.media.full_url, image.media.encrypt_query_param),
      key: mediaKey(image)
    };
  } catch { return null; }
}

function mediaDimensions(w, h) {
  mediaRequire(w > 0 && h > 0 && w <= 8192 && h <= 8192 && w * h <= 16777216);
}

// Bound container structure and dimensions before sending bytes to an image decoder.
// This is a format check, not a full pixel decoder.
function mediaMime(buf) {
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
        mediaRequire(data > 0 && size === 0 && pos === buf.length);
        return 'image/png';
      }
    }
    throw new Error('invalid_png');
  }
  mediaRequire(buf.readUInt16BE(0) === 0xffd8);
  let frame = false, scan = false;
  for (let pos = 2, count = 0; pos < buf.length && count++ < 4096;) {
    mediaRequire(buf[pos++] === 0xff);
    while (buf[pos] === 0xff) pos++;
    const marker = buf[pos++];
    if (marker === 0xd9) {
      mediaRequire(scan && pos === buf.length);
      return 'image/jpeg';
    }
    const length = buf.readUInt16BE(pos);
    mediaRequire(length >= 2 && pos + length <= buf.length);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      mediaRequire(!frame && length >= 11 && buf[pos + 2] === 8);
      const channels = buf[pos + 7];
      mediaRequire([1, 3, 4].includes(channels) && length === 8 + 3 * channels);
      mediaDimensions(buf.readUInt16BE(pos + 5), buf.readUInt16BE(pos + 3));
      frame = true;
    } else if (marker === 0xda) {
      mediaRequire(frame && length >= 8 && length === 6 + 2 * buf[pos + 2]);
      scan = true;
      pos += length;
      const start = pos;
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
      mediaRequire((marker >= 0xe0 && marker <= 0xef) || [0xc4, 0xdb, 0xdd, 0xfe].includes(marker));
    }
    pos += length;
  }
  throw new Error('invalid_jpeg');
}

async function mediaDownload(url, limit) {
  const response = await fetch(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(20000) });
  const reader = response.body?.getReader();
  mediaRequire(reader);
  try {
    mediaRequire(response.status === 200 && Number(response.headers.get('content-length')) <= limit);
    const out = Buffer.alloc(limit);
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return out.subarray(0, size);
      mediaRequire(size + value.byteLength <= limit);
      out.set(value, size);
      size += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function readImage(descriptor) {
  try {
    const { url, key } = descriptor;
    mediaRequire(key === null || (typeof key === 'string' && MEDIA_HEX.test(key)));
    const content = await mediaDownload(mediaURL('download', url), MEDIA_LIMIT + (key ? 16 : 0));
    let data = content;
    if (key) {
      const decoder = createDecipheriv('aes-128-ecb', Buffer.from(key, 'hex'), null);
      data = Buffer.concat([decoder.update(content), decoder.final()]);
    }
    return { type: 'image', mimeType: mediaMime(data), data: data.toString('base64') };
  } catch { throw mediaFailure('image_unavailable'); }
}

export async function uploadImage({ data, mimeType, owner, wx }) {
  let raw;
  try {
    mediaRequire(typeof owner === 'string' && owner.length > 0 && typeof wx === 'function');
    mediaRequire(typeof data === 'string' && data.length <= 4 * MEDIA_LIMIT / 3);
    raw = Buffer.from(data, 'base64');
    mediaRequire(raw.toString('base64') === data && mediaMime(raw) === mimeType);
  } catch { throw mediaFailure('invalid_image'); }
  try {
    // iLink requires this checksum and cipher for CDN interoperability.
    const key = randomBytes(16);
    const encoder = createCipheriv('aes-128-ecb', key, null);
    const encrypted = Buffer.concat([encoder.update(raw), encoder.final()]);
    const filekey = randomBytes(16).toString('hex');
    const ticket = await wx('getuploadurl', {
      filekey, media_type: 1, to_user_id: owner, rawsize: raw.length,
      rawfilemd5: createHash('md5').update(raw).digest('hex'),
      filesize: encrypted.length, no_need_thumb: true, aeskey: key.toString('hex')
    });
    const url = mediaURL('upload', ticket.upload_full_url, ticket.upload_param, filekey);
    const response = await fetch(url, {
      method: 'POST', body: encrypted, headers: { 'Content-Type': 'application/octet-stream' },
      redirect: 'error', signal: AbortSignal.timeout(20000)
    });
    await response.body?.cancel().catch(() => {});
    mediaRequire(response.status === 200);
    const download = mediaParam(response.headers.get('x-encrypted-param'));
    mediaURL('download', null, download);
    return { type: 2, image_item: {
      media: {
        encrypt_query_param: download, aes_key: Buffer.from(key.toString('hex')).toString('base64'),
        encrypt_type: 1
      },
      mid_size: encrypted.length
    } };
  } catch { throw mediaFailure('image_upload_failed'); }
}

// Download a transient ChatGPT file input. Do not persist the link or forward it to iLink.
export async function readAttachment(file) {
  try {
    const { download_url: url, file_id: fileId, mime_type: mime } = file;
    mediaRequire(typeof fileId === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(fileId));
    mediaRequire(mime === undefined || mime === 'image/png' || mime === 'image/jpeg');
    // Validate the original authority before URL parsing can normalize a port or userinfo.
    mediaRequire(typeof url === 'string' && url.length <= 8192 && /^[!-~]+$/.test(url) &&
      /^https:\/\/(?:files|sdmntpr[a-z0-9-]*)\.oaiusercontent\.com\//.test(url) && !/[#\\]/.test(url));
    const target = new URL(url);
    mediaRequire(target.pathname !== '/' && target.hostname.split('.')[0].length <= 63);
    const bytes = await mediaDownload(url, MEDIA_LIMIT);
    const mimeType = mediaMime(bytes);
    mediaRequire(mime === undefined || mimeType === mime);
    return { data: bytes.toString('base64'), mimeType };
  } catch { throw mediaFailure('image_attachment_failed'); }
}
