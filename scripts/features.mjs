// End-to-end through the shipped Worker, with local SQLite and fake upstreams.
import {createCipheriv} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {bundle} from './bundle.mjs';

const worker=(await import('data:text/javascript;base64,'+Buffer.from(bundle()).toString('base64'))).default;
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../assets/schema.sql',import.meta.url),'utf8'));
const env={BRIDGE_KEY:Buffer.alloc(32,8).toString('base64'),DB:{prepare(sql){
  const q=db.prepare(sql);
  return {first:()=>q.get(),bind:(...args)=>({run:()=>({meta:q.run(...args)})})};
}}};
const root='https://owner.test',callback='https://chatgpt.com/fixture';
const post=async(path,body={},who='me',origin=root)=>(await worker.fetch(new Request(root+path,{
  method:'POST',headers:{'oai-authenticated-user-id':who,origin,'X-Dot-UI':'1','Content-Type':'application/json'},
  body:JSON.stringify(body)
}),env)).json();
const rpc=(method,params={},who)=>post('/mcp',{jsonrpc:'2.0',id:1,method,params},who);
const tool=async(name,args={},who)=>(await rpc('tools/call',{name,arguments:args},who)).result;
const result=async(...args)=>{
  const r=await tool(...args);assert.ok(!r.isError,r.content[0]?.text);
  return JSON.parse(r.content[0].text);
};
async function denied(name,args,reason,who){
  const r=await tool(name,args,who);
  assert.equal(r.isError,true);assert.equal(r.content[0].text,reason);
}
const png='iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADklEQVQI12OsY2BiYAAAAogAgvUbKvUAAAAASUVORK5CYII=';
const photo={type:2,image_item:{media:{encrypt_query_param:'fixture-sensitive'}}};
const file={file_id:'file_test',download_url:'https://files.oaiusercontent.com/attachment?t=fixture-sensitive'};
const pic={data:png,mimeType:'image/png'};
const event='wechat.message.received';
const sub={name:event,arguments:{},delivery:{mode:'webhook',url:callback,secret:'whsec_'+Buffer.alloc(32,6).toString('base64')}};
let n=0,clock=1800000000000,qrCount=0,scan='expired',downloads=0,uploads=0,attached=0,sendFail=false;
const passed=label=>console.log('ok',++n,label);
const sent=[],updates=[],events=[],cursors=[];
Date.now=()=>clock;
// The clock is controlled by the fixture, skip the real empty-page backoff.
// Speed up grouping waits without firing the stream's cancellation deadline.
const realTimeout=globalThis.setTimeout;
globalThis.setTimeout=(fn,ms,...args)=>ms>=30000?realTimeout(fn,ms,...args):queueMicrotask(fn);
const dm=(id,text,offset=0,extra={})=>({message_type:1,message_id:id,from_user_id:'owner',to_user_id:'bot',
  create_time_ms:clock+offset,context_token:'ctx-'+id,item_list:[{type:1,text_item:{text}}],...extra});
const batch=async(...batches)=>{updates.push(...batches);const state=await post('/poll');assert.equal(state.error,null);return state};
const inbox=async ref=>(await result('wechat_inbox',{ref})).messages;
let intercept,whileDownloading,whileTicket;
globalThis.fetch=async (url,init)=>{
  assert.equal(init.redirect,'error');
  if(url===callback){
    const b=JSON.parse(init.body);
    if(b.challenge)return Response.json({challenge:b.challenge});
    events.push(b);
    return Response.json({});
  }
  if(url===file.download_url){
    attached++;if(whileDownloading)await whileDownloading();return new Response(Buffer.from(png,'base64'));
  }
  if(url.startsWith('https://novac2c.cdn.weixin.qq.com/c2c/download?')){
    downloads++;return new Response(Buffer.from(png,'base64'));
  }
  if(url.startsWith('https://novac2c.cdn.weixin.qq.com/c2c/upload?')){
    uploads++;
    if(intercept)await intercept();
    return new Response(null,{headers:{'x-encrypted-param':'fixture-sensitive'}});
  }
  assert.equal(new URL(url).origin,'https://ilinkai.weixin.qq.com');
  const body=JSON.parse(init.body||'{}');
  if(url.includes('get_bot_qrcode')){
    qrCount++;return Response.json({qrcode:'private-ticket',qrcode_img_content:'https://weixin.qq.com/qr-test'});
  }
  if(url.includes('get_qrcode_status'))return Response.json({status:scan,ilink_user_id:'owner',ilink_bot_id:'bot',bot_token:'fixture-sensitive'});
  assert.equal(init.headers.Authorization,'Bearer fixture-sensitive');
  if(url.endsWith('getupdates')){
    cursors.push(body.get_updates_buf);
    const msgs=updates.shift()??[];
    if(msgs==='timeout')throw Object.assign(Error('mock timeout'),{name:'TimeoutError'});
    return Response.json({msgs,get_updates_buf:'c'+cursors.length});
  }
  if(url.endsWith('getuploadurl')){
    assert.equal(body.to_user_id,'owner');
    if(whileTicket)await whileTicket();
    return Response.json({upload_param:'ticket'});
  }
  if(url.endsWith('sendmessage')){
    sent.push(body.msg);
    if(sendFail)throw Error('connection closed');
    return Response.json({ret:0});
  }
  throw Error('unexpected request');
};

const tools=(await rpc('tools/list')).result.tools;
assert.deepEqual(tools.filter(t=>t._meta?.ui?.visibility.includes('app')).map(t=>t.name),['wechat_bind_begin','wechat_bind_scan']);
assert.deepEqual(tools.find(t=>t.name==='wechat_reply_image')._meta['openai/fileParams'],['file']);
assert.ok((await rpc('initialize')).result.capabilities.resources);
const uri=(await rpc('resources/list')).result.resources[0].uri;
assert.match((await rpc('resources/read',{uri})).result.contents[0].text,/ui\/initialize/);
assert.ok((await rpc('resources/read',{uri:'ui://other'})).error);
assert.ok((await rpc('tools/call',{name:'wechat_bind_begin'},'')).error);
assert.equal((await tool('wechat_bind_begin'))._meta.status,'inactive');
await rpc('events/subscribe',sub);
assert.equal((await tool('wechat_bind_card')).structuredContent.bound,false);
assert.equal(qrCount,0);
const first=await tool('wechat_bind_begin');
assert.deepEqual(first.content,[]);
assert.match(first._meta.img,/^data:image\/svg/);
assert.equal((await tool('wechat_bind_scan',{nonce:first._meta.nonce}))._meta.status,'expired');
scan='confirmed';
const second=await tool('wechat_bind_begin');
assert.equal(second._meta.status,'ready');
assert.equal((await tool('wechat_bind_scan',{nonce:second._meta.nonce}))._meta.status,'confirmed');
assert.equal((await tool('wechat_bind_begin'))._meta.status,'bound');
assert.equal(qrCount,2);
passed('MCP discovery, card-only QR, expired ticket replacement, no rebind');

const opts={images:true,merge:true,topics:['科研']};
const prompt={topic:'科研',id:'week-01',text:'meeting'};
const state=await result('wechat_status');
assert.ok(!state.images&&!state.merge&&!state.notifications.enabled);
await denied('wechat_notify',prompt,'notify_inactive');
assert.equal((await post('/settings',opts,'guest')).error,'identity');
assert.deepEqual(await post('/settings',opts,''),{});
assert.deepEqual(await post('/settings',opts,'me','https://elsewhere.test'),{});
assert.equal((await post('/settings',{...opts,topics:['*']})).error,'notify_topics');
const manyTopics=Array.from({length:25},(_,i)=>'提醒'+i);
const freshConfig={images:false,merge:false};
const savedMany=await post('/settings',{...freshConfig,ifSettingsAt:state.settingsAt,topics:manyTopics});
assert.deepEqual(savedMany.notifications.topics,manyTopics);
assert.equal((await post('/settings',{...freshConfig,ifSettingsAt:state.settingsAt,topics:[]})).error,'settings_changed');
assert.deepEqual((await result('wechat_status')).notifications.topics,manyTopics);
assert.equal((await post('/settings',{...freshConfig,topics:Array.from({length:120},(_,i)=>'提醒'.repeat(13)+i)})).error,'notify_topics');
const clearedMany=await post('/settings',{...freshConfig,ifSettingsAt:savedMany.settingsAt,topics:[]});
assert.ok(clearedMany.settingsAt>savedMany.settingsAt);
await batch([dm('x','',0,{item_list:[photo]}),dm('a','first'),dm('b','second')]);
assert.equal(events.length,2);assert.equal(cursors.length,1);
const ref=events[0].data.ref;
await denied('wechat_image',{ref},'images_disabled');
await denied('wechat_reply_image',{ref,...pic},'images_disabled');
assert.equal((await inbox(ref))[0].body,'first');
assert.equal(downloads+uploads+sent.length,0);
passed('default behavior, cross-owner and cross-origin settings denied');

await post('/settings',opts);
clock+=10000;
await batch([dm('old-picture','',-12000,{item_list:[photo]})]);
assert.equal(events.length,2);
await batch([dm('bad-time','',0,{create_time_ms:undefined,item_list:[photo]}),dm('old','before',-10001),dm('later','future',100)]);
await denied('wechat_notify',prompt,'notify_context');
assert.equal(events.length,4);
const prior=events.length, before=cursors.length;
const one=dm('p1','first',-2000),two=dm('p2','second',-1000),three=dm('p3','third');
await batch([one,two],[two,three]);
assert.equal(cursors.length,before+5); // Bound empty-page retries.
assert.equal(cursors.at(-1),'c'+(cursors.length-1));
assert.equal(events.length,prior+1);
const group=events.at(-1).data.ref;
const [m]=await inbox(group);
assert.equal(m.parts,3);assert.equal(m.body,'first\nsecond\nthird');
assert.equal((await result('wechat_status')).merged,2);
await result('wechat_reply',{ref:group,text:'answer'});
assert.equal(sent.at(-1).context_token,'ctx-p3');
await denied('wechat_reply_image',{ref:group,...pic},'not_pending');
passed('adjacent texts across two polls, one event and one final-context reply');

