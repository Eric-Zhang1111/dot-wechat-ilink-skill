// Offline tests only. Synthetic provider responses, no history or network.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parseWeChatResponse, incomingMessageId, pruneQuotes, configureQuotes, incomingQuote, rememberQuoteReply} from '../assets/quotes.mjs';

const at=1800000100000;
const ttl=86400000;
const fixture=(quote=true,cache=false)=>{
 const s={who:'visitor',login:{owner:'person',bot:'bot',generation:'binding'},inbox:[]};
 configureQuotes(s,quote,cache,at-1000);
 return s;
};
let count=0;
const dm=(text,ref,patch={})=>({
 message_id:String(++count),session_id:'current',create_time_ms:at,
 item_list:[{type:1,text_item:{text},...(ref?{ref_msg:ref}:{})}],...patch
});
const cached=(s,key,patch={},time=at)=>incomingQuote(s,dm('follow up',{svr_id:key},{create_time_ms:time,...patch}),time);
const inline=text=>({message_item:{type:1,text_item:{text}}});
const sum=text=>createHash('md5').update(text).digest('hex');
const data=parseWeChatResponse(String.raw`{"message_id":18446744073709551615,"item_list":[{"msg_id":9007199254740993,"ref_msg":{"svr_id":-9007199254740993},"text_item":{"text":"\"svr_id\":881"}}],"seq":10}`);
assert.equal(incomingMessageId(data),'18446744073709551615');
assert.equal(incomingMessageId({item_list:data.item_list}),'9007199254740993');
assert.equal(data.item_list[0].ref_msg.svr_id,'-9007199254740993');
assert.equal(data.item_list[0].text_item.text,'"svr_id":881');
assert.equal(data.seq,10);
assert.equal(incomingMessageId({message_id:{},item_list:data.item_list}),null);
assert.equal(incomingMessageId({message_id:9007199254740993}),null);
assert.equal(incomingMessageId({message_id:'0',item_list:[{msg_id:'0'},{msg_id:' item ' }]}),'item');
assert.throws(()=>parseWeChatResponse('{"svr_id":007}'));
console.log('OK: exact wire IDs including item fallback, no changes to quoted JSON in user text');

const off=fixture(false,true);
assert.equal(off.quoteCache,false);
assert.deepEqual(incomingQuote(off,dm('later',inline('secret')),at),{});
assert.equal(off.quoteIndex,undefined);
assert.equal(off.lastQuote,undefined);
const bare=fixture();
assert.equal(cached(bare,'100').quoteStage,'id_only');
assert.equal(bare.quoteIndex,undefined);
assert.deepEqual(incomingQuote(bare,dm('new',inline('short')) ,at),{quote:'short',quoteStage:'inline'});
assert.deepEqual(incomingQuote(bare,dm('new',{message_item:{text_item:{text:'no type'}}}),at),{quote:'no type',quoteStage:'inline'});
assert.deepEqual(incomingQuote(bare,dm('new',{...inline('  '),title:' title '}),at),{quote:'title',quoteStage:'summary'});
assert.equal(incomingQuote(bare,dm('new',inline('x'.repeat(499)+'😀')),at).quote.length,499);
for(const shape of [{type:2},{type:3},{type:4},{image_item:{}},{voice_item:{text:'item'}},{file_item:{file_name:'item'}},{type:5}]){
 const result=incomingQuote(bare,dm('new',{title:'do not expose',message_item:shape}),at);
 assert.deepEqual(result,{quoteStage:'non_text'})
}
assert.deepEqual(incomingQuote(bare,dm('new',{}),at),{quoteStage:'unavailable'});
for(const stamp of [undefined,at-1000,at+1]){
 assert.deepEqual(incomingQuote(bare,dm('new',inline('old'),{create_time_ms:stamp}),at),{})
}
assert.deepEqual(incomingQuote(bare,dm('new',null,{item_list:[{type:2,ref_msg:inline('on a photo')},{type:1,text_item:{text:'new'}}]}),at),
 {quote:'on a photo',quoteStage:'inline'});
