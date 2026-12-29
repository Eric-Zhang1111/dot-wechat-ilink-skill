// Pure JavaScript for the trusted host, not the Site page or an inbound task.
// Bind wechat_status to this exact Site in the original Dot. The host inspects
// other tasks/receivers and serializes installs per project across sessions.
// Keep a private record immediately before create_schedule: a lost response is
// never permission to allocate another request ID. This helper never retries.
const nativeAttempts = new Set();
const nativeKeys = ['projectId','originalDot','taskVerified','noOtherReceiver','scheduleTool',
  'frequency','hour','minute','timezone','ownerApproved','apply','scheduleInactive','priorAttempt'];
const nativePrompt = '只调用一次当前本人私有微信助手的 wechat_receive({})。查收由站点完成，消息交给原微信来信订阅。checked 或 busy 时直接结束，不另发通知。工具不可用或失败时只在 ChatGPT 说明状态，不重试。不读收件箱、不回复、不发提醒、不改站点或任务、不访问其他服务。';
const nativeNext = next => ({next});
const nativeId = v => typeof v==='string' && /^[!-~]{1,512}$/.test(v);
const nativeEmpty = v => Array.isArray(v) && v.length===0;
const nativeData = r => r?.isError ? null : r?.structuredContent ?? r;

function nativeTask({frequency,hour,minute,timezone}) {
  if (!['hourly','daily'].includes(frequency) || !Number.isInteger(minute) || minute<0 || minute>59 ||
      (frequency==='daily' ? !Number.isInteger(hour) || hour<0 || hour>23 : hour!==undefined) ||
      typeof timezone!=='string' || timezone.length>64 ||
      !/^(?:UTC|(?:[A-Za-z_]+\/)+[A-Za-z_0-9+-]+)$/.test(timezone)) return null;
  try { new Intl.DateTimeFormat('en',{timeZone:timezone}); } catch { return null; }
  const rule = frequency==='hourly' ? 'HOURLY' : 'DAILY;BYHOUR='+hour;
  return {title:'查收微信私聊',prompt:nativePrompt,timezone,
    schedule:'BEGIN:VEVENT\nRRULE:FREQ='+rule+';BYMINUTE='+minute+';BYSECOND=0\nEND:VEVENT'};
}

// Project only the metadata needed for identity, conflict and publication checks.
// Do not serialize, copy, log or forward provider responses.
async function nativeSite(io,projectId) {
  const s = nativeData(await io.get_site({project_id:projectId}));
  const p = s?.access_policy, user = p?.allowed_users?.[0];
  if (!s || s.id!==projectId || s.current_user_role!=='owner' || s.status!=='active' ||
      s.access_mode!=='custom' || p?.project_id!==projectId || p.access_mode!=='custom' ||
      !Array.isArray(p.allowed_users) || p.allowed_users.length!==1 ||
      !Array.isArray(p.allowed_account_user_ids) || p.allowed_account_user_ids.length!==1 ||
      user?.role!=='owner' || !nativeId(user.account_user_id) || user.is_external!==false ||
      user.account_user_id!==p.allowed_account_user_ids[0] || p.external_visitor_count!==0 ||
      ![p.allowed_editors,p.allowed_groups,p.allowed_workspace_group_ids,p.allowed_tenant_group_ids].every(nativeEmpty) ||
      typeof s.platform_live_url!=='string' || s.current_live_url!==s.platform_live_url ||
      !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site\/?$/.test(s.platform_live_url)) return null;
  return {owner:user.account_user_id,origin:s.platform_live_url,revision:p.revision,
    version:s.latest_version_number,automations:s.automations,requestId:s.schedule_request_id};
}

function nativeSame(a,b) {
  return !!a && !!b && a.owner===b.owner && a.origin===b.origin &&
    a.revision===b.revision && a.version===b.version;
}

// tools/call on both 1.8 and 2.0 emits one JSON text block. Hosts may
// expose that block directly or decode it into structuredContent.
function nativeSnapshot(result) {
  const data = nativeData(result);
  if (!data || !Object.hasOwn(data,'content')) return data;
  const parts = data.content;
  if (!Array.isArray(parts) || parts.length!==1 || parts[0]?.type!=='text' ||
      typeof parts[0].text!=='string' || parts[0].text.length>262144) return null;
  try { return JSON.parse(parts[0].text); } catch { return null; }
}