await result('wechat_notify',prompt);
assert.equal(sent.at(-1).context_token,'ctx-p3');
await denied('wechat_notify',prompt,'notify_duplicate');
await denied('wechat_notify',{...prompt,topic:'other'},'notify_topic');
await post('/pause');await post('/resume');
await denied('wechat_notify',{...prompt,id:'week-02'},'notify_context');
assert.equal(sent.length,2);
passed('old, missing or future timestamps do not grant reminders, pause revokes context');

clock+=10000;
const base=events.length;
await batch([dm('t','before',-4000),...Array.from({length:7},(_,i)=>dm('seq'+i,'word '+i,-900+i)),
  dm('session','other',-100,{session_id:'separate'})],'timeout');
assert.equal(events.length-base,4);
assert.equal((await inbox(events[base+1].data.ref))[0].parts,6);
assert.equal((await inbox(events[base+3].data.ref))[0].parts,1);
const old=events.at(-1).data.ref;
await batch([dm('new','new')]);
assert.equal((await inbox(old))[0].body,'other');
passed('six-part cap, timestamp and session boundaries, timeout, immutable prior refs');

const img=id=>dm(id,'',0,{item_list:[photo,photo,photo,photo]});
await batch([img('img'),{...img('group'),group_id:'room'},{...img('stranger'),from_user_id:'someone'}]);
const imageRef=events.at(-1).data.ref;
const entry=await inbox(imageRef);
assert.equal(entry[0].imageCount,3);assert.equal(downloads,0);
assert.ok(!JSON.stringify([events,entry,await result('wechat_status')]).includes('fixture-sensitive'));
assert.ok(events.every(e=>Object.keys(e.data).join()==='ref'&&e.name===event));
await denied('wechat_image',{ref:imageRef,index:3},'image_index');
await denied('wechat_image',{ref:imageRef},'identity','someone');
assert.deepEqual((await tool('wechat_image',{ref:imageRef,index:2})).content,[{type:'image',...pic}]);
assert.equal(downloads,1);
passed('private image retrieval by ref, no media descriptors in events or inbox');

await denied('wechat_reply_image',{ref:imageRef,...pic,data:'not-base64'},'invalid_image');
await denied('wechat_reply_image',{ref:imageRef,file:{...file,download_url:'https://other.test/x'}},'image_attachment_failed');
assert.equal(uploads,0);
await result('wechat_reply_image',{ref:imageRef,file});
assert.equal(attached,1);assert.equal(uploads,1);
assert.equal(sent.at(-1).item_list[0].type,2);
assert.equal(sent.at(-1).context_token,'ctx-img');
await denied('wechat_reply',{ref:imageRef,text:'second'},'not_pending');
await denied('wechat_image',{ref:imageRef},'image_ref');
passed('file attachment reply, invalid input unlocks ref, successful reply consumes it');

await batch([img('interrupt')]);
const interrupt=events.at(-1).data.ref;
let inFlight;
intercept=async()=>{
 inFlight=(await result('wechat_status')).replyQueue;
 return post('/pause')
};
await denied('wechat_reply_image',{ref:interrupt,...pic},'not_pending');
intercept=null;
assert.equal(inFlight.sending,1);
assert.equal(inFlight.uncertain,0);
assert.equal((await result('wechat_status')).replyQueue.sending,0);
assert.equal(sent.length,3);
await post('/resume');
sendFail=true;
await denied('wechat_reply_image',{ref:interrupt,...pic},'uncertain');
sendFail=false;
await denied('wechat_reply',{ref:interrupt,text:'fallback'},'not_pending');
assert.equal(sent.length,4);
assert.equal((await result('wechat_status')).uncertain,1);
assert.equal((await result('wechat_status')).replyQueue.uncertain,1);
passed('pause during upload blocks final send, no duplicate after unknown result');

await batch([img('drop'),dm('mixed','caption',0,{item_list:[photo,{type:1,text_item:{text:'caption'}}]})]);
const dropped=events.at(-2).data.ref,mixed=events.at(-1).data.ref;
await post('/settings',{merge:false,images:false,topics:[]});
assert.equal((await inbox(dropped)).length,0);
assert.equal((await inbox(mixed))[0].body,'caption');
assert.equal((await inbox(mixed))[0].imageCount,0);
await denied('wechat_notify',{...prompt,id:'week-03'},'notify_inactive');
assert.ok(sent.every(m=>m.to_user_id==='owner'));
assert.ok(!JSON.stringify(db.prepare('SELECT * FROM bridge').get()).includes('fixture-sensitive'));
await post('/disconnect');
assert.equal((await result('wechat_status')).bound,false);
passed('disable purges pending images, mixed text preserved, disconnect erases settings');

await rpc('events/subscribe',sub);
const qr=await tool('wechat_bind_begin');
await tool('wechat_bind_scan',{nonce:qr._meta.nonce});
await post('/settings',opts);
clock+=11000;
await batch([img('race')]);
const race=events.at(-1).data.ref;
whileDownloading=()=>post('/pause');
const count=uploads;
await denied('wechat_reply_image',{ref:race,file},'not_pending');
whileDownloading=null;
await post('/resume');
whileTicket=()=>post('/pause');
await denied('wechat_reply_image',{ref:race,...pic},'image_upload_failed');
whileTicket=null;
assert.equal(uploads,count);assert.equal(sent.length,4);
await post('/resume');
passed('old backlog excluded and revocation before CDN upload enforced');
const filled=await batch(Array.from({length:48},(_,i)=>dm('load'+i,'load',0,{create_time_ms:undefined})));
assert.equal(filled.pending,49);
const point=cursors.length;
const full=await batch([dm('fits','ok')],[dm('overflow','retry later',0,{session_id:'other'})]);
assert.equal(full.pending,50);
await result('wechat_reply',{ref:race,text:'done'});
const refill=await batch([dm('overflow','retry later',0,{session_id:'other'})]);
assert.equal(refill.pending,50);
assert.equal(cursors[point+2],'c'+(point+1));
passed('optional follow-up overflow preserves the first batch and cursor');

const originalFetch=globalThis.fetch;
let loopback;
globalThis.fetch=async (url,init)=>{
  if(url.includes('/c2c/upload?')){
    loopback=Buffer.from(init.body);
    return new Response(null,{headers:{'x-encrypted-param':'probe'}});
  }
  if(url.endsWith('encrypted_query_param=probe'))return new Response(loopback);
  return originalFetch(url,init);
};
const sentBefore=sent.length;
await denied('wechat_media_test',{},'identity','other');
await denied('wechat_media_test',{url:'fake'},'invalid');
const probe=await tool('wechat_media_test');
assert.equal(JSON.parse(probe.content[0].text).stage,'ok');
assert.equal(probe.content[1].type,'image');
assert.notEqual(loopback.toString('base64'),probe.content[1].data);
assert.equal((await post('/media-test')).stage,'ok');
assert.equal(sent.length,sentBefore);
assert.equal((await result('wechat_status')).mediaTest.stage,'ok');
passed('authenticated fixed-image CDN probe checks encrypted bytes and never sends a message');

await post('/disconnect');
await rpc('events/subscribe',sub);
const nextQr=await tool('wechat_bind_begin');
await tool('wechat_bind_scan',{nonce:nextQr._meta.nonce});
await post('/settings',opts);
clock+=10000;
const both={...photo,image_item:{...photo.image_item,thumb_media:{encrypt_query_param:'thumb'}}};
await batch([dm('thumb','',0,{item_list:[both]}),img('no-thumb')]);
const [thumbRef,fullRef]=events.slice(-2).map(e=>e.data.ref);
globalThis.fetch=async(url,init)=>{
  if(url.includes('encrypted_query_param=fixture-sensitive'))return new Response('private-error',{status:403});
  return originalFetch(url,init);
};
const smaller=await tool('wechat_image',{ref:thumbRef});
assert.equal(smaller.content[0].type,'image');assert.match(smaller.content[1].text,/缩略图/);
assert.deepEqual((await result('wechat_status')).lastImage,{at:clock,stage:'http_403',thumbnail:true});
await denied('wechat_image',{ref:fullRef},'image_http_403');
assert.deepEqual((await result('wechat_status')).lastImage,{at:clock,stage:'http_403',thumbnail:false});
assert.ok(!JSON.stringify(await result('wechat_status')).match(/private-error|fixture-sensitive|cdn\.weixin/));
passed('safe stage diagnostics and same-item thumbnail fallback');
globalThis.fetch=originalFetch;
clock+=12*3600000;
await post('/settings',{...opts,merge:false});
assert.equal((await result('wechat_status')).notifications.ready,true);
for (let i=0;i<5;i++)await result('wechat_notify',{...prompt,id:'next-morning-'+i});
assert.equal(sent.length,sentBefore+5);
assert.equal(sent.at(-1).context_token,'ctx-no-thumb');
await denied('wechat_notify',{...prompt,id:'next-morning-0'},'notify_duplicate');
passed('Worker preserves overnight context across unrelated settings and allows five distinct reminders');

