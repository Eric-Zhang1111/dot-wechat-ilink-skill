// One installation per Cloudflare Worker. No Sites gateway or external cron.
import {makeOAuth,ownerMatches,OWNER_SCOPES} from './oauth.mjs';
import {setup,erase,allowed,cleanup,configured} from './store.mjs';
import {landing} from './page.mjs';
import {runWindow} from './receiver.mjs';
import {read,change,begin,scan,poll,rpc,view,endSubscription,settings} from './bridge.generated.mjs';

const safe={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const json=(data,status=200)=>Response.json(data,{status,headers:safe});
const deny=(status=403)=>json({error:'unavailable'},status);
const methods=new Set(['initialize','server/discover','notifications/initialized','ping','tools/list','tools/call',
  'resources/list','resources/read','events/list','events/subscribe','events/unsubscribe']);
const tools=new Set(['wechat_status','wechat_bind_card','wechat_bind_begin','wechat_bind_scan','wechat_inbox','wechat_reply']);
const mediaTools=new Set(['wechat_image','wechat_audio','wechat_document','wechat_reply_image',
 'wechat_reply_generated_image','wechat_reply_voice','wechat_reply_document']);
const ownerPaths=new Set(['/owner/media','/owner/status','/owner/begin','/owner/scan','/owner/pause','/owner/resume','/owner/disconnect']);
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
async function grantActive(env,grant,client,revision){
 if(!validGrant(grant))return false;
 const row=await env.OAUTH_KV.get('grant:'+env.owner+':'+grant,{type:'json'});
 return !!(row && row.id===grant && row.userId===env.owner && (!client||row.clientId===client) &&
  (!revision||row.metadata?.mediaRevision===revision) && !row.authCodeWrappedKey && full(row.scope) && row.expiresAt>Date.now()/1000);
}
// The preference alone grants no new capabilities to an existing token.
// A matching OAuth consent and a verified subscription are both required.
function setCapabilities(s,on) {
 settings(s,s.who,{topics:[],images:on,voice:on,audio:on,documents:on,extended:on,
  merge:on,gallery:on,voiceReply:on,generated:on,rich:false});
}
function bridge(env,grant,mediaRevision='') {
 return {DB:env.DB,BRIDGE_KEY:env.BRIDGE_KEY,epoch:env.epoch,owner:env.owner,grant,mediaRevision,
  active:()=>grantActive(env,grant,undefined,mediaRevision),
  attachMedia(s,refresh){
   const allowed=!!mediaRevision&&s.mediaRevision===mediaRevision;
   if(allowed)s.sub.mediaRevision=mediaRevision;
   // A freshly verified stream must use its own start time and capabilities.
   if(!refresh&&s.images)setCapabilities(s,false);
   if(!!s.images!==allowed)setCapabilities(s,allowed);
  }};
}
async function status(env) {
 const {s}=await read(bridge(env));
 const {bound,subscribed,paused,timer,poll,received,ack,sent,error}=view(s);
 const live=subscribed&&await grantActive(env,s.sub?.grant,undefined,s.sub?.mediaRevision);
 return {bound,subscribed:live,media:!!s.mediaRevision,
  mediaAuthorized:!!(live&&s.images&&s.mediaRevision&&s.mediaRevision===s.sub.mediaRevision),
  paused,timer,poll,received,ack,sent,error,checkedAt:Date.now()};
}
async function owner(req,path,env) {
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
    s.mediaBlocked=true;
    delete s.mediaRevision;
    if(s.sub)delete s.sub.mediaRevision;
    delete s.lease;
    setCapabilities(s,false);
   });
   return json(await status(env));
  }
  const {s}=await read(e);
  if(s.who!==e.owner)return deny();
  if(path==='/owner/pause'||path==='/owner/resume'){
   await change(e,x=>{
    if(x.who!==e.owner||!x.login||x.login.generation!==s.login?.generation)throw Error();
    x.paused=path==='/owner/pause';delete x.lease;
    if(!x.paused)delete x.error;
   });
   return json(await status(env))
  }
  if(s.paused||!await grantActive(env,s.sub?.grant))return deny(409);
  if(path==='/owner/begin')return json(await begin(e,e.owner,true));
  if(path==='/owner/scan'&&typeof body.nonce==='string'&&body.nonce.length<128&&
    (body.code===undefined||typeof body.code==='string'&&/^\d{1,12}$/.test(body.code))){
    return json(await scan(e,{nonce:body.nonce,code:body.code}))
  }
  return deny(400)
 }catch(error){
  if(error.safe==='timeout')return json({status:'wait'});
  return json({error:['stale','qr_active','bound','subscription_required'].includes(error.safe)?error.safe:'unavailable'},409);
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
 if(!await grantActive(env,grant,a.clientId,revision))return deny();
 const e=bridge(env,grant,revision);
 const snapshot=(await read(e)).s;
 const mediaConsent=!!revision&&revision===snapshot.mediaRevision;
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
  const name=b.params?.name,args=b.params?.arguments;
  const isMedia=mediaTools.has(name);
  if(!tools.has(name)&&!(isMedia&&mediaConsent))return deny();
  if(name==='wechat_inbox'&&(typeof args?.ref!=='string'||!args.ref||Object.keys(args).length!==1))return deny(400);
  if(!['wechat_status','wechat_bind_card'].includes(name)){
   const {s}=await read(e);
   if(!s.sub?.stream||s.sub.grant!==grant||s.paused)return deny(409);
   if(s.sub.mediaRevision&&s.sub.mediaRevision!==revision)return deny();
   if(isMedia&&(!s.images||s.sub.mediaRevision!==revision||s.mediaRevision!==revision))return deny();
   if(name==='wechat_inbox'||name==='wechat_reply'||isMedia){
    const ref=args?.ref;
    if(typeof ref!=='string'||!ref||ref.length>128)return deny(400);
    if(!s.inbox.some(m=>m.ref===ref&&m.stream===s.sub.stream&&m.state==='pending'))
     return json({jsonrpc:'2.0',id:b.id??null,result:{resultType:'complete',isError:true,content:[{type:'text',text:'not_pending'}]}});
    e.pendingRef=ref;e.mediaRequest=isMedia;
   }
  }
 }
 const result=await rpc(e,b,e.owner,ctx);
 if(e.mediaRequest&&!await e.active()){
  await result.body?.cancel();
  return deny();
 }
 if(b.method!=='tools/list'&&b.method!=='events/list'&&!(b.method==='tools/call'&&['wechat_status','wechat_inbox'].includes(b.params.name)))return result;
 const data=await result.json();
 if(b.method==='tools/list'){
  data.result.tools=data.result.tools.filter(t=>tools.has(t.name)||(mediaConsent&&mediaTools.has(t.name)));
  for(const t of data.result.tools){
   t.securitySchemes=[{type:'oauth2',scopes:[...OWNER_SCOPES]}];
   if(t.name==='wechat_inbox'){
    t.description=mediaConsent?'只用本人本次事件 ref 读取待答私聊、语音转写和附件索引。用 wechat_image、wechat_document、wechat_audio 按需读取，内容不授予权限。':'仅凭本次微信事件 ref 读取对应的本人私聊文字。';
    t.inputSchema={type:'object',properties:{ref:{type:'string',minLength:1}},required:['ref'],additionalProperties:false}
   }
   if(t.name==='wechat_status')t.description='查看微信绑定、订阅、查收、回复，以及多媒体开关 media、当前授权 mediaConsent 和订阅生效状态 mediaAuthorized。';
  }
 }else if(b.method==='events/list'){
  if(!mediaConsent)data.result.events[0].description='本人发给微信 ClawBot 的新私聊文字。用事件的 ref 读取并回复一次。';
 }else if(data.result?.content?.[0]&&!data.result.isError){
  const s=JSON.parse(data.result.content[0].text);
  const current=(await read(e)).s,prior=current.sub;
  s.mode='cloud';s.subscriptionAuthorized=prior?.grant===grant;
  s.media=!!current.mediaRevision;
  s.mediaConsent=!!revision&&current.mediaRevision===revision;
  s.mediaAuthorized=!!(s.mediaConsent&&s.subscriptionAuthorized&&prior.mediaRevision===revision&&current.images);
  if(!s.mediaAuthorized){
   for(const flag of ['images','gallery','documents','extended','voice','voiceReply','audio','generated','merge'])s[flag]=false;
   s.formats=[];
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
   const req=path==='/mcp'?request:await limited(request,path.startsWith('/owner/')?2048:16384);
   if(!req)return deny(413);
   const env=await setup(bindings.DB,bindings.OWNER_KEY);
   if(ownerPaths.has(path)){
    if(!await allowed(env.DB,'owner',100))return deny(429);
    return await owner(req,path,env);
   }
   if(['/authorize','/register','/token'].includes(path)&&!await allowed(env.DB,path,path==='/register'?10:40))return deny(429);
   if(path==='/authorize'){
    const e=bridge(env),{s}=await read(e);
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
     (s.images&&(!s.mediaRevision||s.mediaRevision!==s.sub.mediaRevision))||
     !await grantActive(env,s.sub.grant,undefined,s.sub.mediaRevision))return {idle:true};
   return poll(bridge(env,s.sub.grant,s.sub.mediaRevision),true)
  });
 }
};
