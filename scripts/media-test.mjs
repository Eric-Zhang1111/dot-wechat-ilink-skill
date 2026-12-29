// Offline protocol fixtures. No real account, external requests, or stored files.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import {crc32} from 'node:zlib';
import { captureImage, readImage, uploadImage, readAttachment, mediaTransport } from '../assets/media.mjs';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADklEQVQI12OsY2BiYAAAAogAgvUbKvUAAAAASUVORK5CYII=';
const jpeg = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAACAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AJ//Z';
const progressive = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wgALCAACAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAv/aAAgBAQAAAAEf/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oACAEBAAAAEP8A/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxB//9k=';
const sample = Buffer.from(png, 'base64');
const imageLimit=16*1024*1024;
const gif='R0lGODdhAgACAIEAAAB/JQAAAAAAAAAAACwAAAAAAgACAAAIBgABCAQQEAA7';
const webps=[
  'UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoCAAIAAUAmJaACdLoAA5gA/vIiX+LaR0KZD/6nH/xpH/GkfQoAAA==',
  'UklGRhwAAABXRUJQVlA4TBAAAAAvAUAAEAfQv2hJxwIR0f8A',
  'UklGRlgAAABXRUJQVlA4WAoAAAAQAAAAAQAAAQAAQUxQSAUAAAAAY2NjYwBWUDggLAAAAJABAJ0BKgIAAgABQCYloAJ0ugADmAD+8iJf4tpHQpkP/qcf/Gkf8aR9CgAA',
  'UklGRlgAAABXRUJQVlA4WAoAAAAIAAAAAQAAAQAAVlA4ICwAAACQAQCdASoCAAIAAUAmJaACdLoAA5gA/vIiX+LaR0KZD/6nH/xpH/GkfQoAAEVYSUYFAAAAaGVsbG8A'
];
const key = Buffer.alloc(16, 5);
const cdn = 'https://novac2c.cdn.weixin.qq.com/c2c/';
const param = 'fixture+/=&?';
const download = cdn + 'download?encrypted_query_param=fixture%2B%2F%3D%26%3F';
const input = (media, image = {}) => ({type:2, image_item:{media, ...image}});
const block = (data = png, mimeType = 'image/png') => ({type:'image', data, mimeType});
const expectFailure = (promise, code) => assert.rejects(promise, e =>
  e.safe === code && e.message === code && !String(e.stack).includes('private-fixture'));
const noMedia = promise => expectFailure(promise, 'image_unavailable');
const noUpload = promise => expectFailure(promise, 'image_upload_failed');
const descriptor = captureImage(input({encrypt_query_param:param}));
const originalFetch = globalThis.fetch;
let network, requests = 0, passed = 0;
const pass = label => console.log('ok', ++passed, label);
globalThis.fetch = async (url, opts) => {
  requests++;
  assert.equal(opts.redirect, 'error');
  assert.ok(opts.signal);
  assert.equal(opts.headers?.Authorization, undefined);
  return network(url, opts);
};