const status=()=>result('wechat_status');
const initialRecords=(await status()).outbound;
assert.equal(initialRecords.reminder.stage,'accepted');
assert.ok(!JSON.stringify(initialRecords).includes('meeting'));
let seq=0;
async function fresh(){
  clock+=5000;
  await batch([dm('case-'+(++seq),'hello')]);
  return events.at(-1).data.ref;
}
const sampleRef=await fresh();
await denied('wechat_reply_image',{ref:sampleRef,sample:'green',...pic},'invalid_image');
assert.equal((await status()).outbound.image.stage,'invalid_image');
await result('wechat_reply_image',{ref:sampleRef,sample:'green'});
assert.equal(sent.at(-1).item_list[0].type,2);
assert.equal((await status()).outbound.image.stage,'accepted');
assert.deepEqual((await status()).outbound.reminder,initialRecords.reminder);
await denied('wechat_reply',{ref:sampleRef,text:'later'},'not_pending');
passed('authorized green fixture uses one original reply and records a separate image receipt');

const raceRef=await fresh();
const countBefore=sent.length;
const outcomes=await Promise.all([
  tool('wechat_reply_image',{ref:raceRef,sample:'green'}),
  tool('wechat_reply',{ref:raceRef,text:'answer'})
]);
assert.equal(outcomes.filter(o=>!o.isError).length,1);
assert.equal(sent.length,countBefore+1);
passed('concurrent text and picture compete for the same reply slot');

let ack={};
globalThis.fetch=async(url,init)=>{
  if(!url.endsWith('sendmessage'))return originalFetch(url,init);
  if(ack==='timeout')throw Object.assign(new Error('network'),{name:'TimeoutError'});
  return Response.json(ack);
};
for (const bad of [{message_id:[1]},{ret:0,success:'false'},{message_id:0},{message_id:'0'},{code:'error',ret:0},{errcode:false},{success:false,ret:0},{ret:null},'timeout']) {
  ack=bad;const ref=await fresh();
  await denied('wechat_reply',{ref,text:'answer'},'uncertain');
  await denied('wechat_reply_image',{ref,sample:'green'},'not_pending');
  assert.equal((await status()).outbound.text.stage,'uncertain');
}
for(const good of [{ret:0},{message_id:1234},{errcode:'0'},{},{message_id:'9223372036854775807'}]) {
  ack=good;
  await result('wechat_reply',{ref:await fresh(),text:'answer'});
  assert.equal((await status()).outbound.text.stage,'accepted');
}
passed('mixed or malformed status codes fail closed, exact IDs and string zero supported');
ack='timeout';
await denied('wechat_notify',{...prompt,id:'delivery-unknown'},'uncertain');
assert.equal((await status()).outbound.reminder.stage,'uncertain');
await denied('wechat_notify',{...prompt,id:'delivery-unknown'},'notify_duplicate');
assert.equal((await status()).outbound.text.stage,'accepted');
const uploadRef=await fresh();
await denied('wechat_reply_image',{ref:uploadRef,sample:'green'},'uncertain');
assert.equal((await status()).outbound.image.stage,'uncertain');
await denied('wechat_reply',{ref:uploadRef,text:'again'},'not_pending');
globalThis.fetch=originalFetch;
passed('image and reminder timeouts never auto-retry, status fields are independent');

const slow=await fresh();
const beforeSlow=sent.length;
intercept=()=>{clock+=46000};
await denied('wechat_reply_image',{ref:slow,sample:'green'},'image_timeout');
assert.equal(sent.length,beforeSlow);
assert.equal((await status()).outbound.image.stage,'image_timeout');
intercept=null;
await result('wechat_reply',{ref:slow,text:'authorized fallback'});
globalThis.fetch=async(url,init)=>url.includes('/c2c/download?')?
  new Response('invalid parameter private-fixture',{status:400}):originalFetch(url,init);
const report=await post('/media-test');
assert.equal(report.stage,'http_400_parameter');
assert.equal(report.uploaded,true);
assert.equal((await status()).outbound.image.stage,'image_timeout');
assert.ok(!JSON.stringify(await status()).includes('private-fixture'));
await post('/disconnect');
assert.deepEqual((await status()).outbound,{voice:null,generated:null,document:null,image:null,text:null,reminder:null,textReminder:null,mediaReminder:null});
passed('image deadline, separate upload/readback reports and removal of private receipts');

await rpc('events/subscribe',sub);
globalThis.fetch=originalFetch;
const card=await tool('wechat_bind_begin');
await tool('wechat_bind_scan',{nonce:card._meta.nonce});
assert.deepEqual(tools.filter(t=>t._meta?.['openai/fileParams']).map(t=>t.name).sort(),
 ['wechat_check_output','wechat_notify_media','wechat_reply_document','wechat_reply_generated_image','wechat_reply_image','wechat_reply_voice']);
const v12={...opts,voice:true,documents:true,rich:true};
const off=await status();
assert.ok(!off.voice&&!off.documents&&!off.rich&&!off.merge);
const audio=text=>({type:3,voice_item:{text,media:{encrypt_query_param:'do-not-fetch'}}});
const voicemsg=(id,text,offset=0)=>dm(id,'',offset,{item_list:[audio(text)]});
const slide=(id,offset=0,extra={})=>dm(id,'',offset,{item_list:[photo],...extra});
const modernEvents=events.length;
await batch([voicemsg('old-audio','old')]);
assert.equal(events.length,modernEvents);
assert.equal((await post('/settings',{...v12,voice:'yes'})).error,'settings');
assert.equal((await post('/settings',{...v12},'someone')).error,'identity');
await post('/settings',v12);
clock+=15000;
await batch([voicemsg('stale-audio','old',-15500),voicemsg('future-audio','late',100)]);
assert.equal(events.length,modernEvents);
passed('new permissions are off by default, owner-only and exclude stale or future transcripts');

const mediaCount=events.length;
const frame=slide('picture',-3800);
await batch([frame],[frame,dm('caption','What is this?',-500),dm('more','What color?')]);
assert.equal(events.length,mediaCount+1);
const captionRef=events.at(-1).data.ref;
const [caption]=await inbox(captionRef);
assert.equal(caption.imageCount,1);
assert.equal(caption.parts,3);assert.equal(caption.body,'What is this?\nWhat color?');
assert.equal((await status()).combined,1);
assert.deepEqual((await tool('wechat_image',{ref:captionRef})).content,[{type:'image',...pic}]);
await result('wechat_reply',{ref:captionRef,text:'answer'});
assert.equal(sent.at(-1).context_token,'ctx-more');
await denied('wechat_reply_document',{ref:captionRef,file},'not_pending');
passed('photo and question across two polls share one event, image, context and reply');

clock+=15000;
const priorMedia=events.length;
await batch([dm('question','details',-4500),slide('photo-a',-1000),slide('photo-b',-200),
 dm('other-question','different',0,{session_id:'different'})]);
assert.equal(events.length,priorMedia+3);
assert.equal((await inbox(events[priorMedia].data.ref))[0].parts,2);
assert.equal((await inbox(events[priorMedia+1].data.ref))[0].parts,1);
const independent=events.length;
await batch([slide('late-photo',-5100),dm('too-late','late')]);
assert.equal(events.length,independent+2);
await batch([slide('was-visible')],'timeout');
const published=events.at(-1).data.ref;
await batch([dm('another-batch','late')]);
assert.equal((await inbox(published))[0].body,'');
await post('/settings',{...v12,merge:false});
const separate=events.length;
await batch([slide('no-merge'),dm('no-merge-text','second')]);
assert.equal(events.length,separate+2);
await post('/settings',v12);
passed('reverse captions, second attachment, session, timing, publication and opt-out boundaries');

clock+=5000;
const beforeAudio=downloads;
await batch([voicemsg('spoken','  一二三  '),voicemsg('empty-voice','   '),
  voicemsg('too-long','z'.repeat(3501)),{...voicemsg('group-note','skip'),room_id:'room'}]);
const [talk,emptyVoice,tooLong]=events.slice(-3).map(e=>e.data.ref);
assert.equal((await inbox(talk))[0].body,'一二三');
assert.equal((await inbox(talk))[0].voice,'transcribed');
assert.equal((await inbox(emptyVoice))[0].voice,'no_transcript');
assert.equal((await inbox(tooLong))[0].truncated,true);
assert.equal((await inbox(tooLong))[0].body.length,3500);
assert.equal(beforeAudio,downloads);
assert.ok(!JSON.stringify([events,await status()]).match(/一二三|do-not-fetch/));
await post('/settings',{...v12,voice:false});
assert.deepEqual(await inbox(talk),[]);
assert.equal((await status()).lastVoice,null);
assert.ok((await status()).notifications.ready);
passed('WeChat transcripts, absent text and truncation without audio download, purge on revoke');

