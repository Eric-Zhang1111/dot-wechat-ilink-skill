// Exercise event grouping via the real Worker, with isolated in-memory SQLite,
// a deterministic clock and synthetic iLink batches. No external requests.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import worker from '../assets/bridge.mjs';

const origin='https://owner.test',callback='https://chatgpt.com/fixture';
const schema=readFileSync(new URL('../assets/schema.sql',import.meta.url),'utf8');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADklEQVQI12OsY2BiYAAAAogAgvUbKvUAAAAASUVORK5CYII=','base64');
const imageItem=key=>({type:2,image_item:{media:{encrypt_query_param:key}}});
const textItem=text=>({type:1,text_item:{text}});
function message(key,offset,session,items){
  return {message_type:1,message_id:key,from_user_id:'owner',to_user_id:'bot',
    create_time_ms:Date.now()+offset,context_token:'ctx-'+key,session_id:session,item_list:items}
}
const photo=(key,offset,session)=>message(key,offset,session,[imageItem(key)]);
const words=(key,offset=0,session)=>message(key,offset,session,[textItem(key)]);

async function fixture(t){
  const db=new DatabaseSync(':memory:');
  db.exec(schema);
  t.after(()=>db.close());
  const env={BRIDGE_KEY:Buffer.alloc(32,5).toString('base64'),DB:{prepare(sql){
    const q=db.prepare(sql);
    return {first:()=>q.get(),bind:(...args)=>({run:()=>({meta:q.run(...args)})})}
  }}};
  let clock=1800000000000, cursor=0;
  const queue=[],refs=[],downloads=[],sent=[],polls=[];
  let delay=0,scheduled;
  t.mock.method(Date,'now',()=>clock);
  const realTimeout=globalThis.setTimeout;
  t.mock.method(globalThis,'setTimeout',(fn,ms,...args)=>{
    if(ms>=30000)return realTimeout(fn,ms,...args);
    clock+=ms;queueMicrotask(fn)
  });
  t.mock.method(globalThis,'fetch',async(raw,init)=>{
    const url=new URL(raw),body=JSON.parse(init.body||'{}');
    if(raw===callback){
      if(body.type==='verification')return Response.json({challenge:body.challenge});
      refs.push(body.data.ref);return Response.json({})
    }
    if(url.pathname==='/c2c/download'){
      downloads.push(url.searchParams.get('encrypted_query_param'));
      return new Response(png)
    }
    switch(url.pathname){
      case '/ilink/bot/get_bot_qrcode':return Response.json({qrcode:'test',qrcode_img_content:'data:image/png;base64,AA=='});
      case '/ilink/bot/get_qrcode_status':return Response.json({status:'confirmed',ilink_user_id:'owner',ilink_bot_id:'bot',bot_token:'offline'});
      case '/ilink/bot/getupdates':{
        polls.push(body.get_updates_buf);
        clock+=delay;
        if(scheduled&&scheduled[0]?.create_time_ms<=clock)
          return Response.json({msgs:[scheduled.shift()],get_updates_buf:'cursor-'+(++cursor)});
        // An explicit [] advances the cursor. Exhausting the fixture does not.
        if(!queue.length)return Response.json({msgs:[],get_updates_buf:body.get_updates_buf});
        const page=queue.shift();
        if(page.same)return Response.json({msgs:page.same,get_updates_buf:body.get_updates_buf});
        return Response.json({msgs:page,get_updates_buf:'cursor-'+(++cursor)})
      }
      case '/ilink/bot/sendmessage':sent.push(body.msg.context_token);return Response.json({ret:0});
      default:throw Error('Unknown mock request')
    }
  });
  async function post(path,body={}){
    const req=new Request(origin+path,{method:'POST',headers:{origin,'X-Dot-UI':'1',
      'oai-authenticated-user-id':'person','Content-Type':'application/json'},body:JSON.stringify(body)});
    const response=await worker.fetch(req,env);
    assert.equal(response.status,200);
    return response.json()
  }
  async function rpc(method,params){
    const r=await post('/mcp',{id:1,jsonrpc:'2.0',method,params});
    assert.equal(r.error,undefined);
    return r.result
  }
  const tool=(name,args)=>rpc('tools/call',{name,arguments:args});
  async function read(ref){
    const r=await tool('wechat_inbox',{ref});
    assert.ok(!r.isError);
    const messages=JSON.parse(r.content[0].text).messages;
    assert.equal(messages.length,1);assert.equal(messages[0].ref,ref);
    return messages[0]
  }
  async function poll(...batches){
    const start=refs.length;
    queue.push(...batches);
    assert.equal((await post('/poll')).error,null);
    return Promise.all(refs.slice(start).map(read))
  }
  async function reply(ref){
    const r=await tool('wechat_reply',{ref,text:'answer'});
    assert.ok(!r.isError)
  }
  const {nonce}=await post('/begin');
  assert.equal((await post('/scan',{nonce})).status,'confirmed');
  await rpc('events/subscribe',{name:'wechat.message.received',arguments:{},
    delivery:{mode:'webhook',url:callback,secret:'whsec_'+Buffer.alloc(32,8).toString('base64')}});
  const settings=await post('/settings',{images:true,merge:true,gallery:true,memory:true,topics:[]});
  assert.ok(settings.gallery&&settings.memory);
  clock+=30000;
  return {poll,read,reply,downloads,sent,polls,status:()=>post('/state'),schedule:msgs=>{scheduled=msgs},delayEach:ms=>{delay=ms},advance:ms=>{clock+=ms},image:(ref,index)=>tool('wechat_image',{ref,index})}
}

