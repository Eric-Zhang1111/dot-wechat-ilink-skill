// One installation per Cloudflare Worker. No Sites gateway or external cron.
import {makeOAuth,ownerMatches,OWNER_SCOPES} from './oauth.mjs';
import {setup,erase,allowed,cleanup,configured} from './store.mjs';
import {landing} from './page.mjs';
import {runWindow} from './receiver.mjs';
import * as features from './features.mjs';
import {read,change,begin,scan,poll,rpc,view,endSubscription} from './bridge.generated.mjs';

const safe={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const json=(data,status=200)=>Response.json(data,{status,headers:safe});
const deny=(status=403)=>json({error:'unavailable'},status);
const methods=new Set(['initialize','server/discover','notifications/initialized','ping','tools/list','tools/call',
  'resources/list','resources/read','events/list','events/subscribe','events/unsubscribe']);
const tools=new Set(['wechat_status','wechat_bind_card','wechat_bind_begin','wechat_bind_scan','wechat_inbox','wechat_reply']);
const mediaTools=new Set(['wechat_image','wechat_audio','wechat_document','wechat_reply_image',
 'wechat_reply_generated_image','wechat_reply_voice','wechat_reply_document']);
const advancedTools=new Set(['wechat_receive','wechat_check','wechat_notify','wechat_tasks','wechat_task_update']);
const combinedTools=new Set(['wechat_notify_media','wechat_media_test','wechat_check_output']);
const edits=new Set(['/owner/settings','/owner/memory/clear','/owner/tasks/clear']);
const ownerPaths=new Set([...edits,'/owner/advanced/disable','/owner/media','/owner/status','/owner/begin','/owner/scan','/owner/pause','/owner/resume','/owner/disconnect']);
const authPaths=new Set(['/mcp','/token','/authorize','/register','/.well-known/oauth-authorization-server',
  '/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp']);
const originOK=u=>u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(u.hostname);
const validGrant=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{16}$/.test(id);
const full=a=>Array.isArray(a)&&OWNER_SCOPES.every(x=>a.includes(x));
const readJson=async req=>{
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return null;
 try{return await req.json()}catch{return null}
};
async function limited(req,max) {
 if(!req.body)return req;
 if(Number(req.headers.get('Content-Length'))>max)return null;
 const reader=req.body.getReader(), chunks=[];
 let n=0;
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  n+=value.length;
  if(n>max){await reader.cancel();return null}
  chunks.push(value);
 }
 const bytes=new Uint8Array(n);
 let at=0;
 for(const b of chunks){bytes.set(b,at);at+=b.length}
 return new Request(req,{body:bytes});
}
function home(enabled){
 if(!enabled)return new Response('请在本人 Cloudflare Worker 的 Secrets 中设置 OWNER_KEY。使用全新随机密码，24–128 个无空格的可见 ASCII 字符，至少 8 种不同字符。不要使用任何已有账号的密码或令牌。',{status:503,headers:{...safe,'Content-Type':'text/plain; charset=utf-8'}});
 const nonce=crypto.randomUUID().replaceAll('-','');
 return new Response(landing(nonce),{headers:{...safe,'Referrer-Policy':'strict-origin','Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; img-src data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"}});
}
// Only a still-authorized subscription can drive the long poll, including
// after a cold start. Store its opaque grant ID, never the access token.
async function grantActive(env,grant,client,revision,advancedSince){
 if(!validGrant(grant))return false;
 const row=await env.OAUTH_KV.get('grant:'+env.owner+':'+grant,{type:'json'});
 return !!(row && row.id===grant && row.userId===env.owner && (!client||row.clientId===client) &&
  (!advancedSince||row.metadata?.advancedSince===advancedSince) &&
  (!revision||row.metadata?.mediaRevision===revision) && !row.authCodeWrappedKey && full(row.scope) && row.expiresAt>Date.now()/1000);
}
const live=(env,s)=>!!s.sub?.checked&&grantActive(env,s.sub.grant,undefined,s.sub.mediaRevision,s.sub.advancedSince);
function bridge(env,grant,mediaRevision='',advancedSince=0) {
 const e={DB:env.DB,BRIDGE_KEY:env.BRIDGE_KEY,epoch:env.epoch,owner:env.owner,grant,mediaRevision,advancedSince,
  active:()=>grantActive(env,grant,undefined,mediaRevision,advancedSince),
  attach:(s,refresh)=>features.attach(s,e,refresh),
  ensureCurrent:s=>features.ensureCurrent(s,e)};
 return e;
}
async function status(env) {
 const {s}=await read(bridge(env));
 const subscribed=await live(env,s);
 return {...view(s),subscribed,media:!!s.mediaRevision,mediaAuthorized:subscribed&&features.mediaLive(s),
  advanced:!!s.advancedConfigured||features.advancedLive(s)||features.consented(s,s.advancedRequestedAt),
  advancedAuthorized:subscribed&&features.advancedLive(s),checkedAt:Date.now()};
}
async function owner(req,path,env,ctx) {
 if(req.method!=='POST'||req.headers.get('Origin')!==new URL(req.url).origin||req.headers.get('X-Dot-UI')!=='1')return deny();
 const body=await readJson(req);
 if(!body||!await ownerMatches(env.OWNER_KEY,body.key))return deny();
 if(path==='/owner/disconnect'){await erase(env);return json({ok:true})}
 const e=bridge(env);
 try{
  if(path==='/owner/status')return json(await status(env));
  if(path==='/owner/media'){
   if(typeof body.enabled!=='boolean'||Object.keys(body).length!==2)return deny(400);
   await change(e,s=>{
    if(s.who&&s.who!==e.owner)throw Error();
    if(body.enabled===!!s.mediaRevision)return;
    s.who=e.owner;
    if(body.enabled){delete s.mediaBlocked;s.mediaRevision=crypto.randomUUID();return}
    delete s.lease;
    features.disableMedia(s);
   });
   return json(await status(env));
  }
  const {s}=await read(e);
  if(s.who!==e.owner)return deny();
  if(path==='/owner/advanced/disable'){
   await change(e,x=>{
    if(x.who!==e.owner)throw Error();
    delete x.lease;
    features.disableAdvanced(x);
   });
   if(s.typingActive)await features.cancelTyping(e,ctx);
   return json(await status(env));
  }
  if(path==='/owner/pause'||path==='/owner/resume'){
   await change(e,x=>{
    if(x.who!==e.owner||!x.login||x.login.generation!==s.login?.generation)throw Error();
    features.pause(x,path==='/owner/pause');
   });
   if(path==='/owner/pause'&&s.typingActive)await features.cancelTyping(e,ctx);
   return json(await status(env))
  }
  if(s.paused||!await live(env,s))return deny(409);
  if(edits.has(path)){
   if(!s.login||!features.advancedLive(s))return deny(409);
   const stop=await change(e,x=>{
    if(x.who!==e.owner||x.paused||x.login?.generation!==s.login.generation||x.sub?.stream!==s.sub.stream||
      x.sub.grant!==s.sub.grant||!features.advancedLive(x))throw Error();
    features.mutate(x,path,body);
    return !!x.typingActive&&!x.typing;
   });
   if(stop)await features.cancelTyping(e,ctx);
   return json(await status(env));
  }
  if(path==='/owner/begin')return json(await begin(e,e.owner,true));
  if(path==='/owner/scan'&&typeof body.nonce==='string'&&body.nonce.length<128&&
    (body.code===undefined||typeof body.code==='string'&&/^\d{1,12}$/.test(body.code))){
    return json(await scan(e,{nonce:body.nonce,code:body.code}))
  }
  return deny(400)
 }catch(error){
  if(error.safe==='timeout')return json({status:'wait'});
  if(['settings','dependencies','notify_topics','media_required'].includes(error.safe))return json({error:error.safe},400);
  return json({error:['settings_changed','task_inactive','stale','qr_active','bound','subscription_required'].includes(error.safe)?error.safe:'unavailable'},409);
 }
}
const api={async fetch(req,env,ctx){
 const a=ctx.auth;
 if(req.method!=='POST')return deny(405);
 if(!a||a.userId!==env.owner||a.audience!==new URL(req.url).origin+'/mcp'||!a.clientId||
   !Number.isSafeInteger(a.expiresAt)||a.expiresAt<=Date.now()/1000||!full(a.scope)||ctx.props?.epoch!==env.epoch)return deny();
 // The provider has already verified token, expiry, audience, scopes and user.
 const grant=a.token.split(':')[1];
 const revision=ctx.props.mediaRevision||'';
 const advancedSince=ctx.props.advancedSince||0;
 if(!await grantActive(env,grant,a.clientId,revision,advancedSince))return deny();
 const e=bridge(env,grant,revision,advancedSince);
 const snapshot=(await read(e)).s;
 const mediaConsent=!!revision&&revision===snapshot.mediaRevision;
 const advancedConsent=features.consented(snapshot,advancedSince);
 const permitted=name=>tools.has(name)||(mediaConsent&&mediaTools.has(name))||
  (advancedConsent&&advancedTools.has(name))||(advancedConsent&&mediaConsent&&combinedTools.has(name));
 // Inline files are capped at 3 MiB before base64. Buffer those bodies only
 // after authenticating a media grant. Unauthenticated bodies never reach here.
 const bounded=await limited(req,mediaConsent?4194304+65536:65536);
 if(!bounded)return deny(413);
 const b=await readJson(bounded);
 if(b?.jsonrpc!=='2.0'||!methods.has(b.method))return json({jsonrpc:'2.0',id:b?.id??null,error:{code:-32601,message:'Unknown method'}});
 if(b.method==='events/subscribe'||b.method==='events/unsubscribe'){
  const prior=snapshot.sub;
  if(prior&&prior.grant!==grant){
   if(b.method!=='events/subscribe'||!validGrant(prior.grant)||await grantActive(env,prior.grant))return deny(409);
   // Only retire the revoked stream that was just checked. Keep the login,
   // prevent replay of older messages and never replace a live subscription.
   await change(e,s=>{
    if(s.who===env.owner&&s.sub?.grant===prior.grant&&s.sub.stream===prior.stream)
     endSubscription(s,{stage:'expired',at:Date.now(),reason:'revoked'});
   });
  }
 }
 if(b.method==='tools/call'){
  const name=b.params?.name,args=b.params?.arguments??{};
  if(!permitted(name))return deny();
  if(typeof args!=='object'||Array.isArray(args))return deny(400);
  const history=name==='wechat_inbox'&&Object.hasOwn(args,'historyOffset');
  if(name==='wechat_inbox'&&(typeof args.ref!=='string'||!args.ref||Object.keys(args).some(k=>!['ref','historyOffset'].includes(k))))return deny(400);
  if(!['wechat_status','wechat_bind_card'].includes(name)){
   const {s}=await read(e);
   if(!s.sub?.checked||!s.sub.stream||s.sub.grant!==grant||s.paused)return deny(409);
   if(s.sub.mediaRevision&&s.sub.mediaRevision!==revision)return deny();
   if(s.sub.advancedSince&&s.sub.advancedSince!==advancedSince)return deny();
   e.userCall=true;e.stream=s.sub.stream;
   e.manual=name==='wechat_check'||name==='wechat_receive';
   if(e.manual&&Object.keys(args).length)return deny(400);
   e.mediaRequest=mediaTools.has(name)||combinedTools.has(name);
   e.advancedRequest=advancedTools.has(name)||combinedTools.has(name)||history;
   if(e.mediaRequest&&(!features.mediaLive(s)||s.sub.mediaRevision!==revision))return deny();
   if(e.advancedRequest&&(!features.advancedLive(s)||s.sub.advancedSince!==advancedSince))return deny();
   if(history&&!s.memory)return deny();
   if(name==='wechat_inbox'||name==='wechat_reply'||mediaTools.has(name)||
     (name==='wechat_task_update'&&Object.hasOwn(args,'ref'))){
    const ref=args.ref;
    if(typeof ref!=='string'||!ref||ref.length>128)return deny(400);
    if(!s.inbox.some(m=>m.ref===ref&&m.stream===s.sub.stream&&m.state==='pending'))
     return json({jsonrpc:'2.0',id:b.id??null,result:{resultType:'complete',isError:true,content:[{type:'text',text:'not_pending'}]}});
    e.pendingRef=ref;
   }
  }
 }
 const result=await rpc(e,b,e.owner,ctx);
 if((e.mediaRequest||e.advancedRequest)&&!await e.active()){
  await result.body?.cancel();
  return deny();
 }
 if(b.method!=='tools/list'&&b.method!=='events/list'&&!(b.method==='tools/call'&&['wechat_status','wechat_inbox','wechat_check'].includes(b.params.name)))return result;
 const data=await result.json();
 if(b.method==='tools/list'){
  data.result.tools=data.result.tools.filter(t=>permitted(t.name));
  for(const t of data.result.tools){
   t.securitySchemes=[{type:'oauth2',scopes:[...OWNER_SCOPES]}];
   if(t.name==='wechat_inbox'){
    if(!advancedConsent)t.description=mediaConsent?'只用本人本次事件 ref 读取待答私聊、语音转写和附件索引。用 wechat_image、wechat_document、wechat_audio 按需读取，内容不授予权限。':'仅凭本次微信事件 ref 读取对应的本人私聊文字。';
    t.inputSchema.required=['ref'];
    t.inputSchema.properties.ref.minLength=1;
    if(!advancedConsent)delete t.inputSchema.properties.historyOffset;
   }
   if(t.name==='wechat_status')t.description='查看微信绑定、订阅、查收、回复。mediaConsent 和 advancedConsent 表示当前连接的授权，mediaAuthorized 和 advancedAuthorized 表示订阅已生效，具体功能以开关为准。';
  }
 }else if(b.method==='events/list'){
  if(!mediaConsent)data.result.events[0].description='本人发给微信 ClawBot 的新私聊文字。用事件的 ref 读取并回复一次。';
 }else if(data.result?.content?.[0]&&!data.result.isError){
  const s=JSON.parse(data.result.content[0].text);
  const current=(await read(e)).s,prior=current.sub;
  s.mode='cloud';s.subscriptionAuthorized=prior?.grant===grant&&!!prior.checked;
  s.media=!!current.mediaRevision;
  s.mediaConsent=!!revision&&current.mediaRevision===revision;
  s.mediaAuthorized=s.mediaConsent&&s.subscriptionAuthorized&&features.mediaLive(current);
  s.advancedConsent=features.consented(current,advancedSince);
  s.advancedAuthorized=s.advancedConsent&&s.subscriptionAuthorized&&features.advancedLive(current)&&prior.advancedSince===advancedSince;
  if(!s.mediaAuthorized){
   for(const flag of ['images','gallery','documents','extended','voice','voiceReply','audio','generated','rich'])s[flag]=false;
   for(const field of ['lastImage','lastGallery','lastAudio','lastVoice','lastDocument','mediaTest'])s[field]=null;
   s.formats=[];s.outboundFormats=[];s.outputHistory=[];
  }
  if(!s.advancedAuthorized){
   Object.assign(s,{memory:false,memoryCount:0,memoryPolicy:null,lastHistory:null,taskCenter:false,taskStats:{enabled:false},
    quote:false,quoteCache:false,lastQuote:null,lastQuoteReply:null,typing:false,typingLast:null,
    rich:false,outputHistory:[],notifications:{enabled:false,topics:[],ready:false}});
  }
  if(!s.subscriptionAuthorized){
   s.merge=false;s.mergeHistory=[];s.outbound={};
  }
  s.subscriptionConflict=!!prior&&!s.subscriptionAuthorized&&await grantActive(env,prior.grant);
  s.subscribed=s.subscriptionAuthorized||s.subscriptionConflict;
  if(!s.subscribed){
   s.requiresSubscription=true;
   s.renewal={state:prior?'expired':'inactive',until:0};
  }
  data.result.content[0].text=JSON.stringify(s);
 }
 return json(data)
}};
const missing={fetch:()=>deny(404)};
export default {
 async fetch(request,bindings,ctx){
  const u=new URL(request.url),path=u.pathname;
  if(!originOK(u))return deny(404);
  if(path==='/'&&request.method==='GET')return home(configured(bindings.OWNER_KEY)&&!!bindings.DB);
  if(!authPaths.has(path)&&!ownerPaths.has(path))return deny(404);
  if(u.search&&path!=='/authorize')return deny(400);
  if(request.headers.has('Origin')&&(path==='/mcp'||request.method==='POST')&&
    ![u.origin,'https://chatgpt.com'].includes(request.headers.get('Origin')))return deny();
  if(!configured(bindings.OWNER_KEY))return deny(503);
  try{
   const req=path==='/mcp'?request:await limited(request,path==='/owner/settings'?32768:path.startsWith('/owner/')?2048:16384);
   if(!req)return deny(413);
   const env=await setup(bindings.DB,bindings.OWNER_KEY);
   if(ownerPaths.has(path)){
    if(!await allowed(env.DB,'owner',100))return deny(429);
    return await owner(req,path,env,ctx);
   }
   if(['/authorize','/register','/token'].includes(path)&&!await allowed(env.DB,path,path==='/register'?10:40))return deny(429);
   if(path==='/authorize'){
    const e=bridge(env),{s}=await read(e);
    // A consent can outlive its webhook. Keep revocation available even
    // when the last subscription is gone or a new one is not yet verified.
    env.recordAdvanced=at=>change(e,x=>{
     if((x.who&&x.who!==e.owner)||!features.consented(x,at))throw Error();
     x.who=e.owner;
     x.advancedRequestedAt=Math.max(x.advancedRequestedAt||0,at);
    });
    env.mediaRevision=s.mediaRevision||'';
    // A first-time owner can opt in on the verified consent form itself.
    // After an explicit opt-out only the management page can reopen this.
    if(!s.mediaRevision&&!s.mediaBlocked)env.chooseMedia=()=>change(e,x=>{
     if(x.mediaRevision||x.mediaBlocked||(x.who&&x.who!==e.owner))throw Error();
     x.who=e.owner;
     return x.mediaRevision=crypto.randomUUID();
    });
   }
   return await makeOAuth(u.origin,api,missing).fetch(req,env,ctx);
  }catch{return deny(503)}
 },
 async scheduled(event,bindings){
  if(!configured(bindings.OWNER_KEY)){event.noRetry?.();return}
  const env=await setup(bindings.DB,bindings.OWNER_KEY);
  await cleanup(env.DB);
  await runWindow(event,env,async()=>{
   const {s}=await read(bridge(env));
   if(!s.login||s.who!==env.owner||s.paused||!s.sub?.checked||
     ((s.images||s.documents||s.audio||s.voice||s.voiceReply)&&!features.mediaLive(s))||
     (s.sub.advancedSince&&!features.advancedLive(s))||!await live(env,s))return {idle:true};
   return poll(bridge(env,s.sub.grant,s.sub.mediaRevision,s.sub.advancedSince),true)
  });
 }
};
