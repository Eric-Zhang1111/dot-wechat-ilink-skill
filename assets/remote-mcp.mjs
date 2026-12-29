// Private preview. Install alongside a dedicated receiver with a NEW shared
// database/key. The OAuth issuer owns sign-in, explicit consent and revocation.
// No HTTP header, message or QR value can select the account or issuer.
const remoteScopes=['wechat:bind','wechat:events','wechat:read','wechat:reply'];
const remoteTools=new Set(['wechat_status','wechat_bind_card','wechat_bind_begin','wechat_bind_scan','wechat_inbox','wechat_reply']);
const remoteMethods=new Set(['initialize','server/discover','notifications/initialized','ping','tools/list','tools/call',
 'resources/list','resources/read','events/list','events/subscribe','events/unsubscribe']);
const remoteFail=status=>new Response(null,{status,headers:clean});
const remoteOrigin=s=>typeof s==='string' && /^https:\/\/[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(s) &&
 new URL(s).origin===s && !/(?:^|\.)chatgpt\.site$/.test(new URL(s).hostname);

async function remoteBody(req) {
 if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||'')) return null;
 const reader=req.body?.getReader();
 if(!reader)return null;
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let length=0,body='';
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  if((length+=value.length)>65536){await reader.cancel();return null}
  body+=decoder.decode(value,{stream:true})
 }
 return JSON.parse(body+decoder.decode())
}

function remoteHandler(Provider) {
 return {async fetch(req,env,ctx){
  try{
   const {MCP_ORIGIN:origin,MCP_ISSUER:issuer,MCP_CLIENT:client,RECEIVER_OWNER:owner}=env;
   if(env.RECEIVER_ENABLED!=='1'||!remoteOrigin(origin)||!remoteOrigin(issuer)||issuer===origin||
      typeof client!=='string'||!client||typeof owner!=='string'||!/^receiver_[a-f0-9]{32}$/.test(owner)||
      !env.AUTH_SERVER||!env.RECEIVER_DB||!env.RECEIVER_KEY)return remoteFail(503);
   const resource=origin+'/mcp';
   const discovery=req.url===origin+'/.well-known/oauth-protected-resource/mcp' ||
     req.url===origin+'/.well-known/oauth-protected-resource';
   if(req.url!==resource&&!discovery)return remoteFail(404);
   if(req.method!==(discovery?'GET':'POST'))return remoteFail(405);
   if(req.headers.has('origin') && req.headers.get('origin')!=='https://chatgpt.com')return remoteFail(403);
   const server=new Provider({
    resourceMetadata:{resource,authorization_servers:[issuer]},requiredScopes:remoteScopes.slice(),
    validateToken:e=>e.AUTH_SERVER.validateToken,
    handler:{async fetch(request,e,verified){
     const a=verified?.auth;
     if(request.url!==resource||!a||a.userId!==owner||a.clientId!==client||a.audience!==resource||
        !Number.isSafeInteger(a.expiresAt)||a.expiresAt<=Date.now()/1000||
        !Array.isArray(a.scope)||!remoteScopes.every(x=>a.scope.includes(x)))return remoteFail(403);
     let body;
     try{body=await remoteBody(request)}catch{}
     if(body?.jsonrpc!=='2.0'||!remoteMethods.has(body.method))return remoteFail(400);
     if(body.method==='tools/call'){
      const name=body.params?.name,args=body.params?.arguments;
      if(!remoteTools.has(name))return remoteFail(403);
      if(name==='wechat_inbox' && (typeof args?.ref!=='string'||!args.ref||
         Object.keys(args).length!==1))return remoteFail(400);
     }
     // Do not pass request, headers, auth context, client tokens or service
     // bindings into the WeChat transport. One fixed owner per deployment.
     const result=await rpc({RECEIVER_DB:e.RECEIVER_DB,RECEIVER_KEY:e.RECEIVER_KEY},body,owner);
     if(body.method!=='tools/list')return result;
     const docs=await result.json();
     docs.result.tools=docs.result.tools.filter(t=>remoteTools.has(t.name));
     for(const t of docs.result.tools){
      if(t.name==='wechat_inbox'){
       t.description='仅通过当前来信事件的 ref 读取对应的本人私聊文字。';
       t.inputSchema=schema({ref:{type:'string',minLength:1}})
      }
      if(t.name==='wechat_status')t.description='核对本人微信绑定、订阅、查收时间及回复状态。';
      if(t.name==='wechat_bind_card')t.description='本人在私聊内打开扫码卡片，卡片不可用时停止。'
     }
     return json(docs)
    }}
   });
   return await server.fetch(req,env,ctx)
  }catch{return remoteFail(503)}
 }}
}
