// Prepare one native cloud task for review. No network, task creation,
// credentials, Site identifiers, free-form content or write access.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {connect} from './connect.mjs';

const instructions='只调用一次当前本人私有微信助手的 wechat_receive({})。查收由站点完成，消息交给原微信来信订阅。checked 或 busy 时直接结束，不另发通知。工具不可用或失败时只在 ChatGPT 说明状态，不重试。不读收件箱、不回复、不发提醒、不改站点或任务、不访问其他服务。';
const keys=['connection','schedules','noOtherReceiver','scheduleTool','ownerApproved','frequency','hour','minute','timezone'];
const reply=next=>({next});
export async function background(request,now=Date.now()){
  if(!request||typeof request!=='object'||Array.isArray(request)||
    Object.keys(request).some(k=>!keys.includes(k)))return reply('invalid_input');
  const {connection:c,schedules,noOtherReceiver,scheduleTool,ownerApproved,frequency,hour,minute,timezone}=request;
  if(c?.mode!=='cloud')return reply('check_connection');
  let state;
  try{state=await connect(c,{now})}catch{return reply('check_connection')}
  if(state.next!=='probe_background')return reply(state.next==='inspect_schedule'?'inspect_schedule':'check_connection');
  const s=c.status;
  if(s?.timer!==0||s.timerSource!==null||!Number.isSafeInteger(s.schedule)||s.schedule<0||
     s.subscriptionCheck?.stage!=='verified'||s.pending!==0||s.uncertain!==0||
     s.receiver?.background!=='unseen'||!['foreground','waiting'].includes(s.receiver.state))
    return reply('check_connection');
  if(schedules==='matching')return reply('inspect_schedule');
  if(schedules!=='absent'||noOtherReceiver!==true||
     (s.schedule>0&&s.receiver.checkedAt-s.schedule<=130000))return reply('check_receivers');
  if(scheduleTool!==true)return reply('schedule_unavailable');
  if(!['hourly','daily'].includes(frequency)||!Number.isInteger(minute)||minute<0||minute>59||
    (frequency==='daily'?(!Number.isInteger(hour)||hour<0||hour>23):hour!==undefined)||
    typeof timezone!=='string'||timezone.length>64||!/^([A-Za-z_]+\/)+[A-Za-z_0-9+-]+$|^UTC$/.test(timezone))
    return reply('confirm_timing');
  try{new Intl.DateTimeFormat('en',{timeZone:timezone})}catch{return reply('confirm_timing')}
  if(ownerApproved!==true)return reply('confirm_usage');
  const rule=frequency==='hourly'?'HOURLY':'DAILY;BYHOUR='+hour;
  const schedule='BEGIN:VEVENT\nRRULE:FREQ='+rule+';BYMINUTE='+minute+';BYSECOND=0\nEND:VEVENT';
  return {next:'review_schedule',task:{title:'查收微信私聊',prompt:instructions,schedule,timezone}};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length!==2||process.stdin.isTTY)throw Error();
    let raw='';
    process.stdin.setEncoding('utf8');
    for await(const chunk of process.stdin){
      if(raw.length+chunk.length>32768)throw Error();
      raw+=chunk;
    }
    console.log(JSON.stringify(await background(JSON.parse(raw))));
  }catch{console.error(JSON.stringify(reply('invalid_input')));process.exitCode=1}
}
