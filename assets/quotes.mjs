// Only fresh, authenticated owner DMs reach this module. No network, search
// or chat-history API. ID-only quotes can opt into a bounded text index inside
// the Site's existing encrypted binding. Protocol and selected-text fields:
// https://github.com/Tencent/openclaw-weixin/blob/main/docs/quote-cache_zh_CN.md
// https://github.com/Tencent/openclaw-weixin/blob/main/src/api/types.ts
// https://github.com/Tencent/openclaw-weixin/blob/main/src/messaging/partial-quote.ts
// Observed empty quote envelopes, including type 0 with only a nested msg_id:
// https://github.com/Tencent/openclaw-weixin/issues/222#issuecomment-5095807090
// https://github.com/Tencent/openclaw-weixin/issues/23
import {createHash as quoteDigest} from 'node:crypto';

const quoteLife=86400000, quoteMax=32, quoteChars=500;

// JSON numbers can exceed the safe integer range. These exact keys and the
// terminating delimiter distinguish wire integers from escaped message text.
export function parseWeChatResponse(raw){
 return JSON.parse(raw.replace(/("(?:message_id|msg_id|svr_id)"\s*:\s*)(0|-?[1-9]\d*)(?=\s*[,}])/g,'$1"$2"'));
}

function quoteId(id){
 if(typeof id!=='string')return null;
 const value=id.trim();
 return /^[A-Za-z0-9_-][A-Za-z0-9_.:-]{0,127}$/.test(value)&&!/^-?0+$/.test(value)?value:null
}

function quoteMissingId(id){
 return id==null||id===0||typeof id==='string'&&['','0'].includes(id.trim())
}

