// Optional foreground Node process on the owner's trusted always-on machine.
// No listening ports, credential files, automatic restart or service install.
import {fstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {privateOrigin} from './cloud-setup.mjs';
import {tick} from '../assets/timer.mjs';

const checkEvery=60_000,restartAfter=130_000;
const stamp=t=>Number.isSafeInteger(t)&&t>=0;
const stop=state=>({state});
const authorized=({site,approved,taskVerified,noOtherReceiver,resumeDevice=false}={})=>{
  if(approved!==true||taskVerified!==true||noOtherReceiver!==true||typeof resumeDevice!=='boolean')
    return;
  const origin=privateOrigin(site),token=site.siwc_bypass_bearer_token;
  if(typeof token!=='string'||!/^[!-~]{16,8192}$/.test(token)||
     !Array.isArray(site.access_policy.allowed_users)||
     !Array.isArray(site.access_policy.allowed_account_user_ids)||
     !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+chatgpt\.site$/.test(new URL(origin).hostname))
    return;
  return {SITE_ORIGIN:origin,SITE_SERVICE:token,DEVICE:true};
};

function healthIssue(h,initial,resume,previousSchedule){
  if(h?.available!==true||!Object.hasOwn(h,'timerSource'))return 'unsupported_site';
  const r=h.receiver,at=r?.checkedAt;
  if(h.bound!==true||h.subscribed!==true||h.paused!==false||h.error!==null||
     !stamp(at)||!at||!stamp(h.timer)||h.timer>at||!stamp(h.poll)||h.poll>at||h.timer>h.poll||
     !stamp(h.schedule??0)||!['waiting','foreground','recent','stale'].includes(r.state)||
     (r.subscriptionUntil!==0&&(!stamp(r.subscriptionUntil)||r.subscriptionUntil<=at)))
    return 'check_site';
  if(h.schedule&&(initial?at-h.schedule<=restartAfter:h.schedule!==previousSchedule))
    return 'existing_receiver';
  if(h.timer){
    // Old records with no attribution belong to the previous cloud setup.
    if(h.timerSource!=='device'||(initial&&(!resume||at-h.timer<=restartAfter)))
      return 'existing_receiver';
  }else if(h.timerSource!==null)return 'check_site';
}

export async function receive(input,{send=fetch,signal=new AbortController().signal,
    sleep=ms=>delay(ms,undefined,{signal}),now=Date.now,report=()=>{}}={}){
  let env;
  try{env=authorized(input)}catch{}
  if(!env)return stop('private_approval_required');
  let initial=true,baseline=0,schedule=0,announced=false,expectAdvance=false;
  let nextCheck=0,idles=0,failures=0;
  while(!signal.aborted){
    let retryable=false,permanent=false;
    // Only fixed endpoints of the verified origin are ever used. A failed
    // response or a thrown transport error is never forwarded to the caller.
    async function request(url,init){
      let response;
      try{
        response=await send(url,{...init,signal:AbortSignal.any([signal,init.signal])});
      }catch{retryable=true;throw Error('transport')}
      if(response.redirected||response.status!==200){
        retryable=!response.redirected&&[408,429,500,502,503,504].includes(response.status);
        permanent=[401,403].includes(response.status);
        try{await response.body?.cancel()}catch{}
        throw Error('status');
      }
      return response;
    }
    try{
      if(now()>=nextCheck||initial){
        const response=await request(env.SITE_ORIGIN+'/health',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
          headers:{'OAI-Sites-Authorization':'Bearer '+env.SITE_SERVICE,'X-Dot-Timer':'1'}
        });
        const health=await response.json();
        if(signal.aborted)break;
        const issue=healthIssue(health,initial,input.resumeDevice===true,schedule);
        if(issue)return stop(issue);
        if(!initial){
          if(!expectAdvance&&health.timer!==baseline)return stop('existing_receiver');
          if(expectAdvance&&health.timer<=baseline)return stop('check_site');
        }
        if(expectAdvance&&!announced){report('polling_unverified');announced=true}
        baseline=health.timer;
        schedule=health.schedule??0;
        expectAdvance=false;
        initial=false;
        nextCheck=now()+checkEvery;
      }
      if(signal.aborted)break;
      const {idle}=await tick(env,request);
      if(signal.aborted)break;
      failures=0;
      if(!idle)expectAdvance=true;
      idles=idle?idles+1:0;
      if(idles>=8)return stop('busy');
      if(!announced||idle)nextCheck=0;
      await sleep(idle?Math.min(3000*2**(idles-1),12000):2000);
    }catch{
      if(signal.aborted)break;
      if(permanent)return stop('check_access');
      if(!retryable||++failures>=4)return stop('check_transport');
      nextCheck=0;
      try{await sleep(3000*2**(failures-1))}catch{break}
    }
  }
  return stop('stopped');
}

async function main(){
  if(process.argv.length!==2)return stop('protected_pipe_required');
  const fd=fstatSync(0);
  if(process.stdin.isTTY||!(fd.isFIFO()||fd.isSocket()))return stop('protected_pipe_required');
  const ctrl=new AbortController();
  const shutdown=()=>{ctrl.abort();process.stdin.destroy()};
  process.once('SIGINT',shutdown);
  process.once('SIGTERM',shutdown);
  let raw='';
  try{
    process.stdin.setEncoding('utf8');
    for await(const chunk of process.stdin){
      if(raw.length+chunk.length>65536)return stop('invalid_input');
      raw+=chunk;
    }
    const input=JSON.parse(raw);
    raw='';
    return await receive(input,{signal:ctrl.signal,report:state=>console.log(JSON.stringify({state}))});
  }catch{
    return stop(ctrl.signal.aborted?'stopped':'invalid_input');
  }finally{
    process.off('SIGINT',shutdown);
    process.off('SIGTERM',shutdown);
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=await main().catch(()=>stop('invalid_input'));
  console.log(JSON.stringify(result));
  if(result.state!=='stopped')process.exitCode=1;
}
