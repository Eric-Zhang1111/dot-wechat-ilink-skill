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
  patch("VER='2.0.0-alpha.1'","VER='2.0.0-rc.1'");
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
  patch('s.who=who;s.sub=sub;', "ok(e.grant,'missing_grant');sub.grant=e.grant;s.who=who;s.sub=sub;e.attach(s,!!prev);");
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
  // Manual checks share the same lease, cursor and deduplication as Cron.
  // They must never set the Site schedule marker or forge a Cron heartbeat.
  patch("if(!background||s.who!==e.owner", "if((!background&&!e.manual)||s.who!==e.owner");
  patch("const result=await poll(e,false,ctx,who);","const result=await poll(e,false,ctx);");
  patch("if(scheduledOwner)result.checkedAt", "if(scheduledOwner||e.manual)result.checkedAt");
  patch("const messages=s.inbox.filter(m=>m.state==='pending'", "const messages=s.inbox.filter(m=>m.stream===s.sub?.stream&&m.state==='pending'");
  // Paused users can revoke media without resetting unrelated task data.
  patch("configureTasks(s,taskCenter,at);","if(!s.paused||!taskCenter||!s.taskCenter)configureTasks(s,taskCenter,at);");
  patch("configureNotifications(s,topics,at);",
    "if(!s.paused||!topics.length||JSON.stringify(topics)!==JSON.stringify(s.notifications?.topics))configureNotifications(s,topics,at);");
  patch('pruneDialog(s,now());pruneTasks(s,now());',
    'e.ensureCurrent(s);pruneDialog(s,now());pruneTasks(s,now());');
  patch(`try{
     if(rich)ok(deadline>now(),'notify_prepare');
     accepted=await sendItem(job,rich?`,`ok(await e.active(),'notify_inactive');
     const live=(await read(e)).s;
     ok(!live.paused&&live.login?.generation===job.login.generation&&notificationStatus(live,now()).ready&&
      live.notifications.contextEpoch===s.notifications?.contextEpoch&&
      live.notifications.topicGrant===s.notifications?.topicGrant&&live.notifications.topics.includes(a.topic)&&
      (!rich||live.rich&&live.richGrant===s.richGrant),'notify_inactive');
     job.context=live.notifications.context;
     if(rich)ok(deadline>now(),'notify_prepare');
    try{
     accepted=await sendItem(job,rich?`);
  patch('const current=(await read(e)).s;\n   ok(current.login?.generation===login.generation&&grantFor(current)',
    "ok(await e.active(),'not_pending');\n   const current=(await read(e)).s;\n   ok(current.login?.generation===login.generation&&grantFor(current)");
  // A pause or feature opt-out during send must not strand a reply as
  // "sending". Only settle the same in-flight operation in the same stream.
  // This restricted view is never passed to a network or retrieval function.
  src+=`
function receiptOnly(e) {
 return {...e,ensureCurrent:s=>ok(e.userCall&&e.grant&&e.stream&&s.who===e.owner&&
  s.sub?.grant===e.grant&&s.sub?.stream===e.stream,'subscription_changed')};
}
`;
  patch(`await change(e,s=>{
    const m=s.inbox.find(m=>m.ref===ref);
    if(s.login?.generation!==login.generation||m?.state!=='sending')return;`,
    `await change(receiptOnly(e),s=>{
    const m=s.inbox.find(m=>m.ref===ref&&m.stream===e.stream);
    if(s.login?.generation!==login.generation||m?.state!=='sending')return;`);
  patch(`await change(e,s=>{
  if(s.login?.generation!==login.generation)return;
  const m=s.inbox.find(m=>m.ref===ref);if(!m)return;`,
    `await change(receiptOnly(e),s=>{
  if(s.login?.generation!==login.generation)return;
  const m=s.inbox.find(m=>m.ref===ref&&m.stream===e.stream);if(m?.state!=='sending')return;`);
  patch("if(confirmed&&!media){rememberQuoteReply","if(confirmed&&!media&&!s.paused){rememberQuoteReply");
  patch(`await change(e,a=>{
       if(a.who!==who||a.login?.generation!==job.login.generation)return;`,
    `await change(receiptOnly(e),a=>{
       if(a.who!==who||a.login?.generation!==job.login.generation||a.notifications?.topicGrant!==s.notifications?.topicGrant)return;`);
  patch('基础模式收信仍需打开私有绑定页。','可关闭本页。请核对后台查收和微信回信。');
  src=src.replaceAll('私有绑定页','本人部署的微信助手页面');
  if (/siwc_bypass|oai-sites-|oai-authenticated|site_service|const PAGE="<!doctype|export default/i.test(src))
    throw Error('Unexpected private Site dependency');
  return src+'\nexport {rpc,read,change,begin,scan,poll,view,endSubscription,settings,configureTasks,resetDialog,configureQuotes,noteIncoming,forgetGallery,hasContent,signalTyping,stopTyping};\n';
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
  writeFileSync(new URL('../cloud/bridge.generated.mjs',import.meta.url),cloudBridge());
