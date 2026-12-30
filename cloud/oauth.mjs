// One authorization server and resource per independently deployed Worker.
// No Sites credentials. The Worker derives the owner's opaque subject, never
// from browser input. Use a fresh environment for each provider.fetch call.
import {OAuthProvider, OAuthError} from '@cloudflare/workers-oauth-provider';

export const OWNER_SCOPES=Object.freeze(['wechat:bind','wechat:events','wechat:read','wechat:reply']);
const supported=[...OWNER_SCOPES,'offline_access'];
const stableCallback='https://chatgpt.com/connector_platform_oauth_redirect';
const stableClient='https://chatgpt.com/oauth/client.json';
const callbackId=/^https:\/\/chatgpt\.com\/connector\/oauth\/([a-zA-Z0-9_-]{1,180})$/;
const dcrId=/^[a-zA-Z0-9_-]{16}$/;
const encoder=new TextEncoder();

// This issuer returns iss (RFC 9207). Match the stable pair, or the
// client-specific pair exactly. Never follow a user-supplied metadata URL.
function callbackAllowed(uri){
  return typeof uri==='string' && (uri===stableCallback || callbackId.test(uri));
}
function allowedPair(client,uri){
  if(typeof client!=='string'||!callbackAllowed(uri))return false;
  if(dcrId.test(client))return true; // The provider also checks the registered URI.
  if(uri===stableCallback)return client===stableClient;
  return client==='https://chatgpt.com/oauth/'+callbackId.exec(uri)[1]+'/client.json';
}
function registration({clientMetadata:m}){
  if(!Array.isArray(m.redirect_uris)||m.redirect_uris.length!==1||
     !callbackAllowed(m.redirect_uris[0])||m.software_statement!==undefined)
    return {code:'invalid_redirect_uri',description:'Use the exact ChatGPT callback for this connector.'};
}
function fullConsent(r,origin){
  // Media additionally requires a per-installation, per-grant approval. If the client
  // omitted scopes, the owner must still approve every action in the UI.
  const scope=r.scope.filter(s=>s!=='offline_access');
  return r.responseType==='code' && r.issuer===origin && r.resource===origin+'/mcp' &&
    allowedPair(r.clientId,r.redirectUri) && r.codeChallengeMethod==='S256' &&
    /^[A-Za-z0-9_-]{43}$/.test(r.codeChallenge||'') && !!r.state &&
    r.scope.every(s=>supported.includes(s)) &&
    (scope.length===0||OWNER_SCOPES.every(s=>scope.includes(s)));
}

export async function ownerMatches(key,candidate){
  if(typeof key!=='string'||key.length<24||key.length>128||
     typeof candidate!=='string'||!candidate.length||candidate.length>128)return false;
  // Compare fixed-length digests using the Workers native constant-time API.
  const digest=s=>crypto.subtle.digest('SHA-256',encoder.encode(s));
  const [expected,provided]=await Promise.all([digest(key),digest(candidate)]);
  return crypto.subtle.timingSafeEqual(expected,provided);
}

