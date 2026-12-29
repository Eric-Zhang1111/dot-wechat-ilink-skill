// Confirmed plain-text exchanges only, inside the existing sealed binding.
// No message IDs, delivery tokens, media, quoted text or transcripts.
const dialogChars=500, dialogBudget=12000;
const longDialogBytes=256*1024;
// Bound the serialized record, including Unicode escapes and session metadata.
// Trim oldest whole turns first. Do not grow the encrypted state without limit.
function limitDialog(s,turns){
 const policy=dialogStatus(s);
 const result=turns.sort(dialogOrder).slice(-policy.maxTurns);
 if(policy.mode!=='long')return result;
 const encoder=new TextEncoder();
 let size=2;
 for(let n=result.length-1;n>=0;n--){
  size+=encoder.encode(JSON.stringify(result[n])).byteLength+(n<result.length-1?1:0);
  if(size>longDialogBytes)return result.slice(n+1)
 }
 return result
}
const dialogOrder=(a,b)=>a.start-b.start||a.end-b.end;
function dialogScope(s){
 return s.who&&s.login?.generation&&s.login.owner&&
  JSON.stringify([s.who,s.login.generation,s.login.owner,s.login.bot??null])
}
function dialogText(value,limit){
 return value.slice(0,limit).replace(/[\uD800-\uDBFF]$/,'')
}
// Exclude slash commands even in older saved turns and multi-item messages.
function dialogCommand(text){
 return typeof text==='string'&&/^[^\S\r\n]*[／/]\S/mu.test(text)
}
function dialogActive(s){
 return !!(s.memory&&!s.paused&&s.dialog&&s.dialog.scope===dialogScope(s)&&
  (s.dialog.mode??'standard')===dialogStatus(s).mode)
}
function dialogFloor(s,at){
 return Math.max(s.dialog.since,at-dialogStatus(s).retentionHours*3600000)
}
function dialogCurrent(s,m,at){
 return m.dialog&&dialogActive(s)&&s.sub?.stream&&m.stream===s.sub.stream&&
  m.dialog.start>dialogFloor(s,at)&&m.dialog.start<=at&&!dialogCommand(m.body)
}
export function resetDialog(s,at){
 delete s.dialog;delete s.lastHistory;
 for(const m of s.inbox)excludeDialog(m);
 if(s.memory&&!s.paused&&dialogScope(s))
  s.dialog={scope:dialogScope(s),mode:dialogStatus(s).mode,since:at,turns:[]}
}
export function pruneDialog(s,at){
 if(!dialogActive(s)){
  if(s.dialog||s.lastHistory)resetDialog(s,at);
  return
 }
 const floor=dialogFloor(s,at);
 s.dialog.turns=limitDialog(s,s.dialog.turns.filter(t=>t.start>floor&&t.end<=at&&!dialogCommand(t.user)));
 if(s.lastHistory?.at<=floor)delete s.lastHistory;
 for(const m of s.inbox)if(m.dialog&&!dialogCurrent(s,m,at))excludeDialog(m)
}
export function dialogMarker(s,m,at){
 const session=m.session_id??'',t=m.create_time_ms;
 if(!dialogActive(s)||!s.sub?.stream||typeof session!=='string'||session.length>256||
    !Number.isSafeInteger(t)||t<=dialogFloor(s,at)||t>at||
    !m.item_list.length||!m.item_list.every(i=>i?.type===1&&!i.ref_msg&&
       typeof i.text_item?.text==='string'&&!dialogCommand(i.text_item.text)))return;
 return {session,start:t}
}
export function dialogHistory(s,m,at,page={}){
 if(!dialogCurrent(s,m,at))return;
 const turns=s.dialog.turns,history=[],floor=dialogFloor(s,at);
 const offset=page.offset??0;
 if(!Number.isSafeInteger(offset)||offset<0||offset>=dialogStatus(s).maxTurns)return;
 let remaining=dialogBudget,skipped=0;
 // Keep a contiguous suffix of complete question/answer pairs in this session.
 // Never expose an answer that arrived after the current question.
 for(let i=turns.length-1;i>=0;i--){
  const t=turns[i];
  if(t.stream!==m.stream||t.session!==m.dialog.session||
     t.start<=floor||t.end>m.dialog.start||dialogCommand(t.user))continue;
  if(skipped<offset){skipped++;continue}
  const size=t.user.length+t.assistant.length;
  if(size>remaining){page.next=offset+history.length/2;break}
  remaining-=size;
  history.unshift({role:'user',text:t.user},{role:'assistant',text:t.assistant})
 }
 return history
}
export function saveDialog(s,m,text,at){
 if(!dialogCurrent(s,m,at)||!m.body||m.truncated||m.state!=='sending')return;
 const limit=dialogStatus(s).maxCharsPerMessage;
 s.dialog.turns.push({session:m.dialog.session,start:m.dialog.start,stream:m.stream,
  end:at,user:dialogText(m.body,limit),assistant:dialogText(text,limit)});
 s.dialog.turns=limitDialog(s,s.dialog.turns)
}
// Only the authenticated owner can select a longer retention period. Older
// settings forms may omit the mode. Disabling forgets the longer grant.
export function configureDialog(s,enabled,mode,at){
 if(typeof enabled!=='boolean'||(mode!==undefined&&mode!=='standard'&&mode!=='extended'&&mode!=='long'))
  throw Object.assign(new Error('settings'),{safe:'settings'});
 const prior=dialogStatus(s).mode;
 const next=enabled?(mode??prior):'standard';
 const changed=!!s.memory!==enabled||prior!==next;
 s.memory=enabled;s.memoryMode=next;
 if(changed)resetDialog(s,at);
 return dialogStatus(s)
}
export function dialogStatus(s){
 if(s.memory===true&&s.memoryMode==='long')return {mode:'long',maxTurns:100,retentionHours:720,
  maxCharsPerMessage:3500,historyChars:dialogBudget,maxStoredBytes:longDialogBytes};
 const longer=s.memory===true&&s.memoryMode==='extended';
 return {mode:longer?'extended':'standard',maxTurns:longer?24:6,retentionHours:longer?168:24,
  maxCharsPerMessage:dialogChars,historyChars:dialogBudget}
}
// Call on a pending item before task routing to exclude both sides of the turn.
export function excludeDialog(m){
 delete m.dialog
}
