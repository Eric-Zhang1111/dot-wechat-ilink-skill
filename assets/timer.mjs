// Optional Cloudflare Worker. No HTTP endpoint, access to message data, or QR logic.
// Uses a Site service credential. Only install on an owner-controlled account.
export async function tick(env,send=fetch){
 const u=new URL(env.SITE_ORIGIN);
 if(!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site\/$/.test(u.href)||!env.SITE_SERVICE)throw Error('Incorrect private Site configuration');
 const r=await send(u.origin+'/tick',{method:'POST',redirect:'error',headers:{'OAI-Sites-Authorization':'Bearer '+env.SITE_SERVICE,'X-Dot-Timer':'1'},signal:AbortSignal.timeout(50000)});
 if(!r.ok||(await r.json()).ok!==true)throw Error('Check private Site auth and poll status')
}
export default {async scheduled(controller,env,ctx){
 if(!env.SITE_SERVICE)return;
 await tick(env)
}};