console.log('OK: opt-in, owner text, title fallback, reference on non-text item, media and stale data excluded');

const text='prefix 🎯 x end start x end second end private tail';
const selected='start x end second end';
const p={start:'start',end:'end',startindex:0,endindex:1,quotemd5:sum(selected)};
const pick=partial_text=>incomingQuote(bare,dm('new',{...inline(text),title:'private',partial_text}),at);
assert.deepEqual(pick(p),{quoteStage:'selected',quote:selected});
assert.equal(pick({...p,quotemd5:sum('start x end')}).quote,'start x end');
assert.equal(pick({...p,start:'🎯',quotemd5:sum('🎯 x end start x end').toUpperCase()}).quote,'🎯 x end start x end');
assert.equal(pick({...p,end:'private',endindex:0,quotemd5:''}).quote,selected+' private');
for(const invalid of [false,{},'unknown',{...p,startindex:1e8},{...p,endindex:-1},{...p,quotemd5:sum('wrong')},
 {...p,quotemd5:''},{...p,quotemd5:5},{...p,end:''},{...p,startindex:0.5}]){
 assert.deepEqual(pick(invalid),{quoteStage:'partial_unavailable'})
}
console.log('OK: partial text for both occurrence conventions, no surrounding content on failure');

const s=fixture(true,true);
const original=dm('first text',null,{message_id:'9007199254740992'});
original.item_list[0].msg_id='other-id';
const pending=incomingQuote(s,original,at);
assert.equal(cached(s,'9007199254740993').quoteStage,'cache_miss');
assert.equal(cached(s,'other-id').quoteFrom,'owner');
assert.equal(cached(s,'9007199254740992',{session_id:'other'}).quoteStage,'cache_miss');
assert.equal(cached(s,'9007199254740992').quote,'first text');
assert.equal(incomingQuote(s,dm('ask',{message_item:{msg_id:'other-id'}}),at).quote,'first text');
assert.equal(incomingQuote(s,dm('ask',{message_item:{msg_id:'other-id'},svr_id:'unknown'}),at).quote,undefined);
rememberQuoteReply(s,pending,text,'9007199254740993',at);
assert.deepEqual(s.lastQuoteReply,{stage:'stored',at});
assert.equal(cached(s,'9007199254740993').quoteFrom,'dot');
assert.equal(cached(s,'9007199254740993').quote,text);
assert.equal(incomingQuote(s,dm('ask',{partial_text:p,svr_id:'9007199254740993'}),at).quote,selected);
assert.deepEqual(s.lastQuote,{at,stage:'selected'});
assert.equal(incomingQuote(s,dm('ask',{svr_id:'9007199254740993',...inline('newer')}),at).quote,'newer');
rememberQuoteReply(s,pending,'missing id',undefined,at);
assert.deepEqual(s.lastQuoteReply,{stage:'no_id',at});
assert.ok(!JSON.stringify(s.quoteIndex).includes('missing id'));
rememberQuoteReply(s,pending,'different text','9007199254740992',at);
assert.deepEqual(s.lastQuoteReply,{at,stage:'collision'});
assert.equal(cached(s,'9007199254740992').quoteStage,'cache_miss');
assert.deepEqual(s.lastQuote,{at,stage:'cache_miss',detail:'collision'});
for(const [key,value] of [['owner','else'],['generation','another'],['bot','otherbot']]){
 const different=structuredClone(s);
 different.login[key]=value;
 assert.equal(cached(different,'9007199254740993').quoteStage,'cache_miss')
}
console.log('OK: reply ID only after acceptance, binding and session isolation, exact direction or collision miss');

// Synthetic replay of Tencent/openclaw-weixin#222, comment 5095807090.
// Both owner and bot quotations may have only a type-0 shell and msg_id.
const replay=fixture(true,true);
const first=parseWeChatResponse(`{"message_id":18446744073709551614,"session_id":"current","create_time_ms":${at},"item_list":[{"type":1,"text_item":{"text":"owner-private"}}]}`);
const record=incomingQuote(replay,first,at);
const ack=parseWeChatResponse('{"ret":0,"message_id":18446744073709551615}');
rememberQuoteReply(replay,record,'bot-private',ack.message_id,at);
const shell=(msg_id,type=0)=>({message_item:{type,create_time_ms:at,update_time_ms:at,
 is_completed:true,msg_id,button_item_list:[],at_bot_username_list:[]}});