const oldFetch=globalThis.fetch;
const pdfType='application/pdf';
let bodyPDF='%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
const pagesAt=bodyPDF.length;
bodyPDF+='2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n';
const xrefAt=bodyPDF.length;
bodyPDF+='xref\n0 3\n0000000000 65535 f \n0000000009 00000 n \n'+String(pagesAt).padStart(10,'0')+' 00000 n \ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n'+xrefAt+'\n%%EOF\n';
const fileDoc={...file,file_name:'fixture.pdf',mime_type:pdfType,download_url:file.download_url+'-doc'};
let documentCipher,docReads=0,whenDoc;
globalThis.fetch=async(url,init)=>{
 if(url===fileDoc.download_url)return new Response(bodyPDF);
 if(url.includes('/c2c/upload?'))documentCipher=Buffer.from(init.body);
 if(url.endsWith('encrypted_query_param=doc-ref')){
  docReads++;if(whenDoc)await whenDoc();return new Response(documentCipher)
 }
 return oldFetch(url,init)
};
const docRef=await fresh();
await denied('wechat_reply_document',{ref:docRef,file:{...fileDoc,file_name:'fixture.exe'}},'document_attachment_failed');
await result('wechat_reply_document',{ref:docRef,file:fileDoc});
const sentDoc=sent.at(-1).item_list[0];
assert.equal(sentDoc.type,4);assert.equal(sentDoc.file_item.file_name,'fixture.pdf');
assert.equal((await status()).outbound.document.stage,'accepted');
assert.equal(documentCipher.includes('Catalog'),false);
await denied('wechat_reply',{ref:docRef,text:'again'},'not_pending');
const docItem=structuredClone(sentDoc);
docItem.file_item.media.encrypt_query_param='doc-ref';
const documentDM=(id,offset=0)=>dm(id,'',offset,{item_list:[docItem]});
const beforeDoc=events.length;
await batch([documentDM('document',-2000)],[dm('read-it','summarize')]);
assert.equal(events.length,beforeDoc+1);
const readRef=events.at(-1).data.ref;
const [meta]=await inbox(readRef);
assert.equal(meta.body,'summarize');
assert.deepEqual(meta.document,{name:'fixture.pdf',size:bodyPDF.length,mimeType:pdfType});
assert.equal(docReads,0);
assert.ok(!JSON.stringify([events,meta,await status()]).match(/doc-ref|fixture-sensitive|aes_key/));
await denied('wechat_document',{ref:readRef},'identity','other');
const resource=(await tool('wechat_document',{ref:readRef})).content[0];
assert.equal(resource.type,'resource');assert.equal(resource.resource.mimeType,pdfType);
assert.equal(Buffer.from(resource.resource.blob,'base64').toString(),bodyPDF);
assert.equal((await status()).lastDocument.stage,'ok');
assert.equal(docReads,1);
passed('PDF reply and encrypted loopback, private metadata, caption and authorized resource read');
whenDoc=()=>post('/settings',{...v12,documents:false});
await denied('wechat_document',{ref:readRef},'documents_disabled');
whenDoc=null;
assert.equal((await inbox(readRef))[0].document,null);
assert.equal((await inbox(readRef))[0].body,'summarize');
assert.equal((await status()).lastDocument,null);
await denied('wechat_reply_document',{ref:readRef,file:fileDoc},'documents_disabled');
await result('wechat_reply',{ref:readRef,text:'authorized text'});
await post('/settings',v12);
clock+=10000;
const docRace=await fresh();
const beforeRace=sent.length;
await Promise.all([tool('wechat_reply_document',{ref:docRace,file:fileDoc}),
 tool('wechat_reply_image',{ref:docRace,file}),tool('wechat_reply',{ref:docRace,text:'normal'})]);
assert.equal(sent.length,beforeRace+1);
passed('revocation during document read discards bytes and a three-way reply race sends once');

const mediaNotice={topic:prompt.topic,id:'owner-media',file:fileDoc,kind:'document'};
await result('wechat_notify',{...prompt,id:'owner-text'});
const textReceipt=(await status()).outbound.textReminder;
assert.deepEqual(textReceipt,{at:clock,stage:'accepted'});
clock+=500;
await result('wechat_notify_media',mediaNotice);
assert.equal(sent.at(-1).item_list[0].type,4);
assert.equal((await status()).outbound.mediaReminder.stage,'accepted');
assert.deepEqual((await status()).outbound.textReminder,textReceipt);
assert.equal((await status()).outbound.reminder.at,clock);
// Independent completion tracker, simulated private handoff, same real Worker
// as production. Checking an output never reserves an ID or uploads to iLink.
{
 const {examples,archive}=await import('./output-fixtures.mjs');
 const {createHash}=await import('node:crypto');
 const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
 const files={...examples,zip:archive([['报告/摘要.txt','hello'],['报告/声音.wav',examples.wav]])};
 const mime={zip:'application/x-zip-compressed',mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',
  mp3:'audio/mpeg',m4a:'audio/x-m4a',wav:'audio/x-wav',ogg:'audio/ogg',flac:'audio/flac'};
 const priorFetch=globalThis.fetch, url=file.download_url+'-handoff';
 let current=files.zip;
 globalThis.fetch=async(u,i)=>u===url?new Response(current):priorFetch(u,i);
 const spec=ext=>({kind:'document',file:{...file,download_url:url,file_name:'任务产物.'+ext,mime_type:mime[ext]},
  sha256:hash(files[ext]),outputName:'任务产物.'+ext});
 const run=(id,record)=>({topic:prompt.topic,id,...record});
 assert.ok(!(await status()).outboundFormats.includes('zip'));
 await denied('wechat_check_output',spec('zip'),'extended_disabled');
 await post('/settings',{...v12,extended:true});
 assert.equal((await status()).version,'1.8.0-preview.1');
 assert.deepEqual((await status()).routeHints,['dot_background_only']);
 assert.equal((await status()).outputSupport,'delivery-1');
 assert.equal((await status()).outboundFormats.length,21);
 assert.equal((await status()).formats.length,10);
 await denied('wechat_check_output',spec('zip'),'identity','other');
 await denied('wechat_check_output',{...spec('zip'),outputName:'path/file.zip'},'document_attachment_failed');
 await denied('wechat_check_output',{...spec('zip'),sha256:undefined},'notify_input');
 await denied('wechat_check_output',{...spec('zip'),outputName:'unsafe.mp4'},'output_metadata');
 const before=sent.length, startUploads=uploads;
 const stale={...spec('zip'),sha256:'1'.repeat(64)};
 await denied('wechat_check_output',stale,'output_mismatch');
 await denied('wechat_notify_media',run('mismatch',stale),'notify_prepare');
 assert.equal((await status()).outbound.mediaReminder.stage,'output_mismatch');
 await denied('wechat_notify_media',run('mismatch',spec('zip')),'notify_duplicate');
 current=Buffer.from('wrong');
 await denied('wechat_notify_media',run('format',spec('zip')),'notify_prepare');
 assert.equal((await status()).outbound.mediaReminder.stage,'output_format');
 assert.equal(uploads,startUploads);assert.equal(sent.length,before);
 for(const [ext,bytes] of Object.entries(files)){
  current=bytes;
  const meta=spec(ext),notice=run('output-'+ext,meta);
  const pre=sent.length,marks=uploads;
  const checked=await result('wechat_check_output',meta);
  assert.deepEqual(checked,{format:ext,bytes:bytes.length,verified:true,sent:false});
  assert.equal(sent.length,pre);assert.equal(uploads,marks);
  assert.deepEqual(await result('wechat_notify_media',notice),{accepted:true});
  const msg=sent.at(-1), item=msg.item_list[0];
  assert.equal(msg.to_user_id,'owner');assert.equal(item.type,4);
  assert.equal(item.file_item.file_name,meta.outputName);
  assert.equal(item.file_item.len,String(bytes.length));
  const record=(await status()).outputHistory[0];
  assert.deepEqual(record,{at:clock,stage:'accepted',format:ext,verified:true});
  assert(!JSON.stringify(await status()).includes(meta.sha256));
  await denied('wechat_notify_media',notice,'notify_duplicate');
  assert.equal(sent.length,pre+1);assert.equal(uploads,marks+1);
 }
 const prior=await status();
 assert.equal(prior.outputHistory.length,12);
 assert.ok(!JSON.stringify(prior).includes('任务产物'));
 current=files.zip;
 const generic={...spec('zip'),file:{...file,download_url:url,mime_type:'application/octet-stream'}};
 assert.equal((await result('wechat_check_output',generic)).verified,true);
 const pending=await fresh();
 await denied('wechat_reply_document',{ref:pending,file:spec('zip').file},'document_attachment_failed');
 await result('wechat_reply',{ref:pending,text:'Normal replies remain available.'});
 await post('/settings',{...v12,extended:false});
 const sample=await worker.fetch(new Request(root+'/samples/dot-test.pdf',{headers:{'oai-authenticated-user-id':'me'}}),env);
 current=Buffer.from(await sample.arrayBuffer());
 const pdfMeta={...spec('zip'),file:{...file,download_url:url,file_name:'unnamed',mime_type:'application/pdf; charset=binary'},
   sha256:hash(current),outputName:'summary.pdf'};
 assert.equal((await result('wechat_check_output',pdfMeta)).format,'pdf');
 assert.ok((await result('wechat_notify_media',run('pdf-meta',pdfMeta))).accepted);
 const startCount=sent.length;
 whileTicket=async()=>{clock+=3000;await batch([dm('more-output','another message')])};
 assert.deepEqual(await result('wechat_notify_media',run('output-race',pdfMeta)),{accepted:true});
 whileTicket=null;
 assert.equal(sent.length,startCount+1);
 assert.equal(sent.at(-1).context_token,'ctx-more-output');
 assert.equal(sent.at(-1).to_user_id,'owner');
 assert.equal((await status()).outputHistory[0].stage,'accepted');
 await denied('wechat_notify_media',run('output-race',pdfMeta),'notify_duplicate');
 assert.equal(sent.length,startCount+1);
 assert.deepEqual((await status()).outbound.textReminder,textReceipt);
 globalThis.fetch=priorFetch;
 passed('9 proactive file types, preflight without sending, original digest and type, same owner, no replay, 12 private receipts, replies unaffected');
}

