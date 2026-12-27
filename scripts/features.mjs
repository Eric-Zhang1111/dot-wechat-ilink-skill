// End-to-end through the shipped Worker, with local SQLite and fake upstreams.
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
assert.equal(cursors.length,before+2);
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
intercept=()=>post('/pause');
await denied('wechat_reply_image',{ref:interrupt,...pic},'not_pending');
intercept=null;
assert.equal(sent.length,3);
await post('/resume');
sendFail=true;
await denied('wechat_reply_image',{ref:interrupt,...pic},'uncertain');
sendFail=false;
await denied('wechat_reply',{ref:interrupt,text:'fallback'},'not_pending');
assert.equal(sent.length,4);
assert.equal((await result('wechat_status')).uncertain,1);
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
assert.deepEqual((await status()).outbound,{image:null,text:null,reminder:null});
passed('image deadline, separate upload/readback reports and removal of private receipts');
