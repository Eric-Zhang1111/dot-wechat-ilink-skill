// Produce a private module, never a second HTTP handler. Cloudflare Builds runs
// this step without any credentials. Restrict all storage to one install epoch.
import {bundle} from './bundle.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export function cloudBridge() {
  const boundary='export default {async fetch(req,e,ctx){';
  const [core,discard,...rest]=bundle().split(boundary);
  if (!discard||rest.length) throw Error('Review cloud boundary');
  let src=core+'\n'+readFileSync(new URL('../assets/qr.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n');
  function patch(from,to) {
    if (!src.includes(from)||src.indexOf(from)!==src.lastIndexOf(from)) throw Error('Review cloud patch '+from.slice(0,24));
    src=src.replace(from,()=>to);
  }
  patch("VER='2.0.0-alpha.1'","VER='2.0.0-alpha.3'");
  patch("e.DB.prepare('SELECT rev,sealed FROM bridge WHERE slot=1').first()",
    "e.DB.prepare('SELECT rev,sealed FROM wx_state WHERE epoch=?').bind(e.epoch).first()");
  patch(`const sql=rev?'UPDATE bridge SET sealed=?, rev=rev+1 WHERE slot=1 AND rev=?':'INSERT OR IGNORE INTO bridge(slot,rev,sealed) VALUES(1,1,?)';
  const r=await e.DB.prepare(sql).bind(b64(buf),...(rev?[rev]:[])).run();`,
    `const sql=rev?'UPDATE wx_state SET sealed=?,rev=rev+1 WHERE epoch=? AND rev=?':
    'INSERT OR IGNORE INTO wx_state(sealed,epoch,rev) SELECT ?,epoch,1 FROM wx_install WHERE epoch=?';
  const r=await e.DB.prepare(sql).bind(b64(buf),e.epoch,...(rev?[rev]:[])).run();`);
  patch('const busy=s=>{',`const busy=s=>{
  if(!background||s.who!==e.owner||!s.sub?.checked||s.sub.grant!==e.grant||!e.grant||s.schedule)return true;`);
  patch('const current=s=>s.login?.generation===login.generation',
    'const current=s=>s.who===e.owner&&s.sub?.grant===e.grant&&s.login?.generation===login.generation');
  patch('s.who=who;s.sub=sub;', "ok(e.grant,'missing_grant');sub.grant=e.grant;s.who=who;s.sub=sub;e.attachMedia(s,!!prev);");
  patch("if(s.sub?.url===url||!s.sub)endSubscription", "ok(!s.sub||s.sub.grant===e.grant,'subscription_changed');if(s.sub?.url===url||!s.sub)endSubscription");
  patch("ok(!s.sub||s.sub.url===url,'subscription_exists');","ok(!s.sub||s.sub.url===url&&s.sub.grant===e.grant,'subscription_exists');");
  // Cloud settings are owner-controlled and may be applied before the first
  // scan. Revocation must work even when the receiver has been paused.
  patch("ok(s.who===who&&s.login,'identity');\n ok([images,merge,voice",
    "ok(s.who===who,'identity');\n ok([images,merge,voice");
  patch("].every(x=>typeof x==='boolean')&&!s.paused,'settings');",
    "].every(x=>typeof x==='boolean'),'settings');");
  patch('if(s.sub?.stream)s.retiredStream=true;',`if(s.sub?.stream){
   s.retiredStream=true;
   s.inbox=s.inbox.filter(m=>m.stream!==s.sub.stream);
   delete s.lease;
  }`);
  patch('const ready=s=>s.sub?.stream', 'const ready=s=>s.sub?.grant===e.grant&&s.sub?.stream');
  patch('const delivery=deliver(e,ctx);','if(!await e.active())return {idle:true};\n const delivery=deliver(e,ctx);');
  // A pending read/reply is scoped to one authenticated event stream.
  // Recheck the stream on every optimistic read, including after downloads.
  patch('pruneDialog(s,now());pruneTasks(s,now());',`if(e.pendingRef){
   const m=s.inbox.find(item=>item.ref===e.pendingRef);
   ok(s.sub?.grant===e.grant&&s.sub?.stream&&(!m||m.stream===s.sub.stream),'subscription_changed');
   if(e.mediaRequest)ok(e.mediaRevision&&s.mediaRevision===e.mediaRevision&&s.sub.mediaRevision===e.mediaRevision,'media_changed');
  }
  pruneDialog(s,now());pruneTasks(s,now());`);
  patch('const current=(await read(e)).s;\n   ok(current.login?.generation===login.generation&&grantFor(current)',
    "ok(await e.active(),'not_pending');\n   const current=(await read(e)).s;\n   ok(current.login?.generation===login.generation&&grantFor(current)");
  patch('基础模式收信仍需打开私有绑定页。','可关闭本页。请核对后台查收和微信回信。');
  src=src.replaceAll('私有绑定页','本人部署的微信助手页面');
  if (/siwc_bypass|oai-sites-|oai-authenticated|site_service|const PAGE="<!doctype|export default/i.test(src))
    throw Error('Unexpected private Site dependency');
  return src+'\nexport {rpc,read,change,begin,scan,poll,view,endSubscription,settings};\n';
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
  writeFileSync(new URL('../cloud/bridge.generated.mjs',import.meta.url),cloudBridge());
