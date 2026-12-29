// Synthetic provider only. No network, credentials, shell or live tasks.
import {nativeSchedule} from './native-schedule.mjs';
function check(value,label) { if (!value) throw Error('native schedule: '+label); }
const at = Date.now();
let sequence = 0;
const config = {originalDot:true,taskVerified:true,noOtherReceiver:true,scheduleTool:true,
  frequency:'hourly',minute:4,timezone:'Asia/Shanghai',ownerApproved:true,apply:true,priorAttempt:false};
function fixture({sitePatch,statusPatch,create,wrapped=false}={}) {
  const projectId = 'fixture-'+(++sequence);
  const input = {...config,projectId};
  const calls = [], alarms = [], writes = [], state = {reads:0,checks:0};
  const wrap = x=>wrapped ? {structuredContent:x} : x;
  const guard = obj=>Object.defineProperty(obj,'siwc_bypass_bearer_token',{
    enumerable:true,get(){ alarms.push('unexpected field access'); throw Error('hidden'); }
  });
  const io = {
    get_site:async args=>{
      calls.push('site');
      if (JSON.stringify(args)!==JSON.stringify({project_id:projectId})) alarms.push('site inputs');
      const count = ++state.reads;
      const url = 'https://private.example.chatgpt.site';
      const site = {id:projectId,status:'active',current_user_role:'owner',access_mode:'custom',
        platform_live_url:url,current_live_url:url,latest_version_number:7,
        access_policy:{project_id:projectId,access_mode:'custom',revision:2,external_visitor_count:0,
          allowed_users:[{account_user_id:'owner',role:'owner',is_external:false}],
          allowed_account_user_ids:['owner'],allowed_editors:[],allowed_groups:[],
          allowed_workspace_group_ids:[],allowed_tenant_group_ids:[]},
        automations:state.rows || [],schedule_request_id:'request-'+count};
      sitePatch?.(site,count);
      return wrap(guard(site));
    },
    wechat_status:async args=>{
      calls.push('status');
      if (JSON.stringify(args)!=='{}') alarms.push('status inputs');
      const s = {version:'2.0.0',bound:true,paused:false,subscribed:true,error:null,timer:0,
        timerSource:null,pending:0,uncertain:0,schedule:0,subscriptionCheck:{stage:'verified'},
        receiver:{timerAt:0,checkedAt:at,background:'unseen',state:'foreground',subscriptionUntil:at+600000}};
      statusPatch?.(s,++state.checks);
      return wrap(s);
    },
    create_schedule:async args=>{
      calls.push('create');
      writes.push(args);
      const {title,schedule,timezone} = args.task;
      state.rows = [{id:'synthetic',title,schedule,timezone,is_enabled:true}];
      if (create) return create(state);
      return wrap({success:true});
    }
  };
  return {input,io,calls,writes,alarms,state};
}
async function run(f,patch={}) {
  const r = await nativeSchedule({...f.input,...patch},f.io);
  check(f.alarms.length===0,'provider privacy');
  check(!JSON.stringify(r).includes('private.example') && !JSON.stringify(r).includes('request-') &&
    !JSON.stringify(r).includes('hidden') && !JSON.stringify(r).includes('fixture-'),'redaction');
  return r;
}
for (const wrapped of [false,true]) {
  const demo = fixture({wrapped});
  const preview = await run(demo,{apply:false,ownerApproved:false});
  check(preview.next==='review_schedule' && demo.writes.length===0,'preview');
  check(preview.task.schedule==='BEGIN:VEVENT\nRRULE:FREQ=HOURLY;BYMINUTE=4;BYSECOND=0\nEND:VEVENT','hourly');
  check(preview.task.prompt.includes('wechat_receive({})') &&
      !/wechat_(?:reply|notify|inbox)|https?:/.test(preview.task.prompt),'prompt');
  const fresh = fixture({wrapped});
  check((await run(fresh)).next==='created_unverified','create');
  check(fresh.calls.join(',')==='site,status,status,site,create,site','reconciliation order');
  check(JSON.stringify(fresh.writes[0])===JSON.stringify({project_id:fresh.input.projectId,
    request_id:'request-2',task:preview.task}),'minimal safe submit');
  check((await run(fresh)).next==='inspect_schedule' && fresh.writes.length===1,'no repeat');
}
for (const raw of [
  {content:[]},{content:[{type:'text',text:'malformed'}]},
  {content:[{type:'image',text:'{}'}]},{isError:true,content:[{type:'text',text:'{}'}]},
  {content:[{type:'text',text:'{}'},{type:'text',text:'{}'}]}
]) {
  const f = fixture();
  f.io.wechat_status=async()=>raw;
  check((await run(f)).next==='check_connection' && !f.writes.length,'ignore invalid MCP results');
}
const daily = fixture();
check((await run(daily,{frequency:'daily',hour:8,minute:30,timezone:'Australia/Melbourne'})).next==='created_unverified','daily');
check(daily.writes[0].task.schedule.includes('DAILY;BYHOUR=8;BYMINUTE=30;BYSECOND=0'),'daily rule');
for (const patch of [
  {frequency:'minutely'},{frequency:'daily'},{hour:1},{frequency:'daily',hour:24},
  {minute:-1},{minute:60},{timezone:'Asia/Unknown'},{timezone:'UTC\nPRIVATE:1'},
  {originalDot:false},{taskVerified:false},{noOtherReceiver:false},{scheduleTool:false},
  {priorAttempt:true},{priorAttempt:undefined},{ownerApproved:false},{ownerApproved:undefined},
  {ownerApproved:'true'},{extra:'sensitive'},{apply:'true'}
]) {
  const f = fixture();
  const result = await run(f,patch);
  check(!f.writes.length && !result.task && result.next!=='created_unverified','input gate');
}
for (const modify of [
  s=>s.id='other',s=>s.current_user_role='editor',s=>s.access_policy.project_id='other',
  s=>s.access_policy.allowed_users[0].is_external=true,s=>s.access_policy.allowed_users.push({}),
  s=>s.access_policy.allowed_editors.push({}),s=>s.access_policy.allowed_groups.push({}),
  s=>s.access_policy.allowed_account_user_ids=['other'],s=>s.access_policy.external_visitor_count=1,
  s=>s.access_policy.allowed_workspace_group_ids.push('group'),s=>s.access_policy.allowed_tenant_group_ids.push('group'),
  s=>s.access_mode='public',s=>s.status='suspended',s=>s.current_live_url='https://external.example',
  s=>s.schedule_request_id=null,s=>delete s.automations,s=>s.automations=[{is_enabled:false}],
  s=>s.automations=[{title:'查收微信私聊',is_enabled:true}],s=>s.automations=[{title:'other'}]
]) {
  const f = fixture({sitePatch:modify});
  await run(f);
  check(f.writes.length===0,'private Site, request and conflicts');
}
for (const change of [
  s=>s.automations.push({}),s=>s.access_policy.revision++,s=>s.latest_version_number++,s=>s.schedule_request_id='',
  s=>s.access_policy.allowed_account_user_ids[0]=s.access_policy.allowed_users[0].account_user_id='another'
]) {
  const f = fixture({sitePatch:(s,n)=>{if(n===2)change(s)}});
  await run(f);
  check(!f.writes.length,'site changed during review');
}
for (const change of [
  s=>s.pending=1,s=>s.uncertain=1,s=>s.paused=true,s=>s.bound=false,s=>s.subscribed=false,
  s=>s.timer=at,s=>s.timerSource='device',s=>s.schedule=at,s=>s.receiver.timerAt=at,
  s=>s.receiver.background='recent',s=>s.subscriptionCheck.stage='expired',s=>s.error='network',
  s=>s.delivery=503,s=>s.receiver.subscriptionUntil=at,s=>s.receiver.checkedAt=at-131000,
  s=>s.cloudSetup={state:'deploying'},s=>s.cloudSetup={state:'partial'},s=>s.version='changed'
]) {
  const f = fixture({statusPatch:(s,n)=>{if(n===2)change(s)}});
  await run(f);
  check(!f.writes.length,'stale, conflicting or changed receiver');
}
const stale = fixture({statusPatch:s=>s.schedule=at-131000});
check((await run(stale)).next==='inspect_schedule','old schedule');
check((await run(stale,{scheduleInactive:true})).next==='created_unverified','confirmed inactive');
const parallel = fixture();
await Promise.all([run(parallel),run(parallel)]);
check(parallel.writes.length===1,'same-host race');
for (const options of [
  {create:state=>{state.rows=[];throw Error('hidden')}},
  {create:()=>{throw Error('hidden')}},
  {create:()=>({isError:true})},
  {create:()=>({success:false})},
  {create:state=>{state.rows=[];return {success:true}}},
  {sitePatch:(s,n)=>{if(n===3)throw Error('hidden')}},
  {sitePatch:(s,n)=>{if(n===3)s.automations[0].timezone='UTC'}},
  {sitePatch:(s,n)=>{if(n===3)s.automations[0].is_enabled=false}},
  {sitePatch:(s,n)=>{if(n===3)s.automations.push({})}}
]) {
  const f = fixture(options);
  check((await run(f)).next==='creation_uncertain' && f.state.reads===3,'unknown outcome');
  f.state.rows=[];
  check((await run(f)).next==='creation_uncertain' && f.writes.length===1,'no retry after lost outcome');
}
console.log('Native schedule safeguards passed (synthetic only)');
