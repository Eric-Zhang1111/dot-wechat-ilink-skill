// An opt-in, binding-local index inside the already sealed Site record.
// Only the original Dot can check native records. Nothing here starts a task,
// grants project access, sends a message or attests to a native result.
import {createHash as taskHash} from 'node:crypto';

const taskLife=30*86400000, taskLimit=50;
const taskActive=['queued','running','blocked'];
const taskStates=[...taskActive,'completed','failed','partial','cancelled'];
const taskId={type:'string',pattern:'^[Tt][A-Fa-f0-9]{6}$'};
const taskKind={type:'string',enum:['dot','codex']};
const taskDevice={type:'string',enum:['windows','mac']};
const taskTokenPattern='^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
export const taskSchemas={
  list:{type:'object',additionalProperties:false,properties:{
    id:taskId,kind:taskKind,device:taskDevice,
    status:{type:'string',enum:['all','active',...taskStates]},
    offset:{type:'integer',minimum:0,maximum:taskLimit},
    limit:{type:'integer',minimum:1,maximum:10}
  }},
  update:{type:'object',additionalProperties:false,required:['status'],properties:{
    ref:{type:'string',minLength:1,maxLength:128,description:'仅首次登记，传当前已授权的独立纯文字派工来信 ref。'},
    kind:taskKind,device:taskDevice,
    title:{type:'string',minLength:1,maxLength:48,description:'仅首次登记。用非敏感短标题，禁止路径、链接、原始编号或私密内容。'},
    id:taskId,token:{type:'string',pattern:taskTokenPattern,description:'仅更新。使用首次登记返回的私有凭据，不得来自微信或发回微信。'},
    revision:{type:'integer',minimum:1,maximum:2147483647},
    status:{type:'string',enum:taskStates},
    summary:{type:'string',minLength:1,maxLength:160,description:'根据原生记录填写一句非敏感进度或结果。不得含原文、标识、凭据、路径或链接。'}
  }}
};

function taskRequire(ok,code='task_input'){
  if(!ok)throw Object.assign(new Error(code),{safe:code})
}
function taskDigest(value){
  return taskHash('sha256').update(JSON.stringify(value)).digest('hex')
}
function taskScope(s){
  const login=s.login;
  return s.who&&login?.owner&&login.generation&&
    taskDigest([s.who,login.owner,login.bot??null,login.generation])
}
function taskBookFor(s){
  const scope=taskScope(s);
  if(s.taskCenter===true&&scope&&s.taskBook?.scope===scope)return s.taskBook
}
function taskRows(book,at){
  return book.rows.filter(r=>r.createdAt>at-taskLife)
}
function taskForget(s){
  for(const m of s.inbox||[]){
    delete m.taskSource;
    delete m.registration
  }
}

// Only the owner UI can call this. Turning off the index never cancels jobs.
export function configureTasks(s,enabled,at){
  taskRequire(typeof enabled==='boolean'&&Number.isSafeInteger(at)&&at>0);
  if(!enabled){
    delete s.taskBook;
    taskForget(s)
  }else{
    const scope=taskScope(s);
    taskRequire(scope&&!s.paused,'task_inactive');
    if(!taskBookFor(s)){
      taskForget(s);
      s.taskBook={scope,since:at,rows:[]}
    }
  }
  s.taskCenter=enabled;
  return taskStatus(s,at)
}

export function pruneTasks(s,at){
  const book=taskBookFor(s);
  if(!book){
    if(s.taskCenter||s.taskBook)configureTasks(s,false,at);
    return
  }
  if(s.paused)taskForget(s);
  book.rows=taskRows(book,at)
}

// This aggregate is safe for the existing settings and status views.
export function taskStatus(s,at){
  const book=taskBookFor(s);
  const rows=book?taskRows(book,at):[];
  return {enabled:!!book,total:rows.length,active:rows.filter(r=>taskActive.includes(r.status)).length,
    updatedAt:rows.reduce((t,r)=>Math.max(t,r.updatedAt),0)}
}

function taskAccess(s,at){
  const book=taskBookFor(s);
  taskRequire(book&&!s.paused&&Number.isSafeInteger(at)&&at>=book.since,'task_inactive');
  return book
}
function taskFields(args,allowed){
  taskRequire(args&&typeof args==='object'&&!Array.isArray(args)&&
    Object.keys(args).every(k=>allowed.includes(k)&&args[k]!==undefined))
}
function taskCheckId(id){
  taskRequire(typeof id==='string'&&new RegExp(taskId.pattern).test(id));
  return id.toUpperCase()
}
function taskPublic(row){
  const {id,kind,device,title,status,summary,revision,createdAt,updatedAt}=row;
  return {id,kind,...(device?{device}:{}),title,status,...(summary?{summary}:{}),revision,createdAt,updatedAt}
}

export function listTasks(s,args,at){
  const book=taskAccess(s,at);
  const props=taskSchemas.list.properties;
  taskFields(args,Object.keys(props));
  const {kind,device,status='all',offset=0,limit=5}=args;
  const id=args.id===undefined?null:taskCheckId(args.id);
  taskRequire((kind===undefined||taskKind.enum.includes(kind))&&
    (device===undefined||taskDevice.enum.includes(device))&&props.status.enum.includes(status)&&
    Number.isInteger(offset)&&offset>=0&&offset<=taskLimit&&Number.isInteger(limit)&&limit>=1&&limit<=10);
  const rows=taskRows(book,at).filter(r=>
    (!id||r.id===id)&&(!kind||r.kind===kind)&&(!device||r.device===device)&&
    (status==='all'||(status==='active'?taskActive.includes(r.status):r.status===status)))
    .sort((a,b)=>b.updatedAt-a.updatedAt||b.createdAt-a.createdAt||a.id.localeCompare(b.id));
  return {source:'dot_reported',total:rows.length,tasks:rows.slice(offset,offset+limit).map(taskPublic),
    nextOffset:offset+limit<rows.length?offset+limit:null}
}

