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
assert.equal(cached(s,'9007199254740992').quoteStage,'cache_miss');
for(const [key,value] of [['owner','else'],['generation','another'],['bot','otherbot']]){
 const different=structuredClone(s);
 different.login[key]=value;
 assert.equal(cached(different,'9007199254740993').quoteStage,'cache_miss')
}
console.log('OK: reply ID only after acceptance, binding and session isolation, exact direction or collision miss');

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
