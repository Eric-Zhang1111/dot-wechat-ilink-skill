// Static onboarding. No config, secrets, live connection or user-specific state in the HTML.
export function landing(nonce) {
  if(typeof nonce!=='string'||!/^[a-zA-Z0-9+/_-]{1,160}={0,2}$/.test(nonce))throw Error('Invalid CSP nonce');
  return String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="referrer" content="strict-origin">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>微信接入 · Dot</title>
<style nonce="${nonce}">
:root{--bg:#f5f7f6;--paper:#fff;--ink:#162820;--dim:#53645d;--line:#dce5df;--brand:#006942;--soft:#e6f6ec;--warn:#a02c23;--button:#0b7148}
@media(prefers-color-scheme:dark){:root{--bg:#111815;--paper:#19221e;--ink:#e8f3ed;--dim:#adbbb4;--line:#36463d;--brand:#7ae1ab;--soft:#153f2a;--warn:#ffaba2;--button:#087548}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.65 system-ui,"PingFang SC","Microsoft YaHei",sans-serif}
main{width:min(640px,calc(100% - 32px));margin:auto;padding:clamp(25px,6vh,70px) 0 48px}
header,.row,summary{display:flex;align-items:center;gap:10px}
header{font-size:16px;font-weight:640}
header span{margin-left:auto;color:var(--dim);font-weight:500;font-size:13px}
h1{font-size:clamp(27px,5vw,34px);line-height:1.32;margin:24px 0 8px;letter-spacing:-.035em}
h2,summary{font-size:17px;font-weight:650;margin:0;color:var(--ink)}
p{margin:6px 0 14px;color:var(--dim)}
small,.aside{font-size:13px;color:var(--dim)}
.aside{margin:14px 0 0}
.card{margin-top:22px;background:var(--paper);border:1px solid var(--line);border-radius:22px;box-shadow:0 3px 8px #163e2004;padding:0 clamp(16px,4vw,28px)}
section,details{padding:22px 0}
section{position:relative;padding-left:40px}
section+section,details,.divider{border-top:1px solid var(--line)}
.num{position:absolute;left:0;top:23px;font-weight:640;font-size:14px;width:26px;line-height:26px;border-radius:50%;background:var(--soft);color:var(--brand);text-align:center}
:last-child{margin-bottom:0}
a{color:var(--brand);text-decoration:underline;text-underline-offset:3px}
button,input,textarea{font:inherit;border-radius:12px;min-height:44px;border:1px solid var(--line);padding:8px 13px;color:inherit;background:var(--paper)}
button,summary{cursor:pointer;touch-action:manipulation}
button{font-size:14px;font-weight:600;flex-shrink:0}
button:disabled{opacity:.6;cursor:wait}
.positive{color:white;background:var(--button);border-color:transparent}
.quiet{border:none;background:transparent;font-weight:500;color:var(--brand);padding:6px 4px}
.danger{color:var(--warn)}
button:hover:enabled{filter:brightness(.94)}
:focus-visible{outline:3px solid var(--brand);outline-offset:3px}
input,textarea{font-size:16px;min-width:0;flex:1;width:100%}
#endpoint{font:13px/1.5 ui-monospace,monospace;background:var(--bg);padding:11px;border-radius:10px;flex:1;overflow-wrap:anywhere;user-select:all}
#manual{margin-top:10px;resize:vertical}
#instruction{font-size:14px;overflow-wrap:anywhere;padding:13px;background:var(--bg);border-radius:12px}
#notice{font-size:14px;color:var(--brand);margin:8px 0 0}
summary{list-style:none;justify-content:space-between;font-size:15px}
summary::-webkit-details-marker{display:none}
summary:after{content:"+";font-size:22px;font-weight:400;line-height:1;color:var(--brand)}
details[open] summary:after{content:"−"}
details[open] summary{margin-bottom:14px}
#message{margin:10px 0 0}
#qrbox{text-align:center}
#qr{display:block;max-width:100%;width:234px;margin:14px auto 6px;border:12px solid white;border-radius:16px;background:white}
#session{margin-top:12px}
#tools{flex-wrap:wrap}
#lock{margin-left:auto}
.divider{margin-top:16px;padding-top:14px}
#confirm{background:var(--bg);border-radius:12px;padding:12px;margin-top:12px}
#confirm p{margin:0 0 10px}
[hidden]{display:none!important}
@media(max-width:490px){main{width:calc(100% - 24px)}section{padding-left:0}h2{padding-left:36px}.card{margin-top:16px}#urlrow{align-items:stretch;flex-direction:column}#tools{gap:7px}#endpoint{font-size:14px}.row{gap:8px}}
</style>
</head>
<body>
<main>
<header>
<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="10" fill="#087548"/><path fill="#fff" d="M17 6c6 0 10 4.2 10 9.5S22.8 25 17 25a14 14 0 0 1-5-.9L6 27l1.4-6.1A9.3 9.3 0 0 1 6 15.5C6 10.2 10.5 6 17 6Z"/><circle fill="#087548" cx="16.5" cy="15.5" r="4"/></svg>
Dot 微信助手<span>2.0 开发预览</span>
</header>
<h1>用微信和你的 Dot 聊天</h1>
<p>仅接收你发给 ClawBot 的私聊文字。</p>
<div class="card">
<section>
<span class="num" aria-hidden="true">1</span>
<h2>连接 ChatGPT</h2>
<p>打开网页版的 <a href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">ChatGPT 插件</a>，点「＋」添加自定义 MCP 服务器。填写下方地址，选择 OAuth 自动发现，客户端 ID 和密钥留空。在本人的部署网址输入刚设置的连接密码，确认授权并安装。</p>
<div class="row" id="urlrow"><code id="endpoint"></code><button id="copyUrl" class="positive">复制地址</button></div>
</section>
<section>
<span class="num" aria-hidden="true">2</span>
<h2>让 Dot 接收来信</h2>
<p>在原来的 Dot 私聊里选择新插件，发送接入指令。在绑定卡片里用本人微信扫码。</p>
<div class="row"><button id="copyPrompt">复制接入指令</button><button class="quiet" id="preview" aria-controls="instruction" aria-expanded="false">查看内容</button></div>
<p id="instruction" hidden></p>
<textarea id="manual" rows="5" readonly hidden aria-label="手动复制"></textarea>
<p id="notice" role="status" hidden></p>
</section>
<section>
<span class="num" aria-hidden="true">3</span>
<h2>验证关页收信</h2>
<p>绑定后关闭所有绑定页，在微信里给 ClawBot 发「你好」，确认只收到一条对应回复。</p>
</section>
<details id="owner">
<summary>没看到扫码卡片？在这里绑定或管理</summary>
<form id="login" autocomplete="off">
<p>确认这是你部署的地址，再输入 Cloudflare 部署时设置的 OWNER_KEY。请勿把它发给 Dot 或其他人。</p>
<div class="row"><input id="password" type="password" required minlength="24" maxlength="128" aria-label="管理密钥" autocomplete="off" placeholder="管理密钥"><button id="unlock" class="positive">查看</button></div>
</form>
<p id="message" role="status"></p>
<div id="session" hidden>
<div id="qrbox" hidden>
<img id="qr" alt="本人微信扫码绑定，切勿转发" draggable="false">
<form id="verification" class="row" hidden>
<input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required aria-label="微信确认码" placeholder="微信确认码">
<button class="positive" id="submitCode">确认</button>
</form>
<button id="cancel" class="quiet">隐藏二维码</button>
</div>
<div id="tools" class="row">
<button id="start" class="positive" hidden>生成微信二维码</button>
<button id="refresh">刷新状态</button>
<button id="pause" hidden>暂停收信</button>
<button id="lock" class="quiet">锁定</button>
</div>
<div id="manage" class="divider" hidden>
<button class="quiet danger" id="disconnect">解除绑定</button>
<div id="confirm" hidden>
<p>解绑将清除本站微信数据和授权，无法撤销。请同时在 ChatGPT 停用原来的来信任务。</p>
<div class="row"><button id="keep">取消</button><button id="erase" class="danger">确认清除并解绑</button></div>
</div>
</div>
</div>
</details>
</div>
<p class="aside">如果这个微信已接入旧版，请先核对原收信器，避免同时运行两个实例。</p>
</main>
<script nonce="${nonce}">
(() => {
'use strict';
const $=id=>document.getElementById(id);
const endpoint=location.origin+'/mcp';
$('endpoint').textContent=endpoint;
const prompt='请在当前 Dot 私聊中，通过我刚安装的微信助手插件（'+endpoint+'）只接收和回复本人私聊文字。无需终端，不要创建或修改站点。核对 wechat_status、已保存的任务和收信器。复用匹配的来信订阅，有冲突就停止。仅在确认两边都没有时订阅 wechat.message.received（空参数）。对每个不同的非空 ref，只用该 ref 调用 wechat_inbox，仅当有一条精确匹配的待答私聊文字时用 wechat_reply 回复一次。不要主动轮询、重发、派工、改设置、查私密资料或联系他人。敏感请求回 ChatGPT 确认。订阅核对成功后，已绑定就跳过扫码，否则显示 wechat_bind_card 让我扫码。卡片不支持时让我回到本页绑定。不要向我索取密钥。';
$('instruction').textContent=prompt;
$('preview').onclick=()=>{
  $('instruction').hidden=!$('instruction').hidden;
  $('preview').setAttribute('aria-expanded',String(!$('instruction').hidden));
  $('preview').textContent=$('instruction').hidden?'查看内容':'收起内容';
};
async function copy(value,label){
  $('manual').hidden=true;
  $('notice').hidden=false;
  try{
    await navigator.clipboard.writeText(value);
    $(label).textContent='已复制';
    $('notice').textContent=label==='copyPrompt'?'请把接入指令发给你的 Dot。':'请将地址填入 ChatGPT 插件的服务器地址栏。';
  }catch{
    $('manual').value=value;$('manual').hidden=false;$('manual').select();
    $('notice').textContent='浏览器无法自动复制，请手动复制上方内容。';
  }
}
$('copyUrl').onclick=()=>copy(endpoint,'copyUrl');
$('copyPrompt').onclick=()=>copy(prompt,'copyPrompt');
let secret='',epoch=0,scanId='',timer,expiry,lockTimer,request,paused=false;
const actions=['unlock','submitCode','refresh','start','pause','disconnect','erase','keep'];
function busy(on){for(const id of actions)$(id).disabled=on}
function hint(text){$('message').textContent=text}
function clearQR(){
  clearTimeout(timer);clearTimeout(expiry);scanId='';
  $('qrbox').hidden=true;$('qr').removeAttribute('src');
  $('code').value='';$('verification').hidden=true;
}
function reset(message=''){
  ++epoch;
  clearTimeout(lockTimer);request?.abort();request=null;
  clearQR();secret='';$('password').value='';busy(false);
  $('login').hidden=false;$('session').hidden=true;$('confirm').hidden=true;
  $('disconnect').hidden=false;$('refresh').hidden=false;
  hint(message);
}
function closeQR(message){
  ++epoch;request?.abort();request=null;clearQR();busy(false);
  $('refresh').hidden=false;$('start').hidden=false;$('manage').hidden=false;hint(message);
}
$('owner').ontoggle=()=>{if(!$('owner').open)reset()};
$('lock').onclick=()=>reset();
window.addEventListener('pagehide',()=>reset());
$('cancel').onclick=()=>closeQR('二维码已隐藏。请先刷新状态，等原二维码过期后再生成。');
function render(state){
  if(!state||typeof state.bound!=='boolean'||typeof state.subscribed!=='boolean'||typeof state.paused!=='boolean'){
    reset('暂时无法核对收信状态，请稍后再试。');return;
  }
  paused=state.paused;
  $('session').hidden=false;$('login').hidden=true;
  $('start').hidden=state.bound||!state.subscribed||paused||!!state.error;
  $('pause').hidden=!state.bound&&!paused;
  $('pause').textContent=paused?'恢复收信':'暂停收信';
  $('manage').hidden=false;
  $('disconnect').textContent=state.bound?'解除绑定':'清除本站授权';
  $('refresh').hidden=false;
  $('confirm').hidden=true;$('disconnect').hidden=false;
  let text;
  if(state.error==='expired')text='微信登录已失效，请让原来的 Dot 核对绑定状态。';
  else if(paused)text='收信已暂停。';
  else if(!state.subscribed)text='还没有有效订阅。请先完成第 2 步，再刷新状态。';
  else if(state.error)text='最近一次查收失败。请让 Dot 核对收信状态。';
  else if(!state.bound)text='已订阅。请生成二维码，用本人微信扫码。';
  else if(Number.isSafeInteger(state.timer)&&state.timer>0&&Number.isSafeInteger(state.checkedAt)&&
    state.checkedAt>=state.timer&&state.checkedAt-state.timer<130000){
    text='已绑定。最近一次云端查收时间为 '+new Date(state.timer).toLocaleTimeString('zh-CN')+'。请按第 3 步测试回复。';
  }else text='已绑定。尚未看到最近的云端查收记录，稍后可刷新状态。';
  hint(text);
}
async function api(path,extra={}){
  if(!secret||request||location.protocol!=='https:')return;
  const current=epoch,ctrl=new AbortController();
  request=ctrl;busy(true);
  const timeout=setTimeout(()=>ctrl.abort(),path==='scan'?42000:30000);
  try{
    const r=await fetch('/owner/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Dot-UI':'1'},
      body:JSON.stringify({key:secret,...extra}),mode:'same-origin',redirect:'error',cache:'no-store',credentials:'omit',signal:ctrl.signal});
    if(current!==epoch)return;
    if(r.status===401||r.status===403){reset('无法验证。请核对网址和管理密钥。');return}
    if(r.status===429){reset('请求过多，请稍后再试。');return}
    let d;
    try{d=await r.json()}catch{}
    if(current!==epoch)return;
    if(!r.ok||!d||d.error&&['scan','begin'].includes(path)){
      if(path==='scan'&&d?.error==='timeout'&&!extra.code)return {status:'wait'};
      if(path==='begin'&&d?.error==='qr_active'){
        hint('已有二维码。请回原卡片扫码，或等待约三分钟后再试。');return;
      }
      throw Error();
    }
    return d;
  }catch{
    if(current!==epoch)return;
    if(scanId)closeQR('扫码状态暂时无法确认。请先刷新状态，不要重复扫码。');
    else if(!$('login').hidden||path==='disconnect')reset('未能确认操作结果，请重新查看状态。');
    else hint('暂时无法确认，请稍后刷新状态。');
  }finally{
    clearTimeout(timeout);
    if(request===ctrl){request=null;busy(false)}
  }
}
async function update(path){
  const result=await api(path);
  if(result&&secret)render(result);
}
$('login').onsubmit=e=>{
  e.preventDefault();
  if(request)return;
  if(location.protocol!=='https:'){reset('请通过本人部署的 HTTPS 地址打开。');return}
  secret=$('password').value;$('password').value='';
  if(secret.length<24||secret.length>128){reset('请核对管理密钥。');return}
  clearTimeout(lockTimer);lockTimer=setTimeout(()=>reset('页面已自动锁定。'),300000);
  return update('status');
};
$('refresh').onclick=()=>update('status');
$('pause').onclick=()=>update(paused?'resume':'pause');
$('disconnect').onclick=()=>{$('confirm').hidden=false;$('disconnect').hidden=true};
$('keep').onclick=()=>{if(!request){$('confirm').hidden=true;$('disconnect').hidden=false}};
$('erase').onclick=async()=>{
  if($('confirm').hidden)return;
  const done=await api('disconnect');
  if(done?.ok===true)reset('已解除绑定。请在 ChatGPT 里核对并停用对应来信任务。');
  else if(done)reset('解除绑定结果不明，请重新查看状态。');
};
async function watch(code){
  const id=scanId;
  if(!id)return;
  const r=await api('scan',code?{nonce:id,code}:{nonce:id});
  if(!r||scanId!==id)return;
  if(r.status==='confirmed'){
    clearQR();$('refresh').hidden=false;$('start').hidden=true;
    hint('微信已确认，正在核对绑定状态。');await update('status');return;
  }
  if(r.status==='code'){
    $('verification').hidden=false;hint('请输入微信显示的确认码。');return;
  }
  if(!['wait','scaned','scanned'].includes(r.status)){
    closeQR(r.status==='manual'?'请先在微信内完成验证，再刷新状态。':'二维码已失效，请重新生成。');return;
  }
  if(r.status!=='wait')hint('已扫码，请在微信中确认。');
  timer=setTimeout(watch,2200);
}
$('verification').onsubmit=e=>{
  e.preventDefault();
  const code=$('code').value.trim();$('code').value='';
  if(request||!scanId||!/^\d{1,12}$/.test(code)){hint('请核对微信显示的数字确认码。');return}
  $('verification').hidden=true;return watch(code);
};
$('start').onclick=async()=>{
  if(scanId||$('start').hidden)return;
  const result=await api('begin');
  if(!result||!secret)return;
  const {nonce,img}=result;
  if(typeof nonce!=='string'||!nonce||nonce.length>128||typeof img!=='string'||img.length>1500000||
     !/^data:image\/(?:png|jpeg|svg\+xml);base64,[a-zA-Z0-9+/]+={0,2}$/.test(img)){
    hint('无法显示二维码。请刷新状态。');return;
  }
  scanId=nonce;
  $('start').hidden=true;$('refresh').hidden=true;$('qrbox').hidden=false;
  $('confirm').hidden=true;$('disconnect').hidden=false;$('manage').hidden=true;
  $('qr').src=img;hint('用本人微信扫码确认。请勿分享或保存二维码。');
  expiry=setTimeout(()=>closeQR('二维码已过期，请先刷新状态。'),180000);
  timer=setTimeout(watch,2200);
};
})();
</script>
</body></html>`;
}