export function incomingMessageId(m){
 if(!quoteMissingId(m?.message_id))return quoteId(m.message_id);
 return Array.isArray(m?.item_list)?quoteId(m.item_list.find(i=>!quoteMissingId(i?.msg_id))?.msg_id):null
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
function quoteStore(s,session,ids,raw,from,created,at,multipart=false){
 const scope=quoteScope(s);
 if(!scope||session===null||!ids.length||!s.quoteCache||!s.quote||s.paused||
    !Number.isSafeInteger(created)||created<=at-quoteLife||created>at||
    typeof raw!=='string'||!raw.trim())return;
 const snippet=quoteExcerpt(raw);
 if(!snippet.trim())return;
 if(s.quoteIndex?.scope!==scope)s.quoteIndex={scope,rows:[]};
 const rows=s.quoteIndex.rows;
 // An item ID may be repeated under different, unique envelope IDs.
 // Retire only ambiguous IDs. Rotate affected keys to invalidate any
 // pending excerpt that could have been resolved through an ambiguous ID.
 const reused=ids.filter(id=>rows.some(r=>r.session===session&&r.ids.includes(id)));
 if(reused.length){
  for(let i=rows.length-1;i>=0;i--){
   const r=rows[i];
   if(r.session!==session||!r.ids.some(id=>reused.includes(id)))continue;
   r.ids=r.ids.filter(id=>!reused.includes(id));
   if(!r.ids.length)rows.splice(i,1);
   else if(r.key)r.key=crypto.randomUUID()
  }
  rows.push({session,ids:reused,at});
  ids=ids.filter(id=>!reused.includes(id));
  if(!ids.length)return 'collision'
 }
 rows.push({key:crypto.randomUUID(),session,ids,at:created,from,text:snippet,truncated:snippet.length<raw.length,
  ...(multipart?{multipart:true}:{})});
 if(rows.length>quoteMax)rows.splice(0,rows.length-quoteMax);
 return 'stored'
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

// MessageItemType.NONE (0) is a placeholder. It does not cancel the
// enclosing RefMessage's server ID, title or selection. Actual media, tool
// output and unrecognized payloads must never become a text excerpt.
function quoteKind(item){
 if(item==null)return 'empty';
 if(typeof item!=='object'||Array.isArray(item))return 'unknown';
 const type=typeof item.type==='number'?String(item.type):item.type??'';
 if(['2','3','4','5'].includes(type)||item.image_item!=null||item.voice_item!=null||
    item.file_item!=null||item.video_item!=null)return 'media';
 if(['11','12'].includes(type)||item.tool_call_start_item!=null||item.tool_call_result_item!=null)return 'tool';
 if(Object.keys(item).some(k=>k.endsWith('_item')&&k!=='text_item'&&item[k]!=null))return 'unknown';
 if(type==='1')return 'text';
 return ['','0','8'].includes(type)?'empty':'unknown'
}

// All reference-bearing parts of one inbound message must agree. Ignore
// empty shells, but carry selection constraints across duplicate references.
// Never pick the first readable item when it could expose another quote.
function quoteReference(parts){
 let target,seen=false,placeholder=false;
 for(const part of parts){
  const ref=part?.ref_msg;
  if(!ref)continue;
  seen=true;
  const item=ref.message_item,kind=quoteKind(item);
  if(kind!=='empty'&&kind!=='text')return {quoteStage:'non_text',detail:kind};
  placeholder||=kind==='empty'&&item!=null;
  const legacy=quoteMissingId(ref.svr_id);
  // An explicitly supplied primary ID always wins, even on a cache miss.
  // Only inspect IDs inside ref_msg, never the current message's own ID.
  const wireId=[ref.svr_id,item?.msg_id,ref.message_id,ref.msg_id].find(x=>!quoteMissingId(x));
  const id=quoteId(wireId);
  const raw=item?.text_item?.text;
  const inline=typeof raw==='string'&&raw.trim()?raw:null;
  const title=typeof ref.title==='string'&&ref.title.trim()?ref.title.trim():null;
  const partial=ref.partial_text;
  if(!inline&&!title&&partial==null&&wireId===undefined)continue;
  if(!target){
   const detail=wireId!==undefined&&!id?'invalid_id':placeholder?'placeholder':legacy&&id?'legacy_id':undefined;
   target={id,inline,title,partial,detail};
   continue
  }
  const same=id?target.id===id:!target.id&&inline===target.inline&&(inline||title&&title===target.title);
  if(!same||inline&&target.inline&&inline!==target.inline||title&&target.title&&title!==target.title||
     partial!=null&&target.partial!=null&&['start','end','startindex','endindex','quotemd5'].some(k=>partial[k]!==target.partial[k]))
   return {quoteStage:'ambiguous'};
  target.inline??=inline;target.title??=title;target.partial??=partial;target.detail='combined'
 }
 return target||(seen?{quoteStage:'unavailable',detail:placeholder?'placeholder':undefined}:null)
}

function quoteResolve(s,m,ref,at,enabled){
 if(ref.quoteStage)return ref;
 const {id,inline,title,partial,detail}=ref;
 const session=quoteSession(m);
 let row;
 if(!inline&&enabled&&id&&session!==null&&s.quoteIndex&&s.quoteIndex.scope===quoteScope(s)){
  row=s.quoteIndex.rows.find(r=>r.session===session&&r.ids.includes(id)&&r.at>at-quoteLife&&r.at<=at)
 }
 let value=inline||(row?.key&&row.text);
 let stage=inline?'inline':'cached';
 if(partial!=null){
  // A separator inserted for display cannot establish a selection boundary.
  if(row?.multipart)return {quoteStage:'partial_unavailable',detail:'multipart'};
  // A missing suffix might contain a second interpretation of the
  // boundary index. With an incomplete source require a matching checksum.
  if(row&&row.truncated!==false&&row.text?.length>=quoteChars-1&&!partial.quotemd5)
   return {quoteStage:'partial_unavailable',detail:'truncated'};
  value=quoteSelection(value,partial);
  if(!value)return {quoteStage:'partial_unavailable',detail:row?.key||inline?'selection':'missing_source'};
  stage='selected'
 }else if(!value&&title){value=title;stage='summary'}
 if(!value){
  const miss={quoteStage:id?(enabled?'cache_miss':'id_only'):'unavailable',
   detail:row?'collision':session===null?'invalid_session':detail};
  if(id&&enabled&&!row&&session!==null){
   const records=s.quoteIndex?.scope===quoteScope(s)?s.quoteIndex.rows.filter(r=>r.key&&r.at>at-quoteLife&&r.at<=at):[];
   miss.lookup=!records.length?'empty':records.some(r=>r.session===session)?'unknown_id':'no_session_rows'
  }
  return miss
 }
 return {quote:quoteExcerpt(value.trim()),quoteStage:stage,detail,...(row?.key?{quoteFrom:row.from,quoteRecord:row.key}:{})}
}

// WeixinMessage and MessageItem both have optional creation times. If the
// former is absent, require a valid time on every outer item and use the
// oldest for consent and expiry. Never look at a quoted item's timestamp.
function quoteCreated(m,at){
 if(m.create_time_ms!==undefined)return m.create_time_ms;
 if(!Array.isArray(m.item_list)||!m.item_list.length)return;
 let first=at;
 for(const part of m.item_list){
  const time=part?.create_time_ms;
  if(!Number.isSafeInteger(time)||time<=at-quoteLife||time>at)return;
  first=Math.min(first,time)
 }
 return first
}

// The parent verifies ownership, private chat, duplicate IDs and eligibility.
// Index each individual text before caption grouping. No attachment names,
// transcripts, quoted contents or notification text are added to this index.
export function incomingQuote(s,m,at){
 if(!s.quote||!Number.isSafeInteger(s.quoteSince)||s.paused||!quoteScope(s))return {};
 const created=quoteCreated(m,at);
 if(!Number.isSafeInteger(created)||created<=s.quoteSince||created>at)return {};
 // This fallback must not activate memory, media, reminders or other grants.
 const enabled=s.quoteCache&&created>s.quoteCacheSince&&created>at-quoteLife;
 const ref=quoteReference(m.item_list);
 const {detail,lookup,...fields}=ref?quoteResolve(s,m,ref,at,enabled):{};
 if(ref)s.lastQuote={at,stage:fields.quoteStage,...(detail?{detail}:{}),...(lookup?{lookup}:{})};
 const session=quoteSession(m);
 if(enabled&&session!==null){
  // A duplicate placeholder may carry a reference alongside the text.
  // For a multi-part text use the same display order as the inbox. An item
  // alias must never make a whole multi-part message available for lookup.
  // Ignore blank text items and type-0 shells only. They must never
  // contribute aliases, turn a single text into a multipart message, or
  // allow media and tool metadata to enter the text index.
  const parts=m.item_list.filter(i=>i?.type===1&&typeof i.text_item?.text==='string'&&i.text_item.text.trim());
  if(parts.length&&m.item_list.every(i=>i?.type===1?
    quoteKind(i)==='text'&&typeof i.text_item?.text==='string':
    i&&quoteKind(i)==='empty'&&i.text_item==null&&(i.type===0||i.ref_msg))){
   const multipart=parts.length>1;
   const ids=[...new Set([quoteId(m.message_id),!multipart&&quoteId(parts[0].msg_id)].filter(Boolean))];
   quoteStore(s,session,ids,parts.map(i=>i.text_item.text).join('\n'),'owner',created,at,multipart);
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
 const stage=key&&quoteStore(s,m.quoteSession,[key],text,'dot',at,at);
 s.lastQuoteReply={at,stage:stage||'no_id'}
}