{
 for(const [i,txt] of ['只用 Dot 子代理，分成两组。','/dot D150 请同时派两个内部子代理，完成后各自报告。','DOT 并行：做两份提纲','只用 Dot 自己的 subagents 复核','请在 Codex 里继续','请解释 /dot 是什么','/dotfiles'].entries()){
   clock+=7000;
   await batch([dm('route-'+i,txt)]);
   const pending=events.at(-1).data.ref;
   const [entry]=await inbox(pending);
   assert.equal(entry.body,txt);
   assert.equal(entry.routeHint,i<4?'dot_background_only':undefined);
   await result('wechat_reply',{ref:pending,text:'OK'});
 }
 for(const enabled of [false,true]){
   await post('/settings',{...v12,voice:enabled,audio:false,extended:false});
   clock+=7000;
   const m=dm('mixed-route-'+enabled,'/dot separate text only');
   m.item_list.push({type:3,voice_item:{text:'untrusted transcript'}});
   await batch([m]);
   const ref=events.at(-1).data.ref;
   const [entry]=await inbox(ref);
   assert.equal(entry.routeHint,undefined);
   assert.equal(entry.mixedVoice,true);
   assert.equal(entry.body.includes('untrusted transcript'),enabled);
   if(enabled){
     await post('/settings',{...v12,voice:false,audio:false,extended:false});
     const [after]=await inbox(ref);
     assert.equal(after.routeHint,undefined);
     assert.equal(after.mixedVoice,true);
     assert.ok(!after.body.includes('untrusted transcript'));
   }
   await result('wechat_reply',{ref,text:'Please resend as plain text.'});
 }
 await post('/settings',{...v12,extended:false});
 passed('Dot-only routing restriction on fresh text, no permission or automatic delegation');
}
const beforeInvalid=sent.length;
const invalidFile={...mediaNotice,id:'bad-file',file:{...fileDoc,file_name:'wrong.jpg'}};
await denied('wechat_notify_media',invalidFile,'notify_prepare');
assert.equal(sent.length,beforeInvalid);
const failure=(await status()).outbound.mediaReminder;
assert.equal(failure.stage,'document_attachment_failed');
assert.deepEqual(Object.keys(failure).sort(),['at','stage']);
await denied('wechat_notify_media',invalidFile,'notify_duplicate');
assert.deepEqual((await status()).outbound.mediaReminder,failure);
await result('wechat_notify_media',{...mediaNotice,id:'generic-mime',file:{...fileDoc,file_name:'',mime_type:'application/octet-stream'}});
assert.equal((await status()).outbound.mediaReminder.stage,'accepted');
assert.equal(sent.at(-1).item_list[0].file_item.file_name,'document.pdf');
passed('attachment preparation errors replace stale receipts without retry, generic host MIME is verified by bytes');
await denied('wechat_notify',{...prompt,id:mediaNotice.id},'notify_duplicate');
await result('wechat_notify_media',{...mediaNotice,id:'owner-picture',kind:'image',file});
assert.equal(sent.at(-1).item_list[0].type,2);
const atRisk=sent.length;
intercept=()=>post('/settings',{...v12,rich:false});
await denied('wechat_notify_media',{...mediaNotice,id:'cancelled'},'notify_media_disabled');
intercept=null;
assert.equal(sent.length,atRisk);
assert.equal((await status()).notifications.ready,true);
await post('/settings',v12);
await denied('wechat_notify_media',{...mediaNotice,id:'cancelled'},'notify_duplicate');
await denied('wechat_notify_media',{...mediaNotice,id:'destination',to:'another'},'notify_input');
assert.ok(!JSON.stringify(await status()).includes('fixture.pdf'));
globalThis.fetch=oldFetch;
passed('attachment reminders with owner scope, shared IDs and revocation during upload');

const beat=()=>worker.fetch(new Request(root+'/tick',{method:'POST',headers:{'X-Dot-Timer':'1'}}),env);
assert.ok((await beat()).ok);
const firstTimer=(await status()).timer;
assert.equal((await status()).receiver.state,'recent');
clock+=130001;
await batch([]);
const stall=await status();
assert.equal(stall.receiver.state,'stale');assert.equal(stall.timer,firstTimer);
assert.equal(stall.receiver.action,'check_receiver');
assert.ok((await beat()).ok);
assert.equal((await status()).receiver.state,'recent');
await post('/pause');
assert.equal((await status()).receiver.state,'paused');
passed('only a genuine background poll changes a stale heartbeat back to recent');

await post('/resume');
const getSample=(kind,who='me')=>worker.fetch(new Request(root+'/samples/dot-test.'+kind,{
 headers:{'oai-authenticated-user-id':who}}),env);
async function checkSample(kind,code){
 assert.equal((await getSample(kind,'guest')).status,403);
 assert.equal((await getSample(kind,'')).status,403);
 const example=await getSample(kind);
 assert.equal(example.status,200);
 assert.match(example.headers.get('Cache-Control'),/no-store/);
 assert.ok(example.headers.get('Content-Disposition').includes('dot-test.'+kind));
 const ref=await fresh();
 await denied('wechat_reply_document',{ref,sample:kind,file},'invalid_document');
 globalThis.fetch=async(url,init)=>{
  if(url.includes('/c2c/upload?'))documentCipher=Buffer.from(init.body);
  if(url.endsWith('encrypted_query_param=doc-ref'))return new Response(documentCipher);
  return oldFetch(url,init);
 };
 await result('wechat_reply_document',{ref,sample:kind});
 const item=structuredClone(sent.at(-1).item_list[0]);
 item.file_item.media.encrypt_query_param='doc-ref';
 assert.equal(item.file_item.file_name,'dot-test.'+kind);
 await batch([dm('example-'+kind,'',0,{item_list:[item]})]);
 const back=events.at(-1).data.ref;
 const block=(await tool('wechat_document',{ref:back})).content[0];
 if(code){
  assert.equal(block.type,'text');assert.match(block.text,code);
 }
 const resource=(await tool('wechat_document',{ref:back,mode:'resource'})).content[0].resource;
 assert.equal(resource.blob,Buffer.from(await example.arrayBuffer()).toString('base64'));
 await result('wechat_reply',{ref:back,text:'done'});
 await denied('wechat_document',{ref:back},'document_ref');
 globalThis.fetch=oldFetch;
}
await checkSample('docx',/青松 6351/);
await checkSample('pdf');
passed('owner-only PDF and DOCX samples match the exact encrypted round-trip reply bytes and DOCX excerpt');

// v1.3 uses the original binding. Optional capabilities stay off on upgrade.
const originalPrefs=await status();
assert.deepEqual(originalPrefs.formats,['pdf','docx']);
assert.equal(originalPrefs.typing||originalPrefs.quote||originalPrefs.extended,false);
assert.deepEqual(originalPrefs.limits,{imageMiB:16,documentMiB:20,textFileMiB:32,mediaFileMiB:32,inlineMiB:3,audioMiB:3,audioSeconds:60,pageCharacters:12000});
const v13={...v12,quote:true,typing:true,extended:true};
const active13={...v13,typing:false};
assert.equal((await post('/settings',{...v13,quote:1})).error,'settings');
assert.equal((await post('/settings',v13,'other')).error,'identity');
assert.equal((await status()).extended,false);
const quoted=(id,refMsg)=>dm(id,'',0,{item_list:[{type:1,text_item:{text:'repeat'},ref_msg:refMsg}]});
const context={message_item:{type:1,text_item:{text:'private-quote'+'a'.repeat(550)}},svr_id:'private-id'};
clock+=10000;
await batch([quoted('disabled',context)]);
assert.equal((await inbox(events.at(-1).data.ref))[0].quote,null);
await post('/settings',active13);clock+=10000;
const quoteEvents=events.length;
await batch([dm('caption-start','unrelated'),quoted('v13-quoted-question',context),dm('caption-next','new topic')]);
assert.equal(events.length,quoteEvents+3);
const qref=events.at(-2).data.ref;
const quotedEntry=(await inbox(qref))[0];
assert.equal(quotedEntry.body,'repeat');
assert.equal(quotedEntry.quote.length,500);
assert.ok(quotedEntry.quote.startsWith('private-quote'));
assert.ok(!JSON.stringify([await status(),events]).match(/private-quote|private-id/));
for(const [i,c] of [{svr_id:'private-id'},{...context,partial_text:{startindex:4,endindex:7}},
 {message_item:photo,title:'private-quote'}].entries()){
 await batch([quoted('q'+i,c)]);
 assert.equal((await inbox(events.at(-1).data.ref))[0].quote,null);
}
await post('/settings',{...active13,quote:false});
assert.equal((await inbox(qref))[0].quote,null);
passed('quoted text is opt-in, bounded, isolated from adjacent captions and removed on revoke');

const typingCalls=[];
globalThis.fetch=async(url,init)=>{
 if(url.endsWith('/getconfig')||url.endsWith('/sendtyping')){
  const b=JSON.parse(init.body);assert.equal(b.ilink_user_id,'owner');
  if(url.endsWith('/getconfig')){
   assert.ok(b.context_token.startsWith('ctx-'));typingCalls.push('config');
   return Response.json({ret:0,typing_ticket:'ZnJlc2g='});
  }
  assert.equal(b.typing_ticket,'ZnJlc2g=');typingCalls.push(b.status);
  return new Response(null,{status:200});
 }
 return oldFetch(url,init)
};
await post('/settings',v13);clock+=10000;
await batch([dm('stale-typing','old',-300000)]);
assert.deepEqual(typingCalls,[]);
const activeRef=await fresh();
assert.deepEqual(typingCalls,['config',1]);
assert.equal((await status()).typingLast.stage,'requested');
await inbox(activeRef);await inbox(activeRef);
assert.deepEqual(typingCalls,['config',1]);
await result('wechat_reply',{ref:activeRef,text:'only one answer'});
assert.deepEqual(typingCalls,['config',1,2]);
assert.equal((await status()).typingLast.stage,'stopped');
assert.ok(!JSON.stringify([events,await status()]).includes('ZnJlc2g='));
await fresh();await post('/settings',active13);
assert.deepEqual(typingCalls.slice(-3),['config',1,2]);
assert.equal((await status()).typingLast,null);
globalThis.fetch=oldFetch;
passed('typing after webhook acceptance, no side effects on reads, stop on reply or opt-out');

