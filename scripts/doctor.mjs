// Anonymous local checks by default. --check makes exactly one authenticated
// read of the existing owner's /health. Never request a QR, poll or deploy.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {receiverHealth} from '../assets/health.mjs';
import {bundle} from './bundle.mjs';
import {privateOrigin} from './cloud-setup.mjs';

const guidance = {
  node:'安装 Node.js 22.13 或更新版本，然后重跑离线检查。',
  files:'从同一版本恢复完整的站点模板和部署脚本，再运行 node scripts/test.mjs。',
  inspect_site:'在目标 Dot 中先找已有的私有微信助手。确认没有安装后才创建个人站点，不要复制别人的绑定。',
  verify_task:'核对目标 Dot 已保存的来信任务和插件授权。复用匹配任务，避免重复订阅。',
  check_subscription:'在原来的 Dot 中核对订阅和已保存任务。两者都不存在时才新建订阅。',
  bind:'确认订阅后，在私有页面用本人微信扫码。已绑定的账号跳过此步。',
  reconnect:'微信登录已过期。请先核对原站点和登录状态，不要直接解绑或新建收信器。',
  resume:'站点已暂停。确认要继续收信后，在原私有页面恢复。',
  review_inbox:'队列已满。请本人核对未回复和发送结果不明的消息。不要批量重发。',
  confirm_send:'有回复的发送结果不明。先在微信核对是否已收到，勿自动重发。',
  check_pending:'有消息无法自动通知当前任务。核对原订阅和事件投递记录，不重放旧来信。',
  check_task:'有已通知或已读取的来信尚未答复。核对原任务的运行记录，不要重复派工。',
  wait_progress:'有来信正在通知或发送回复。稍后查看收发记录，先不要再发测试消息。',
  check_wechat:'最近的微信查收失败。检查网络、登录状态及是否有其他程序轮询同一个 ClawBot。',
  check_callback:'核对站点事件投递和目标 Dot 的任务记录。不要重放旧消息。',
  check_receiver:'核对已有收信进程、站点授权及最近的运行记录。不要创建第二个收信器。',
  inspect_receiver:'未见后台查收记录。先检查原有任务、设备进程和云端收信器。缺少时再评估可用方案。',
  inspect_schedule:'先检查已有的定时查收任务及两次独立执行记录。不要新建重复任务或收信器。',
  wait_poll:'保持私有页面打开，等本轮查收结束后重新查看状态。',
  keep_open:'当前看到的是前台查收。基础模式请保持私有页面打开。',
  verify_background:'关闭所有绑定页，以关页时为基线，确认两次新的后台查收时间相隔至少 120 秒。期间不要手动查收。',
  verify_reply:'请本人从微信发送一条新测试文字，核对原私聊中只收到一次匹配回复。'
};

function localChecks() {
  const [major,minor] = process.versions.node.split('.').map(Number);
  const node = major > 22 || (major === 22 && minor >= 13);
  let files = false;
  try {
    const src = bundle();
    files = src.includes('export default') && src.includes("'/health'") &&
      ['../assets/schema.sql','../assets/timer.mjs','./prepare.mjs','./timer-config.mjs'].every(
        name => readFileSync(new URL(name,import.meta.url)).length > 0);
  } catch {}
  return {node,files};
}

const recovery = {
  usage:'使用 node scripts/doctor.mjs、--offline 或 --check。不要把凭据写进参数。',
  invalid_input:'检查输入的 JSON 和模式。离线检查不需要账户凭据。',
  health_access_denied:'请在原私有站点核对服务访问权限。不要公开站点或分享登录凭据。',
  health_http_error:'检查原站点是否可用及部署是否成功。不要把服务凭据转发到其他地址。',
  health_timeout:'读取状态超时。稍后再检查原站点，不要重复部署。',
  owner_private_site_required:'从 Sites 核对本人所有的私有站点、访问范围和正式地址。无法确认时停止在线检查。',
  protected_credential_required:'请使用受保护管道传入该站点的服务凭据。没有安全输入时改用离线状态检查。',
  health_invalid:'检查站点版本和返回的状态字段。不要在公开反馈中粘贴完整响应。',
  health_unreachable:'无法连接站点。请核对网络和原站点的运行状态。',
  doctor_failed:'检查本地脚本和访问权限后重试。'
};
function problem(code) {
  // Never propagate host names, headers, response strings or supplied values.
  throw new Error(code);
}

async function liveStatus(site, send) {
  let origin;
  try { origin = privateOrigin(site); } catch { problem('owner_private_site_required'); }
  const token = site.siwc_bypass_bearer_token;
  if (typeof token !== 'string' || !/^[!-~]{16,8192}$/.test(token)) problem('protected_credential_required');
  let response;
  try {
    response = await send(origin+'/health',{
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{'OAI-Sites-Authorization':'Bearer '+token,'X-Dot-Timer':'1'}
    });
  } catch (e) { problem(e?.name==='TimeoutError'?'health_timeout':'health_unreachable'); }
  if (response?.status===401 || response?.status===403) problem('health_access_denied');
  if (response?.status!==200 || response.redirected) problem('health_http_error');
  let data;
  try { data = await response.json(); } catch { problem('health_invalid'); }
  if (data?.available !== true) problem('health_invalid');
  return data;
}