test('six short texts across six cursors share one event and the final reply context',async t=>{
  const {poll,reply,sent,polls}=await fixture(t);
  const burst=Array.from({length:6},(_,i)=>[words('part'+i,-3000+i*600)]);
  const events=await poll(...burst,[words('seventh')]);
  assert.deepEqual(events.map(m=>[m.parts,m.body]),[[6,'part0\npart1\npart2\npart3\npart4\npart5']]);
  assert.equal(polls.length,6);
  await reply(events[0].ref);
  assert.deepEqual(sent,['ctx-part5']);
  assert.equal((await poll())[0].body,'seventh')
});

test('a pause between short messages extends collection only within the hard budget',async t=>{
  const {poll,polls,delayEach}=await fixture(t);
  delayEach(2080);
  const events=await poll([words('a',-6000)],[words('b',-4000)],[words('c',-2000)],[words('d')],[words('e')]);
  assert.deepEqual(events.map(m=>m.body),['a\nb\nc\nd']);
  assert.equal(polls.length,4);
  assert.equal((await poll())[0].body,'e')
});

test('three texts with empty pages, a repeated cursor and duplicate delivery produce one reply',async t=>{
  const {poll,reply,sent,status}=await fixture(t);
  const a=words('blueberry',-4800), b=words('ice',-2400), c=words('combine');
  const events=await poll([a],{same:[]},{same:[a,b]},[],[c]);
  assert.deepEqual(events.map(m=>[m.parts,m.body]),[[3,'blueberry\nice\ncombine']]);
  await reply(events[0].ref);
  assert.deepEqual(sent,['ctx-combine']);
  const {mergeHistory,merged}=await status();
  assert.equal(merged,2);assert.deepEqual(mergeHistory[0].parts,[3]);
  assert.equal(mergeHistory[0].groups,1);
  assert.doesNotMatch(JSON.stringify(mergeHistory),/blueberry|ice|combine|ctx-|cursor-/)
});

test('empty polls before each new message do not split a burst arriving over real time',async t=>{
  const {schedule,poll,status,reply,sent,polls}=await fixture(t);
  for(const gap of [2000,2400,3000]){
    const before=polls.length;
    schedule([words('a'+gap),words('b'+gap,gap),words('c'+gap,gap*2)]);
    const group=await poll();
    assert.deepEqual(group.map(m=>m.parts),[3]);
    assert.ok(polls.length-before<=8);
    assert.ok((await status()).mergeHistory[0].waitMs<=6300);
    await reply(group[0].ref);
    assert.equal(sent.at(-1),'ctx-c'+gap)
  }
});

test('grouping respects the quiet gap and overall limit, receipts are bounded',async t=>{
  const {poll,status}=await fixture(t);
  const split=await poll([words('a',-6100),words('b',-4100),words('c',-2100),words('d')]);
  assert.deepEqual(split.map(m=>m.parts),[3,1]);
  const gap=await poll([words('e',-3001),words('f')]);
  assert.deepEqual(gap.map(m=>m.parts),[1,1]);
  for(let i=0;i<9;i++)await poll([words('new'+i)]);
  assert.equal((await status()).mergeHistory.length,8)
});

test('commands preserve their own ref and cannot absorb nearby chat, photos or each other',async t=>{
  const {poll}=await fixture(t);
  const group=await poll([words('chat',-800),message('dot',-600,null,[textItem('/dot')]),
    message('codex',-400,null,[textItem('/codex')]),words('end',-200)]);
  assert.deepEqual(group.map(m=>m.body),['chat','/dot','/codex','end']);
  assert.deepEqual(group.map(m=>m.routeHint),[undefined,'dot_background_only',undefined,undefined]);
  const pages=await poll([words('before',-500)],[message('one',-200,'',[textItem('只用 Dot 子代理，汇总')])]);
  assert.deepEqual(pages.map(m=>m.parts),[1,1]);
  assert.equal(pages[1].routeHint,'dot_background_only');
  const media=await poll([photo('left',-800),message('two',-300,null,[textItem(' ／dot review')]),photo('right',0)]);
  assert.deepEqual(media.map(m=>m.imageCount),[1,0,1]);
  assert.equal(media[1].routeHint,'dot_background_only')
});

