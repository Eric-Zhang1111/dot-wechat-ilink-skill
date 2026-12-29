// Optional: local workerd + esbuild + @cloudflare/workers-oauth-provider@1.5.0.
// NODE_PATH may point at an isolated node_modules. No live tokens or requests.
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {remoteMcp} from './remote-mcp.mjs';
const dir=mkdtempSync(join(tmpdir(),'dot-resource-test-'));
try{
 const opts={cwd:dir,stdio:'inherit',env:{...process.env,PWD:dir}};
 writeFileSync(join(dir,'resource.mjs'),remoteMcp());
 writeFileSync(join(dir,'test.mjs'),`
  import app from './resource.mjs';
  const origin='https://mcp.example',resource=origin+'/mcp',issuer='https://auth.example';
  const owner='receiver_'+'7'.repeat(32);
  const good={audience:resource,expiresAt:4102444800,userId:owner,clientId:'synthetic',
    scope:['wechat:bind','wechat:read','wechat:events','wechat:reply'],props:{}};
  const answers={ok:good,foreign:{...good,userId:'someone-else'},wrong:{...good,audience:issuer},
    limited:{...good,scope:['wechat:read']},stale:{...good,expiresAt:1},client:{...good,clientId:'other'}};
  const bindings={MCP_ORIGIN:origin,MCP_ISSUER:issuer,MCP_CLIENT:good.clientId,
    RECEIVER_ENABLED:'1',RECEIVER_DB:{},RECEIVER_KEY:'synthetic',RECEIVER_OWNER:owner,
    AUTH_SERVER:{async validateToken(a,t){return a===resource&&Object.hasOwn(answers,t)?answers[t]:null}}};
  export default {async test(controller,env,ctx){
    const metadata=await app.fetch(new Request(origin+'/.well-known/oauth-protected-resource/mcp'),bindings,ctx);
    if(metadata.status!==200||(await metadata.json()).resource!==resource)throw Error('metadata '+metadata.status);
    for(const [token,status] of [['',401],['invalid',401],['limited',403],['foreign',403],
      ['client',403],['wrong',401],['stale',401],['ok',200]]){
      const headers={'Content-Type':'application/json','oai-authenticated-user-id':owner};
      if(token)headers.Authorization='Bearer '+token;
      const r=await app.fetch(new Request(resource,{method:'POST',headers,
       body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}),bindings,ctx);
      if(r.status!==status)throw Error('fixture '+token+' unexpected response '+r.status);
      if(status===401&&!r.headers.get('www-authenticate')?.startsWith('Bearer'))throw Error('challenge');
      if(status===200&&(await r.json()).result?.tools?.length!==6)throw Error('list');
    }
  }};
 `);
 writeFileSync(join(dir,'wrangler.json'),JSON.stringify({name:'oauth-resource',main:'test.bundle.mjs',
   compatibility_date:'2026-12-22',compatibility_flags:['global_fetch_strictly_public'],no_bundle:true}));
 execFileSync('esbuild',['test.mjs','--outfile=test.bundle.mjs','--bundle','--format=esm',
   '--platform=neutral','--main-fields=module,main','--external:cloudflare:*','--external:node:*'],opts);
 execFileSync('workerd',['test','wrangler.json'],opts);
}finally{rmSync(dir,{recursive:true,force:true})}