// Recompute with today's clock, including for an old snapshot. Older Sites
// lack the receiver field, so some lease and delivery details can be unknown.
function classify(status,now) {
  const flag = x => typeof x==='boolean';
  const stamp = x => Number.isSafeInteger(x) && x>=0;
  if (!flag(status?.bound) || !flag(status.subscribed) || !flag(status.paused) ||
      !stamp(status.timer) || !stamp(status.poll) ||
      (status.schedule!==undefined&&(!stamp(status.schedule)||status.schedule>status.poll)) ||
      !(status.error===null || (typeof status.error==='string' && status.error.length)))
    problem('health_invalid');
  const receiver = status.receiver;
  const error = status.error || (receiver?.state==='queue_full' ? 'full' : null);
  const until = receiver?.subscriptionUntil || undefined;
  return receiverHealth({
    login:status.bound, sub:status.subscribed ? {until} : null, paused:status.paused,
    poll:status.poll, timer:status.timer, lease:{until:receiver?.leaseUntil}, error,
    delivery:status.delivery ?? (receiver?.state==='delivery_error' ? 'network' : null)
  },now);
}

export async function doctor(input={}, {check=false,send=fetch,now=Date.now()}={}) {
  if (!input || typeof input!=='object' || Array.isArray(input) ||
      (input.mode!==undefined && !['basic','cloud'].includes(input.mode)) ||
      (input.taskVerified!==undefined && typeof input.taskVerified!=='boolean'))
    problem('invalid_input');
  const mode=input.mode ?? 'basic';
  const cloud=mode==='cloud';
  const local=localChecks();
  const status=check ? await liveStatus(input.site,send) : input.status;
  const receiver=status===undefined ? null : classify(status,now);
  const missing=[];
  if (!local.node) missing.push('node');
  if (!local.files) missing.push('files');
  if (!receiver) missing.push('inspect_site');
  if (input.taskVerified!==true) missing.push('verify_task');
  if (status && (!status.subscribed || receiver.state==='unsubscribed')) missing.push('check_subscription');
  if (receiver && !['foreground','waiting','recent','unsubscribed'].includes(receiver.state))
    missing.push(receiver.action);
  // Only inspect aggregate counters from an optional owner status snapshot.
  // Do not forward chat content or widen the timer's /health response.
  const q=status?.replyQueue;
  const has=n=>Number.isSafeInteger(n)&&n>0&&n<=50;
  if (has(q?.uncertain)||(!has(q?.sending)&&has(status?.uncertain))) missing.push('confirm_send');
  if (has(q?.blocked)||has(q?.exhausted)) missing.push('check_pending');
  if (has(q?.opened)||has(q?.notified)) missing.push('check_task');
  if (has(q?.waiting)||has(q?.sending)||(has(status?.pending)&&
      !missing.includes('check_task')&&!missing.includes('check_pending'))) missing.push('wait_progress');
  const canTest=receiver && !['confirm_send','check_pending','check_task','wait_progress'].some(k=>missing.includes(k)) &&
    ['recent','waiting','foreground','stale'].includes(receiver.state);
  if (canTest) {
    if (cloud && receiver.background==='unseen') missing.push(status.schedule?'inspect_schedule':'inspect_receiver');
    if (!cloud && receiver.background!=='recent')
      missing.push(receiver.state==='waiting'?'wait_poll':'keep_open');
    if (cloud && receiver.background==='recent') missing.push('verify_background');
    if (!cloud || receiver.background==='recent') missing.push('verify_reply');
  }
  const prompt='请按 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0 安装正式版，'+
    (cloud?'用进阶模式接入我的微信，关页后继续收信。':'用基础模式接入我的微信并开启私聊文字自动回复。')+
    '先核对并复用本人原站点、绑定、订阅和收信器。仅在缺少时按流程安装，需要本人授权或扫码时再叫我。不要补发旧消息。';
  return {source:check?'health':receiver?'snapshot':'local',mode,local,receiver,
    missing,steps:missing.map(action=>guidance[action]),prompt};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const mode=process.argv[2];
  try {
    if (process.argv.length>3 || ![undefined,'--offline','--check'].includes(mode))
      problem('usage');
    if (mode==='--check' && process.stdin.isTTY) problem('protected_credential_required');
    const raw=mode && !process.stdin.isTTY ? readFileSync(0,'utf8').trim() : '';
    let input={};
    if (raw) {
      try { input=JSON.parse(raw); } catch { problem('invalid_input'); }
    }
    const report=await doctor(input,{check:mode==='--check'});
    console.log(JSON.stringify(report));
    if (!report.local.node || !report.local.files) process.exitCode=1;
  } catch (e) {
    const error=typeof e?.message==='string' && Object.hasOwn(recovery,e.message) ? e.message : 'doctor_failed';
    console.error(JSON.stringify({error,step:recovery[error]}));
    process.exitCode=1;
  }
}