try {
  assert.equal(captureImage(null), null);
  assert.equal(captureImage({type:1}), null);
  assert.equal(captureImage(input({})), null);
  assert.equal(captureImage(input({encrypt_query_param:'x'.repeat(3000)})), null);
  assert.equal(captureImage(input({full_url:download, aes_key:'bad'})), null);
  assert.equal(captureImage(input({full_url:download}, {aeskey:'oops'})), null);
  assert.equal(mediaTransport.imageLimit,imageLimit);
  assert.equal(mediaTransport.limit,20*1024*1024);
  assert.equal(mediaTransport.largeLimit,32*1024*1024);
  const release=mediaTransport.claim('wechat_image');
  try{
    for(const name of ['wechat_image','wechat_document','wechat_check_output','wechat_notify_media',
      'wechat_reply_image','wechat_reply_generated_image','wechat_reply_document'])
      assert.throws(()=>mediaTransport.claim(name),e=>e.safe==='media_busy');
    for(const name of ['wechat_status','wechat_inbox','wechat_notify','wechat_reply','wechat_task_update'])
      assert.equal(mediaTransport.claim(name),null);
  }finally{release()}
  const renewed=mediaTransport.claim('wechat_check_output');
  release();
  assert.throws(()=>mediaTransport.claim('wechat_image'),e=>e.safe==='media_busy');
  renewed();
  const clock=Date.now;
  try{
    const started=clock();
    Date.now=()=>started;
    const abandoned=mediaTransport.claim('wechat_image');
    Date.now=()=>started+89999;
    assert.throws(()=>mediaTransport.claim('wechat_document'),e=>e.safe==='media_busy');
    Date.now=()=>started+90000;
    const next=mediaTransport.claim('wechat_document');
    abandoned();
    assert.throws(()=>mediaTransport.claim('wechat_image'),e=>e.safe==='media_busy');
    next();
  }finally{Date.now=clock}
  pass('per-isolate admission, independent text and status, timeout recovery, stale release cannot unlock later transfer');
  assert.deepEqual(captureImage(input({full_url:download}, {mid_size:4000000})),descriptor);
  assert.deepEqual(captureImage(input({full_url:download}, {mid_size:imageLimit+16})),descriptor);
  const oversized=captureImage(input({full_url:download}, {mid_size:imageLimit+17}));
  assert.deepEqual(oversized,{tooLarge:true});
  await assert.rejects(readImage(oversized),e=>e.stage==='size');
  const tiny=captureImage(input({encrypt_query_param:'too-big'}, {
    mid_size:imageLimit*3,thumb_media:{full_url:download},thumb_size:sample.length}));
  assert.deepEqual(tiny,{...descriptor,thumbnail:true,reason:'size'});
  assert.deepEqual(captureImage(input({full_url:download},{mid_size:imageLimit+17,
    thumb_media:{full_url:download}})),{tooLarge:true});
  assert.equal(captureImage(input({full_url:download},{mid_size:-1})),null);
  const bad = [
    'http://novac2c.cdn.weixin.qq.com/c2c/download?x',
    'https://novac2c.cdn.weixin.qq.com.example.org/c2c/download?x',
    'https://novac2c.cdn.weixin.qq.com@evil.test/c2c/download?x',
    'https://novac2c.cdn.weixin.qq.com:8443/c2c/download?x',
    cdn+'not-download?x', cdn+'../download?x', cdn+'download?x#fragment', cdn+'download?x\n'
  ];
  for (const url of bad) {
    assert.equal(captureImage(input({full_url:url, encrypt_query_param:param})), null);
    await noMedia(readImage({...descriptor, url}));
  }
  assert.equal(requests, 0);
  pass('validate descriptor, size and CDN origin before any request');

  network = (url, opts) => {
    assert.equal(opts.method, 'GET');
    assert.equal(url, download);
    return new Response(sample);
  };
  assert.deepEqual(await readImage(JSON.parse(JSON.stringify(descriptor))), block());
  assert.deepEqual(await readImage(tiny),block());
  const rawPicture=await mediaTransport.readPicture(descriptor);
  assert.deepEqual(rawPicture.data,sample);
  const delivery=(image=rawPicture,notes=[])=>mediaTransport.imageResponse('quoted "id" 你好',
    {content:[image,...notes]},{'Cache-Control':'private, no-store'},mediaTransport.claim('wechat_image'));
  const note={type:'text',text:'缩略图 "低清晰度"'};
  const preview=delivery(rawPicture,[note]);
  assert.equal(preview.headers.get('cache-control'),'private, no-store');
  assert.equal(preview.headers.get('content-type'),'application/json');
  assert.deepEqual(await preview.json(),{jsonrpc:'2.0',id:'quoted "id" 你好',
    result:{resultType:'complete',content:[block(),note]}});
  const held=delivery();
  assert.throws(()=>delivery(),e=>e.safe==='media_busy');
  await held.body.cancel();
  const unread=globalThis.setTimeout;
  let alarm;
  try{
    globalThis.setTimeout=(fn,ms)=>{assert.equal(ms,30000);alarm=fn;return 1};
    const stalled=delivery();
    alarm();
    await assert.rejects(stalled.text(),/image_stream_timeout/);
  }finally{globalThis.setTimeout=unread}
  for(const n of [49152,49153,49154,98305]){
    const data=Buffer.alloc(n,254);
    const read=await delivery({...rawPicture,data}).json();
    assert.equal(read.result.content[0].data,data.toString('base64'));
  }
  pass('JSON stream matches Base64 across every padding boundary, preserves thumbnail notes, unlocks on cancel/timeout');
  const encoder = createCipheriv('aes-128-ecb', key, null);
  const payload = Buffer.concat([encoder.update(sample), encoder.final()]);
  network = url => {
    assert.equal(url, download);
    return new Response(payload);
  };
  for (const item of [
    input({full_url:download, encrypt_query_param:'ignored', aes_key:'ignored'}, {aeskey:key.toString('hex')}),
    input({encrypt_query_param:param, aes_key:key.toString('base64')}),
    input({encrypt_query_param:param, aes_key:Buffer.from(key.toString('hex')).toString('base64')})
  ]) assert.deepEqual(await readImage(captureImage(item)), block());
  await noMedia(readImage({...descriptor, key:'invalid'}));
  await noMedia(readImage({...descriptor, key:Buffer.alloc(16,8).toString('hex')}));
  pass('plaintext and encrypted images, full URLs, both key encodings and direct-key priority');

  let cancelled = false;
  network = () => new Response(new ReadableStream({
    start(ctrl) { ctrl.enqueue(new Uint8Array(imageLimit)); ctrl.enqueue(Uint8Array.of(1)); },
    cancel() { cancelled = true; }
  }));
  await noMedia(readImage(descriptor));
  assert.equal(cancelled, true);
  network = () => new Response(sample, {headers:{'content-length':String(imageLimit+1)}});
  await noMedia(readImage(descriptor));
  network = () => new Response('private-fixture', {status:302, headers:{location:'https://elsewhere.test/'}});
  await noMedia(readImage(descriptor));
  network = () => { throw Error('private-fixture'); };
  await noMedia(readImage(descriptor));
  pass('cap untrusted streams, reject oversized length and redirects, redact failures');

  const brokenPng = Buffer.from(sample);
  brokenPng.writeUInt32BE(8193,16);
  const pixels = Buffer.from(sample);
  pixels.writeUInt32BE(8192,16); pixels.writeUInt32BE(8192,20);
  const animated = Buffer.from(sample);
  animated.write('acTL',37);
  const hugeJpeg = Buffer.from(jpeg,'base64');
  hugeJpeg.writeUInt16BE(9999,hugeJpeg.indexOf(Buffer.from([255,192]))+5);
  const wx = () => { throw Error('should not request a ticket'); };
  const initial = requests;
  for (const data of ['notBase64!',png+' ',jpeg,'A'.repeat(4194308)]) {
    await expectFailure(uploadImage({owner:'owner', wx, data, mimeType:'image/png'}), 'invalid_image');
  }
  assert.equal(requests, initial);
  for (const buf of [Buffer.from('<svg/>'), brokenPng, pixels, animated, hugeJpeg,
    sample.subarray(0,-1), Buffer.from(jpeg,'base64').subarray(0,-4)]) {
    network = () => new Response(buf);
    await noMedia(readImage(descriptor));
    const mimeType = buf[0] === 255 ? 'image/jpeg' : 'image/png';
    await expectFailure(uploadImage({owner:'owner', wx, mimeType, data:buf.toString('base64')}), 'invalid_image');
  }
  pass('reject invalid base64, mismatched MIME, oversized dimensions and malformed containers');

  network=()=>new Response(Buffer.concat([Buffer.from(jpeg,'base64'),Buffer.alloc(8)]));
  assert.deepEqual(await readImage(descriptor),block(jpeg,'image/jpeg'));
  network=()=>new Response(sample);
  assert.deepEqual(await readImage({...descriptor,key:key.toString('hex')}),block());
  for (const [stage,data] of [['png',sample.subarray(0,-2)],['dimensions',pixels],['format',Buffer.from('other')],['empty',Buffer.alloc(0)]]) {
    network=()=>new Response(data);
    await assert.rejects(readImage(descriptor),e=>e.stage===stage);
  }
  network=()=>{ throw Object.assign(new Error('private-fixture'),{name:'TimeoutError'}) };
  await assert.rejects(readImage(descriptor),e=>e.stage==='timeout');
  pass('bounded JPEG padding, validated plaintext fallback, diagnostic categories');

  const phoneTrailer=Buffer.from('motion metadata never included');
  const original=Buffer.from(jpeg,'base64');
  const wrapped=Buffer.concat([original.subarray(0,2),Buffer.from([255,225,0,8,9,7,255,217,4,2]),original.subarray(2)]);
  for (const inner of [wrapped,Buffer.from(progressive,'base64'),sample]) {
    const padded=Buffer.concat([inner,phoneTrailer]);
    network=()=>new Response(padded);
    const back=await readImage(descriptor);
    assert.deepEqual(Buffer.from(back.data,'base64'),inner);
    await expectFailure(uploadImage({data:padded.toString('base64'),owner:'owner',wx,mimeType:back.mimeType}),'invalid_image');
  }
  pass('return the primary phone image only, skipping embedded markers and discarding trailers');
  const canonical=cdn+'download?encrypted_query_param=xyz%2B%2F%3D';
  const tried=[];
  network=(url,opts)=>{
    tried.push(url);
    assert.equal(opts.headers['Accept-Encoding'],'identity');
    assert.equal(opts.cache,'no-store');
    return url===canonical ? new Response(sample) : new Response(null,{status:400});
  };
  assert.deepEqual(await readImage(captureImage(input({encrypt_query_param:'xyz%2B%2F%3D'}))),block());
  assert.deepEqual(tried,[canonical.replaceAll('%','%25'),canonical]);
  pass('bounded normalization for previously escaped CDN parameters');

  network=()=>new Response('untrusted parameter private-fixture',{status:400});
  await assert.rejects(readImage(descriptor,true),e=>e.stage==='http_400_parameter'&&!JSON.stringify(e).includes('private-fixture'));
  await assert.rejects(readImage(descriptor),e=>e.stage==='http_400');
  const keys = new Set();
  for (const image of [block(),block(jpeg,'image/jpeg'),block(progressive,'image/jpeg')]) {
    const raw = Buffer.from(image.data,'base64');
    let ticket, encrypted;
    const issue = async (path, body) => {
      assert.equal(path, 'getuploadurl');
      assert.equal(body.media_type, 1);
      assert.equal(body.to_user_id, 'owner');
      assert.equal(body.no_need_thumb, true);
      assert.equal(body.rawsize, raw.length);
      assert.equal(body.rawfilemd5, createHash('md5').update(raw).digest('hex'));
      assert.equal(body.filesize, 16 * (1 + Math.floor(raw.length / 16)));
      assert.match(body.filekey,/^[0-9a-f]{32}$/);
      assert.match(body.aeskey,/^[0-9a-f]{32}$/);
      keys.add(body.aeskey);
      ticket = body;
      return image.data === png ? {upload_full_url:cdn+'upload?ticket=demo'} : {upload_param:param};
    };
    network = (url, opts) => {
      if (opts.method === 'POST') {
        const expected = image.data === png ? cdn+'upload?ticket=demo' :
          cdn+'upload?encrypted_query_param=fixture%2B%2F%3D%26%3F&filekey='+ticket.filekey;
        assert.equal(url, expected);
        assert.equal(opts.headers['Content-Type'],'application/octet-stream');
        encrypted = Buffer.from(opts.body);
        assert.equal(encrypted.length,ticket.filesize);
        const verify = createDecipheriv('aes-128-ecb',Buffer.from(ticket.aeskey,'hex'),null);
        assert.deepEqual(Buffer.concat([verify.update(encrypted),verify.final()]),raw);
        return new Response('unused', {headers:{'x-encrypted-param':param}});
      }
      assert.equal(url,download);
      return new Response(encrypted);
    };
    const item = await uploadImage({...image,owner:'owner',wx:issue});
    assert.deepEqual(item, input({
      encrypt_query_param:param, aes_key:Buffer.from(ticket.aeskey).toString('base64'), encrypt_type:1
    }, {mid_size:ticket.filesize}));
    assert.deepEqual(await readImage(captureImage(item)),image);
  }
  assert.equal(keys.size,3);
  pass('PNG, baseline and progressive JPEG upload, independent verification and round-trip');

  const send = issue => uploadImage({...block(),owner:'owner',wx:issue});
  const start = requests;
  for (const url of bad) await noUpload(send(async () => ({upload_full_url:url, upload_param:param})));
  await noUpload(send(async () => ({})));
  await noUpload(send(async () => { throw new Error('private-fixture'); }));
  assert.equal(requests,start);
  const ticket = async () => ({upload_param:param});
  const failedAt=(promise,stage)=>assert.rejects(promise,e=>
    e.safe==='image_upload_failed'&&e.message===e.safe&&e.stage===stage&&
    !JSON.stringify(e).includes('private-fixture')&&!String(e.stack).includes('private-fixture'));
  for (const status of [200,301,400,503]) {
    network = () => new Response('private-fixture', {status});
    await failedAt(send(ticket),status===200?'upload_receipt':'upload_http_'+status);
  }
  assert.equal(requests,start+4);
  pass('refuse unsafe upload targets, missing receipts and upstream errors with no automatic replay');
  for(const name of ['TimeoutError','AbortError','TypeError']){
    network=()=>{throw Object.assign(Error('private-fixture'),{name,stage:'private-fixture'})};
    await failedAt(send(ticket),name==='TypeError'?'upload_network':'upload_timeout');
  }
  await failedAt(uploadImage({...block(),owner:'owner',wx:ticket,deadline:Date.now()-10}),'upload_timeout');
  assert.equal(requests,start+7);
  pass('network failure and timeout are distinct redacted upload stages, expired budget never POSTs');

  const file = {file_id:'file_demo',download_url:'https://files.oaiusercontent.com/pic?sig=private-fixture'};
  const rejectFile = file => expectFailure(readAttachment(file),'image_attachment_failed');
  for (const origin of ['files', 'sdmntpr', 'sdmntprwestus2-1']) {
    const download_url = 'https://'+origin+'.oaiusercontent.com/pic?sig=private-fixture';
    network = (url, opts) => {
      assert.equal(url, download_url);
      assert.equal(opts.method, 'GET');
      return new Response(sample);
    };
    assert.deepEqual(await readAttachment({...file, download_url}), {data:png,mimeType:'image/png'});
  }
  network = () => new Response(Buffer.from(jpeg,'base64'));
  assert.deepEqual(await readAttachment({...file, mime_type:'image/jpeg', file_name:'ignored'}),
    {data:jpeg, mimeType:'image/jpeg'});
  await rejectFile({...file, mime_type:'image/png'});
  network = () => new Response('<svg/>', {headers:{'Content-Type':'image/png'}});
  await rejectFile(file);
  pass('ChatGPT direct file inputs validate content and omit private file metadata');

  const beforeFiles = requests;
  for (const download_url of [
    'http://files.oaiusercontent.com/a', 'https://files.oaiusercontent.com.attacker.test/a',
    'https://files.oaiusercontent.com@attacker.test/a', 'https://user:password@files.oaiusercontent.com/a',
    'https://files.oaiusercontent.com:443/a', 'https://files.oaiusercontent.com:8443/a',
    'https://files.oaiusercontent.com/a#token', 'https://files.oaiusercontent.com/a#',
    'https://foo.oaiusercontent.com/a', 'https://sdmntpr.host.oaiusercontent.com/a',
    'https://sdmntprabc.oaiusercontent.com.evil.test/a', download
  ]) await rejectFile({...file, download_url});
  for (const file_id of [null,undefined,'',' ',123]) await rejectFile({...file, file_id});
  await rejectFile({...file,mime_type:'text/html'});
  assert.equal(requests, beforeFiles);
  network = () => new Response(null,{status:302, headers:{location:'https://elsewhere.test/'}});
  await rejectFile(file);
  network = () => new Response(sample,{headers:{'content-length':String(imageLimit+1)}});
  await rejectFile(file);
  network = () => { throw Error('private-fixture'); };
  await rejectFile(file);
  assert.equal(requests, beforeFiles + 3);
  pass('reject unauthorized file domains, credentials, ports, missing IDs, redirects and oversized files');

  for(const encoded of [gif,...webps]){
    const bytes=Buffer.from(encoded,'base64');
    const mimeType=encoded===gif?'image/gif':'image/webp';
    network=()=>new Response(Buffer.concat([bytes,Buffer.from('unused trailer')]));
    assert.deepEqual(await readImage(descriptor),block(encoded,mimeType));
    await expectFailure(uploadImage({owner:'owner',wx,data:encoded,mimeType}),'invalid_image');
    network=()=>new Response(bytes);
    await rejectFile(file);
  }
  const badFormat=async(bytes,stage)=>{
    network=()=>new Response(bytes);
    await assert.rejects(readImage(descriptor),e=>e.stage===stage);
  };
  await badFormat(animated,'animation');
  const one=Buffer.from(gif,'base64');
  await badFormat(Buffer.concat([one.subarray(0,-1),one.subarray(25)]),'animation');
  await badFormat(one.subarray(0,-1),'gif');
  const invalidFrame=Buffer.from(one);invalidFrame.writeUInt16LE(3,30);
  await badFormat(invalidFrame,'gif');
  const animatedWebp=Buffer.from(webps[2],'base64');animatedWebp[20]|=2;
  await badFormat(animatedWebp,'animation');
  const over=Buffer.from(webps[1],'base64');over.writeUInt32LE(0x0fffffff,21);
  await badFormat(over,'dimensions');
  const inconsistent=Buffer.from(webps[2],'base64');inconsistent[24]++;
  await badFormat(inconsistent,'webp');
  const badWebp=Buffer.from(webps[0],'base64');badWebp.writeUInt32LE(0xffffffff,16);
  await badFormat(badWebp,'webp');
  pass('inbound static GIF, lossy/lossless/alpha WebP, metadata and animation rejection');

  const expires=requests;
  await rejectFile({...file,file_id:'file-invalid!'});
  await expectFailure(readAttachment(file,Date.now()-1,true),'image_attachment_failed');
  assert.equal(requests,expires);
  const chunked=(contents,reported)=>new Response(new ReadableStream({
    start(ctrl) {
      for(let pos=0;pos<contents.length;pos+=49151)ctrl.enqueue(contents.subarray(pos,pos+49151));
      ctrl.close();
    }
  }),{headers:{'content-length':String(reported)}});
  const extra=Buffer.alloc(300000,42);
  network=()=>chunked(extra,13);
  assert.deepEqual(await mediaTransport.attachment(file,Infinity),extra);
  network=()=>new Response(sample,{headers:{'content-length':String(mediaTransport.limit+1)}});
  await assert.rejects(mediaTransport.attachment(file,Infinity),e=>e.stage==='size');
  pass('deadlines, adaptive buffer growth and independent document ceiling');

  const encryptedRef={url:download,key:key.toString('hex')};
  const attempts=requests;
  for(const n of [null,'4000',0,-1,0.5,Infinity,NaN,mediaTransport.limit+1])
    await assert.rejects(mediaTransport.read(encryptedRef,Infinity,n));
  assert.equal(requests,attempts);
  const small=Buffer.alloc(31,7);
  const encrypt=b=>{
    const c=createCipheriv('aes-128-ecb',key,null);
    return Buffer.concat([c.update(b),c.final()]);
  };
  // Different plaintext lengths can have the same encrypted length.
  const pieces=encrypt(small);
  network=()=>new Response(new ReadableStream({start(ctrl){
    for(const b of pieces)ctrl.enqueue(Uint8Array.of(b));
    ctrl.close();
  }}),{headers:{'content-length':'1'}});
  assert.deepEqual(await mediaTransport.read(encryptedRef,Infinity,31),small);
  await assert.rejects(mediaTransport.read(encryptedRef,Infinity,30));
  let stopped=false;
  network=()=>new Response(new ReadableStream({
    start(ctrl){ctrl.enqueue(pieces);ctrl.enqueue(Uint8Array.of(0))},
    cancel(){stopped=true}
  }));
  await assert.rejects(mediaTransport.read(encryptedRef,Infinity,31),e=>e.stage==='size');
  assert.equal(stopped,true);
  network=()=>new Response(pieces.subarray(0,-1));
  await assert.rejects(mediaTransport.read(encryptedRef,Infinity,31));
  // A short/long voice item must not silently inherit the document ceiling.
  const audioLimit=3*1024*1024;
  network=()=>new Response(encrypt(Buffer.alloc(audioLimit,3)));
  assert.equal((await mediaTransport.read(encryptedRef,Infinity,audioLimit)).length,audioLimit);
  network=()=>new Response(encrypt(Buffer.alloc(audioLimit+1,3)));
  await assert.rejects(mediaTransport.read(encryptedRef,Infinity,audioLimit));
  pass('independent plaintext and wire bounds, tiny chunks, invalid final block and stream cancellation');

  // A valid PNG at the exact budget, with an ancillary private chunk.
  const big=Buffer.alloc(imageLimit);
  sample.copy(big,0,0,33);
  const offset=33, chunkLen=imageLimit-sample.length-12;
  big.writeUInt32BE(chunkLen,offset);big.write('teSt',offset+4);
  const end=offset+8+chunkLen;
  big.writeUInt32BE(crc32(big.subarray(offset+4,end)),end);
  sample.copy(big,end+4,33);
  const rawHash=createHash('sha256').update(big).digest('hex');
  network=()=>chunked(big,64);
  const inputFile=await readAttachment(file,Infinity,true);
  assert.ok(Buffer.isBuffer(inputFile.data));
  assert.equal(inputFile.mimeType,'image/png');
  assert.equal(inputFile.data.length,imageLimit);
  assert.equal(createHash('sha256').update(inputFile.data).digest('hex'),rawHash);
  await assert.rejects(uploadImage({data:'A'.repeat(4194308),owner:'owner',wx,mimeType:'image/png'}),
    e=>e.safe==='invalid_image'&&e.stage==='inline_size');
  await assert.rejects(uploadImage({data:Buffer.alloc(imageLimit+1),owner:'owner',wx,mimeType:'image/png'}),
    e=>e.safe==='invalid_image'&&e.stage==='size');
  let transferred;
  network=(url,opts)=>{
    transferred=opts.body;
    assert.equal(transferred.length,imageLimit+16);
    return new Response(null,{headers:{'x-encrypted-param':'large'}});
  };
  const sent=await uploadImage({...inputFile,owner:'owner',wx:ticket});
  network=()=>chunked(transferred,transferred.length);
  const incoming=await readImage(captureImage(sent));
  assert.equal(createHash('sha256').update(incoming.data,'base64').digest('hex'),rawHash);
  pass('16 MiB exact image round-trip without intermediate file base64, 3 MiB inline budget retained');

  // Exercise the Workers fixed-length upload branch, including an early CDN
  // refusal. The real workerd length contract is mirrored by this local stream.
  const native=globalThis.FixedLengthStream;
  try{
    let size,expected,nChunks,params;
    globalThis.FixedLengthStream=class extends TransformStream {
      constructor(length){
        super({
          transform(buf,ctrl){
            size+=buf.byteLength;nChunks++;
            assert.ok(buf.byteLength<=131088);
            assert.ok(size<=length);ctrl.enqueue(buf);
          },
          flush(){assert.equal(size,length)}
        });
        expected=length;size=0;nChunks=0;
      }
    };
    const initiate=async(path,t)=>{params=t;return {upload_param:param}};
    network=async(url,opts)=>{
      assert.equal(params.filesize,expected);
      assert.equal(expected,imageLimit+16);
      const decoder=createDecipheriv('aes-128-ecb',Buffer.from(params.aeskey,'hex'),null);
      const hash=createHash('sha256');
      for await(const chunk of opts.body)hash.update(decoder.update(chunk));
      hash.update(decoder.final());
      assert.equal(hash.digest('hex'),rawHash);
      assert.ok(nChunks>1);
      return new Response(null,{headers:{'x-encrypted-param':'uploaded'}});
    };
    const once=()=>uploadImage({...inputFile,owner:'owner',wx:initiate});
    assert.equal((await once()).image_item.mid_size,expected);
    // A CDN can acknowledge the exact Content-Length without awaiting EOF.
    // The last writer promise is still pending when the reader is resumed.
    network=async(url,{body})=>{
      const reader=body.getReader();
      let left=params.filesize;
      while(left>0){
        const {value,done}=await reader.read();
        assert.equal(done,false);
        left-=value.byteLength;
      }
      assert.equal(left,0);
      reader.releaseLock();
      return new Response(null,{headers:{'x-encrypted-param':'exact-length'}});
    };
    const beforeExact=requests;
    assert.equal((await once()).image_item.media.encrypt_query_param,'exact-length');
    assert.equal(requests,beforeExact+1);
    pass('exact-length acknowledgment before EOF awaits the final write and close without re-uploading');

    const count0=requests;
    network=()=>new Response(null,{status:413});
    await assert.rejects(once(),e=>e.safe==='image_upload_failed'&&e.stage==='upload_http_413');
    network=()=>new Response(null,{headers:{'x-encrypted-param':'false-positive'}});
    await failedAt(once(),'upload_incomplete');
    network=()=>{throw Error('dropped request')};
    await failedAt(once(),'upload_network');
    assert.equal(requests,count0+3);

    // Keep completion pending after the exact wire count, then exercise both
    // failure branches. No HTTP 200 header alone is enough to send a reply.
    const nativeTimeout=AbortSignal.timeout;
    try{
      for(const mode of ['bad-close','stalled-write']){
        const controller=new AbortController();
        AbortSignal.timeout=()=>controller.signal;
        let aborts=0;
        globalThis.FixedLengthStream=class {
          constructor(bytes){
            let resolveRead;
            this.readable=new Promise(resolve=>{resolveRead=resolve});
            this.writable={getWriter:()=>({
              write(part){
                bytes-=part.length;
                if(bytes!==0)return Promise.resolve();
                resolveRead();
                if(mode==='stalled-write')return new Promise(()=>{});
                return Promise.resolve();
              },
              close(){throw Error('private-fixture')},
              abort(){aborts++;return Promise.resolve()}
            })};
          }
        };
        network=async(url,{body})=>{
          await body;
          if(mode==='stalled-write')setImmediate(()=>controller.abort());
          return new Response(null,{headers:{'x-encrypted-param':'false-positive'}});
        };
        await failedAt(once(),mode==='bad-close'?'upload_stream':'upload_timeout');
        assert.ok(aborts>0);
      }
    }finally{AbortSignal.timeout=nativeTimeout}
    assert.equal(requests,count0+5);
  }finally{
    if(native===undefined)delete globalThis.FixedLengthStream;
    else globalThis.FixedLengthStream=native;
  }
  pass('bounded encrypted upload chunks, fixed wire length, early refusal and no retry');
} finally {
  globalThis.fetch = originalFetch;
}