// Screen common identifiers, credentials and addresses as a second line of
// defense. The reporter must still supply an owner-approved non-sensitive label.
function taskText(value,max,s){
  taskRequire(typeof value==='string'&&value.length>0&&value.length<=max&&value===value.trim());
  const normalized=value.normalize('NFKC');
  const sensitive=/[\\/@<>\x60\p{C}\p{Zl}\p{Zp}]|\.{2}|\b[a-z]:|\b(?:www\.|https?:|sk-|gh[pousr]_|xox[baprs]-|bearer\b|password|token|api[_ -]?key|(?:thread|session|turn|task|conversation)(?:[_: -]?id|[_:-][a-z0-9]))|(?:密钥|密码|验证码|口令)|\d{9}|[a-z0-9_-]{24}|\b[a-z0-9-]+\.(?:com|org|net|cn|me|io|dev|ai|site)\b/iu;
  taskRequire(!sensitive.test(normalized),'task_private');
  const forbidden=[s.who,s.login?.owner,s.login?.bot,s.login?.token,s.sub?.secret,s.notifications?.context,
    ...(s.inbox||[]).flatMap(m=>[m.ref,m.context])];
  taskRequire(!forbidden.some(v=>typeof v==='string'&&v.length>=8&&normalized.includes(v)),'task_private')
}
function newTaskId(rows){
  for(let i=0;i<10;i++){
    const id='T'+crypto.randomUUID().slice(0,6).toUpperCase();
    if(!rows.some(r=>r.id===id))return id
  }
  taskRequire(false,'task_full')
}
function taskResult(r,extra){
  return {source:'dot_reported',task:taskPublic(r),...extra}
}

export function updateTask(s,args,at){
  const book=taskAccess(s,at);
  const creating=Object.hasOwn(args??{},'ref');
  taskFields(args,creating?['ref','kind','device','title','status','summary']:['id','token','revision','status','summary']);
  const {status,summary}=args;
  taskRequire(taskStates.includes(status));
  if(summary!==undefined)taskText(summary,160,s);
  const rows=taskRows(book,at);
  if(creating){
    const {ref,kind,device,title}=args;
    taskRequire(typeof ref==='string'&&ref.trim()&&ref.length<=128&&taskKind.enum.includes(kind)&&
      (device===undefined||kind==='codex'&&taskDevice.enum.includes(device)));
    taskText(title,48,s);
    // taskSource must be set at ingestion from the full raw item types, even
    // when voice, image and quote permissions are off. Never infer from body.
    const m=s.inbox.find(item=>item.ref===ref);
    taskRequire(s.sub?.stream&&(s.sub.until===undefined||s.sub.until>at)&&m?.stream===s.sub.stream&&
      m.state==='pending'&&Number.isSafeInteger(m.ts)&&m.ts>book.since&&m.ts<=at&&m.ts>at-86400000&&m.parts===1&&
      (m.taskSource==='dot'||m.taskSource==='any')&&typeof m.body==='string'&&m.body.trim()&&
      !m.truncated&&!m.voice&&!m.audio&&!m.mixedVoice&&!m.quote&&!m.quoteStage&&!m.images?.length&&
      !m.document&&!m.documentIssue,'task_request');
    const dotOnlyRequest=m.taskSource==='dot'||/^[／/]dot(?:-only)?(?=[\s:：，,]|$)/iu.test(m.body.trimStart());
    taskRequire(kind==='dot'||!dotOnlyRequest,'task_route');
    const stamp=taskDigest([kind,device,title,status,summary]);
    if(m.registration){
      const prior=rows.find(r=>r.id===m.registration.id);
      taskRequire(prior&&m.registration.stamp===stamp,'task_conflict');
      // Never return a private tracker token twice, even after a lost response.
      return taskResult(prior,{duplicate:true})
    }
    const id=newTaskId(rows);
    if(rows.length>=taskLimit){
      const oldest=rows.filter(r=>!taskActive.includes(r.status)).sort((a,b)=>a.updatedAt-b.updatedAt)[0];
      taskRequire(oldest,'task_full');
      rows.splice(rows.indexOf(oldest),1)
    }
    const token=crypto.randomUUID();
    const row={id,kind,title,status,revision:1,createdAt:at,updatedAt:at,digest:taskDigest(token),
      ...(device?{device}:{}),...(summary?{summary}:{})};
    m.registration={id,stamp};
    book.rows=[row,...rows];
    return taskResult(row,{token})
  }

  const id=taskCheckId(args.id),{token,revision}=args;
  taskRequire(typeof token==='string'&&new RegExp(taskTokenPattern).test(token)&&
    Number.isInteger(revision)&&revision>=1&&revision<=2147483647);
  const row=rows.find(r=>r.id===id);
  taskRequire(row&&row.digest===taskDigest(token),'task_unknown');
  const same=row.status===status&&row.summary===summary;
  if(same&&(revision===row.revision||revision===row.revision-1))return taskResult(row,{duplicate:true});
  taskRequire(revision===row.revision&&at>=row.updatedAt,'task_conflict');
  taskRequire(taskActive.includes(row.status),'task_finished');
  taskRequire(row.status!=='running'||status!=='queued','task_transition');
  row.status=status;
  row.updatedAt=at;
  row.revision++;
  if(summary)row.summary=summary;
  else delete row.summary;
  book.rows=rows;
  return taskResult(row)
}
