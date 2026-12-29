// Used only by cloud-test.mjs --media. All upstreams are synthetic and local.
import assert from 'node:assert/strict';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {testDocument} from '../assets/samples.mjs';

const png='iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADklEQVQI12OsY2BiYAAAAogAgvUbKvUAAAAASUVORK5CYII=';
const cdn='https://novac2c.cdn.weixin.qq.com/c2c/';
const files='https://files.oaiusercontent.com/';
const expected=['wechat_image','wechat_audio','wechat_document','wechat_reply_image',
 'wechat_reply_generated_image','wechat_reply_document','wechat_reply_voice'];

export function mediaHarness(base){
 const picture=Buffer.from(png,'base64'),pdf=testDocument('pdf'),doc=Buffer.from(pdf.data,'base64');
 const downloads=[],uploads=[],sent=[],blobs=new Map(),attachments=new Map();
 let incoming=[],ticket;
 const seal=(name,bytes)=>{
  const key=randomBytes(16),cipher=createCipheriv('aes-128-ecb',key,null);
  blobs.set(name,Buffer.concat([cipher.update(bytes),cipher.final()]));
  return {encrypt_query_param:name,aes_key:key.toString('base64')};
 };
 const photo={type:2,image_item:{media:seal('private-photo',picture)}};
 const voice={type:3,voice_item:{text:'  fixture-transcript  ',encode_type:1,bits_per_sample:16,
  sample_rate:16000,playtime:100,media:seal('private-sound',Buffer.alloc(3200))}};
 const paper={type:4,file_item:{file_name:'private-report.pdf',len:String(doc.length),media:seal('private-doc',doc)}};
 const dm=(id,item,extra={})=>({...base,message_id:String(id),context_token:'ctx-'+id,
  create_time_ms:Date.now()-1,item_list:[item],...extra});
 const inspectEvent=data=>assert.doesNotMatch(data,/private-|fixture-|aes_key|encrypt_query_param|ctx-|oaiusercontent|weixin\.qq/);
 const respond=async req=>{
  const url=new URL(req.url),auth=req.headers.get('authorization');
  if(req.url.startsWith(files)){
   assert.equal(auth,null);assert.equal(req.method,'GET');
   assert.ok(attachments.has(req.url));
   return new Response(attachments.get(req.url));
  }
  if(req.url.startsWith(cdn)){
   assert.equal(auth,null);
   const name=url.searchParams.get('encrypted_query_param');
   if(url.pathname==='/c2c/download'){
    assert.equal(req.method,'GET');assert.ok(blobs.has(name));
    downloads.push(name);return new Response(blobs.get(name));
   }
   assert.equal(url.pathname,'/c2c/upload');assert.equal(req.method,'POST');
   assert.equal(name,'private-upload');assert.equal(url.searchParams.get('filekey'),ticket.filekey);
   const body=Buffer.from(await req.arrayBuffer());
   assert.equal(body.length,ticket.filesize);
   const dec=createDecipheriv('aes-128-ecb',Buffer.from(ticket.aeskey,'hex'),null);
   const bytes=Buffer.concat([dec.update(body),dec.final()]);
   assert.equal(bytes.length,ticket.rawsize);
   uploads.push({bytes,ticket});ticket=null;
   return new Response(null,{headers:{'x-encrypted-param':'private-receipt-'+uploads.length}});
  }
  assert.equal(url.origin,'https://ilinkai.weixin.qq.com');
  if(url.pathname.endsWith('/getupdates')){
   assert.equal(auth,'Bearer fixture-bot-token');
   const msgs=incoming;incoming=[];
   return Response.json({msgs,get_updates_buf:'media-cursor'});
  }
  if(url.pathname.endsWith('/getuploadurl')){
   assert.equal(auth,'Bearer fixture-bot-token');assert.ok(!ticket);
   ticket=await req.json();assert.equal(ticket.to_user_id,'owner');
   return Response.json({upload_param:'private-upload'});
  }
  if(url.pathname.endsWith('/sendmessage')){
   assert.equal(auth,'Bearer fixture-bot-token');
   const {msg}=await req.json();
   assert.equal(msg.to_user_id,'owner');assert.equal(msg.item_list.length,1);
   assert.ok(!JSON.stringify(msg).includes('oaiusercontent'));
   const item=msg.item_list[0],delivery=(item.image_item||item.file_item)?.media;
   assert.equal(delivery?.encrypt_query_param,'private-receipt-'+uploads.length);
   assert.equal(Buffer.from(delivery.aes_key,'base64').toString(),uploads.at(-1).ticket.aeskey);
   sent.push(msg);return Response.json({ret:0});
  }
 };
 async function run({connect,manage,events,sub,call,rpc,tool,result,tick,db}){
  const status=async()=>{const r=await manage('status');assert.equal(r.status,200);return r.json()};
  const denied=async(name,params)=>{
   const r=await call('tools/call',{name,arguments:params});
   if(r.status===200){
    const {result,error}=await r.json();
    assert.ok(result?.isError===true||error?.code===-32001);
   }
   else assert.ok([400,401,403,409].includes(r.status),'expected closed access, got '+r.status);
  };
  const collect=async(...batch)=>{
   const offset=events.length;incoming=batch;
   await tick();assert.equal(incoming.length,0,'worker did not poll');
   return events.slice(offset);
  };
  const inbox=async ref=>{
   const {messages}=await result('wechat_inbox',{ref});
   assert.equal(messages.length,1);assert.equal(messages[0].ref,ref);return messages[0];
  };
  const read=async(name,ref)=>{
   const r=await tool(name,{ref});assert.ok(!r.isError,r.content[0]?.text);return r.content[0];
  };
  const verifyReply=async(name,ref,args,context,bytes,kind)=>{
   const count=sent.length;
   const r=await tool(name,{ref,...args});assert.ok(!r.isError,r.content[0]?.text);
   assert.equal(JSON.parse(r.content[0].text).accepted,true);
   assert.equal(sent.length,count+1);assert.equal(sent.at(-1).context_token,'ctx-'+context);
   assert.equal(sent.at(-1).item_list[0].type,kind);
   assert.deepEqual(uploads.at(-1).bytes,bytes);
   await denied('wechat_reply',{ref,text:'duplicate'});
   assert.equal(sent.length,count+1);
  };
  await connect(false);
  assert.ok((await rpc('events/subscribe',sub)).id);
  const qr=await tool('wechat_bind_begin');
  assert.equal((await tool('wechat_bind_scan',{nonce:qr._meta.nonce}))._meta.status,'confirmed');
  assert.equal((await status()).media,false);
  assert.equal((await manage('media',{enabled:true,key:'incorrect'})).status,403);
  assert.ok([400,409].includes((await manage('media',{enabled:'yes'})).status));
  assert.equal((await status()).media,false);
  assert.deepEqual(await collect(dm(200,photo),dm(201,voice),dm(202,paper)),[]);
  await denied('wechat_image',{ref:'missing'});
  assert.equal((await manage('media',{enabled:true})).status,200);
  assert.equal((await status()).media,true);
  await denied('wechat_image',{ref:'missing'});
  const beforeConsent=await result('wechat_status');
  assert.ok(beforeConsent.media&&!beforeConsent.mediaConsent&&!beforeConsent.mediaAuthorized);
  assert.equal((await rpc('tools/list')).tools.length,6);
  assert.equal(downloads.length,0);
  await connect(true);
  assert.ok((await rpc('events/subscribe',sub)).id);
  const state=await result('wechat_status');
  assert.ok(state.bound&&state.mediaConsent&&state.mediaAuthorized&&state.subscriptionAuthorized);
  const names=(await rpc('tools/list')).tools.map(t=>t.name);
  for(const name of expected)assert.ok(names.includes(name),'missing '+name);
  assert.equal(names.includes('wechat_notify_media'),false);
  await wait(25);
  const refs=await collect(dm(301,photo),dm(302,voice),dm(303,paper),dm(304,photo,{group_id:'room'}),
   dm(305,paper,{from_user_id:'other'}),dm(306,voice,{create_time_ms:1}));
  assert.equal(refs.length,3);assert.equal(new Set(refs).size,3);
  const [picRef,soundRef,docRef]=refs;
  const pictureInfo=await inbox(picRef),soundInfo=await inbox(soundRef),report=await inbox(docRef);
  assert.equal(pictureInfo.imageCount,1);
  assert.equal(soundInfo.voice,'transcribed');assert.equal(soundInfo.body,'fixture-transcript');
  assert.equal(report.document.name,'private-report.pdf');assert.equal(report.document.size,doc.length);
  assert.doesNotMatch(JSON.stringify([pictureInfo,soundInfo,report]),/aes_key|encrypt_query_param|private-(photo|sound|doc)|ctx-/);
  await denied('wechat_image',{ref:docRef});await denied('wechat_document',{ref:soundRef});
  assert.deepEqual(downloads,[]);
  assert.deepEqual(await read('wechat_image',picRef),{type:'image',mimeType:'image/png',data:png});
  const audio=await read('wechat_audio',soundRef);
  assert.equal(audio.type,'audio');assert.equal(audio.mimeType,'audio/wav');
  const wav=Buffer.from(audio.data,'base64');assert.equal(wav.length,3244);
  const file=await read('wechat_document',docRef);
  assert.equal(file.type,'resource');assert.equal(file.resource.mimeType,pdf.mimeType);
  assert.equal(file.resource.blob,pdf.data);
  assert.deepEqual(downloads,['private-photo','private-sound','private-doc']);
  inspectEvent(JSON.stringify([await result('wechat_status'),await status()]));
  inspectEvent((await db.prepare('SELECT sealed FROM wx_state').first()).sealed);
  console.log('OK: text-only default, separate owner and OAuth consent, same login, signed refs, encrypted image, transcript, PCM and PDF');
  await verifyReply('wechat_reply_image',picRef,{data:png,mimeType:'image/png'},301,picture,2);
  const attachment=(name,bytes)=>{
   const download_url=files+name;
   attachments.set(download_url,bytes);return {file_id:'file_demo',file_name:name,download_url};
  };
  await verifyReply('wechat_reply_voice',soundRef,{file:attachment('voice.wav',wav)},302,wav,4);
  await verifyReply('wechat_reply_document',docRef,pdf,303,doc,4);
  const [generated,pending,large]=await collect(dm(310,{type:1,text_item:{text:'image'}}),
   dm(311,photo,{session_id:'other'}),dm(312,{type:1,text_item:{text:'file'}},{session_id:'docs'}),
   dm(313,voice,{room_id:'group'}));
  await verifyReply('wechat_reply_generated_image',generated,{file:attachment('generated.png',picture)},310,picture,2);
  // Inline attachment bodies may exceed the old text-only 64 KiB request cap.
  const reportBytes=Buffer.from('private-fixture-line\n'.repeat(4000));
  const inline={mimeType:'text/plain',fileName:'report.txt',data:reportBytes.toString('base64')};
  await verifyReply('wechat_reply_document',large,inline,312,reportBytes,4);
  assert.equal((await inbox(pending)).imageCount,1);
  assert.equal((await manage('media',{enabled:false})).status,200);
  const disabled=await status();assert.equal(disabled.media,false);assert.ok(disabled.bound);
  await denied('wechat_image',{ref:pending});
  await denied('wechat_reply_image',{ref:pending,data:png,mimeType:'image/png'});
  assert.equal((await rpc('tools/list')).tools.length,6);
  assert.equal((await call('tools/call',{name:'wechat_reply_document',arguments:{ref:pending,...inline}})).status,413);
  assert.equal(downloads.length,3);assert.equal(uploads.length,5);assert.equal(sent.length,5);
  console.log('OK: image, voice file, PDF, large inline text and generated image replies, shared one-reply guard, no media delivery after opt-out');
 }
 return {inspectEvent,respond,run};
}