const inspect=(ref,state=replay)=>incomingQuote(state,dm('which?',ref),at);
for(const [id,who] of [[first.message_id,'owner'],[ack.message_id,'dot']]){
 const expected=who==='owner'?'owner-private':'bot-private';
 for(const ref of [shell(id),shell(id,'0'),shell(id,8),{...shell(id),svr_id:'0'},
   {...shell(undefined),svr_id:id},{...shell(undefined),message_id:id},{...shell(undefined),msg_id:id},
   {...shell(id),title:'summary only'}]){
  const result=inspect(ref);
  assert.equal(result.quote,expected);
  assert.equal(result.quoteFrom,who);
  assert.equal(result.quoteStage,'cached');
  assert.deepEqual(replay.lastQuote,{at,stage:'cached',detail:'placeholder'});
  assert.equal(result.detail,undefined)
 }
}
assert.equal(inspect(shell(ack.message_id),bare).quoteStage,'id_only');
assert.equal(inspect(shell(undefined,8)).quoteStage,'unavailable');
assert.deepEqual(replay.lastQuote,{at,stage:'unavailable',detail:'placeholder'});
assert.equal(inspect({...shell('absent'),title:'short summary'}).quoteStage,'summary');
assert.equal(inspect({...shell(first.message_id),svr_id:'absent'}).quoteStage,'cache_miss');
assert.equal(inspect({...shell(first.message_id),svr_id:'not a valid id'}).quote,undefined);
assert.deepEqual(replay.lastQuote,{at,stage:'unavailable',detail:'invalid_id'});
for(const type of [0,'0','1']){
 assert.equal(inspect({message_item:{type,text_item:{text:'inline body'}}}).quote,'inline body')
}
assert.ok(!JSON.stringify([replay.lastQuote,replay.lastQuoteReply]).match(/private|1844674407370955161|current/));
console.log('OK: type 0 and 8 placeholders, exact uint64 in both directions, no time or secondary ID guessing');

const multiple=(...refs)=>incomingQuote(bare,dm('test',null,{item_list:refs.map((ref_msg,i)=>i?
 {type:1,text_item:{text:'new'},ref_msg}:{type:8,ref_msg})}),at);
const full={...inline(text),svr_id:'target'};
const subset={...shell('target'),partial_text:p};
assert.equal(multiple({},full).quote,text);
assert.equal(multiple(shell(undefined,8),full).quote,text);
assert.equal(multiple(subset,full).quote,selected);
assert.equal(multiple(full,subset).quote,selected);
assert.deepEqual(bare.lastQuote,{at,stage:'selected',detail:'combined'});
assert.equal(multiple(full,{...subset,partial_text:{}}).quoteStage,'partial_unavailable');
for(const other of [shell('other'),{...inline('other'),svr_id:'target'},inline('unrelated'),{partial_text:p}]){
 assert.deepEqual(multiple(full,other),{quoteStage:'ambiguous'});
 assert.deepEqual(multiple(other,full),{quoteStage:'ambiguous'})
}
assert.deepEqual(multiple(subset,{...subset,partial_text:{...p,endindex:2}},full),{quoteStage:'ambiguous'});
for(const [item,detail] of [[{type:2},'media'],[{type:'3'},'media'],[{type:0,image_item:{}},'media'],
 [{type:8,file_item:{}},'media'],[{type:0,voice_item:{text:'transcript'}},'media'],
 [{type:11},'tool'],[{type:1,tool_call_result_item:{}},'tool'],[{type:12},'tool'],
 [{type:7},'unknown'],[{type:8,other_item:{}},'unknown']]){
 const ref={message_item:{...item,msg_id:first.message_id,text_item:{text:'hidden'}},title:'private'};
 const blocked=inspect(ref);
 assert.equal(blocked.quote,undefined);
 assert.deepEqual(replay.lastQuote,{at,stage:'non_text',detail});
 assert.deepEqual(multiple(full,ref),{quoteStage:'non_text'})
}
console.log('OK: duplicate references retain selections, divergent targets and quoted media never leak text');

