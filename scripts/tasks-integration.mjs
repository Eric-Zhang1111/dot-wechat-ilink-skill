// Exercise real bundled routing, authentication and optimistic D1 writes.
// All WeChat events, native task reports and receipts are synthetic.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {bundle} from './bundle.mjs';

test('private task index across opt-in, tracking, query and revocation',async t=>{
  const js=Buffer.from(bundle()).toString('base64');
  const boot=async generation=>(await import('data:text/javascript;base64,'+js+'#'+generation)).default;
  let worker=await boot(1);
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../assets/schema.sql',import.meta.url),'utf8'));
  t.after(()=>db.close());
  const env={BRIDGE_KEY:Buffer.alloc(32,9).toString('base64'),DB:{prepare(sql){
    const q=db.prepare(sql);
    return {first:()=>q.get(),bind:(...values)=>({run:()=>({meta:q.run(...values)})})}
  }}};
  const origin='https://owner.test',callback='https://chatgpt.com/fixture';
  const queue=[],refs=[],sends=[],unexpected=[];
  let clock=1800000000000,seq=0,intercept;
  t.mock.method(Date,'now',()=>clock);
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    const body=JSON.parse(init.body||'{}');
    if(url===callback){
      if(body.type==='verification')return Response.json({challenge:body.challenge});
      assert.deepEqual(Object.keys(body.data),['ref']);
      refs.push(body.data.ref);
      return Response.json({})
    }
    switch(new URL(url).pathname){
      case '/ilink/bot/get_bot_qrcode':return Response.json({qrcode:'test',qrcode_img_content:'data:image/png;base64,AA=='});
      case '/ilink/bot/get_qrcode_status':return Response.json({status:'confirmed',ilink_user_id:'owner',ilink_bot_id:'bot',bot_token:'offline'});
      case '/ilink/bot/getupdates':if(intercept){const run=intercept;intercept=null;await run()}return Response.json({msgs:queue.splice(0),get_updates_buf:'cursor-'+seq});
      case '/ilink/bot/sendmessage':sends.push(body.msg);return Response.json({ret:0});
      default:unexpected.push(url);throw Error('Unexpected external request')
    }
  });
  const post=async(path,data={},who='person',from=origin)=>{
    const req=new Request(origin+path,{method:'POST',headers:{origin:from,'X-Dot-UI':'1',
      'oai-authenticated-user-id':who,'Content-Type':'application/json'},body:JSON.stringify(data)});
    const r=await worker.fetch(req,env);
    if(who==='person'&&from===origin)assert.equal(r.status,200);
    else assert.ok(!r.ok||path==='/mcp');
    return r.json()
  };
  const rpc=async(method,params,who)=>{
    const r=await post('/mcp',{jsonrpc:'2.0',id:1,method,params},who);
    assert.equal(r.error,undefined);
    return r.result
  };
  const raw=(name,args={},who)=>rpc('tools/call',{name,arguments:args},who);
  const data=r=>{
    assert.ok(!r.isError,r.content[0].text);
    return JSON.parse(r.content[0].text)
  };
  const call=async(...args)=>data(await raw(...args));
  const status=()=>call('wechat_status');
  const deny=async(name,args,who)=>{
    const r=await raw(name,args,who);
    assert.equal(r.isError,true);
    assert.ok(/^[a-z0-9_]+$/.test(r.content[0].text));
    return r.content[0].text
  };
  async function incoming(text,extra=[]){
    clock+=10000;
    const n=++seq,before=refs.length;
    queue.push({message_type:1,message_id:'msg'+n,from_user_id:'owner',to_user_id:'bot',
      context_token:'ctx-'+n,create_time_ms:clock,item_list:[{type:1,text_item:{text}},...extra]});
    assert.equal((await post('/poll')).error,null);
    assert.equal(refs.length,before+1);
    const ref=refs.at(-1);
    const {messages}=await call('wechat_inbox',{ref});
    assert.equal(messages.length,1);
    assert.equal(messages[0].ref,ref);
    return messages[0]
  }
  const reply=async(m,text)=>assert.ok((await call('wechat_reply',{ref:m.ref,text})).accepted);
  const list='wechat_tasks',write='wechat_task_update';
  const register=ref=>({ref,kind:'dot',title:'并行复核',status:'running'});
  const assignment='/dot 请让两个内部子代理分别复核测试计划，完成后汇报结果。';
  const {nonce}=await post('/begin');
  assert.equal((await post('/scan',{nonce})).status,'confirmed');
  const subscription={name:'wechat.message.received',arguments:{},delivery:{
    mode:'webhook',url:callback,secret:'whsec_'+Buffer.alloc(32,7).toString('base64')}};
  await rpc('events/subscribe',subscription);
  const tools=(await rpc('tools/list')).tools;
  for(const name of [list,write]){
    const tool=tools.find(x=>x.name===name);
    assert.equal(tool.annotations.readOnlyHint,name===list);
    assert.equal(tool.inputSchema.additionalProperties,false)
  }

  // A previous owner's settings form does not opt into either expansion.
  const settings={images:false,merge:false,memory:true,topics:[]};
  const old=await post('/settings',settings);
  assert.equal(old.taskCenter,false);
  assert.equal(old.memoryPolicy.mode,'standard');
  assert.equal(old.memoryPolicy.maxTurns,6);
  await deny(list,{});
  const earlier=await incoming(assignment);
  assert.notEqual(earlier.taskEligible,true);
  const configured=await post('/settings',{...settings,taskCenter:true,memoryMode:'standard'});
  assert.equal(configured.taskStats.enabled,true);
  await deny(write,register(earlier.ref));
  await reply(earlier,'请发一条新的派工请求。');

  const dm=await incoming(assignment);
  assert.equal(dm.taskEligible,true);
  assert.equal(dm.routeHint,'dot_background_only');
  await deny(write,{...register(dm.ref),kind:'codex',device:'windows'});
  await deny(write,register(dm.ref),'other');
  const concurrent=await Promise.all([call(write,register(dm.ref)),call(write,register(dm.ref))]);
  const first=concurrent.find(x=>x.token),same=concurrent.find(x=>x.duplicate);
  assert.ok(first?.token&&same?.duplicate);
  assert.equal(same.token,undefined);
  assert.deepEqual(first.task,same.task);
  const {id,revision}=first.task;
  assert.equal(revision,1);
  assert.equal(first.source,'dot_reported');
  assert.equal((await status()).taskStats.active,1);
  assert.equal(sends.length,1);
  await reply(dm,'已接单 '+id);
  await deny(write,register(dm.ref));
  worker=await boot(2);
  const update={id,token:first.token,revision,status:'completed',summary:'已完成复核'};
  await deny(write,update,'other');
  await deny(list,{id},'other');
  await post('/tasks/clear',{},'other');
  await post('/tasks/clear',{},'person','https://other.test');
  const [active]= (await call(list,{status:'active'})).tasks;
  assert.deepEqual(active,first.task);
  const done=await call(write,update);
  assert.equal(done.task.revision,2);
  assert.equal(done.token,undefined);
  assert.equal((await call(write,update)).duplicate,true);
  await deny(write,{...update,status:'running'});
  assert.equal(sends.length,2);
  const stats=await status(),all=await call(list,{id});
  assert.deepEqual(all.tasks,[done.task]);
  assert.equal(stats.taskStats.total,1);
  assert.equal(stats.taskStats.active,0);
  assert.equal((await call(list,{status:'active'})).total,0);
  assert.equal(stats.memoryCount,0);
  const projections=JSON.stringify([stats,all,await post('/state'),sends.map(m=>m.item_list)]);
  for(const hidden of [dm.ref,first.token,assignment])assert.ok(!projections.includes(hidden));
  assert.ok(!JSON.stringify(stats).includes(done.task.summary));

  // Reading a task must not start another task or add tracker data to memory.
  for(const text of ['/tasks','/task '+id,'你现在有哪些任务在跑？','哪些任务还在跑？','Windows 上那个项目做到哪了？','查一下'+id+'的进度']){
    const query=await incoming(text);
    assert.equal(query.taskQuery,true);
    assert.notEqual(query.taskEligible,true);
    await deny(write,register(query.ref));
    assert.equal((await call(list,{id})).tasks[0].summary,done.task.summary);
    await reply(query,id+' 已完成')
  }
  assert.equal((await status()).memoryCount,0);
  const mixed=await incoming(assignment,[{type:3,voice_item:{text:'模拟转写'}}]);
  assert.notEqual(mixed.taskEligible,true);
  await deny(write,register(mixed.ref));
  await reply(mixed,'请另发一条独立文字。');
  const chat=await incoming('我喜欢乌龙茶。');
  await reply(chat,'知道了。');
  assert.equal((await status()).memoryCount,2);
  const pending=await incoming(assignment);
  const cleared=await post('/tasks/clear');
  assert.equal(cleared.taskCenter,true);
  assert.equal(cleared.taskStats.total,0);
  assert.equal(cleared.memoryCount,2);
  assert.equal((await call(list,{})).total,0);
  await deny(write,register(pending.ref));
  await deny(write,update);
  await reply(pending,'已清空索引。');

  const enabled=await post('/settings',{...settings,taskCenter:true,memoryMode:'extended'});
  assert.equal(enabled.memoryPolicy.mode,'extended');
  assert.equal(enabled.memoryCount,0);
  const work=await incoming('/codex 请在已授权的 Windows 测试项目中执行单元测试并汇报结果。');
  assert.equal(work.taskEligible,true);
  const created=await call(write,{ref:work.ref,kind:'codex',device:'windows',title:'单元测试',status:'queued'});
  await reply(work,created.task.id+' 已提交');
  const kept=await post('/settings',settings);
  assert.equal(kept.memoryPolicy.mode,'extended');
  assert.equal(kept.taskStats.total,1);
  const off=await post('/settings',{...settings,taskCenter:false});
  assert.equal(off.memoryPolicy.mode,'extended');
  assert.equal(off.taskCenter,false);
  assert.equal(off.taskStats.total,0);
  await deny(list,{});
  // A full extended history survives a cold start. Only the latest 24
  // complete pairs are sent, and neither task IDs nor queries appear.
  for(let k=0;k<25;k++){
    const turn=await incoming('message '+k);
    assert.equal(turn.history.length,Math.min(k,24)*2);
    await reply(turn,'answer '+k)
  }
  worker=await boot(3);
  const next=await incoming('what came first?');
  assert.equal(next.history.length,48);
  assert.equal(next.history[0].text,'message 1');
  assert.equal(next.history.at(-1).text,'answer 24');
  assert.ok(!JSON.stringify(next.history).includes(id));
  const reset=await post('/settings',{...settings,memoryMode:'standard'});
  assert.equal(reset.memoryCount,0);
  await reply(next,'older marker discarded');
  assert.equal((await status()).memoryCount,0);
  const long=await post('/settings',{...settings,memoryMode:'long'});
  assert.equal(long.memoryPolicy.maxTurns,100);
  for(let n=0;n<14;n++){
    const turn=await incoming(('topic '+n).padEnd(500,'a'));
    await reply(turn,'x'.repeat(500))
  }
  const question=await incoming('older messages?');
  assert.equal(question.history.length,24);
  assert.equal(question.nextHistoryOffset,12);
  const page={ref:question.ref,historyOffset:question.nextHistoryOffset};
  const earlierPage=(await call('wechat_inbox',page)).messages[0];
  assert.equal(earlierPage.history.length,4);
  assert.ok(earlierPage.history[0].text.startsWith('topic 0'));
  assert.equal(earlierPage.nextHistoryOffset,undefined);
  assert.equal((await status()).lastHistory.entries,24);
  await deny('wechat_inbox',{historyOffset:1});
  await deny('wechat_inbox',{ref:question.ref,historyOffset:-1});
  await deny('wechat_inbox',page,'stranger');
  await deny('wechat_check',page);
  await reply(question,'done');
  assert.equal((await call('wechat_inbox',page)).messages.length,0);

  // A cloud schedule is a separate one-shot poll. It returns no content,
  // queues one event for the original Dot, and is not a timer heartbeat.
  clock+=10000;
  const before=refs.length,priorSends=sends.length;
  const pollTool='wechat_receive';
  const scheduled=tools.find(x=>x.name===pollTool);
  assert.equal(scheduled.annotations.readOnlyHint,false);
  assert.deepEqual(scheduled.inputSchema.properties,{});
  queue.push({message_type:1,message_id:'delayed',from_user_id:'owner',to_user_id:'bot',
    context_token:'private-context',create_time_ms:clock,item_list:[{type:1,text_item:{text:'private-body'}}]});
  await deny(pollTool,{},'stranger');
  await deny(pollTool,{ref:'fake'});
  assert.equal(queue.length,1);
  const receipt=await call(pollTool);
  assert.deepEqual(receipt,{state:'checked',checkedAt:clock});
  assert.equal((await status()).schedule,clock);
  assert.equal((await status()).timer,0);
  assert.equal((await status()).timerSource,null);
  assert.equal(refs.length,before+1);
  assert.equal(sends.length,priorSends);
  assert.equal((await status()).replyQueue.notified,1);
  const delivered=(await call('wechat_inbox',{ref:refs.at(-1)})).messages[0];
  assert.equal(delivered.body,'private-body');
  await reply(delivered,'ok');
  await call(pollTool);
  assert.equal(refs.length,before+1);
  await post('/pause');
  await deny(pollTool);
  await post('/resume');
  const service=async(path,source='device')=>(await worker.fetch(new Request(origin+path,{
    method:'POST',headers:{'X-Dot-Timer':'1','X-Dot-Source':source}
  }),env)).json();
  assert.equal((await service('/health')).timerSource,null);
  assert.equal((await service('/tick')).idle,true); // recent independent task
  clock+=131000;
  const previous=(await status()).schedule;
  intercept=async()=>{await post('/pause');await post('/resume')};
  assert.deepEqual(await call(pollTool),{state:'busy',checkedAt:0});
  assert.equal((await status()).schedule,previous);
  intercept=async()=>{await rpc('events/unsubscribe',subscription)};
  assert.equal(await deny(pollTool),'receive_inactive');
  assert.equal((await status()).schedule,previous);
  assert.equal((await service('/tick')).idle,true);
  await rpc('events/subscribe',subscription);
  intercept=async()=>{await rpc('events/unsubscribe',subscription);await rpc('events/subscribe',subscription)};
  assert.equal((await service('/tick')).idle,true);
  assert.equal((await status()).timer,0);
  assert.equal((await service('/tick')).idle,false);
  assert.equal((await service('/health')).timerSource,'device');
  assert.equal(await deny(pollTool),'receiver_exists');
  assert.equal((await service('/tick','worker')).idle,true);
  assert.equal((await service('/health')).timerSource,'device');
  const timer=(await status()).timer;
  const forget=async timer=>(await worker.fetch(new Request(origin+'/receiver/forget',{
    method:'POST',headers:{origin,'X-Dot-UI':'1','oai-authenticated-user-id':'person'},
    body:JSON.stringify({timer})
  }),env)).json();
  assert.equal((await forget(timer)).error,'receiver_changed');
  clock+=131000;
  assert.equal((await forget(timer-1)).error,'receiver_changed');
  assert.equal((await forget(timer)).timer,0);
  assert.equal((await service('/tick','worker')).idle,false);
  assert.equal((await service('/health')).timerSource,'worker');
  assert.equal(await deny(pollTool),'receiver_exists');
  assert.deepEqual(unexpected,[])
});