function page(body,status=200,headers=new Headers()){
  headers.set('Content-Type','text/html; charset=utf-8');
  headers.set('Cache-Control','private, no-store');
  headers.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://chatgpt.com; frame-ancestors 'none'; base-uri 'none'");
  headers.set('Referrer-Policy','strict-origin');
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('X-Frame-Options','DENY');
  return new Response(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>连接微信助手 · Dot</title>
<style>
*{box-sizing:border-box}body{margin:0;font:16px/1.6 system-ui,sans-serif;color:#182920;background:#f6f8f7}
main{width:min(440px,100%);margin:clamp(12px,7vh,72px) auto;padding:28px 24px;background:white;border:1px solid #e3e8e5;border-radius:20px}
b{color:#087657;letter-spacing:.4px}h1{font-size:25px;line-height:1.35;margin:22px 0 14px}
p{margin:12px 0;color:#43534c}ul{margin:16px 0;padding:15px 16px 15px 34px;background:#f3f7f4;border-radius:12px}
label{display:block;font-weight:600;margin-top:22px}button,input{width:100%;min-height:46px;border-radius:10px;font:inherit;padding:9px 12px}
input{margin-top:7px;border:1px solid #a8b9b0}small{display:block;color:#52665c;font-size:14px;margin:6px 0 18px}
button{cursor:pointer;border:0;color:white;background:#087657;font-weight:600}button+button{background:none;color:#44564d;margin-top:4px}
:focus-visible{outline:3px solid #5da499;outline-offset:3px}@media(max-width:470px){body{background:white}main{border:none;margin:0 auto}}
@media(prefers-color-scheme:dark){body{color:#e8f3ed;background:#111815}main{background:#19221e;border-color:#36463d}
p,small,button+button{color:#adbbb4}b{color:#7ae1ab}ul{background:#153f2a}input{background:#111815;border-color:#52665c;color:#e8f3ed}}
</style></head><body><main><b>Dot 微信助手</b>${body}</main></body></html>`,{status,headers});
}
function consent({handle,headers},retry=false,revision='',optional=false){
  if(revision&&!/^[a-f0-9-]{36}$/.test(revision))throw Error('Invalid settings');
  if(!/^[a-zA-Z0-9_-]{43}$/.test(handle))throw Error('Invalid consent form');
  return page(`<h1>允许 ChatGPT 连接你的微信助手？</h1>
<p>请确认你刚在自己的 ChatGPT 中发起了这次连接。授权后将返回 chatgpt.com。</p>
<ul><li>显示绑定卡片，由你扫码确认</li><li>订阅你发给 ClawBot 的新私聊</li><li>按事件读取本人私聊，向原消息回复一次</li></ul>
<p>这项授权允许后台查收和自动续期，不会开放其他好友或群聊记录。</p>
<form action="/authorize" method="post">
<input type="hidden" name="handle" value="${handle}">
${revision?`<input type="hidden" name="mediaRevision" value="${revision}">
`:''}
${revision||optional?`<label style="display:flex;gap:10px;align-items:flex-start;margin-bottom:14px"><input type="checkbox" name="media" value="yes" ${revision?'required':''} style="width:20px;height:20px;min-height:0;flex:none">
<span><strong>开启多媒体${optional?'（可选）':''}</strong><br>允许 ChatGPT 读取授权后新发的图片、语音转写、可用原声和文档，按要求回复图片、音频或文档。${optional?'不勾选时只收发文字。':'只想聊文字时请先在管理页关闭多媒体。'}</span></label>`:'<p>本次不处理多媒体。</p>'}
<label style="display:flex;gap:10px;align-items:flex-start;margin-bottom:14px"><input type="checkbox" name="advanced" value="yes" style="width:20px;height:20px;min-height:0;flex:none">
<span><strong>允许进阶设置（可选）</strong><br>允许 ChatGPT 手动查收最多六条待回复私聊。绑定后可在功能设置中开启记忆、引用、正在输入、任务记录、指定主题提醒和附件。电脑和派工需另行授权。用新连接替换订阅时，若不选此项，将清除旧的进阶设置和记录。</span></label>
<label for="owner">微信助手管理密钥</label>
<input type="password" id="owner" name="key" minlength="24" maxlength="128" autocomplete="current-password" required>
<small>${retry?'管理密钥不匹配，请检查后重试。':'请先核对地址，再填写部署时设置的 OWNER_KEY。请勿输入微信、Cloudflare 或 ChatGPT 的登录密码。'}</small>
<button name="action" value="approve">允许连接</button>
<button name="action" value="deny" formnovalidate>取消</button></form>`,retry?403:200,headers);
}
function invalid(){
  return page('<h1>这次连接没有完成</h1><p>请回到 ChatGPT，从你自己的微信助手重新发起授权。请在同一浏览器中确认。</p>',400);
}
function redirect(headers,location){
  headers.set('Location',location);
  headers.set('Cache-Control','no-store');
  headers.set('Referrer-Policy','no-referrer');
  return new Response(null,{status:303,headers});
}
async function authorize(req,env,origin){
  const url=new URL(req.url),api=env.OAUTH_PROVIDER;
  if(url.origin!==origin||url.href.length>8192||env.GRANT_EPOCH==null||!env.RECEIVER_OWNER)return invalid();
  if(req.method==='GET'){
    const p=url.searchParams;
    if([...p.keys()].some(k=>p.getAll(k).length!==1)||p.get('resource')!==origin+'/mcp'||
       !allowedPair(p.get('client_id'),p.get('redirect_uri')))return invalid();
    const r=await api.parseAuthRequest(req);
    if(!fullConsent(r,origin))return invalid();
    return consent(await api.beginConsent(r),false,env.mediaRevision,!!env.chooseMedia);
  }
  if(req.method!=='POST'||url.search||req.headers.get('Origin')!==origin||
     !/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers.get('Content-Type')||'')||
     Number(req.headers.get('Content-Length'))>4096)return invalid();
  const reader=req.body?.getReader();
  if(!reader)return invalid();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,raw='';
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>4096){await reader.cancel();return invalid()}
    raw+=decoder.decode(value,{stream:true});
  }
  raw+=decoder.decode();
  const form=new URLSearchParams(raw),handle=form.get('handle'),action=form.get('action');
  if(!/^[a-zA-Z0-9_-]{43}$/.test(handle||'')||
     [...form.keys()].some(k=>!['key','handle','action','media','mediaRevision','advanced'].includes(k)||form.getAll(k).length!==1))return invalid();
  if(action==='deny'){
    const denied=await api.denyConsent(req,handle);
    if(!fullConsent(denied.request,origin))return invalid();
    return redirect(denied.headers,denied.redirectTo);
  }
  if(action!=='approve')return invalid();
  // Never promote a pending text-only form across a settings change.
  if(form.has('advanced')&&form.get('advanced')!=='yes')return invalid();
  let revision=env.mediaRevision||'';
  if(revision ? form.get('mediaRevision')!==revision||form.get('media')!=='yes'
              : form.has('mediaRevision')||(form.has('media')&&(!env.chooseMedia||form.get('media')!=='yes')))return invalid();
  // Check the one-use browser-bound form before checking the owner key.
  const {request,headers}=await api.approveConsent(req,handle);
  if(!fullConsent(request,origin))return invalid();
  if(!await ownerMatches(env.OWNER_KEY,form.get('key'))){
    const retry=await api.beginConsent(request);
    retry.headers.append('Set-Cookie',headers.get('Set-Cookie'));
    return consent(retry,true,revision,!!env.chooseMedia);
  }
  const advancedSince=form.get('advanced')==='yes'?Date.now():0;
  if(advancedSince)await env.recordAdvanced(advancedSince);
  if(!revision&&form.get('media')==='yes')revision=await env.chooseMedia();
  const {redirectTo}=await api.completeAuthorization({
    request,userId:env.RECEIVER_OWNER,metadata:{mediaRevision:revision,advancedSince},props:{epoch:env.GRANT_EPOCH,mediaRevision:revision,advancedSince},
    scope:request.scope.includes('offline_access')?supported.slice():OWNER_SCOPES.slice(),
    revokeExistingGrants:true
  });
  return redirect(headers,redirectTo);
}

export function makeOAuth(origin,apiHandler,fallback){
  const resource=origin+'/mcp';
  if(!origin.startsWith('https://')||new URL(origin).origin!==origin)throw Error('Invalid canonical origin');
  return new OAuthProvider({
    // Disable provider diagnostic logging of request-derived error details.
    onError(){},
    apiRoute:'/mcp',apiHandler,
    authorizeEndpoint:'/authorize',tokenEndpoint:'/token',clientRegistrationEndpoint:'/register',
    clientIdMetadataDocumentEnabled:true,clientRegistrationCallback:registration,
    scopesSupported:supported.slice(),requiredScopes:OWNER_SCOPES.slice(),
    resourceMetadata:{resource,authorization_servers:[origin]},
    // The provider renews active clients at half-life and expires unused registrations.
    clientRegistrationTTL:90*86400,refreshTokenTTL:30*86400,refreshTokenIdleTTL:30*86400,
    tokenExchangeCallback({userId,resource:target,props,env}){
      if(userId!==env.RECEIVER_OWNER||target!==resource||env.GRANT_EPOCH==null||
         props?.epoch!==env.GRANT_EPOCH)throw new OAuthError('invalid_grant',{description:'This connection has been revoked.'});
    },
    defaultHandler:{async fetch(req,env,ctx){
      if(new URL(req.url).pathname!=='/authorize')return fallback.fetch(req,env,ctx);
      try{return await authorize(req,env,origin)}catch{return invalid()}
    }}
  });
}