const long=fixture(true,true);
incomingQuote(long,dm('start end'+'x'.repeat(600),null,{message_id:'long'}),at);
const longRef={...shell('long'),partial_text:{start:'start',end:'end',startindex:0,endindex:0}};
assert.equal(inspect(longRef,long).quoteStage,'partial_unavailable');
assert.equal(long.lastQuote.detail,'truncated');
longRef.partial_text.quotemd5=sum('start end');
assert.equal(inspect(longRef,long).quote,'start end');
const sidecar=dm('ask',null,{message_id:'one',item_list:[{type:8,ref_msg:shell('long')},{type:1,text_item:{text:'one body'}}]});
const mixedRef=incomingQuote(long,sidecar,at);
assert.equal(mixedRef.quoteStage,'cached');
assert.equal(cached(long,'one').quote,'one body');
assert.equal(cached(long,'one').quoteFrom,'owner');
console.log('OK: no unverified selection from truncated cache, empty sidecar excludes quoted text from index');

const privacy=fixture(true,true);
const initial=dm('A'.repeat(499)+'😀tail',null,{message_id:'cap'});
const item=incomingQuote(privacy,initial,at);
assert.equal(cached(privacy,'cap').quote.length,499);
const old=cached(privacy,'cap');
privacy.inbox.push(old,item);
for(const field of ['images','document','voice','audio','documentIssue']){
 rememberQuoteReply(privacy,{...item,[field]:true},'secret reply','55',at)
}
incomingQuote(privacy,dm('skip',null,{item_list:[{type:3,voice_item:{text:'secret voice'}}]}),at);
incomingQuote(privacy,dm('skip',null,{item_list:[{type:4,file_item:{file_name:'secret.pdf'}},{type:1,text_item:{text:'secret caption'}}]}),at);
for(const list of [[{type:1,text_item:{text:'secret body'},voice_item:{}}],
 [{type:1,text_item:{text:'secret question'}},{type:3,voice_item:{text:'secret audio'}}]]){
 const mixed=incomingQuote(privacy,dm('skip',null,{item_list:list}),at);
 assert.equal(mixed.quoteSession,undefined);
}
assert.ok(!JSON.stringify(privacy.quoteIndex).includes('secret'));
configureQuotes(privacy,true,false,at);
assert.equal(privacy.quoteIndex,undefined);
assert.equal(old.quote,undefined);
assert.equal(old.quoteFrom,undefined);
assert.equal(item.quoteSession,undefined);
configureQuotes(privacy,true,true,at+1);
rememberQuoteReply(privacy,item,'new attempt','56',at+5);
assert.equal(privacy.quoteIndex,undefined);
assert.equal(cached(privacy,'cap',{},at+5).quoteStage,'cache_miss');
configureQuotes(privacy,false,true,at+7);
assert.equal(privacy.lastQuote,undefined);
assert.equal(privacy.lastQuoteReply,undefined);
console.log('OK: disable purges cached pending text, no transcripts, attachments or replies from revoked requests');

const bounded=fixture(true,true);
for(let i=0;i<40;i++)incomingQuote(bounded,dm('recent '+i,null,{message_id:'id-'+i}),at);
assert.equal(bounded.quoteIndex.rows.length,32);
assert.equal(cached(bounded,'id-0').quoteStage,'cache_miss');
const late=cached(bounded,'id-39',{},at+ttl-1);
assert.equal(late.quote,'recent 39');
bounded.inbox.push(late);
pruneQuotes(bounded,at+ttl);
assert.equal(late.quote,undefined);
assert.equal(cached(bounded,'id-39',{},at+ttl).quoteStage,'cache_miss');
bounded.paused=true;
configureQuotes(bounded,true,true,at+ttl,true);
assert.equal(bounded.quoteIndex,undefined);
assert.equal(bounded.lastQuote,undefined);
assert.equal(late.quoteSession,undefined);
console.log('OK: 32-record bound, 24 h expiry for cached and pending excerpts, pause clears the index');

