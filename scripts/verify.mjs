// No network access, no real user data. Node.js 22.13+.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
const asset=p=>readFileSync(new URL('../assets/'+p,import.meta.url),'utf8');
const page=asset('page.html');
new Function(page.split('<script>')[1].split('</script>')[0]);
const src=asset('bridge.mjs')+'\nconst PAGE='+JSON.stringify(page)+';\n'+asset('qr.mjs');
const worker=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default;
const db=new DatabaseSync(':memory:');db.exec(asset('schema.sql'));
const env={BRIDGE_KEY:Buffer.alloc(32,7).toString('base64'),DB:{prepare(sql){
 const q=db.prepare(sql);return {first:()=>q.get(),bind:(...args)=>({run:()=>({meta:q.run(...args)})})}
}}};
let results=0;
function check(ok,label){assert.ok(ok,label);console.log('ok',++results,label)}
const root='https://site.test';
const request=(path,b={},who='me',origin=root)=>worker.fetch(new Request(root+path,{method:'POST',headers:{...(who&&{'oai-authenticated-user-id':who}),origin,'X-Dot-UI':'1','X-Dot-Timer':'1','content-type':'application/json'},body:JSON.stringify(b)}),env);
const call=async(path,b,who,origin)=>(await request(path,b,who,origin)).json();
const rpc=async(method,params={},who)=>call('/mcp',{jsonrpc:'2.0',id:1,method,params},who);
const tool=async(name,args,who)=>(await rpc('tools/call',{name,arguments:args},who)).result;
const secret=Buffer.alloc(32,4);let offline=false,sent=0,delivered=0,challengeOK=false,duplicate=false;
const sub={name:'wechat.message.received',arguments:{},delivery:{mode:'webhook',url:'https://chatgpt.com/test',secret:'whsec_'+secret.toString('base64')}};
const msg={message_type:1,context_token:'sensitive-context',from_user_id:'owner',to_user_id:'bot',item_list:[{type:1,text_item:{text:'only-private-text'}}]};
globalThis.fetch=async(url,init)=>{
 assert.equal(init.redirect,'error');
 if(url.startsWith('https://chatgpt.com/')){
  const h=init.headers,b=JSON.parse(init.body);
  const sig=createHmac('sha256',secret).update(h['webhook-id']+'.'+h['webhook-timestamp']+'.'+init.body).digest('base64');
  assert.equal(h['webhook-signature'],'v1,'+sig);
  if(b.challenge)return Response.json({challenge:challengeOK?b.challenge:'mismatch'});
  assert.equal(b.eventId,b.data.ref);assert.deepEqual(Object.keys(b.data),['ref']);delivered++;return Response.json({})
 }
 assert.equal(new URL(url).origin,'https://ilinkai.weixin.qq.com');
 if(url.includes('get_bot_qrcode'))return Response.json({qrcode:'demo-only',qrcode_img_content:'https://weixin.qq.com/demo'});
 if(url.includes('get_qrcode_status'))return Response.json({status:'confirmed',bot_token:'sensitive-token',ilink_user_id:'owner',ilink_bot_id:'bot'});
 assert.equal(init.headers.Authorization,'Bearer sensitive-token');
 if(url.includes('getupdates')){
  if(offline)throw Error('offline');
  const msgs=[{...msg,message_id:'n',from_user_id:'other'},{...msg,message_id:'e',message_type:2},{...msg,message_id:'g',room_id:'group'},{...msg,message_id:'BIG1'},{...msg,message_id:'BIG2'}];
  return new Response(JSON.stringify({msgs,get_updates_buf:'new'}).replace('"BIG1"','9007199254740992').replace('"BIG2"','9007199254740993'))
 }
 if(url.includes('sendmessage')){
  const b=JSON.parse(init.body).msg;assert.equal(b.to_user_id,'owner');assert.equal(b.context_token,msg.context_token);sent++;
  if(duplicate)throw Error('uncertain');return Response.json({ret:0})
 }
 throw Error('Unexpected request')
};
check((await request('/begin',{},'')).status===403,'No anonymous QR');
check((await request('/begin',{},'me','https://evil.test')).status===403,'Reject cross-origin');
check((await rpc('server/discover')).result.capabilities.events,'MCP discovery');
check((await rpc('tools/list')).result.tools.length===4,'Four tools');
check((await rpc('events/list')).result.events[0].name===sub.name,'Event discovery');
check((await rpc('events/subscribe',{...sub,delivery:{...sub.delivery,url:'https://chatgpt.com.example.org/x'}})).error,'Callback allowlist');
check((await rpc('events/subscribe',sub)).error.code===-32015,'Invalid challenge');
challengeOK=true;
let subscription=await rpc('events/subscribe',sub);
check(subscription.result?.id&&subscription.result.id===(await rpc('events/subscribe',sub)).result.id,'Signed verification and renewal');
const {nonce,img}=await call('/begin');check(img.startsWith('data:image/svg+xml;base64,'),'QR rendered without external image service');
check((await call('/scan',{nonce:'wrong'})).error==='stale','Stale QR rejected');
check((await call('/scan',{nonce})).status==='confirmed','Owner binding');
check((await call('/state',{},'somebody')).error==='identity','Other visitor denied');
check((await rpc('tools/call',{name:'wechat_inbox'},'')).error,'Anonymous tool denied');
await Promise.all([call('/poll'),call('/poll')]);await call('/poll');
const msgs=JSON.parse((await tool('wechat_inbox')).content[0].text).messages;
check(msgs.length===2&&delivered===2,'No echo, foreign user, group or duplicate events, exact 64-bit IDs');
check(JSON.parse((await tool('wechat_inbox',{ref:msgs[1].ref})).content[0].text).messages.length===1,'Read only event-selected message');
offline=true;
check((await request('/tick',{},'')).status===502&&!(await call('/state')).timer,'Failed background poll is not a heartbeat');
offline=false;
check((await request('/tick',{},'')).ok&&(await call('/state')).timer>0,'Timer heartbeat after successful poll');
check(!JSON.stringify(db.prepare('SELECT * FROM bridge').get()).includes('sensitive'),'Encrypted records');
check(!JSON.stringify(msgs).includes('sensitive'),'No token leakage');
const answer=ref=>tool('wechat_reply',{ref,text:'reply',to:'other'});
await Promise.all([answer(msgs[0].ref),answer(msgs[0].ref)]);
check(sent===1,'Concurrent replies send once to original owner');
duplicate=true;await answer(msgs[1].ref);await answer(msgs[1].ref);
check(sent===2&&(await call('/state')).uncertain===1,'Ambiguous sends held');
await call('/pause');check((await call('/poll')).idle,'Pause');
await call('/resume');await rpc('events/unsubscribe',sub);
check(!(await call('/state')).subscribed,'Unsubscribe');
await call('/disconnect');check(!(await call('/state')).bound,'Erase binding');

const {tick}=await import('../assets/timer.mjs');
const conf={SITE_ORIGIN:'https://demo.example.chatgpt.site',SITE_SERVICE:'fake-service'};
let tickCount=0;
await tick(conf,async(url,init)=>{assert.equal(url,conf.SITE_ORIGIN+'/tick');assert.equal(init.redirect,'error');assert.equal(init.headers['OAI-Sites-Authorization'],'Bearer fake-service');tickCount++;return Response.json({ok:true})});
check(tickCount===1,'Timer calls only the private service route');
await assert.rejects(()=>tick({...conf,SITE_ORIGIN:'https://untrusted.example.org'},()=>{tickCount++}));
check(tickCount===1,'Reject timer origin substitution');
console.log('Total '+results);
