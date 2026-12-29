// Owner-only control plane. No shell, Wrangler, public webhook or admin MCP tool.
// All state mutations run in the bridge's encrypted, revision-checked transaction.
import {cloudAuthorize, cloudExchange, cloudAccounts, cloudRevoke} from './cloud-oauth.mjs';
import {provisionReceiver} from './provision.mjs';

const cwBase = array => btoa(String.fromCharCode(...array))
  .replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const cwRandom = () => cwBase(crypto.getRandomValues(new Uint8Array(32)));
const cwHash = async value => new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
const cwBlocked = stage => ({state:'blocked',stage});
const cwLocked = c => ['partial','existing','deployed_unverified'].includes(c?.state);
const cwCheck = (valid,stage) => {if(!valid) throw Object.assign(Error(stage),{cloudStage:stage})};

function cwConfig(e,origin) {
  const {CF_OAUTH_CLIENT_ID:clientId,CLOUD_SITE_SERVICE:service,CLOUD_SITE_ORIGIN:pin}=e;
  if (typeof origin!=='string' || typeof clientId !== 'string' || !/^[A-Za-z0-9._~-]{1,256}$/.test(clientId) ||
      typeof service !== 'string' || !/^[!-~]{16,8192}$/.test(service) ||
      pin !== origin || origin.length>261 || !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site$/.test(origin)) return null;
  const redirectUri=e.CF_OAUTH_REDIRECT_URI ?? origin+'/';
  // Direct private pilot or a pinned, operator-managed callback. No requester-chosen URL.
  if (typeof redirectUri!=='string' || (redirectUri !== origin+'/' &&
      !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+\/cloud-return$/.test(redirectUri))) return null;
  return {clientId,redirectUri};
}

function cwProblem(s,who,flow) {
  if (!who || who!==s.who || !s.login?.generation || !s.sub?.stream || !s.sub.checked ||
      !(s.sub.until>Date.now()) || s.subcheck?.stage!=='verified' || s.paused || s.error || s.cloudDisabled) return 'binding';
  if (s.inbox?.length || (s.delivery!=null && !(s.delivery>=200&&s.delivery<300)))return 'queue';
  if (s.timer || s.schedule || (s.lease?.background && s.lease.until>Date.now())) return 'schedule';
  if (flow && (flow.generation!==s.login.generation || flow.stream!==s.sub.stream)) return 'changed';
  return '';
}
function cwReview(s,who,config) {
  const c=s.cloud;
  if (s.timer) return {state:'existing',revokeFailed:c?.revokeFailed};
  if (cwLocked(c)) return {state:c.state,stage:c.stage,http:c.http,revokeFailed:c.revokeFailed};
  if (!config) return {state:'unavailable',stage:'setup'};
  const problem=cwProblem(s,who,c?.generation?c:null);
  if (problem) return {...cwBlocked(problem),revokeFailed:c?.revokeFailed};
  if (!c) return {state:'ready'};
  if (c.state==='choose_account') return {state:c.state,accounts:c.accounts,flowId:c.nonce};
  if (c.state==='authorizing')return {state:c.state,flowId:c.nonce};
  return {state:c.state==='exchanging'?'deploying':c.state,stage:c.stage,http:c.http,revokeFailed:c.revokeFailed};
}
// Narrow, read-only result for the original Dot. Never include the OAuth
// response, account picker, private origin, operator config or session data.
export function cloudSummary(s,e) {
  const {state,stage,http,revokeFailed}=cwReview(s,s.who,cwConfig(e,e.CLOUD_SITE_ORIGIN));
  return {state,...(stage&&{stage}),...(http&&{http}),...(revokeFailed&&{revokeFailed:true})};
}

export function cloudReserved(s) {
  const c=s.cloud;
  return !!c && (cwLocked(c) || c.state==='deploying' || c.until>Date.now());
}