// Both levels can carry create_time_ms (Tencent/openclaw-weixin types.ts).
// Only new outer items qualify. Quoted originals and update times are irrelevant.
const timed=fixture(true,true);
const timedDM=(id,parts,stamp=undefined)=>dm('',null,{message_id:id,item_list:parts,create_time_ms:stamp});
const word=(value,ms,extra={})=>({type:1,create_time_ms:ms,text_item:{text:value},...extra});
const timedSource=timedDM('t1',[word('timed original',at-900)]);
const timedAsk=timedDM('t2',[word('timed question',at-100,{ref_msg:shell('t1')})]);
const eligible=incomingQuote(timed,timedSource,at);
assert.equal(eligible.quoteSession,'current');
assert.equal(timed.quoteIndex.rows[0].at,at-900);
assert.equal(incomingQuote(timed,timedAsk,at).quote,'timed original');
assert.equal(timedAsk.create_time_ms,undefined);
assert.equal(timedSource.create_time_ms,undefined);
assert.deepEqual(timed.lastQuote,{at,stage:'cached',detail:'placeholder'});
const preview=word('question',at-20,{ref_msg:{message_item:word('quoted words',at-9900)}});
assert.equal(incomingQuote(timed,timedDM('t3',[preview]),at).quote,'quoted words');
const beforeRejected=structuredClone(timed);
for(const stamp of [null,at+1,at-1000,'1800000099900',NaN,at-1.25]){
 assert.deepEqual(incomingQuote(timed,timedDM('rejected',[preview],stamp),at),{});
}
for(const stamp of [undefined,null,at+1,at-1000,'1800000099900',NaN,at-1.25]){
 const invalid={...preview,create_time_ms:stamp,update_time_ms:at-1};
 assert.deepEqual(incomingQuote(timed,timedDM('bad-first',[invalid,preview]),at),{});
 assert.deepEqual(incomingQuote(timed,timedDM('bad-last',[preview,invalid]),at),{});
 assert.deepEqual(incomingQuote(timed,timedDM('no-nested-fallback',[invalid]),at),{});
}
assert.deepEqual(timed,beforeRejected);
const aged=fixture(true,true);
aged.quoteSince=aged.quoteCacheSince=at-2*ttl;
assert.deepEqual(incomingQuote(aged,timedDM('stale',[{...preview,create_time_ms:at-ttl}]),at),{});
assert.equal(aged.lastQuote,undefined);
assert.equal(aged.quoteIndex,undefined);
const cacheLater=fixture(true,false);
configureQuotes(cacheLater,true,true,at-300);
assert.deepEqual(incomingQuote(cacheLater,timedSource,at),{});
assert.equal(cacheLater.quoteIndex,undefined);
assert.equal(incomingQuote(cacheLater,timedAsk,at).quoteStage,'cache_miss');
console.log('OK: item-only creation times respect consent, expiry and validity without changing the enclosing DM');

// A standard WeixinMessage has an array of items and an optional envelope ID.
// Only that exact envelope ID can represent the combined display body.
const joined=fixture(true,true);
const fragments=[word('first',at-200,{msg_id:'part-a'}),word('second',at-750,{msg_id:'part-b'})];
const joinedPending=incomingQuote(joined,timedDM('v1:18446744073709551614',fragments),at);
assert.equal(joined.quoteIndex.rows[0].at,at-750);
assert.equal(joined.quoteIndex.rows.length,1);
assert.deepEqual(joined.quoteIndex.rows[0].ids,['v1:18446744073709551614']);
const whole=cached(joined,'v1:18446744073709551614');
assert.equal(whole.quote,'first\nsecond');
assert.equal(whole.quoteFrom,'owner');
for(const id of ['part-a','part-b','18446744073709551614']){
 assert.equal(cached(joined,id).quoteStage,'cache_miss');
}
const partialJoined=inspect({svr_id:'v1:18446744073709551614',title:'do not leak',
 partial_text:{start:'first',end:'second',startindex:0,endindex:0,quotemd5:sum('first\nsecond')}},joined);