function nativeStatus(s,inactive) {
  const r = s?.receiver, now = Date.now();
  if (s?.bound!==true || s.subscribed!==true || s.paused!==false || s.error!==null ||
      s.pending!==0 || s.uncertain!==0 || s.subscriptionCheck?.stage!=='verified' ||
      !Number.isSafeInteger(r?.checkedAt) || r.checkedAt<now-130000 || r.checkedAt>now+5000 ||
      !Number.isSafeInteger(r.subscriptionUntil) || r.subscriptionUntil<=Math.max(now,r.checkedAt) ||
      (s.delivery!=null && (!Number.isInteger(s.delivery) || s.delivery<200 || s.delivery>=300)))
    return 'check_connection';
  if (s.timer!==0 || s.timerSource!==null || r.background!=='unseen' || r.timerAt!==0 ||
      !['foreground','waiting'].includes(r.state) || s.cloudSetup?.revokeFailed ||
      (s.cloudSetup!=null && !['unavailable','ready'].includes(s.cloudSetup.state)))
    return 'check_receivers';
  if (!Number.isSafeInteger(s.schedule) || s.schedule<0 ||
      (s.schedule>0 && (!inactive || r.checkedAt-s.schedule<=130000))) return 'inspect_schedule';
  return '';
}

export async function nativeSchedule(input,io) {
  if (!input || typeof input!=='object' || Array.isArray(input) ||
      Object.keys(input).some(k=>!nativeKeys.includes(k)) || !nativeId(input.projectId) ||
      ['ownerApproved','apply','scheduleInactive','priorAttempt'].some(k=>input[k]!==undefined && typeof input[k]!=='boolean'))
    return nativeNext('invalid_input');
  const {projectId,apply,ownerApproved,priorAttempt,scheduleInactive} = input;
  if (input.originalDot!==true || input.taskVerified!==true) return nativeNext('check_connection');
  if (input.noOtherReceiver!==true) return nativeNext('check_receivers');
  if (input.scheduleTool!==true || !io || ['get_site','wechat_status','create_schedule'].some(k=>typeof io[k]!=='function'))
    return nativeNext('schedule_unavailable');
  const task = nativeTask(input);
  if (!task) return nativeNext('confirm_timing');
  let attempted = false;
  try {
    const first = await nativeSite(io,projectId);
    if (!first) return nativeNext('inspect_site');
    if (!Array.isArray(first.automations)) return nativeNext('schedule_unavailable');
    // Existing, paused, unrelated or ambiguous tasks require human-visible
    // review. get_site intentionally does not reveal their actual prompts.
    if (first.automations.length) return nativeNext('inspect_schedule');
    if (priorAttempt===true || nativeAttempts.has(projectId)) return nativeNext('creation_uncertain');
    if (!nativeId(first.requestId)) return nativeNext('schedule_unavailable');
    const status = nativeSnapshot(await io.wechat_status({}));
    const problem = nativeStatus(status,scheduleInactive);
    if (problem) return nativeNext(problem);
    if (!apply) return {next:'review_schedule',task};
    if (ownerApproved!==true) return nativeNext('confirm_usage');
    if (priorAttempt!==false) return nativeNext('inspect_schedule');

    const again = nativeSnapshot(await io.wechat_status({}));
    const problem2 = nativeStatus(again,scheduleInactive);
    if (problem2) return nativeNext(problem2);
    if (again.schedule!==status.schedule || again.version!==status.version ||
        again.receiver.checkedAt<status.receiver.checkedAt) return nativeNext('check_connection');
    const latest = await nativeSite(io,projectId);
    if (!nativeSame(first,latest)) return nativeNext('inspect_site');
    if (!nativeEmpty(latest.automations)) return nativeNext('inspect_schedule');
    if (!nativeId(latest.requestId)) return nativeNext('schedule_unavailable');
    // No await between the second guard and reservation. Use the most recent
    // provider request ID for this first and only creation attempt.
    if (nativeAttempts.has(projectId)) return nativeNext('creation_uncertain');
    nativeAttempts.add(projectId);
    attempted = true;
    let accepted = false;
    try {
      const result = nativeData(await io.create_schedule({
        project_id:projectId,request_id:latest.requestId,task:{...task}
      }));
      accepted = !!result && typeof result==='object' && !Array.isArray(result) &&
        !result.error && result.success!==false && result.ok!==false;
    } catch {} // Always reconcile even after timeout. No retry.
    const after = await nativeSite(io,projectId);
    if (!accepted || !nativeSame(latest,after) || !Array.isArray(after.automations) ||
        after.automations.length!==1) return nativeNext('creation_uncertain');
    const row = after.automations[0];
    if (!nativeId(row?.id) || row.is_enabled!==true || row.title!==task.title ||
        row.timezone!==task.timezone || row.schedule?.replace?.(/\r\n/g,'\n')!==task.schedule)
      return nativeNext('creation_uncertain');
    // This confirms only the matching saved schedule. Verify two actual runs
    // and one owner-initiated WeChat round trip independently.
    return nativeNext('created_unverified');
  } catch { return nativeNext(attempted ? 'creation_uncertain' : 'check_connection'); }
}