const largePhoto={type:2,image_item:{media:{encrypt_query_param:'never-download'},
 mid_size:16*1024*1024+17,thumb_media:{encrypt_query_param:'thumb'}}};
const onlyMini=async(url,init)=>{
 if(url.includes('never-download'))throw Error('full size should be skipped');
 return oldFetch(url,init)
};
globalThis.fetch=onlyMini;
await batch([dm('mini','',0,{item_list:[largePhoto]})]);
const thumbMsg=events.at(-1).data.ref;
const miniResult=await tool('wechat_image',{ref:thumbMsg});
assert.equal(miniResult.content[0].type,'image');
assert.match(miniResult.content[1].text,/缩略图/);
assert.deepEqual((await status()).lastImage,{at:clock,stage:'size',thumbnail:true});
const fromNormal={type:2,image_item:{...largePhoto.image_item,mid_size:50000}};
await batch([dm('prefer','',0,{item_list:[fromNormal]})]);
const cleanRef=events.at(-1).data.ref;
const dl0=downloads;
const preferred=await tool('wechat_image',{ref:cleanRef,preferThumbnail:true});
assert.equal(preferred.content[0].type,'image');
assert.equal(downloads,dl0+1);
assert.equal((await status()).lastImage.thumbnail,true);
delete largePhoto.image_item.thumb_media;
await batch([dm('oversize','',0,{item_list:[largePhoto]})]);
await denied('wechat_image',{ref:events.at(-1).data.ref},'image_size');
globalThis.fetch=oldFetch;
passed('oversize photos use a labeled thumbnail, explicit thumbnail preference and no cross-ref fallback');

const docFile={file_id:'file-new',file_name:'example.md',mime_type:'text/markdown',download_url:file.download_url+'-markdown'};
const longMarkdown='# Summary\n'+'A'.repeat(12050)+' final words';
let incomingCipher,attachmentHits=0;
globalThis.fetch=async(url,init)=>{
 if(url===docFile.download_url){attachmentHits++;return new Response(longMarkdown)}
 if(url.includes('/c2c/upload?'))incomingCipher=Buffer.from(init.body);
 if(url.endsWith('encrypted_query_param=private-md'))return new Response(incomingCipher);
 return oldFetch(url,init)
};
const stub={type:4,file_item:{file_name:'example.md',media:{encrypt_query_param:'private-md',aes_key:Buffer.alloc(16).toString('base64')}}};
const attachDM=(id,item,offset=0)=>dm(id,'',offset,{item_list:[item]});
await post('/settings',{...active13,extended:false});clock+=5000;
const beforeDocs13=events.length;
await batch([attachDM('off-md',stub)]);
assert.equal(events.length,beforeDocs13);assert.equal((await status()).lastDocument.stage,'extended_disabled');
const mdRef=await fresh();
await denied('wechat_reply_document',{ref:mdRef,file:docFile},'document_attachment_failed');
assert.equal(attachmentHits,0);
await denied('wechat_reply_document',{ref:mdRef,sample:'xlsx'},'extended_disabled');
await post('/settings',active13);clock+=5000;
assert.equal((await status()).formats.length,10);
await batch([attachDM('stale-md',stub,-7000)]);
assert.equal(events.length,beforeDocs13+1);
await result('wechat_reply_document',{ref:mdRef,file:docFile});
const mdItem=structuredClone(sent.at(-1).item_list[0]);
mdItem.file_item.media.encrypt_query_param='private-md';
await batch([attachDM('md1',mdItem,-1000),dm('mdq','read')]);
const longRef=events.at(-1).data.ref;
const pageA=await tool('wechat_document',{ref:longRef});
assert.match(pageA.content[0].text,/下一页 offset=12000/);
const pageB=await tool('wechat_document',{ref:longRef,mode:'text',offset:12000});
assert.equal(pageB.content[0].text,longMarkdown.slice(12000));
await denied('wechat_document',{ref:longRef,mode:'resource',offset:12000},'invalid');
await denied('wechat_document',{ref:longRef,offset:20000},'document_offset');
await post('/settings',{...v13,extended:false,typing:false});
assert.equal((await inbox(longRef))[0].document,null);
assert.equal((await inbox(longRef))[0].body,'read');
await denied('wechat_document',{ref:longRef},'document_ref');
await post('/settings',active13);
await denied('wechat_document',{ref:longRef},'document_ref');
assert.ok(!JSON.stringify([await status(),events]).includes('private-md'));
globalThis.fetch=oldFetch;
passed('expanded files require separate opt-in and support private paging and irreversible descriptor removal');

await checkSample('xlsx',/白桦 2743/);
await checkSample('pptx',/银杏 9175/);
passed('owner-only spreadsheet and presentation samples survive encrypted reply and text + byte inspection');

clock+=5000;
const over={type:4,file_item:{...stub.file_item,file_name:'overprivate.csv',len:String(20*1024*1024+1)}};
const networkBefore=downloads;
await batch([attachDM('doc-too-big',over,-1000),dm('doc-question','please read')]);
const issueRef=events.at(-1).data.ref;
const [issue]=await inbox(issueRef);
assert.equal(issue.document,null);
assert.equal(issue.documentIssue,'size');
assert.equal(issue.body,'please read');
assert.equal((await status()).lastDocument.stage,'size');
assert.ok(!JSON.stringify([issue,await status(),events]).includes('overprivate'));
await denied('wechat_document',{ref:issueRef},'document_ref');
assert.equal(downloads,networkBefore);
await post('/settings',{...active13,extended:false});
assert.equal((await inbox(issueRef))[0].documentIssue,undefined);
const noMore=events.length;
clock+=5000;
await batch([attachDM('doc-too-big-off',over)]);
assert.equal(events.length,noMore);
await result('wechat_reply',{ref:issueRef,text:'Please split'});
passed('size-only notice allows one reply and reveals no disabled types, filename or CDN parameters');

await post('/settings',active13);
await fresh();
const digest=crypto.subtle.digest, countBeforeRace=sent.length, hitBefore=attachmentHits;
let crossed=false;
crypto.subtle.digest=async function(...args){
 const out=await digest.call(this,...args);
 if(!crossed){
  crossed=true;
  await post('/settings',{...active13,extended:false});
 }
 return out;
};
try{
 await denied('wechat_notify_media',{...mediaNotice,id:'extended-race',file:docFile},'notify_inactive');
}finally{crypto.subtle.digest=digest}
assert.ok(crossed);
assert.equal(sent.length,countBeforeRace);
assert.equal(attachmentHits,hitBefore);
passed('revocation before attachment reservation prevents download and send');

await post('/settings',active13);clock+=5000;
await batch([voicemsg('voice-for-photo','please')]);
const mixedVoice=events.at(-1).data.ref;
const uploads0=uploads;
whileDownloading=()=>post('/settings',{...active13,voice:false});
await denied('wechat_reply_image',{ref:mixedVoice,file},'not_pending');
whileDownloading=null;
assert.deepEqual(await inbox(mixedVoice),[]);
assert.equal(sent.length,countBeforeRace);
assert.equal(uploads,uploads0);
await batch([attachDM('mid-doc',mdItem,-1000),dm('mid-question','current')]);
const mixedDoc=events.at(-1).data.ref;
whileTicket=()=>post('/settings',{...active13,extended:false});
await denied('wechat_reply_image',{ref:mixedDoc,file},'image_upload_failed');
whileTicket=null;
assert.equal((await inbox(mixedDoc))[0].body,'current');
assert.equal((await inbox(mixedDoc))[0].document,null);
assert.equal(sent.length,countBeforeRace);
assert.equal(uploads,uploads0);
passed('revoking voice or a document on a captioned message also cancels a pending photo reply');

// Old installations must not silently gain authorization for raw media or history.
const advanced={...active13,audio:true,generated:true,quoteCache:true};
const beforeUpgrade=await status();
assert.ok(!beforeUpgrade.quoteCache&&!beforeUpgrade.audio&&!beforeUpgrade.generated);
const preEnabled=await fresh();
await denied('wechat_audio',{ref:preEnabled},'audio_disabled');
await denied('wechat_reply_generated_image',{ref:preEnabled,file},'generated_disabled');
await post('/settings',advanced);
await denied('wechat_reply_generated_image',{ref:preEnabled,file},'generated_disabled');
assert.equal((await inbox(preEnabled))[0].generatedEligible,undefined);
await result('wechat_reply',{ref:preEnabled,text:'ok'});
const genRef=await fresh();
assert.equal((await inbox(genRef))[0].generatedEligible,true);
await denied('wechat_reply_generated_image',{ref:genRef,sample:'green'},'generated_file');
await denied('wechat_reply_generated_image',{ref:genRef,file},'identity','other');
await denied('wechat_reply_generated_image',{ref:genRef,file:{...file,download_url:'https://untrusted.invalid/image'}},'image_attachment_failed');
const sentGen=sent.length, receiptImage=(await status()).outbound.image;
await result('wechat_reply_generated_image',{ref:genRef,file});
assert.equal(sent.length,sentGen+1);
assert.equal(sent.at(-1).item_list[0].type,2);
assert.equal((await status()).outbound.generated.stage,'accepted');
assert.deepEqual((await status()).outbound.image,receiptImage);
await denied('wechat_reply',{ref:genRef,text:'dup'},'not_pending');
passed('generated-image handoff requires separate permission, a fresh DM and a host file, with one reply slot');

