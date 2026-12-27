// Only fresh, authenticated owner DMs reach this module. No network, search
// or chat-history API. ID-only quotes can opt into a bounded text index inside
// the Site's existing encrypted binding. Protocol and selected-text fields:
// https://github.com/Tencent/openclaw-weixin/blob/main/docs/quote-cache_zh_CN.md
// https://github.com/Tencent/openclaw-weixin/blob/main/src/api/types.ts
// https://github.com/Tencent/openclaw-weixin/blob/main/src/messaging/partial-quote.ts
import {createHash as quoteDigest} from 'node:crypto';

const quoteLife=86400000, quoteMax=32, quoteChars=500;

// JSON numbers can exceed the safe integer range. These exact keys and the
// terminating delimiter distinguish wire integers from escaped message text.
export function parseWeChatResponse(raw){
 return JSON.parse(raw.replace(/("(?:message_id|msg_id|svr_id)"\s*:\s*)(0|-?[1-9]\d*)(?=\s*[,}])/g,'$1"$2"'));
}

function quoteId(id){
 return typeof id==='string'&&/^[A-Za-z0-9_-][A-Za-z0-9_.:-]{0,127}$/.test(id)&&!/^0+$/.test(id)?id:null
}

export function incomingMessageId(m){
 if(m?.message_id!=null&&m.message_id!=='')return quoteId(m.message_id);
 return Array.isArray(m?.item_list)?quoteId(m.item_list.find(i=>i?.msg_id)?.msg_id):null
}

function quoteScope(s){
 return s.who&&s.login?.generation&&s.login.owner&&
  JSON.stringify([s.who,s.login.generation,s.login.owner,s.login.bot??null])
}

function quoteSession(m){
 const key=m.session_id??'';
 return typeof key==='string'&&key.length<=256?key:null
}

function quoteExcerpt(raw){
 return raw.slice(0,quoteChars).replace(/[\uD800-\uDBFF]$/,'')
}

function quoteForget(m){
 delete m.quote;delete m.quoteRecord;delete m.quoteFrom;delete m.quoteStage
}

export function pruneQuotes(s,at){
 const scope=quoteScope(s);
 if(!s.quoteCache||!s.quote||!scope||s.paused||s.quoteIndex?.scope!==scope){
  delete s.quoteIndex;
  delete s.lastQuoteReply
 }else{
  s.quoteIndex.rows=s.quoteIndex.rows.filter(r=>r.at>at-quoteLife&&r.at<=at).slice(-quoteMax)
 }
 const records=new Set(s.quoteIndex?.rows.map(r=>r.key));
 for(const m of s.inbox){
  if(!s.quote||s.paused)quoteForget(m);
  if(m.quoteRecord&&!records.has(m.quoteRecord)){
   quoteForget(m);
   if(s.quote&&s.quoteCache&&!s.paused)m.quoteStage='cache_miss'
  }
  if(!s.quoteCache||!s.quote||s.paused||m.quoteScope!==scope){
   delete m.quoteSession;delete m.quoteScope
  }
 }
}

export function configureQuotes(s,quote,cache,at,reset=false){
 if(quote&&(!s.quote||reset))s.quoteSince=at;
 if(!quote)delete s.quoteSince;
 if(!quote||reset||s.quoteCache&&!cache)delete s.lastQuote;
 cache=quote&&cache;
 if(cache&&(!s.quoteCache||reset))s.quoteCacheSince=at;
 if(!cache)delete s.quoteCacheSince;
 if(reset)delete s.quoteIndex;
 s.quote=quote;s.quoteCache=cache;
 pruneQuotes(s,at)
}

// Retain collision markers instead of picking a direction by recency.
function quoteStore(s,session,ids,raw,from,created,at){
 const scope=quoteScope(s);
 if(!scope||session===null||!ids.length||!s.quoteCache||!s.quote||s.paused||
    !Number.isSafeInteger(created)||created<=at-quoteLife||created>at||
    typeof raw!=='string'||!raw.trim())return;
 const snippet=quoteExcerpt(raw);
 if(!snippet.trim())return;
 if(s.quoteIndex?.scope!==scope)s.quoteIndex={scope,rows:[]};
 const rows=s.quoteIndex.rows;
 const conflicts=rows.filter(r=>r.session===session&&r.ids.some(id=>ids.includes(id)));
 for(const row of conflicts){
  delete row.from;delete row.text;delete row.key;row.at=at
 }
 if(!conflicts.length)rows.push({key:crypto.randomUUID(),session,ids,at:created,from,text:snippet});
 if(rows.length>quoteMax)rows.splice(0,rows.length-quoteMax)
}

