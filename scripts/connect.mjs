// The original Dot provides current evidence. This process only reads an
// offline snapshot and optionally patches a verified *local* Site checkout.
import {readFileSync} from 'node:fs';
import {isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {doctor} from './doctor.mjs';
import {install} from './install.mjs';

const switches=['ownerVerified','originalDot',
  'replyVerified','backgroundVerified','upgradeVerified','manualOnly','scheduleInactive','scheduleVerified'];
const fields=['mode','site','task','status',...switches];
const valid=x=>x&&typeof x==='object'&&!Array.isArray(x);
const targetVersion=()=>readFileSync(new URL('../assets/bridge.mjs',import.meta.url),'utf8')
  .match(/\bVER='(\d+\.\d+\.\d+(?:-[.\w-]+)?)'/)?.[1];
const guidance={
  inspect_site:'在原 Dot 核对插件和现有私有站点，无法确认时先保留原连接。',
  original_dot:'请回到要接入的原 Dot 私聊继续。其他助手不能接管来信。',
  owner:'先核对站点属于本人、仅本人可访问，且检出的项目就是原站点。',
  inspect_task:'在原 Dot 检查已保存的微信来信任务和授权，确认存在、缺失或冲突。',
  reconcile:'原任务与订阅状态不一致。先检查原任务及订阅回执，不新建或重放。',
  register_site:'确认没有现有站点和任务后，按部署指南准备并注册本人的私有空白站点。',
  resume:'收信已暂停，保留原设置。仅本人确认后在原私有页恢复。',
  reconnect:'微信登录已过期。请先核对原站点和登录状态，不要直接解绑或新建收信器。',
  check_wechat:'请检查微信查收状态，暂不重试订阅或部署。',
  confirm_send:'有发送结果待核对。请先查看微信，避免重复发送。',
  wait_progress:'来信正在处理。等现有任务处理结束后重新核对。',
  check_publication:'本地代码已就绪。核对原站点发布和密钥配置，勿覆盖已有密钥或重复迁移。',
  inspect_status:'从相同站点重新读取微信助手状态。先解决插件连接或授权问题。',
  checkout_new:'在已核对的专用空白站点上运行 --new 计划。',
  checkout_upgrade:'先保留原站点源码，再用原项目检出目录运行 --upgrade 计划。',
  confirm_source:'源码、在线版本或站点类型不符。先检查原发布和自定义改动，不覆盖。',
  plan:'核对本地变更清单并完成预检。仅在原请求范围内以相同参数加 --apply。',
  publish_new:'本地源码已就绪。按新站点流程配置密钥、验证构建并私有发布，随后读回实际状态。',
  publish_upgrade:'本地源码已就绪。仅将审核后的变更发布到原私有站点，保留密钥、数据库和原有授权，再读回状态。',
  verify_upgrade:'核对线上版本、工具、原任务、订阅、收信器、绑定和授权范围。异常时保留原有配置。',
  subscribe_once:'仅在确认未订阅且原 Dot 没有来信任务时，订阅一次微信来信，再读回任务和站点状态。',
  manual:'保留手动模式。不自动订阅、恢复、扫码或部署收信器。',
  inspect_schedule:'检测到定时查收历史。核对原任务及最近一次实际运行，不重复创建收信器。定时查收不能证明持续在线。',
  browser_setup:'用本人私有站点的 /#cloud 入口继续 Cloudflare 网页授权。不要运行 Wrangler 或添加其他查收任务。',
  inspect_cloud:'先核对私有页的授权或部署状态和原 Worker。结果未确认前不要重复授权或新建收信器。',
  probe_background:'先检查已有收信器。没有时优先探测本人可用、可持续的免注册后台方案。缺少能力或授权时保留前台收信。',
  check_receiver:'后台查收记录已过期。检查原收信器及权限，不重复部署。',
  bind:'提供一个已核对的本人私有页入口。请用微信扫码确认，保持页面打开，再发一句你好。',
  verify_reply:'用本人的第一条普通微信私聊及一次真实回复核对。无需固定口令，不自动补发。',
  basic_ready:'普通私聊收发已验证。保持私有页面打开。已有后台收信器继续保留。',
  upgrade_ready:'原地升级已核对，沿用绑定和原授权。下次正常聊天时即可核实回复，无需额外测试口令。',
  connected_ready:'普通私聊已验证，沿用已有收信器。关页持续收信需另行核验。',
  scheduled_ready:'已核对两次独立定时查收和本人私聊回复。消息可能需等到下次执行。',
  cloud_ready:'已核对关页查收和本人私聊回复，保留当前连接。'
};
const ownerSteps=['browser_setup','resume','reconnect','bind','verify_reply','confirm_send','verify_background'];

// install() enforces starter / prior bundle fingerprints, schema checks,
// per-file replacement guards and rollback. Never run code from the target.
function sourceStep(next,options,status,version){
  const {target,operation,apply}=options;
  const fresh=operation==='new';
  if(!target)return next(fresh?'checkout_new':'checkout_upgrade');
  try {
    const plan=install(target);
    if(plan.state==='current'){
      if(fresh||status.version!==version)return next('check_publication',plan);
      return next('verify_upgrade',plan);
    }
    if(fresh?plan.state!=='fresh':plan.state!=='upgrade'||plan.from!==status.version)
      return next('confirm_source');
    if(!apply)return next('plan',plan);
    const result=install(target,{fresh,apply:true});
    return next(fresh?'publish_new':'publish_upgrade',result);
  } catch {
    // Do not surface input paths or errors. Inspect before any further write.
    return next('confirm_source');
  }
}

export async function connect(input={},options={}){
  const {operation='connect',target,apply=false,now=Date.now()}=options;
  const {mode='basic',site='unknown',task='unknown',status}=input??{};
  if(!valid(input)||Object.keys(input).some(k=>!fields.includes(k))||
    !['basic','cloud'].includes(mode)||!['unknown','absent','starter','existing'].includes(site)||
    !['unknown','matching','absent','conflict'].includes(task)||
    switches.some(k=>input[k]!==undefined&&typeof input[k]!=='boolean')||
    !['connect','new','upgrade'].includes(operation)||typeof apply!=='boolean'||
    (target!==undefined&&(typeof target!=='string'||!isAbsolute(target)||operation==='connect'))||
    (apply&&!target))throw Error('invalid_input');
  if(input.scheduleVerified&&(input.scheduleInactive||input.backgroundVerified))throw Error('invalid_input');
  const version=targetVersion();
  let report;
  try{report=await doctor({status,mode,taskVerified:task==='matching'},{now})}
  catch{return {next:'inspect_status',mode,actor:'dot',instruction:guidance.inspect_status}}
  if(!report.local.node||!report.local.files||!version)throw Error('local_check_failed');
  const next=(name,source)=>({
    next:name,mode,actor:ownerSteps.includes(name)?'owner':name.endsWith('_ready')?'done':'dot',
    instruction:guidance[name]||report.steps[report.missing.indexOf(name)],
    ...(source?{source:{state:source.state,files:source.files,applied:source.applied}}:{})
  });
  if(site==='unknown')return next('inspect_site');
  if(input.originalDot!==true)return next('original_dot');
  if(site!=='absent'&&input.ownerVerified!==true)return next('owner');
  if(input.manualOnly)return next('manual');
  if(task==='unknown')return next('inspect_task');
  if(task==='conflict')return next('reconcile');
  if(site!=='existing'){
    if(status!==undefined||task!=='absent'||operation==='upgrade')return next('reconcile');
    if(site==='absent')return next('register_site');
    if(operation!=='new')return next('checkout_new');
    return sourceStep(next,options,null,version);
  }
  if(operation==='new')return next('confirm_source');
  // No saved subscription should be created from an old or partial snapshot.
  const at=status?.receiver?.checkedAt;
  if(!valid(status)||typeof status.version!=='string'||!status.version||
      !Number.isSafeInteger(at)||at<now-130000||at>now+5000)return next('inspect_status');
  if(status.error==='expired')return next('reconnect');
  if(status.paused)return next('resume');
  if(status.error)return next(report.missing.includes('review_inbox')?'review_inbox':'check_wechat');
  const stop=report.missing.find(x=>['review_inbox','confirm_send','check_pending','check_task','wait_progress','check_callback'].includes(x));
  if(stop)return next(stop);
  if(status.uncertain)return next('confirm_send');
  if(status.pending)return next('wait_progress');
  if(status.subscribed!==(task==='matching')||status.subscribed&&
      (report.receiver.state==='unsubscribed'||status.receiver.subscriptionUntil>0&&status.receiver.subscriptionUntil<=now))
    return next('reconcile');
  if(status.subscribed&&status.subscriptionCheck?.stage!=='verified')return next('reconcile');
  if(operation==='upgrade'){
    if(target||status.version!==version){
      return sourceStep(next,options,status,version);
    }
    if(!input.upgradeVerified)return next('verify_upgrade');
  }
  if(!status.subscribed)return status.subscriptionCheck||operation==='upgrade'?next('reconcile'):next('subscribe_once');
  if(!status.bound)return next('bind');
  if(report.receiver.background==='stale')return next('check_receiver');
  if(operation==='upgrade'&&mode==='basic'&&input.upgradeVerified)return next('upgrade_ready');
  if(mode==='cloud'){
    if(input.scheduleVerified){
      if(status.timer||status.timerSource!==null||!status.schedule||status.schedule>at)return next('inspect_schedule');
      return next(input.replyVerified?'scheduled_ready':'verify_reply')
    }
    if(report.receiver.background!=='recent'){
      if(status.schedule&&!input.scheduleInactive)return next('inspect_schedule');
      const setup=status.cloudSetup;
      if(setup?.revokeFailed)return next('inspect_cloud');
      if(['ready','choose_account','authorizing'].includes(setup?.state))return next('browser_setup');
      if(setup?.state && setup.state!=='unavailable')return next('inspect_cloud');
      return next('probe_background');
    }
    if(!input.backgroundVerified)return next('verify_background');
  }else if(report.receiver.state==='waiting')return next('wait_poll');
  if(!input.replyVerified)return next('verify_reply');
  if(report.receiver.background==='recent')return next(input.backgroundVerified?'cloud_ready':'connected_ready');
  return next('basic_ready');
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try {
    const args=process.argv.slice(2);
    const paths=args.filter(s=>!s.startsWith('--'));
    if(paths.length>1||new Set(args).size!==args.length||
       args.some(x=>x.startsWith('--')&&!['--apply','--new','--upgrade'].includes(x))||
       args.includes('--new')&&args.includes('--upgrade'))throw Error('usage');
    const operation=args.includes('--new')?'new':args.includes('--upgrade')?'upgrade':'connect';
    const apply=args.includes('--apply');
    let raw='';
    if(!process.stdin.isTTY){
      process.stdin.setEncoding('utf8');
      for await(const part of process.stdin){
        if(raw.length+part.length>32768)throw Error('invalid_input');
        raw+=part;
      }
      raw=raw.trim();
    }
    const result=await connect(raw?JSON.parse(raw):{},{target:paths[0],operation,apply});
    console.log(JSON.stringify(result));
    if(result.next==='confirm_source'||(apply&&!result.source))process.exitCode=1;
  }catch(e){
    const error=['usage','local_check_failed'].includes(e?.message)?e.message:'invalid_input';
    console.error(JSON.stringify({error}));
    process.exitCode=1;
  }
}
