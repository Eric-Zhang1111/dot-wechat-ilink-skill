// Optional private typing indicator. Wire format and status values:
// https://github.com/Tencent/openclaw-weixin/blob/main/docs/protocol.md#getconfig
// https://github.com/Tencent/openclaw-weixin/blob/main/docs/protocol.md#sendtyping
// This is never an MCP send tool. The authenticated bridge supplies the owner,
// pending event and transport. Only a cancellation ticket lives briefly in the
// encrypted state. No upstream errors, tickets or message IDs go into status.
const typingFresh = 120000, typingLease = 45000;

export function configureTyping(s,enabled,nowMs) {
  if(typeof enabled!=='boolean'||!Number.isSafeInteger(nowMs)||nowMs<=0)
    throw Object.assign(Error('settings'),{safe:'settings'});
  if(enabled&&s.typing!==true) {
    s.typingSince=nowMs;
    s.typingGrant=crypto.randomUUID();
  }
  if(!enabled) {
    delete s.typingGrant;
    delete s.typingSince;
    delete s.typingLast;
    // The bridge will call stopTyping(null, ...) after the settings commit.
    // Keep the existing short-lived ticket only long enough for that cancel.
  }
  s.typing=enabled;
}

function typingOwner(s,who) {
  return !!who&&s?.who===who&&s.error!=='expired'&&!!s.login?.generation&&
    typeof s.login.owner==='string'&&!!s.login.owner.trim();
}

function typingPending(s,who,ref,at) {
  if(!typingOwner(s,who)||s.paused||s.typing!==true||!s.typingGrant||
    !Number.isSafeInteger(s.typingSince)||!s.sub?.stream||!(s.sub.until>at))return;
  return s.inbox.find(m=>m.ref===ref&&m.state==='pending'&&m.stream===s.sub.stream&&
    m.ack===true&&m.typingEligible===true&&Number.isSafeInteger(m.ts)&&
    m.ts>s.typingSince&&m.ts<=at&&at-m.ts<typingFresh&&
    typeof m.context==='string'&&m.context.trim());
}

function typingMatch(s,who,key,at) {
  const active=s?.typingActive;
  return typingOwner(s,who)&&active?.key===key&&active.until>at&&
    active.generation===s.login.generation;
}

function typingOK(d) {
  return !!d&&typeof d==='object'&&!Array.isArray(d)&&!d.error&&d.success!==false&&
    ['ret','errcode','code'].every(k=>!Object.hasOwn(d,k)||d[k]===0||d[k]==='0');
}

function typingNote(s,at,stage) {
  if(s.typing===true)s.typingLast={at,stage};
}

async function typingSignal(deps,login,ticket,status,ms) {
  const d=await deps.wx('sendtyping',{
    ilink_user_id:login.owner,typing_ticket:ticket,status,base_info:deps.base_info
  },login,ms);
  return typingOK(d);
}

// Leave the lease in place during cancellation so a late cancel cannot turn
// off an indicator that has just been started for another incoming message.
async function typingCancel(job,deps) {
  const {who,read,now,change}=deps;
  let ok=false;
  try {
    const s=await read();
    if(!typingMatch(s,who,job.key,now())||s.typingActive.phase!=='closing')return;
    ok=await typingSignal(deps,s.login,job.ticket,2,800);
  } catch {}
  await change(s=>{
    const at=now();
    if(!typingMatch(s,who,job.key,at))return;
    if(s.typingGrant===s.typingActive.grant)
      typingNote(s,at,ok?(job.uncertain?'unconfirmed':'stopped'):'cancel_failed');
    delete s.typingActive;
  });
}

// Best effort only. A duplicate event acknowledgment never repeats the status request,
// even after a timeout. Coalesce simultaneous reads on the single owner chat.
export async function startTyping(ref,deps) {
  try {
    if(typeof ref!=='string'||!ref)return;
    const {who,now,change,read,wx,base_info}=deps;
    const initial=await read();
    const first=typingPending(initial,who,ref,now());
    if(!first||first.typingTried)return;
    const key=crypto.randomUUID();
    const job=await change(s=>{
      const at=now(),m=typingPending(s,who,ref,at);
      if(!m||m.typingTried||s.login.generation!==initial.login.generation||
        s.typingGrant!==initial.typingGrant)return;
      m.typingTried=true;
      if(s.typingActive?.until>at)return;
      s.typingActive={key,ref,generation:s.login.generation,grant:s.typingGrant,
        phase:'config',until:at+typingLease};
      return {login:s.login,context:m.context,deadline:at+1700};
    });
    if(!job)return;
    let ticket,reason='unavailable';
    try {
      const d=await wx('getconfig',{ilink_user_id:job.login.owner,
        context_token:job.context,base_info},job.login,850);
      const t=d?.typing_ticket;
      if(typingOK(d)&&d.ret===0&&typeof t==='string'&&t.length<=4096&&
        /^[a-zA-Z0-9+/_-]+={0,2}$/.test(t))ticket=t;
    } catch(e) {
      if(e?.safe==='timeout'||e?.name==='TimeoutError')reason='timeout';
    }
    const ms=await change(s=>{
      const at=now();
      if(!typingMatch(s,who,key,at))return;
      if(!typingPending(s,who,ref,at)||s.typingGrant!==s.typingActive.grant){
        delete s.typingActive;return;
      }
      const remaining=job.deadline-at;
      if(!ticket||remaining<100) {
        typingNote(s,at,remaining<100?'timeout':reason);
        delete s.typingActive;return;
      }
      s.typingActive.phase='starting';
      return Math.min(850,remaining);
    });
    if(!ms)return;
    let ok=false;
    try {ok=await typingSignal(deps,job.login,ticket,1,ms)} catch {}
    const cancel=await change(s=>{
      const at=now();
      if(!typingMatch(s,who,key,at))return;
      const active=s.typingActive;
      if(!ok||active.cancel||!typingPending(s,who,ref,at)||s.typingGrant!==active.grant){
        active.phase='closing';
        return {key,ticket,uncertain:!ok};
      }
      active.phase='active';active.ticket=ticket;
      typingNote(s,at,'requested');
    });
    if(cancel)await typingCancel(cancel,deps);
  } catch {} // Indicator failure must not interfere with reading or replying.
}

// Only a trusted owner lifecycle action can pass null. A reply for a different
// ref cannot cancel this indicator. Do not use expired or rebound credentials.
export async function stopTyping(ref,deps) {
  try {
    if(ref!==null&&(typeof ref!=='string'||!ref))return;
    const {who,now,read,change}=deps;
    const state=await read(),active=state.typingActive;
    if(!active||!typingMatch(state,who,active.key,now())||
      (ref!==null&&active.ref!==ref))return;
    const job=await change(s=>{
      if(!typingMatch(s,who,active.key,now()))return;
      const a=s.typingActive;
      if(a.phase==='config'){delete s.typingActive;return}
      if(a.phase==='starting'){a.cancel=true;return}
      if(a.phase!=='active')return;
      a.phase='closing';
      const ticket=a.ticket;delete a.ticket;
      return {key:a.key,ticket};
    });
    if(job)await typingCancel(job,deps);
  } catch {}
}
