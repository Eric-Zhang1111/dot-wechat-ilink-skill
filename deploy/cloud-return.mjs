// Optional publisher-owned pilot callback. No storage, subrequests or tokens.
// Register only /cloud-return on a dedicated HTTPS origin, with fragment mode.
// ALLOWED_SITE_HASHES contains space/comma-separated SHA-256 digests of exact,
// independently verified private origins. No wildcard or caller-supplied allowlist.
function returnCloudCode(allowed) {
  const stopped=()=>{document.getElementById('message').textContent='无法返回已核准的微信助手。请从原私有页面重新开始。'};
  async function run(){
    const raw=location.hash.slice(1);
    history.replaceState(null,'',location.pathname);
    if(window!==top || location.protocol!=='https:' || !raw || raw.length>8192)return stopped();
    const values=new URLSearchParams(raw);
    if(values.getAll('state').length!==1 || values.getAll('code').length+values.getAll('error').length!==1 ||
      (values.has('iss') && (values.getAll('iss').length!==1 || values.get('iss')!=='https://dash.cloudflare.com')))return stopped();
    const state=values.get('state'),match=/^([A-Za-z0-9_-]{1,360})\.[A-Za-z0-9_-]{43}$/.exec(state);
    if(!match)return stopped();
    const origin=atob(match[1].replaceAll('-','+').replaceAll('_','/'));
    if(!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site$/.test(origin) ||
       new URL(origin).origin!==origin)return stopped();
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(origin));
    const key=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    if(!allowed.includes(key))return stopped();
    const fields=new URLSearchParams({state});
    const code=values.get('code');
    if(code && /^[!-~]+$/.test(code))fields.set('code',code);
    else if(values.get('error'))fields.set('error','denied');
    else return stopped();
    location.replace(origin+'/#cloud-return='+fields);
  }
  return run().catch(stopped);
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
      'Cross-Origin-Opener-Policy':'same-origin','X-Frame-Options':'DENY'};
    if(url.protocol!=='https:' || url.pathname!=='/cloud-return' || url.search || request.method!=='GET')
      return new Response('Invalid callback',{status:400,headers});
    const allowed=(env.ALLOWED_SITE_HASHES||'').trim().split(/[\s,]+/);
    if(!allowed.length || allowed.length>1000 || !allowed.every(v=>/^[a-f0-9]{64}$/.test(v)))
      return new Response('Callback unavailable',{status:503,headers});
    const nonce=crypto.randomUUID().replaceAll('-','');
    headers['Content-Security-Policy']="default-src 'none'; script-src 'nonce-"+nonce+"'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
    headers['Content-Type']='text/html; charset=utf-8';
    const page='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>返回微信助手</title><p id="message">正在返回你的微信助手…</p><script nonce="'+nonce+'">('+returnCloudCode.toString()+')('+JSON.stringify(allowed)+')</script></html>';
    return new Response(page,{headers});
  }
};
