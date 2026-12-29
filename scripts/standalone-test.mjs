// No network. The mock control harness never ships in the standalone module.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import assert from 'node:assert/strict';
import {remoteCore} from './remote-mcp.mjs';
import {standalone} from './standalone.mjs';
const asset=name=>readFileSync(new URL('../assets/'+name,import.meta.url),'utf8');
const load=src=>import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const owner='receiver_'+'7'.repeat(32),secret=Buffer.alloc(32,5);
const callback='https://chatgpt.com/test-only';
const sub={name:'wechat.message.received',arguments:{},delivery:{mode:'webhook',url:callback,
  secret:'whsec_'+secret.toString('base64')}};
const msg={message_id:'synthetic-1',message_type:1,context_token:'private-context',from_user_id:'owner',
  to_user_id:'bot',item_list:[{type:1,text_item:{text:'private-test-text'}}]};
let reads=0, sent=0, calls=0, notices=[], failure;
globalThis.fetch=async(url,opts)=>{
 try {
  calls++;
  assert.equal(opts.redirect,'error');
  if (url===callback) {
    const h=opts.headers,b=JSON.parse(opts.body);
    const mac=createHmac('sha256',secret).update(h['webhook-id']+'.'+h['webhook-timestamp']+'.'+opts.body).digest('base64');
    assert.equal(h['webhook-signature'],'v1,'+mac);
    if(b.challenge)return Response.json({challenge:b.challenge});
    assert.deepEqual(b.data,{ref:b.eventId});
    assert.ok(!opts.body.includes('private-'));
    notices.push(b.eventId);
    return Response.json({});
  }
  assert.equal(new URL(url).origin,'https://ilinkai.weixin.qq.com');
  if(url.includes('get_bot_qrcode'))return Response.json({qrcode:'synthetic',qrcode_img_content:'https://weixin.qq.com/demo'});
  if(url.includes('get_qrcode_status'))return Response.json({status:'confirmed',bot_token:'private-demo-token',ilink_user_id:'owner',ilink_bot_id:'bot'});
  assert.equal(opts.headers.Authorization,'Bearer private-demo-token');
  if(url.includes('getupdates')) {
    reads++;
    return Response.json({msgs:[msg,{...msg,from_user_id:'other',message_id:'other'}],get_updates_buf:'new'});
  }
  if(url.includes('sendmessage')) {
    const out=JSON.parse(opts.body).msg;
    assert.equal(out.to_user_id,'owner');
    assert.equal(out.context_token,msg.context_token);
    sent++;
    return Response.json({ret:0});
  }
  assert.fail('Unexpected outbound call');
 } catch(error){failure=error;throw error;}
};
const src=standalone(),module=await load(src),worker=module.default;
assert.deepEqual(Object.keys(module),['default']);
assert.deepEqual(Object.keys(worker).sort(),['fetch','scheduled']);
assert.doesNotMatch(src,/oai-authenticated|oai-sites-|site_service|siwc_bypass|bridge_key|<script|async function (begin|scan|rpc)\(/i);
// Replace only the provider here. remote-runtime uses the actual Cloudflare
// OAuthResourceServer with a synthetic issuer. No test endpoint is shipped.
const companion=await load(remoteCore()+'\nexport {remoteHandler,change};');
const origin='https://mcp.example',resource=origin+'/mcp';
const auth={audience:resource,userId:owner,clientId:'synthetic-client',expiresAt:4102444800,
 scope:['wechat:bind','wechat:events','wechat:read','wechat:reply']};
const app=companion.remoteHandler(class {
 constructor(config){this.config=config}
 async fetch(request,e,ctx) {
  return this.config.handler.fetch(request,e,{auth:ctx.fixture});
 }
});
const db=new DatabaseSync(':memory:');db.exec(asset('schema.sql'));
const env={RECEIVER_ENABLED:'1',RECEIVER_OWNER:owner,RECEIVER_KEY:Buffer.alloc(32,7).toString('base64'),
 RECEIVER_DB:{prepare(sql){const q=db.prepare(sql);return {first:()=>q.get(),bind:(...v)=>({run:()=>({meta:q.run(...v)})})}}}};
const tick=(overrides={})=>worker.scheduled({noRetry(){}},{...env,...overrides});
const mcpEnv={...env,MCP_ORIGIN:origin,MCP_ISSUER:'https://auth.example',MCP_CLIENT:auth.clientId,AUTH_SERVER:{}};
const call=(method,params,fixture=auth,url=resource)=>app.fetch(new Request(url,{method:'POST',
 headers:{'Content-Type':'application/json','oai-authenticated-user-id':owner,'X-Dot-Timer':'1'},
 body:JSON.stringify({id:1,jsonrpc:'2.0',method,params})}),mcpEnv,{fixture});
const rpc=async(method,params,who=owner)=>{
 const r=await call(method,params,{...auth,userId:who});
 if(r.status===403)return {result:{isError:true}};
 assert.equal(r.status,200);
 return r.json();
};
const tool=async(name,args={},who)=>(await rpc('tools/call',{name,arguments:args},who)).result;
const noPoll=async over=>{const before=calls;await tick(over);assert.equal(calls,before);};
for(const bad of [null,{}, {...auth,scope:[]},{...auth,userId:'foreign'},{...auth,expiresAt:1},
 {...auth,audience:'https://other.example/mcp'},{...auth,clientId:'other'}]){
 assert.equal((await call('events/subscribe',sub,bad)).status,403);
}
for(const path of ['/','/mcp?query=1','/tick','/health','/begin','/scan','/settings']){
 assert.equal((await call('events/subscribe',sub,auth,origin+path)).status,404);
}
const listed=(await rpc('tools/list')).result.tools;
assert.deepEqual(listed.map(t=>t.name).sort(),['wechat_bind_begin','wechat_bind_card','wechat_bind_scan','wechat_inbox','wechat_reply','wechat_status']);
assert.deepEqual(listed.find(t=>t.name==='wechat_bind_begin')._meta.ui.visibility,['app']);
assert.equal((await call('tools/call',{name:'wechat_inbox',arguments:{}})).status,400);
assert.equal((await call('tools/call',{name:'wechat_notify',arguments:{}})).status,403);
assert.equal(calls,0);
await noPoll();
assert.ok((await rpc('events/subscribe',sub)).result.id);
await noPoll(); // subscribed, but not bound
assert.equal((await tool('wechat_bind_card')).structuredContent.subscribed,true);
const {content,_meta:qr}=await tool('wechat_bind_begin');
assert.deepEqual(content,[]);
assert.ok(qr.img.startsWith('data:image/svg'));
assert.equal((await tool('wechat_bind_scan',{nonce:qr.nonce}))._meta.status,'confirmed');
assert.equal((await tool('wechat_bind_begin'))._meta.status,'bound');
for (const over of [{RECEIVER_ENABLED:undefined},{RECEIVER_ENABLED:'0'},{RECEIVER_ENABLED:true},
 {RECEIVER_OWNER:'receiver_'+'8'.repeat(32)},{RECEIVER_KEY:undefined},{RECEIVER_DB:undefined}]) await noPoll(over);
const before=calls;
for (const path of ['/','/mcp','/tick','/health','/begin','/scan','/settings','/poll','/disconnect']) {
 const r=await worker.fetch(new Request('https://demo.invalid'+path,{method:'POST',headers:{
  'oai-authenticated-user-id':owner,'OAI-Sites-Authorization':'Bearer fake','X-Dot-UI':'1','X-Dot-Timer':'1'
 }}),env);
 assert.equal(r.status,404);assert.equal(await r.text(),'');
}
assert.equal(calls,before);
await companion.change(env,s=>{s.paused=true;});
await noPoll();
await companion.change(env,s=>{s.paused=false;s.merge=true;});
await tick();assert.equal(reads,1);assert.equal(notices.length,1);
await tick();assert.equal(reads,2);assert.equal(notices.length,1);
const ref=notices[0],inbox=JSON.parse((await tool('wechat_inbox',{ref})).content[0].text);
assert.equal(inbox.messages.length,1);assert.equal(inbox.messages[0].body,'private-test-text');
assert.ok(inbox.timer>0);
assert.ok((await tool('wechat_reply',{ref,text:'reply'},'other')).isError);
await Promise.all([tool('wechat_reply',{ref,text:'reply'}),tool('wechat_reply',{ref,text:'reply'})]);
assert.equal(sent,1);
await rpc('events/unsubscribe',sub);
await noPoll();
assert.ok(!JSON.stringify(db.prepare('SELECT * FROM bridge').get()).includes('private-'));
if(failure)throw failure;
db.close();
console.log('OK: standalone scheduled receiver, private cron, scoped MCP card, synthetic QR + signed event, dedup and reply');