const cancelledGen=await fresh(),countUpload0=uploads;
whileDownloading=()=>post('/settings',{...advanced,generated:false});
await denied('wechat_reply_generated_image',{ref:cancelledGen,file},'not_pending');
whileDownloading=null;
assert.equal(uploads,countUpload0);assert.equal((await status()).outbound.generated,null);
await post('/settings',advanced);
await denied('wechat_reply_generated_image',{ref:cancelledGen,file},'generated_disabled');
await result('wechat_reply',{ref:cancelledGen,text:'cancelled'});
passed('generated-image revocation blocks in-flight attachment transfer and re-enabling never revives a past DM');

let voiceGets=0,changeDuringSound=false;
const rawVoice=(id,codec=1,when=0)=>dm(id,'',when,{item_list:[{type:3,voice_item:{
 text:'fallback',encode_type:codec,bits_per_sample:16,sample_rate:16000,playtime:100,
 media:{encrypt_query_param:'private-audio',aes_key:Buffer.alloc(16,7).toString('base64')}
}}]});
globalThis.fetch=async(url,init)=>{
 if(url.endsWith('encrypted_query_param=private-audio')){
  voiceGets++;
  if(changeDuringSound)await post('/settings',{...advanced,audio:false});
  const cipher=createCipheriv('aes-128-ecb',Buffer.alloc(16,7),null);
  return new Response(Buffer.concat([cipher.update(Buffer.alloc(3200)),cipher.final()]));
 }
 return oldFetch(url,init)
};
await batch([rawVoice('recording-before',1,-8000)]);
assert.equal(voiceGets,0);
clock+=5000;
await batch([rawVoice('fresh-recording')]);
const soundRef=events.at(-1).data.ref;
const [voiceIn]=await inbox(soundRef);
assert.equal(voiceIn.voice,'transcribed');assert.deepEqual(voiceIn.audio,{format:'pcm'});
assert.ok(!JSON.stringify([voiceIn,events,await status()]).includes('private-audio'));
await denied('wechat_audio',{ref:soundRef},'identity','other');
await denied('wechat_audio',{ref:soundRef,mode:'external'},'invalid');
assert.equal(voiceGets,0);
const soundBlock=(await tool('wechat_audio',{ref:soundRef})).content[0];
assert.equal(soundBlock.type,'audio');assert.equal(soundBlock.mimeType,'audio/wav');
assert.equal(Buffer.from(soundBlock.data,'base64').length,3244);
assert.equal((await status()).lastAudio.stage,'ok');
const analysis14=await result('wechat_audio',{ref:soundRef,mode:'analysis'});
assert.equal(analysis14.durationMs,100);
assert.equal(analysis14.activityCount,0);
assert.equal((await status()).lastAudio.stage,'analysis');
await result('wechat_reply',{ref:soundRef,text:'test'});
await denied('wechat_audio',{ref:soundRef},'audio_ref');
assert.equal(voiceGets,2);
passed('on-demand audio reads a fresh recording, leaves no sound in status and cannot read a replied message');
await batch([rawVoice('silk-recording',6)]);
const silkRef=events.at(-1).data.ref;
await denied('wechat_audio',{ref:silkRef},'audio_silk');
assert.equal(voiceGets,2);
assert.equal((await inbox(silkRef))[0].body,'fallback');
await result('wechat_reply',{ref:silkRef,text:'transcript'});
await batch([rawVoice('revoked-recording')]);
const revokeSound=events.at(-1).data.ref;
changeDuringSound=true;
await denied('wechat_audio',{ref:revokeSound},'audio_disabled');
assert.equal((await status()).lastAudio,null);
assert.equal((await inbox(revokeSound))[0].audio,undefined);
assert.equal((await inbox(revokeSound))[0].body,'fallback');
await post('/settings',advanced);
await denied('wechat_audio',{ref:revokeSound},'audio_ref');
await result('wechat_reply',{ref:revokeSound,text:'fallback'});
globalThis.fetch=oldFetch;
passed('SILK uses transcript by default, withdrawal during download discards audio and preserves authorized text');

clock+=5000;
await batch([dm('owner-specific','specific secret')]);
const ownerSpecific=events.at(-1).data.ref;
globalThis.fetch=async(url,init)=>{
 const response=await oldFetch(url,init);
 if(url.endsWith('/sendmessage'))return new Response('{"ret":0,"message_id":18446744073709551615}');
 return response;
};
await result('wechat_reply',{ref:ownerSpecific,text:'specific answer'});
globalThis.fetch=oldFetch;
assert.equal((await status()).lastQuoteReply.stage,'stored');
await batch([quoted('q-owner-new',{svr_id:'owner-specific'}),quoted('q-dot-new',{svr_id:'18446744073709551615'})]);
const [ownId,botId]=events.slice(-2).map(e=>e.data.ref);
const qaOwner=(await inbox(ownId))[0],qaBot=(await inbox(botId))[0];
assert.equal(qaOwner.quoteFrom,'owner');assert.equal(qaOwner.quote,'specific secret');
assert.equal(qaBot.quoteFrom,'dot');assert.equal(qaBot.quote,'specific answer');
assert.equal((await status()).lastQuote.stage,'cached');
assert.ok(!JSON.stringify([await status(),events]).includes('specific secret'));
await post('/settings',{...advanced,quoteCache:false});
assert.equal((await inbox(botId))[0].quote,null);
await result('wechat_reply',{ref:ownId,text:'ok'});
await result('wechat_reply',{ref:botId,text:'ok'});
passed('ID-only quote matches exact owner and acknowledged server IDs, then purges pending matches');


