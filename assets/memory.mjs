// Short context for confirmed plain-text exchanges, inside the sealed binding.
// Store no message IDs, delivery tokens, media, quoted text or transcript here.
const dialogLife=86400000;
// A slow answer must not turn an older question into the newest one.
const dialogOrder=(a,b)=>a.start-b.start||a.end-b.end;
function dialogScope(s){
 return s.who&&s.login?.generation&&s.login.owner&&
  JSON.stringify([s.who,s.login.generation,s.login.owner,s.login.bot??null])
}
function dialogText(value){
 return value.slice(0,500).replace(/[\uD800-\uDBFF]$/,'')
}
export function resetDialog(s,at){
 delete s.dialog;delete s.lastHistory;
 for(const m of s.inbox)delete m.dialog;
 if(s.memory&&!s.paused&&dialogScope(s))
  s.dialog={scope:dialogScope(s),since:at,turns:[]}
}
export function pruneDialog(s,at){
 if(!s.memory||s.paused||!dialogScope(s)||s.dialog?.scope!==dialogScope(s)){
  if(s.dialog)resetDialog(s,at);
  return
 }
 s.dialog.turns=s.dialog.turns.filter(t=>t.start>at-dialogLife&&t.end<=at).sort(dialogOrder).slice(-6);
 if(s.lastHistory?.at<=at-dialogLife)delete s.lastHistory;
 for(const m of s.inbox)if(m.dialog?.start<=at-dialogLife)delete m.dialog
}
export function dialogMarker(s,m,at){
 const session=m.session_id??'',t=m.create_time_ms;
 if(!s.memory||!s.dialog||s.paused||!s.sub?.stream||typeof session!=='string'||session.length>256||
    !Number.isSafeInteger(t)||t<=Math.max(s.dialog.since,at-dialogLife)||t>at||
    !m.item_list.length||!m.item_list.every(i=>i?.type===1&&!i.ref_msg&&typeof i.text_item?.text==='string'))return;
 return {session,start:t}
}
export function dialogHistory(s,m,at){
 if(!m.dialog||!s.memory||!s.dialog||s.paused||!s.sub||m.stream!==s.sub.stream)return;
 return s.dialog.turns.filter(t=>t.stream===m.stream&&t.session===m.dialog.session&&
   t.start>at-dialogLife&&t.end<=m.dialog.start)
  .flatMap(t=>[{role:'user',text:t.user},{role:'assistant',text:t.assistant}])
}
export function saveDialog(s,m,text,at){
 if(!m.dialog||!s.memory||!s.dialog||s.paused||!s.sub||m.stream!==s.sub.stream||
    m.dialog.start<=at-dialogLife||!m.body||m.truncated||m.state!=='sending')return;
 s.dialog.turns.push({...m.dialog,stream:m.stream,end:at,user:dialogText(m.body),assistant:dialogText(text)});
 s.dialog.turns=s.dialog.turns.sort(dialogOrder).slice(-6)
}
