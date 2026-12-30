// Local integration fixtures for cloud-test.mjs --advanced. The provider and D1
// are real. No request goes to WeChat, ChatGPT, a task runner or a user's files.
import assert from 'node:assert/strict';
import {createDecipheriv,createHash,randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {archive,examples} from './output-fixtures.mjs';

const baseline=['status','inbox','reply','bind_card','bind_begin','bind_scan'];
const advanced=['check','receive','tasks','task_update','notify'];
const multimedia=['image','audio','document','reply_image','reply_document','reply_voice','reply_generated_image'];
const combined=['check_output','notify_media','media_test'];
const topics=['任务','小测','日报','进度','结果','文件'];
const textSettings={images:false,voice:false,audio:false,documents:false,extended:false,gallery:false,
 generated:false,voiceReply:false,merge:false,memory:true,memoryMode:'long',taskCenter:true,
 quote:true,quoteCache:true,typing:false,topics,rich:false};
const fullSettings={...textSettings,images:true,voice:true,audio:true,documents:true,
 extended:true,generated:true,voiceReply:true,typing:true,rich:true};
const cdn='https://novac2c.cdn.weixin.qq.com/c2c/';
const files='https://files.oaiusercontent.com/';
const samples={zip:archive([['summary.txt','private-result']]),mp4:examples.mp4,wav:examples.wav};
const word=text=>({type:1,text_item:{text}});
const inspectEvent=data=>assert.doesNotMatch(data,/private-|fixture-|aes_key|encrypt_query_param|oaiusercontent|weixin\.qq/);

export function advancedHarness(base){
 const sent=[],typing=[],uploads=[],attachments=new Map();
 let incoming=[],serial=400,ticket,polls=0,gate;
 const dm=(text,extra={})=>({...base,message_id:String(++serial),session_id:'one',context_token:'private-context-'+serial,
  create_time_ms:Date.now()-1,item_list:[word(text)],...extra});
 async function respond(req){
  const url=new URL(req.url),auth=req.headers.get('authorization');
  if(req.url.startsWith(files)){
   assert.equal(auth,null);assert.equal(req.method,'GET');
   assert.ok(attachments.has(req.url));return new Response(attachments.get(req.url));
  }
  if(req.url.startsWith(cdn)){
   assert.equal(auth,null);
   const name=url.searchParams.get('encrypted_query_param');
   if(url.pathname==='/c2c/download'){
    assert.equal(req.method,'GET');assert.equal(name,'private-receipt-'+uploads.length);
    return new Response(uploads.at(-1).body);
   }
   assert.equal(url.pathname,'/c2c/upload');assert.equal(req.method,'POST');
   assert.equal(name,'private-upload');assert.equal(url.searchParams.get('filekey'),ticket.filekey);
   const body=Buffer.from(await req.arrayBuffer());
   assert.equal(body.length,ticket.filesize);
   const dec=createDecipheriv('aes-128-ecb',Buffer.from(ticket.aeskey,'hex'),null);
   const bytes=Buffer.concat([dec.update(body),dec.final()]);
   assert.equal(bytes.length,ticket.rawsize);
   uploads.push({bytes,ticket,body});ticket=null;
   return new Response(null,{headers:{'x-encrypted-param':'private-receipt-'+uploads.length}});
  }
  assert.equal(url.origin,'https://ilinkai.weixin.qq.com');
  if(url.pathname.endsWith('/get_bot_qrcode')||url.pathname.endsWith('/get_qrcode_status'))return;
  assert.equal(auth,'Bearer fixture-bot-token');
  if(url.pathname.endsWith('/getupdates')){
   const msgs=incoming;incoming=[];polls++;
   if(gate){
    const {arrived,release}=gate;
    gate=undefined;arrived.resolve();await release.promise;
   }
   return Response.json({msgs,get_updates_buf:'advanced-cursor-'+polls});
  }
  const payload=await req.json();
  if(url.pathname.endsWith('/getuploadurl')){
   assert.ok(!ticket);ticket=payload;assert.equal(ticket.to_user_id,'owner');
   return Response.json({upload_param:'private-upload'});
  }
  if(url.pathname.endsWith('/sendmessage')){
   const {msg}=payload;
   assert.equal(msg.to_user_id,'owner');assert.equal(msg.item_list.length,1);
   assert.match(msg.context_token,/^private-context-\d+$/);
   assert.ok(!JSON.stringify(msg).includes('oaiusercontent'));
   if(msg.item_list[0].type===4){
    const {media}=msg.item_list[0].file_item;
    assert.equal(media.encrypt_query_param,'private-receipt-'+uploads.length);
    assert.equal(Buffer.from(media.aes_key,'base64').toString(),uploads.at(-1).ticket.aeskey);
   }else assert.equal(msg.item_list[0].type,1);
   sent.push(msg);return Response.json({ret:0,message_id:String(9000+sent.length)});
  }
  assert.equal(payload.ilink_user_id,'owner');
  if(url.pathname.endsWith('/getconfig')){
   assert.match(payload.context_token,/^private-context-\d+$/);
   return Response.json({ret:0,typing_ticket:'private-typing'});
  }
  assert.ok(url.pathname.endsWith('/sendtyping'));assert.equal(payload.typing_ticket,'private-typing');
  typing.push(payload.status);return Response.json({ret:0});
 }
 async function run({connect,asBasic,manage,events,sub,call,rpc,tool,result,tick,db}){
  const status=async()=>{const r=await manage('status');assert.equal(r.status,200);return r.json()};
  const ok=async(name,args={})=>{
   const response=await tool(name,args);
   assert.ok(response&&!response.isError,name+' '+response?.content?.[0]?.text);
   return JSON.parse(response.content[0].text);
  };
  const denied=async(name,args={})=>{
   const r=await call('tools/call',{name,arguments:args});
   if(r.status===200){
    const {result,error}=await r.json();
    assert.ok(result?.isError===true||error?.code===-32001,'expected rejection of '+name);
   }else assert.ok([400,403,409].includes(r.status),name+' rejected with '+r.status);
  };
  const controls=async(op,body,code=200)=>{
   const r=await manage(op,body);
   assert.equal(r.status,code,op+' expected '+code+', got '+r.status);
  };
  const save=async settings=>{
   const {settingsAt}=await status();
   await controls('settings',{ifSettingsAt:settingsAt,settings});
   const current=await status();
   assert.ok(current.settingsAt>settingsAt);
   for(const [name,value] of Object.entries(settings)){
    const observed=name==='topics'?current.notifications.topics:name==='memoryMode'?current.memoryPolicy.mode:current[name];
    assert.deepEqual(observed,value,name);
   }
   return current;
  };
  const tools=async names=>{
   const list=(await rpc('tools/list')).tools;
   if(names.length===21)(await import('./cloud-parity-test.mjs')).compareTools(list,true);
   assert.deepEqual(list.map(t=>t.name).sort(),names.map(n=>'wechat_'+n).sort());
  };
  const start=async media=>{
   await connect(media);
   await tools([...baseline,...advanced,...(media?[...multimedia,...combined]:[])]);
   await denied('wechat_receive');
   assert.ok((await rpc('events/subscribe',sub)).id);
   const qr=await tool('wechat_bind_begin');
   assert.equal((await tool('wechat_bind_scan',{nonce:qr._meta.nonce}))._meta.status,'confirmed');
   const state=await result('wechat_status');
   assert.ok(state.bound&&state.subscriptionAuthorized&&state.advancedConsent&&state.advancedAuthorized);
   assert.equal(state.mediaAuthorized,media);assert.equal((await status()).advancedAuthorized,true);
  };
  const inbox=async(ref,options={})=>{
   const {messages}=await ok('wechat_inbox',{ref,...options});
   assert.equal(messages.length,1);assert.equal(messages[0].ref,ref);return messages[0];
  };
  const deliver=async(text,extra={},manual='')=>{
   await wait(20); // The source timestamp must follow the last settings or reply commit.
   const owner=dm(text,extra),offset=events.length,prior=polls;
   incoming=[owner,{...owner,message_id:String(++serial),from_user_id:'other',context_token:'other'}];
   if(manual){
    const checked=await ok(manual);
    if(manual==='wechat_receive'){
     assert.equal(checked.state,'checked');assert.ok(checked.checkedAt>0);
     assert.deepEqual(Object.keys(checked).sort(),['checkedAt','state']);
    }else assert.deepEqual(checked.messages.map(m=>m.body),[text]);
   }else await tick();
   assert.equal(polls,prior+1);assert.equal(events.length,offset+1);
   return {...await inbox(events[offset]),context:owner.context_token,messageId:owner.message_id};
  };
  const reply=async(message,text)=>{
   const count=sent.length;
   assert.equal((await ok('wechat_reply',{ref:message.ref,text})).accepted,true);
   assert.equal(sent.length,count+1);assert.equal(sent.at(-1).context_token,message.context);
   assert.equal(sent.at(-1).item_list[0].text_item.text,text);
  };

  // Consent for text features must not grant the separate media permissions.
  await start(false);
  for(const name of [...multimedia,...combined])await denied('wechat_'+name);
  await controls('settings',{ifSettingsAt:(await status()).settingsAt,settings:fullSettings},400);
  await save(textSettings);
  await denied('wechat_receive',{ref:'invalid'});
  assert.equal(polls,0);
  // Keep the first long poll open. A concurrent manual poll must not consume
  // the same cursor or start a second network request.
  const arrived=Promise.withResolvers(),release=Promise.withResolvers();
  gate={arrived,release};
  const firstPoll=ok('wechat_receive');
  try{
   await Promise.race([arrived.promise,firstPoll]);
   assert.deepEqual(await ok('wechat_receive'),{state:'busy',checkedAt:0});
   assert.equal(polls,1);
  }finally{release.resolve()}
  assert.equal((await firstPoll).state,'checked');
  const received=await deliver('private-check-in',{},'wechat_receive');
  await reply(received,'private-manual-reply');
  const checked=await deliver('private-manual',{},'wechat_check');
  await reply(checked,'private-checked');
  const automatic=await deliver('private-next');
  await reply(automatic,'private-automatic');
  assert.equal((await status()).memoryCount,6);
  console.log('OK: advanced-only OAuth, manual receive without content, manual check and continued Cron intake');

  await start(true);
  const initial=await status(),ifSettingsAt=initial.settingsAt;
  await controls('settings',{key:'incorrect',ifSettingsAt,settings:fullSettings},403);
  for(const invalid of [{topics:['重复','重复']},{memoryMode:'infinite'},{taskCenter:1},{unexpected:true},
                         {images:false},{documents:false},{gallery:true},{quote:false},{topics:[]}]){
   await controls('settings',{ifSettingsAt,settings:{...fullSettings,...invalid}},400);
  }
  assert.equal((await status()).settingsAt,ifSettingsAt);
  const enabled=await save(fullSettings);
  assert.equal(enabled.memoryPolicy.maxTurns,100);assert.equal(enabled.memoryPolicy.retentionHours,720);
  assert.equal(enabled.notifications.ready,false);assert.ok(enabled.taskStats.enabled);
  await controls('settings',{ifSettingsAt,settings:textSettings},409);
  for(const op of ['memory/clear','tasks/clear'])await controls(op,{ifSettingsAt},409);
  assert.equal((await status()).settingsAt,enabled.settingsAt);
  const reminder={topic:'任务',id:'rc1.start',text:'private-ready'};
  await denied('wechat_notify',reminder);
  const before=sent.length;
  const report=await ok('wechat_media_test');
  assert.equal(report.stage,'ok');assert.equal(report.uploaded,true);
  assert.equal(sent.length,before);
  console.log('OK: full 21-tool grant, owner settings, stale writes, disabled reminders and a CDN round trip without sending');

  const quote=await deliver('',{item_list:[{...word('private-reply'),ref_msg:{message_item:word('private-quoted')}}]});
  assert.equal(quote.quote,'private-quoted');assert.equal(quote.body,'private-reply');
  for(let i=0;i<40&&!typing.length;i++)await wait(25);
  assert.deepEqual(typing,[1]);
  await reply(quote,'private-quote-answer');
  for(let i=0;i<40&&typing.length<2;i++)await wait(25);
  assert.deepEqual(typing,[1,2]);
  await save({...fullSettings,merge:true,gallery:true,typing:false});
  // Each photo has a distinct source ID, even when users send the same image twice.
  // Use the fixed black-square test object from the previous verified upload.
  const photo={type:2,image_item:{media:{encrypt_query_param:'private-receipt-'+uploads.length,
   aes_key:Buffer.from(uploads.at(-1).ticket.aeskey).toString('base64')}}};
  const merged=async batch=>{
   const offset=events.length;
   incoming=[...batch,dm('private-other',{from_user_id:'other'})];
   await tick();assert.equal(events.length,offset+1);
   const row=await inbox(events[offset]);assert.equal(row.parts,batch.length);
   return {...row,context:batch.at(-1).context_token};
  };
  await wait(20);
  const gallery=await merged([dm('',{item_list:[photo]}),dm('',{item_list:[photo]}),dm('private-compare')]);
  assert.equal(gallery.imageCount,2);assert.equal(gallery.body,'private-compare');
  const picture=await tool('wechat_image',{ref:gallery.ref,index:1});
  assert.equal(picture.content[0].type,'image');assert.equal(picture.content[0].mimeType,'image/png');
  assert.deepEqual(Buffer.from(picture.content[0].data,'base64'),uploads.at(-1).bytes);
  await reply(gallery,'private-comparison');
  const burst=await merged([dm('private-A'),dm('private-B'),dm('private-C')]);
  assert.equal(burst.body,'private-A\nprivate-B\nprivate-C');
  await reply(burst,'private-combined');
  await save({...fullSettings,typing:false});
  const origin=await deliver('private-original');
  await reply(origin,'private-answer');
  const cached=await deliver('',{item_list:[{...word('private-question'),ref_msg:{svr_id:origin.messageId}}]});
  assert.equal(cached.quote,'private-original');assert.equal(cached.quoteFrom,'owner');
  await reply(cached,'private-confirmed');
  await controls('memory/clear',{ifSettingsAt:(await status()).settingsAt});
  assert.equal((await status()).memoryCount,0);
  const turns=[];
  for(const n of ['A','B']){
   const text=('private-question-'+n).padEnd(3200,n),answer=('private-answer-'+n).padEnd(3200,n);
   const turn=await deliver(text);
   await reply(turn,answer);
   turns.push([{role:'user',text},{role:'assistant',text:answer}]);
  }
  assert.ok((await rpc('events/subscribe',sub)).id);
  const question=await deliver('private-history');
  assert.deepEqual(question.history,turns[1]);assert.equal(question.nextHistoryOffset,1);
  await asBasic(async()=>{
   await tools(baseline);
   const redacted=await result('wechat_status');
   assert.ok(redacted.subscriptionConflict&&!redacted.mediaConsent&&!redacted.advancedConsent);
   assert.ok(!redacted.memory&&!redacted.taskCenter&&!redacted.images&&!redacted.notifications.enabled);
   assert.equal(redacted.memoryCount,0);assert.deepEqual(redacted.notifications.topics,[]);
   await denied('wechat_inbox',{ref:question.ref});
   await denied('wechat_inbox',{ref:question.ref,historyOffset:1});
   await denied('wechat_reply',{ref:question.ref,text:'unauthorized'});
   await denied('wechat_notify',reminder);await denied('wechat_tasks');
   assert.equal((await call('events/subscribe',sub)).status,409);
  });
  const older=await inbox(question.ref,{historyOffset:question.nextHistoryOffset});
  assert.deepEqual(older.history,turns[0]);assert.equal(older.nextHistoryOffset,undefined);
  await denied('wechat_inbox',{ref:question.ref,historyOffset:100});
  await denied('wechat_inbox',{historyOffset:1});
  await reply(question,'private-history-answer');
  await denied('wechat_inbox',{ref:question.ref,historyOffset:1});
  const isolated=await deliver('private-second-session',{session_id:'two'});
  assert.ok(!isolated.history?.length);await reply(isolated,'private-second-answer');
  console.log('OK: typing, multi-photo and text grouping, inline and cached quotes, session isolation and paged long memory after renewal');

  // This exercises the tracker API only. It never starts an actual computer task.
  const write='wechat_task_update',list='wechat_tasks';
  const count=(await status()).memoryCount;
  const records=[];
  for(const kind of ['dot','codex']){
   const task=await deliver(kind==='dot'?'/dot 请让子代理复核测试计划。':'/codex 请在 Windows 测试项目中运行单元测试。');
   assert.equal(task.taskEligible,true);assert.ok(!task.history?.length);
   const create={ref:task.ref,kind,title:'复核测试',status:'queued'};
   if(kind==='dot'){
    assert.equal(task.routeHint,'dot_background_only');
    await denied(write,{...create,kind:'codex',device:'windows'});
   }else create.device='windows';
   const first=await ok(write,create),again=await ok(write,create);
   assert.equal(first.source,'dot_reported');assert.equal(first.task.revision,1);
   assert.match(first.task.id,/^T[0-9A-Fa-f]{6}$/);assert.ok(first.token);
   assert.ok(again.duplicate&&!again.token);assert.deepEqual(again.task,first.task);
   await reply(task,'已记录 '+first.task.id);
   await denied(write,create);
   const progress={id:first.task.id,token:first.token,revision:1,status:'running',summary:'执行中'};
   await denied(write,{...progress,token:randomUUID()});
   const running=await ok(write,progress);
   assert.equal(running.task.status,'running');assert.equal(running.task.revision,2);
   assert.deepEqual((await ok(list,{kind,status:'active'})).tasks,[running.task]);
   const finish={...progress,revision:2,status:'completed',summary:'测试完成'};
   await denied(write,{...finish,revision:1});
   const done=await ok(write,finish);
   assert.equal(done.task.revision,3);assert.equal(done.task.status,'completed');
   assert.equal((await ok(write,finish)).duplicate,true);
   await denied(write,{...progress,revision:3});
   assert.deepEqual((await ok(list,{id:first.task.id})).tasks,[done.task]);
   records.push({finish,task:done.task});
  }
  const query=await deliver('/tasks');
  assert.equal(query.taskQuery,true);
  await denied(write,{ref:query.ref,kind:'dot',status:'running',title:'查询'});
  await reply(query,'已完成两项。');
  const all=await ok(list);
  assert.equal(all.total,2);assert.equal((await ok(list,{status:'active'})).total,0);
  assert.deepEqual((await ok(list,{device:'windows'})).tasks,[records[1].task]);
  assert.deepEqual((await ok(list,{limit:1,offset:1})).tasks,[records[0].task]);
  assert.equal((await status()).memoryCount,count);
  for(const {finish} of records)assert.ok(!JSON.stringify([all,await status(),sent]).includes(finish.token));
  console.log('OK: Dot and Codex task records, route restrictions, private update tokens, query, replay and revision checks');

  const mark=sent.length;
  await denied('wechat_notify',{...reminder,topic:'未授权'});
  assert.equal((await ok('wechat_notify',reminder)).accepted,true);
  await denied('wechat_notify',reminder);
  assert.equal(sent.length,mark+1);assert.equal(sent.at(-1).context_token,query.context);
  for(const [format,bytes] of Object.entries(samples)){
   const outputName='private-output.'+format,download_url=files+outputName;
   attachments.set(download_url,bytes);
   const file={file_id:'file_demo',file_name:outputName,download_url};
   const args={kind:'document',file,outputName,sha256:createHash('sha256').update(bytes).digest('hex')};
   const notice={...args,topic:'文件',id:'rc1.file.'+format};
   const pre=sent.length,uploadsBefore=uploads.length;
   await denied('wechat_check_output',{...args,sha256:'0'.repeat(64)});
   assert.deepEqual(await ok('wechat_check_output',args),{format,bytes:bytes.length,verified:true,sent:false});
   if(format==='zip'){
    await denied('wechat_notify_media',{...notice,topic:reminder.topic,id:reminder.id});
    await denied('wechat_notify_media',{...notice,id:'rc1.bad',sha256:'0'.repeat(64)});
   }
   assert.equal(sent.length,pre);assert.equal(uploads.length,uploadsBefore);
   assert.equal((await ok('wechat_notify_media',notice)).accepted,true);
   await denied('wechat_notify_media',notice);
   assert.equal(sent.length,pre+1);assert.equal(uploads.length,uploadsBefore+1);
   const message=sent.at(-1),item=message.item_list[0];
   assert.equal(message.context_token,query.context);assert.equal(item.type,4);
   assert.equal(item.file_item.file_name,outputName);assert.equal(item.file_item.len,String(bytes.length));
   assert.deepEqual(uploads.at(-1).bytes,bytes);
   const record=(await status()).outputHistory[0];
   assert.equal(record.stage,'accepted');assert.equal(record.format,format);assert.equal(record.verified,true);
  }
  inspectEvent(JSON.stringify([await status(),await result('wechat_status')]));
  inspectEvent((await db.prepare('SELECT sealed FROM wx_state').first()).sealed);
  console.log('OK: scoped reminders, cross-type duplicate prevention and SHA-256 checked ZIP, MP4 and WAV delivery');

  await controls('tasks/clear',{ifSettingsAt:(await status()).settingsAt});
  assert.equal((await ok(list)).total,0);await denied(write,records[0].finish);
  await controls('memory/clear',{ifSettingsAt:(await status()).settingsAt});
  assert.equal((await status()).memoryCount,0);
  await controls('pause');
  await controls('advanced/disable');
  const restricted=await result('wechat_status');
  assert.ok(restricted.bound&&restricted.paused&&restricted.mediaConsent);
  assert.ok(!restricted.advancedConsent&&!restricted.advancedAuthorized);
  await tools([...baseline,...multimedia]);
  await controls('resume');
  const resumed=await result('wechat_status');
  assert.ok(resumed.mediaAuthorized&&!resumed.taskCenter&&!resumed.memory&&!resumed.notifications.enabled);
  const final=sent.length;
  await denied(list);await denied('wechat_notify',{...reminder,id:'rc1.revoke'});
  await denied('wechat_notify_media');assert.equal(sent.length,final);
  const last=await deliver('private-after-opt-out');
  await reply(last,'private-after-answer');
  console.log('OK: owner clear, paused advanced opt-out, stale grant rejection and continued baseline service');

  // A removed event subscription does not remove its underlying OAuth grant.
  // The owner must still be able to disable advanced access during this gap.
  await start(true);
  // Deliberately omit a settings save. Consent itself must be revocable.
  assert.ok(await rpc('events/unsubscribe',sub));
  const detached=await status();
  assert.ok(detached.bound&&!detached.subscribed);
  assert.equal(detached.advanced,true);assert.equal(detached.advancedAuthorized,false);
  await denied('wechat_tasks');
  await controls('advanced/disable');
  assert.equal((await status()).advanced,false);
  assert.ok((await rpc('events/subscribe',sub)).id);
  const reattached=await result('wechat_status');
  assert.ok(reattached.bound&&reattached.subscriptionAuthorized&&reattached.mediaAuthorized);
  assert.ok(!reattached.advancedConsent&&!reattached.advancedAuthorized);
  assert.ok(!reattached.taskCenter&&!reattached.memory&&!reattached.notifications.enabled);
  await tools([...baseline,...multimedia]);
  await denied('wechat_receive');await denied('wechat_tasks');
  console.log('OK: advanced opt-out between subscriptions blocks reuse of the old grant, media remains available');
 }
 return {run,inspectEvent,respond};
}