assert.equal(partialJoined.quote,undefined);
assert.equal(partialJoined.quoteStage,'partial_unavailable');
assert.equal(joined.lastQuote.detail,'multipart');
rememberQuoteReply(joined,joinedPending,'reply to both','bot-target',at);
assert.equal(cached(joined,'bot-target').quote,'reply to both');
const withoutId=fixture(true,true);
incomingQuote(withoutId,timedDM(undefined,fragments),at);
assert.equal(withoutId.quoteIndex,undefined);
for(const extra of [{type:2,image_item:{}},{type:4,file_item:{}},{type:3,voice_item:{}},
 {type:1,text_item:{text:'not plain'},image_item:{}},{type:11,tool_call_start_item:{}}]){
 const mixed=incomingQuote(withoutId,timedDM('blocked',[...fragments,extra],at),at);
 assert.equal(mixed.quoteSession,undefined);
 assert.equal(withoutId.quoteIndex,undefined)
}
console.log('OK: multi-part text uses the envelope ID only and never reveals a selection or mixed media');

// Empty rows may accompany a text message. Never index their IDs or payloads.
for (const empty of [{type:0,msg_id:'shell'}, {type:1,msg_id:'shell',text_item:{text:'  '}},{type:1,text_item:{text:''}}]) {
 const ctx=fixture(true,true);
 const target=dm('visible',null,{message_id:'whole'});
 target.item_list[0].msg_id='content';
 target.item_list.unshift(empty);
 const ask=incomingQuote(ctx,target,at);
 assert.equal(cached(ctx,'whole').quote,'visible');
 assert.equal(cached(ctx,'content').quote,'visible');
 assert.equal(cached(ctx,'shell').quoteStage,'cache_miss');
 rememberQuoteReply(ctx,ask,'answer','reply-id',at);
 assert.equal(cached(ctx,'reply-id').quote,'answer')
}
for (const extra of [{type:0,image_item:{}},{type:1,text_item:{text:''},voice_item:{}},
 {type:0,text_item:{text:'hidden'}},{type:8},{type:0,unknown_item:{}},null]){
 const ctx=fixture(true,true);
 const target=dm('visible',null,{message_id:'mixed'});
 target.item_list.push(extra);
 incomingQuote(ctx,target,at);
 assert.equal(ctx.quoteIndex,undefined)
}
console.log('OK: ignore only empty text and neutral shells, never data or IDs from other items');

const aliases=fixture(true,true);
for(const id of ['first-id','second-id','third-id']){
 const target=dm('word '+id,null,{message_id:id});
 target.item_list[0].msg_id='reused-item-id';
 incomingQuote(aliases,target,at)
}
assert.equal(cached(aliases,'reused-item-id').quoteStage,'cache_miss');
assert.equal(aliases.lastQuote.detail,'collision');
for(const id of ['first-id','second-id','third-id'])assert.equal(cached(aliases,id).quote,'word '+id);
const emptyState=fixture(true,true);
assert.equal(cached(emptyState,'missing').quoteStage,'cache_miss');
assert.equal(emptyState.lastQuote.lookup,'empty');
assert.equal(cached(emptyState,'missing',{session_id:'new-session'}).quoteStage,'cache_miss');
assert.equal(emptyState.lastQuote.lookup,'no_session_rows');
assert.equal(cached(emptyState,'missing').quoteStage,'cache_miss');
assert.equal(emptyState.lastQuote.lookup,'unknown_id');
assert.doesNotMatch(JSON.stringify(emptyState.lastQuote),/missing|new-session|follow up/);
console.log('OK: reused item IDs never shadow distinct envelope IDs, redacted miss diagnostics');