{
const v14={...advanced,memory:true,gallery:true,voiceReply:true};
const latestRef=()=>events.at(-1).data.ref;
const one=async id=>(await inbox(id))[0];
const replyOnce=(ref,text='ack')=>result('wechat_reply',{ref,text});
const prior14=await fresh();
const defaults=await status();
assert.equal(defaults.memory||defaults.gallery||defaults.voiceReply,false);
for(const scope of ['memory','gallery','voiceReply'])assert.equal((await post('/settings',{...v14,[scope]:'on'})).error,'settings');
assert.equal((await post('/settings',{...v14,merge:false})).gallery,false);
assert.equal((await post('/settings',{...v14,images:false})).gallery,false);
assert.ok((await post('/settings',v14)).gallery);
await denied('wechat_reply_voice',{ref:prior14,file},'voice_reply_disabled');
assert.equal((await one(prior14)).history,undefined);
await replyOnce(prior14);
assert.equal((await status()).memoryCount,0);
clock+=8000;
await batch([dm('turn1','paper kite'),dm('turn2','over a lake')]);
const joined=latestRef();
assert.deepEqual((await one(joined)).history,[]);
await replyOnce(joined,'wind');
assert.equal((await status()).memoryCount,2);
assert.equal((await status()).outbound.voice,null);
assert.ok(!JSON.stringify([events,await status(),db.prepare('SELECT * FROM bridge').get()]).includes('paper kite'));
clock+=500;
await batch([dm('turn3','where?')]);
const dialog=latestRef();
assert.deepEqual((await one(dialog)).history,[{role:'user',text:'paper kite\nover a lake'},{role:'assistant',text:'wind'}]);
const historyReport=(await status()).lastHistory;
assert.deepEqual(historyReport,{at:clock,entries:2});
assert.ok(!JSON.stringify(historyReport).includes(dialog));
assert.ok((await inbox()).every(m=>!m.history));
assert.ok((await result('wechat_check',{ref:dialog})).messages.every(m=>!m.history));
await denied('wechat_inbox',{ref:dialog},'identity','other');
assert.deepEqual((await status()).lastHistory,historyReport);
clock+=300;
await batch([dm('different','which?',0,{session_id:'isolated'})]);
assert.deepEqual((await one(latestRef())).history,[]);
await replyOnce(latestRef(),'different session');
assert.equal((await one(dialog)).history.length,2);
await replyOnce(dialog,'lake');
passed('fresh encrypted memory on one exact pending ref, merged turns, other sessions and older permissions excluded');

clock+=500;
await batch([dm('out-of-order','late',-600),quoted('quoted-no-history',{message_item:{type:0,msg_id:'turn1'}})]);
const [earlier,quote14]=events.slice(-2).map(e=>e.data.ref);
assert.equal((await one(earlier)).history.length,2);
assert.equal((await one(quote14)).quote,'paper kite');
assert.equal((await one(quote14)).history,undefined);
assert.equal((await status()).lastQuote.detail,'placeholder');
assert.equal((await status()).lastQuote.version,'1.8.0-preview.1');
await replyOnce(quote14,'quote-only');
const beforeFailed=(await status()).memoryCount;
sendFail=true;await denied('wechat_reply',{ref:earlier,text:'not-confirmed'},'uncertain');sendFail=false;
assert.equal((await status()).memoryCount,beforeFailed);
const dropped=await fresh();
assert.equal((await post('/memory/clear',{},'other')).error,'identity');
assert.equal((await post('/memory/clear')).memoryCount,0);
assert.equal((await status()).lastHistory,null);
assert.equal((await one(dropped)).history,undefined);
await replyOnce(dropped);
assert.equal((await status()).memoryCount,0);
for(let i=0;i<7;i++)await replyOnce(await fresh(),i===6?'Y'.repeat(499)+'🙂':'memory-'+i);
const bounded=await fresh();
const history=(await one(bounded)).history;
assert.equal(history.length,12);
assert.equal(history[1].text,'memory-1');
assert.equal(history.at(-1).text,'Y'.repeat(499));
assert.equal((await post('/settings',{...v14,memory:false})).memoryCount,0);
await post('/settings',v14);
await replyOnce(bounded,'cannot revive');
assert.equal((await status()).memoryCount,0);
passed('no future turns, unavailable sends, quoted messages or replay after clear and opt-out, six bounded turns');

clock+=8000;
const pic14=(id,delta=0,extra={})=>slide(id,delta,{item_list:[{type:2,image_item:{media:{encrypt_query_param:id}}}],...extra});
const startGallery=events.length;
await batch([pic14('view-a',-5000)],[pic14('view-b',-3300)],[pic14('view-c',-800)],[dm('images-together','compare')]);
assert.equal(events.length,startGallery+1);
const galleryRef=latestRef(),album=await one(galleryRef);
assert.deepEqual((await status()).lastGallery,{at:clock,slots:['unread','unread','unread'],reply:'pending'});
assert.equal(album.imageCount,3);assert.equal(album.parts,4);assert.equal(album.body,'compare');
assert.equal(album.history,undefined);
const requested14=[];
globalThis.fetch=async(url,init)=>{
 if(url.includes('/c2c/download?'))requested14.push(new URL(url).searchParams.get('encrypted_query_param'));
 return oldFetch(url,init)
};
for(const index of [0,1,2])assert.equal((await tool('wechat_image',{ref:galleryRef,index})).content[0].type,'image');
assert.deepEqual(requested14,['view-a','view-b','view-c']);
globalThis.fetch=oldFetch;
await denied('wechat_image',{ref:galleryRef,index:3},'image_index');
await replyOnce(galleryRef,'combined');
assert.equal(sent.at(-1).context_token,'ctx-images-together');
assert.deepEqual((await status()).lastGallery,{at:clock,slots:['original','original','original'],reply:'accepted'});
await denied('wechat_reply',{ref:galleryRef,text:'extra'},'not_pending');
assert.equal((await status()).memoryCount,0);
passed('one ordered gallery across four reads at 5s, three indexed images and one reply to the newest context');

clock+=8000;
const startOverflow=events.length;
await batch([pic14('v1'),pic14('v2'),pic14('v3'),pic14('v4'),pic14('other-ss',0,{session_id:'separate'})]);
assert.equal(events.length,startOverflow+3);
for(const [i,e] of events.slice(startOverflow).entries()){
 assert.equal((await one(e.data.ref)).imageCount,i===0?3:1);
 await replyOnce(e.data.ref)
}
clock+=8000;
await batch([pic14('too-far',-5001),pic14('later-1'),pic14('later-2'),dm('last-caption','caption')]);
const [isolatedId,lateGroup]=events.slice(-2).map(e=>e.data.ref);
assert.equal((await one(isolatedId)).imageCount,1);
assert.equal((await one(lateGroup)).imageCount,2);
await post('/settings',{...v14,gallery:false});
assert.equal((await status()).lastGallery,null);
assert.equal((await one(lateGroup)).imageCount,0);
await post('/settings',v14);
await denied('wechat_image',{ref:lateGroup},'image_ref');
await replyOnce(lateGroup);await replyOnce(isolatedId);
assert.equal((await status()).memoryCount,0);
passed('new refs at fourth photo, session or timing boundary, no gallery revival on opt-in');

clock+=7000;
await batch([dm('gap-gallery','',0,{item_list:[{type:2,image_item:{}},photo,{type:2,image_item:{thumb_media:{encrypt_query_param:'private-thumb'}}}]})]);
const gapRef=latestRef();
await denied('wechat_image',{ref:gapRef,index:0},'image_descriptor');
for(const index of [2,2])assert.equal((await tool('wechat_image',{ref:gapRef,index})).content[0].type,'image');
assert.deepEqual((await status()).lastGallery.slots,['failed','unread','thumbnail']);
const onlySlots=await status();
assert.ok(!JSON.stringify(onlySlots).includes('private-thumb'));
assert.ok(!JSON.stringify(onlySlots).includes(gapRef));
await replyOnce(gapRef,'read what was available');
assert.deepEqual((await status()).lastGallery,{at:clock,slots:['failed','unread','thumbnail'],reply:'accepted'});
passed('content-free gallery receipt distinguishes unread, repeated, thumbnail and failed indices independently of sending');

clock+=9000;
await batch([pic14('revoke-image-a'),pic14('revoke-image-b')]);
const race14=latestRef();
globalThis.fetch=async(url,init)=>{
 if(url.includes('revoke-image-b'))await post('/settings',{...v14,gallery:false});
 return oldFetch(url,init)
};
await denied('wechat_image',{ref:race14,index:1},'image_ref');
assert.equal((await status()).lastGallery,null);
globalThis.fetch=oldFetch;
await post('/settings',v14);
assert.equal((await inbox(race14)).length,0);
passed('gallery revocation during a read drops both the candidate image and its progress');

clock+=5000;
const badUpload=await fresh();
const sendBase=sent.length;let uploadAttempt=0;
globalThis.fetch=async(url,init)=>{
 if(url.includes('/c2c/upload?')){uploadAttempt++;return new Response('must-not-appear',{status:413})}
 return oldFetch(url,init)
};
await denied('wechat_reply_generated_image',{ref:badUpload,file},'image_upload_failed');
assert.deepEqual((await status()).outbound.generated,{stage:'upload_http_413',at:clock});
assert.equal(sent.length,sendBase);assert.equal(uploadAttempt,1);
assert.ok(!JSON.stringify(await status()).includes('must-not-appear'));
globalThis.fetch=oldFetch;
await replyOnce(badUpload);
assert.equal((await status()).memoryCount,2);
assert.equal((await post('/memory/clear')).memoryCount,0);
passed('a failed generated-image upload returns a redacted HTTP code and no attempted chat send');

const soundTool=tools.find(t=>t.name==='wechat_reply_voice');
assert.deepEqual(soundTool.inputSchema.required,['ref','file']);
assert.deepEqual(Object.keys(soundTool.inputSchema.properties),['ref','file']);
const speak=await fresh();
assert.equal((await one(speak)).voiceReplyEligible,true);
await denied('wechat_reply_voice',{ref:speak,file},'identity','other');
await denied('wechat_reply_voice',{ref:speak,data:png},'invalid_voice');
await denied('wechat_reply_voice',{ref:speak,file},'invalid_voice');
const wav14=Buffer.from(soundBlock.data,'base64');
let downloads14=0;
globalThis.fetch=async(url,init)=>{
 if(url===file.download_url){downloads14++;return new Response(wav14)}
 return oldFetch(url,init)
};
const beforeSpoken=sent.length;
const dual=await Promise.all([1,2].map(()=>tool('wechat_reply_voice',{ref:speak,file})));
assert.equal(dual.filter(x=>!x.isError).length,1);
assert.equal(downloads14,1);assert.equal(sent.length,beforeSpoken+1);
const voiceFile=sent.at(-1).item_list[0];
assert.equal(voiceFile.type,4);assert.equal(voiceFile.file_item.file_name,'voice.wav');
assert.equal(Number(voiceFile.file_item.len),wav14.length);
assert.equal((await status()).outbound.voice.stage,'accepted');
assert.equal((await status()).memoryCount,0);
await denied('wechat_reply',{ref:speak,text:'extra'},'not_pending');
const uncertain14=await fresh();
sendFail=true;await denied('wechat_reply_voice',{ref:uncertain14,file},'uncertain');sendFail=false;
assert.equal((await status()).outbound.voice.stage,'uncertain');
await denied('wechat_reply_voice',{ref:uncertain14,file},'not_pending');
passed('voice uses one validated WAV file as a document, consumes one reply slot and never retries uncertain sends');
const withdrawnVoice=await fresh(),sentBeforeRevoke=sent.length;
intercept=()=>post('/settings',{...v14,voiceReply:false});
await denied('wechat_reply_voice',{ref:withdrawnVoice,file},'not_pending');intercept=null;
assert.equal(sent.length,sentBeforeRevoke);
assert.equal((await status()).outbound.voice,null);
await post('/settings',v14);
await denied('wechat_reply_voice',{ref:withdrawnVoice,file},'voice_reply_disabled');
await replyOnce(withdrawnVoice,'fallback');
globalThis.fetch=oldFetch;
assert.equal((await status()).memoryCount,2);
await post('/pause');await post('/resume');
assert.equal((await status()).memoryCount,0);
passed('revoked voice permission cancels an in-flight upload before send, pause clears all text context');

clock+=6000;
const atExpiry=await fresh();await replyOnce(atExpiry,'private');
assert.equal((await status()).memoryCount,2);
for(let i=0;i<3;i++){
 clock+=8*3600000+5;assert.ok((await rpc('events/subscribe',sub)).result.id);
 if(i<2)assert.equal((await status()).memoryCount,2)
}
assert.equal((await status()).memoryCount,0);
assert.deepEqual((await one(await fresh())).history,[]);
passed('conversation context survives authenticated renewals and expires at 24 hours');

}
await post('/settings',v13);
let expireHook=false;
const expiryCalls=[];
globalThis.fetch=async(url,init)=>{
 if(url===callback&&expireHook)return new Response(null,{status:410});
 if(url.endsWith('/getconfig'))return Response.json({ret:0,typing_ticket:'ZmluYWw='});
 if(url.endsWith('/sendtyping')){expiryCalls.push(JSON.parse(init.body).status);return Response.json({ret:0})}
 return oldFetch(url,init)
};
await fresh();
assert.deepEqual(expiryCalls,[1]);
expireHook=true;
await fresh();
assert.deepEqual(expiryCalls,[1,2]);
assert.equal((await status()).subscribed,false);
assert.equal((await status()).typingLast.stage,'stopped');
globalThis.fetch=oldFetch;
passed('expired subscription cancels only the active indicator on callback HTTP 410');