// WeChat occurrence numbers index repeated boundary strings. Check both forms
// of the end occurrence against the protocol checksum. On ambiguity or a bad
// checksum, never reveal the surrounding text. MD5 is used only to match the
// wire format, never as an authorization check.
function quoteSelection(text,p){
 const {start,end,startindex:a,endindex:b,quotemd5:sum}=p;
 if(!text||text.length>65536||![start,end].every(x=>typeof x==='string'&&x&&x.length<=500)||
    ![a,b].every(i=>Number.isSafeInteger(i)&&i>=0&&i<text.length)||
    (sum!=null&&(typeof sum!=='string'||sum&&!/^[\da-f]{32}$/i.test(sum))))return null;
 const locate=(anchor,n,from)=>{
  for(let i=0;i<=n;i++){
   const at=text.indexOf(anchor,from);
   if(at<0||i===n)return at;
   from=at+anchor.length
  }
 };
 const left=locate(start,a,0);
 if(left<0)return null;
 const verified=new Set();
 for(const offset of [0,left+start.length]){
  const right=locate(end,b,offset);
  if(right<left||right+end.length<left+start.length)continue;
  const segment=text.slice(left,right+end.length);
  if(!segment.trim())continue;
  if(sum){
   try{if(quoteDigest('md5').update(segment,'utf8').digest('hex')!==sum.toLowerCase())continue}
   catch{return null}
  }
  verified.add(segment)
 }
 return verified.size===1?verified.values().next().value:null
}

function quoteResolve(s,m,ref,at){
 const item=ref.message_item;
 if(item&&(item.type!=null&&item.type!==1||item.image_item||item.voice_item||item.file_item||
    item.video_item||item.tool_call_start_item||item.tool_call_result_item))return {quoteStage:'non_text'};
 const raw=item?.text_item?.text;
 const inline=typeof raw==='string'&&raw.trim()?raw:null;
 const title=typeof ref.title==='string'&&ref.title.trim()?ref.title.trim():null;
 const id=ref.svr_id==null||ref.svr_id===''?quoteId(item?.msg_id):quoteId(ref.svr_id);
 const session=quoteSession(m);
 const enabled=s.quoteCache&&m.create_time_ms>s.quoteCacheSince&&m.create_time_ms>at-quoteLife;
 let row;
 if(!inline&&enabled&&id&&session!==null&&s.quoteIndex&&s.quoteIndex.scope===quoteScope(s)){
  row=s.quoteIndex.rows.find(r=>r.key&&r.session===session&&r.ids.includes(id)&&r.at>at-quoteLife&&r.at<=at)
 }
 let value=inline||row?.text;
 let stage=inline?'inline':'cached';
 if(ref.partial_text!=null){
  value=quoteSelection(value,ref.partial_text);
  if(!value)return {quoteStage:'partial_unavailable'};
  stage='selected'
 }else if(!value&&title){value=title;stage='summary'}
 if(!value)return {quoteStage:id?(enabled?'cache_miss':'id_only'):'unavailable'};
 return {quote:quoteExcerpt(value.trim()),quoteStage:stage,...(row?{quoteFrom:row.from,quoteRecord:row.key}:{})}
}

// The parent verifies ownership, private chat, duplicate IDs and eligibility.
// Index each individual text before caption grouping. No attachment names,
// transcripts, quoted contents or notification text are added to this index.
export function incomingQuote(s,m,at){
 if(!s.quote||!Number.isSafeInteger(s.quoteSince)||s.paused||!quoteScope(s)||!Number.isSafeInteger(m.create_time_ms)||
    m.create_time_ms<=s.quoteSince||m.create_time_ms>at)return {};
 const ref=m.item_list.find(i=>i?.ref_msg)?.ref_msg;
 const fields=ref?quoteResolve(s,m,ref,at):{};
 if(ref)s.lastQuote={at,stage:fields.quoteStage};
 const session=quoteSession(m);
 if(s.quoteCache&&m.create_time_ms>s.quoteCacheSince&&m.create_time_ms>at-quoteLife&&session!==null&&m.item_list.length===1){
  const part=m.item_list[0];
  if(part?.type===1&&!part.image_item&&!part.voice_item&&!part.file_item&&!part.video_item&&
    !part.tool_call_start_item&&!part.tool_call_result_item&&typeof part.text_item?.text==='string'&&part.text_item.text.trim()){
   const ids=[...new Set([quoteId(m.message_id),quoteId(part.msg_id)].filter(Boolean))];
   quoteStore(s,session,ids,part.text_item.text,'owner',m.create_time_ms,at);
   fields.quoteSession=session;fields.quoteScope=quoteScope(s)
  }
 }
 return fields
}

// Only successful plain-text replies may supply an acknowledged server ID.
// Neither an incoming ID nor a client-generated identifier is a substitute.
export function rememberQuoteReply(s,m,text,serverId,at){
 if(!s.quote||!s.quoteCache||s.paused||typeof m.quoteSession!=='string'||
    m.quoteScope!==quoteScope(s)||m.images||m.document||m.documentIssue||m.voice||m.audio)return;
 const key=quoteId(serverId);
 if(key)quoteStore(s,m.quoteSession,[key],text,'dot',at,at);
 s.lastQuoteReply={at,stage:key?'stored':'no_id'}
}