test('three text pages followed by three photo pages retain all photo positions',async t=>{
  const {poll,reply,sent}=await fixture(t);
  const group=await poll([words('a',-2000)],[words('b',-1700)],[words('c',-1500)],
    [photo('first',-1000)],[],[photo('second',-500)],[photo('third',0)]);
  assert.deepEqual(group.map(m=>[m.body,m.parts,m.imageCount]),[['a\nb\nc',6,3]]);
  await reply(group[0].ref);
  assert.deepEqual(sent,['ctx-third'])
});

test('empty, null and omitted sessions form one gallery across polls',async t=>{
  const {poll}=await fixture(t);
  const group=await poll([photo('first',-3000,'')],[photo('second',-2000,null)],[words('compare')]);
  assert.deepEqual(group.map(m=>[m.parts,m.imageCount,m.body]),[[3,2,'compare']])
});

test('a previously seen tail cannot split a new gallery or create a duplicate event',async t=>{
  const {poll,reply}=await fixture(t);
  const old=photo('before',-10000);
  const [prior]=await poll([old]);await reply(prior.ref);
  const group=await poll([photo('new',-2000),old],[photo('next',-1000),words('compare')]);
  assert.deepEqual(group.map(m=>[m.parts,m.imageCount,m.body]),[[3,2,'compare']])
});

test('a single empty page with a new cursor can precede a second image and caption',async t=>{
  const {poll}=await fixture(t);
  const group=await poll([photo('first',-3000)],[],[photo('second',-1000),words('compare')]);
  assert.deepEqual(group.map(m=>[m.parts,m.imageCount,m.body]),[[3,2,'compare']])
});

test('an unreadable first image preserves the second index without a download for the missing item',async t=>{
  const {poll,downloads,image}=await fixture(t);
  const [m]=await poll([message('pair',0,'chat',[{type:2,image_item:{}},imageItem('second'),textItem('compare')])]);
  assert.equal(m.imageCount,2);
  const bad=await image(m.ref,0);
  assert.equal(bad.isError,true);assert.equal(bad.content[0].text,'image_descriptor');
  assert.deepEqual(downloads,[]);
  assert.equal((await image(m.ref,1)).content[0].type,'image');
  assert.deepEqual(downloads,['second'])
});

test('different named sessions remain separate in both galleries and text history',async t=>{
  const {poll,reply,advance}=await fixture(t);
  const group=await poll([photo('left',-2000,'A'),photo('right',-1000,'B'),words('question',0,'B')]);
  assert.deepEqual(group.map(m=>[m.imageCount,m.body]),[[1,''],[1,'question']]);
  const [a]=await poll([words('private',0,'A')]);await reply(a.ref);advance(1000);
  const [b,c]=await poll([words('another',0,'B'),words('same',0,'A')]);
  assert.deepEqual(b.history,[]);assert.equal(c.history[0].text,'private')
});

test('malformed and overlong session keys cannot group inputs or return history',async t=>{
  const {poll}=await fixture(t);
  for(const key of [123,'x'.repeat(257)]){
    const group=await poll([photo('i-'+typeof key,-1000,key),words('t-'+typeof key,0,key)]);
    assert.deepEqual(group.map(m=>m.imageCount),[1,0]);assert.equal(group[1].history,undefined)
  }
});

test('out-of-order messages and a gap over five seconds split galleries',async t=>{
  const {poll}=await fixture(t);
  for(const [i,delta] of [1,-5001].entries()){
    const group=await poll([photo('a'+i,-500+delta),photo('b'+i,-500),words('question'+i)]);
    assert.deepEqual(group.map(m=>[m.parts,m.imageCount]),[[1,1],[2,1]])
  }
});

test('three ordered images exactly five seconds before the caption retain one reply slot',async t=>{
  const {poll,image,downloads,reply,sent}=await fixture(t);
  const group=await poll([photo('one',-5000)],[photo('two',-2500)],[photo('three',-500)],[words('compare')]);
  assert.deepEqual(group.map(m=>[m.parts,m.imageCount]),[[4,3]]);
  const {ref}=group[0];
  for(const index of [0,1,2])assert.equal((await image(ref,index)).content[0].type,'image');
  assert.deepEqual(downloads,['one','two','three']);
  await reply(ref);assert.deepEqual(sent,['ctx-compare'])
});

test('a published ref is immutable even when subsequent messages fit the same time window',async t=>{
  const {poll,read}=await fixture(t);
  const [prior]=await poll([photo('one',-3000)]);
  const [next]=await poll([photo('two',-2000),words('compare')]);
  assert.notEqual(next.ref,prior.ref);assert.equal(next.imageCount,1);assert.equal(next.body,'compare');
  assert.deepEqual(await read(prior.ref),prior)
});

test('late replies preserve the order of owner questions in history',async t=>{
  const {poll,reply,advance}=await fixture(t);
  const [first,second]=await poll([words('earlier',-8000),words('later',-1000)]);
  await reply(second.ref);advance(500);await reply(first.ref);advance(500);
  const [current]=await poll([words('what-was-last')]);
  assert.deepEqual(current.history.filter(x=>x.role==='user').map(x=>x.text),['earlier','later'])
});