export async function cloudControl({e,origin,who,action,input,readState,edit,source,send=fetch}) {
  const config=cwConfig(e,origin);
  const owner=s=>cwCheck(who && s.who===who,'binding');
  const usable=(s,flow)=>{
    owner(s);
    const reason=cwProblem(s,who,flow);
    cwCheck(!reason,reason);
    cwCheck(config,'setup');
    if(flow) cwCheck(flow.clientId===config.clientId && flow.redirectUri===config.redirectUri &&
      flow.origin===origin && flow.until>Date.now(),'expired');
  };
  const report=async()=>cwReview(await readState(),who,config);
  // Tokens live only in this invocation. Even a multi-account chooser
  // stores only display names and IDs, never an access or refresh token.
  const current=await readState();
  if(!who || current.who!==who) return cwBlocked('binding');
  const prev=current.cloud;
  if (prev?.until && prev.until<=Date.now()) {
    await edit(s=>{
      owner(s);
      if(s.cloud?.nonce!==prev.nonce || !(s.cloud.until<=Date.now())) return null;
      const out=s.cloud;
      s.cloud=out.state==='deploying'?{state:'partial',stage:'timeout'}:cwBlocked('expired');
      return out;
    });
    return report();
  }
  if(action==='status') return report();
  if(!input || typeof input!=='object' || Array.isArray(input)) return cwBlocked('consent');
  const fields=(...names)=>Object.keys(input).every(k=>names.includes(k));
  let flow,grant;
  try {
    if(action==='cancel'){
      await edit(s=>{
        owner(s);
        cwCheck(['authorizing','choose_account'].includes(s.cloud?.state) && fields('flowId') && s.cloud.nonce===input.flowId,'stale');
        const out=s.cloud;delete s.cloud;return out;
      });
      return report();
    }
    if(action==='start'||action==='select'){
      const choosing=action==='select';
      if(choosing)cwCheck(fields('accountId','flowId') && typeof input.accountId==='string','stale');
      else cwCheck(input.approved===true && fields('approved'),'consent');
      usable(current);
      const verifier=cwRandom(),proof=cwRandom(),nonce=cwRandom();
      const proofHash=cwBase(await cwHash(proof));
      const state=(config.redirectUri===origin+'/'?'':cwBase(new TextEncoder().encode(origin))+'.')+nonce;
      const url=await cloudAuthorize({...config,state,verifier,scopes:'workers-scripts.write'});
      await edit(s=>{
        usable(s);
        if(choosing){
          cwCheck(s.cloud?.state==='choose_account' && s.cloud.nonce===input.flowId &&
            s.cloud.accounts.some(a=>a.id===input.accountId),'stale');
          usable(s,s.cloud);
        }else cwCheck(!s.cloud || s.cloud.state==='blocked','stale');
        s.cloud={state:'authorizing',...config,origin,nonce,verifier,proofHash,oauthState:state,
          ...(choosing && {accountId:input.accountId}),
          generation:s.login.generation,stream:s.sub.stream,until:Date.now()+600000};
      });
      return {state:'authorizing',url,proof,flowId:nonce};
    }
    if(action==='finish'){
      cwCheck(fields('state','proof','code','error') && typeof input.proof==='string' &&
        /^[A-Za-z0-9_-]{43}$/.test(input.proof) && typeof input.state==='string','stale');
      const proofHash=cwBase(await cwHash(input.proof));
      // Claim *before* any external I/O, including redemption. No callback replay.
      flow=await edit(s=>{
        const f=s.cloud;
        cwCheck(f?.state==='authorizing' && f.oauthState===input.state && f.proofHash===proofHash,'stale');
        usable(s,f);
        s.cloud={...f,state:'exchanging',until:Date.now()+180000};
        delete s.cloud.verifier;delete s.cloud.proofHash;
        return f;
      });
      cwCheck(!('error' in input) && input.code,'consent');
      grant=await cloudExchange({...config,code:input.code,verifier:flow.verifier},send);
      const accounts=await cloudAccounts(grant.token,send);
      cwCheck(accounts.length>0,'oauth_accounts');
      if(!flow.accountId && accounts.length>1){
        const revoked=await cloudRevoke({...config,...grant},send);
        grant=null;
        if(!revoked)throw Object.assign(Error('revoke'),{cloudStage:'oauth_accounts',revokeFailed:true});
        await edit(s=>{
          usable(s,flow);
          cwCheck(s.cloud?.nonce===flow.nonce && s.cloud.state==='exchanging','changed');
          Object.assign(s.cloud,{state:'choose_account',accounts,until:Date.now()+120000});
        });
        return {state:'choose_account',accounts,flowId:flow.nonce};
      }
      if(flow.accountId)cwCheck(accounts.some(a=>a.id===flow.accountId),'oauth_accounts');
      else flow.accountId=accounts[0].id;
    } else return cwBlocked('stale');
    const name='dot-ilink-'+Array.from((await cwHash(origin)).slice(0,5),b=>b.toString(16).padStart(2,'0')).join('');
    await edit(s=>{
      usable(s,flow);
      cwCheck(s.cloud?.nonce===flow.nonce && s.cloud.state==='exchanging','changed');
      s.cloud={state:'deploying',nonce:flow.nonce,until:Date.now()+180000};
    });
    const result=await provisionReceiver({token:grant.token,accountId:flow.accountId,name,origin,
      service:e.CLOUD_SITE_SERVICE,source},send);
    const revoked=await cloudRevoke({...config,...grant},send);
    grant=null;
    const receipt={...result,...(!revoked && {revokeFailed:true})};
    await edit(s=>{
      owner(s);
      cwCheck(s.cloud?.state==='deploying' && s.cloud.nonce===flow.nonce,'changed');
      s.cloud=receipt;
    });
    return receipt;
  } catch(error) {
    const safe=['oauth_exchange','oauth_scope','oauth_accounts','oauth_config','oauth_code'];
    const stage=error?.cloudStage || (safe.includes(error?.message)?error.message:'changed');
    const revoked=!error?.revokeFailed && (!grant || await cloudRevoke({...config,...grant},send));
    const receipt={...cwBlocked(stage),...(!revoked && {revokeFailed:true})};
    if(flow){
      return await edit(s=>{
        if(s.who!==who || s.cloud?.nonce!==flow.nonce) return receipt;
        if(s.cloud.state==='deploying')receipt.state='partial';
        s.cloud=receipt;return receipt;
      }).catch(()=>({state:'partial',stage:'storage'}));
    }
    return receipt;
  }
}
