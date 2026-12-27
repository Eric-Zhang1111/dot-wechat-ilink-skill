// Experimental MCP Apps UI. The caller authenticates the owner before dispatch.
// Only the static template is cacheable. Never interpolate a session into its HTML.
export const inlineResource = {
  uri: 'ui://dot-wechat/bind-v1.html',
  name: '微信扫码绑定',
  mimeType: 'text/html;profile=mcp-app',
};

const inlineNonce = '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$';
const inlineTool = (name, description, fields, model = false) => ({
  name, description,
  inputSchema: {type:'object', properties:fields, required:Object.keys(fields), additionalProperties:false},
  annotations: {readOnlyHint:model, destructiveHint:false, openWorldHint:!model},
  _meta: {ui: {resourceUri:inlineResource.uri, visibility:[model ? 'model' : 'app']}},
});
export const inlineTools = [
  inlineTool('wechat_bind_card', '在本人私聊中显示微信绑定卡片。只显示状态，由本人点击取码。若未显示卡片，请使用私有绑定页。', {}, true),
  inlineTool('wechat_bind_begin', '本人在卡片中点击后申请临时二维码。', {}),
  inlineTool('wechat_bind_scan', '查询本轮扫码状态，微信确认后绑定本人。', {nonce:{type:'string', pattern:inlineNonce}}),
];

// Route every failure through a fixed vocabulary. No upstream response or exception
// is copied into either the transcript or the widget. App-only tools return no text.
export async function inlineCall(name, args = {}, {begin, scan, status}) {
  const fail = () => ({content:[], isError:true, _meta:{status:'unavailable'}});
  const reply = state => ({content:[], _meta:{status:state}});
  const bound = status?.bound === true, subscribed = status?.subscribed === true, paused = status?.paused === true;
  if (!args || typeof args !== 'object' || Array.isArray(args)) return fail();
  const keys = Object.keys(args);
  const polling = name === 'wechat_bind_scan';
  if (polling ? keys.length !== 1 || keys[0] !== 'nonce' || typeof args.nonce !== 'string' ||
      !new RegExp(inlineNonce).test(args.nonce) : keys.length !== 0) return fail();
  if (name === 'wechat_bind_card') {
    const text = bound ? '微信已绑定，无需重新扫码。'
      : paused || !subscribed ? '请先核对微信订阅和收信状态。'
      : '请点击卡片生成二维码，用本人微信扫码确认。没有卡片时请使用私有绑定页。';
    return {content:[{type:'text',text}], structuredContent:{bound,subscribed,paused}};
  }
  if (!polling && name !== 'wechat_bind_begin') return fail();
  if (bound) return reply('bound');
  if (paused || !subscribed) return reply('inactive');
  try {
    if (!polling) {
      const {img, nonce} = await begin();
      if (typeof nonce !== 'string' || !new RegExp(inlineNonce).test(nonce) ||
          typeof img !== 'string' || img.length > 1500000 ||
          !/^data:image\/(?:png|jpeg|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/.test(img)) return fail();
      return {content:[], _meta:{status:'ready', img, nonce}};
    }
    const result = await scan({nonce:args.nonce});
    const allowed = ['wait','scaned','scanned','expired','canceled','confirmed','code','manual'];
    return allowed.includes(result?.status) ? reply(result.status) : fail();
  } catch (e) {
    if (polling && e?.safe === 'timeout') return reply('wait');
    if (e?.safe === 'stale') return reply('expired');
    if (e?.safe === 'qr_active') return reply('active');
    return fail();
  }
}

export const inlineContent = {
  uri:inlineResource.uri, mimeType:inlineResource.mimeType,
  _meta:{ui:{prefersBorder:true, csp:{connectDomains:[], resourceDomains:[]}}},
  text:String.raw`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>微信扫码绑定</title>
<style>
*{box-sizing:border-box}body{margin:0;color-scheme:light dark;font:15px/1.6 system-ui,sans-serif;color:light-dark(#182a25,#f4faf7)}
main{max-width:460px;margin:auto;text-align:center;padding:20px}h1{font-size:18px;margin:0}
p{margin:8px 0 14px}small{font-size:12px;opacity:.76}img{display:block;margin:12px auto;width:min(224px,100%);border:8px solid white;border-radius:12px;background:white}
button{font:inherit;font-weight:600;color:white;background:#087647;padding:10px 22px;min-height:44px;cursor:pointer;border:none;border-radius:22px}
button:disabled{opacity:.5;cursor:wait}button:focus-visible{outline:3px solid currentColor;outline-offset:3px}#stop{background:transparent;color:inherit;text-decoration:underline}[hidden]{display:none}
</style></head><body>
<main><h1>用微信连接 Dot</h1>
<img id="qr" hidden draggable="false" alt="仅限本人扫描的微信登录二维码">
<p id="hint" role="status" aria-live="polite">正在连接。若卡片不可用，请打开私有绑定页。</p>
<button id="start" disabled>生成微信二维码</button><button id="stop" hidden>停止查看</button>
<div><small>只在本人私聊中扫码。请勿分享或保存二维码。</small></div></main>
<script>
(() => {
  'use strict';
  const get = id => document.getElementById(id);
  const qr = get('qr'), hint = get('hint'), start = get('start'), stop = get('stop');
  const host = window.parent;
  const fallback = '请打开私有绑定页继续操作。';
  const success = '微信已绑定。请在 ClawBot 发一句话测试。基础模式收信仍需打开私有绑定页。';
  let target = '*', ready = false, closed = false, request, nextId = 0;
  let active = false, nonce = '', expires, pollTimer, deadline, resize;
  function post(payload) {
    host.postMessage({jsonrpc:'2.0', ...payload}, target);
  }
  function clearRequest() {
    if (request) clearTimeout(request.timer);
    request = undefined;
  }
  function finish(message, retry = false) {
    clearRequest();
    clearTimeout(pollTimer);
    clearTimeout(expires);
    active = false;
    nonce = '';
    qr.hidden = true;
    qr.removeAttribute('src');
    hint.textContent = message;
    stop.hidden = true;
    start.disabled = !retry;
    start.hidden = !retry;
  }
  function rpc(method, params, result, timeout) {
    const id = ++nextId;
    request = {id, result, timer:setTimeout(() => finish('连接超时。' + fallback), timeout)};
    try { post({id, method, params}); } catch { finish(fallback); }
  }
  function call(name, args, done) {
    rpc('tools/call', {name, arguments:args}, result => {
      if (!active) return;
      if (Date.now() >= deadline) return expire();
      if (!result?._meta || result.isError) return finish(fallback);
      done(result._meta);
    }, 43000);
  }
  function expire() { finish('二维码已过期，请重新生成。', true); }
  function poll() {
    if (!active || !nonce) return;
    if (Date.now() >= deadline) return expire();
    call('wechat_bind_scan', {nonce}, data => {
      switch (data.status) {
        case 'wait': break;
        case 'scaned': case 'scanned':
          hint.textContent = '已扫码，请在微信中确认。';
          qr.hidden = true;
          qr.removeAttribute('src');
          break;
        case 'bound': case 'confirmed': return finish(success);
        case 'code': case 'manual': return finish('需要额外验证。请在私有绑定页重新生成二维码并验证，勿把验证码发进聊天。');
        case 'expired': return expire();
        case 'canceled': return finish('微信已取消本次扫码。', true);
        default: return finish(fallback);
      }
      pollTimer = setTimeout(poll, 1500);
    });
  }
  start.onclick = () => {
    if (active || closed || !ready || start.disabled) return;
    active = true;
    start.disabled = true;
    start.hidden = true;
    stop.hidden = false;
    hint.textContent = '正在申请临时二维码…';
    deadline = Date.now() + 180000;
    expires = setTimeout(expire, 180000);
    call('wechat_bind_begin', {}, data => {
      if (data.status === 'bound') return finish(success);
      if (data.status === 'active') return finish('已有二维码正在使用。请返回原卡片，或在私有绑定页换码。');
      if (data.status !== 'ready' || typeof data.img !== 'string' || typeof data.nonce !== 'string' ||
          !/^data:image\/(?:png|jpeg|svg\+xml);base64,[a-zA-Z0-9+/]+={0,2}$/.test(data.img)) return finish(fallback);
      nonce = data.nonce;
      qr.src = data.img;
      qr.hidden = false;
      hint.textContent = '用本人微信扫码，在手机上确认。';
      pollTimer = setTimeout(poll, 1500);
    });
  };
  stop.onclick = () => finish('已隐藏二维码并停止查询。已发出的确认仍可能生效，请在私有绑定页核对。');
  qr.onerror = () => { if (active && !qr.hidden) finish(fallback); };
  function close() {
    closed = true;
    resize?.disconnect();
    finish('卡片已关闭。' + fallback);
  }
  window.addEventListener('pagehide', close);
  window.addEventListener('message', event => {
    if (closed || event.source !== host || (target !== '*' && target !== event.origin)) return;
    const msg = event.data;
    if (!msg || msg.jsonrpc !== '2.0') return;
    if (msg.method === 'ui/resource-teardown') {
      close();
      if (msg.id != null) post({id:msg.id, result:{}});
      return;
    }
    if (msg.method === 'ui/notifications/tool-result') {
      const state = msg.params?.structuredContent;
      if (state?.bound) finish(success);
      else if (state?.paused || state?.subscribed === false) finish('请先让 Dot 核对收信和订阅状态。');
      return;
    }
    if (msg.method || !request || msg.id !== request.id) return;
    const done = request.result;
    clearRequest();
    if (msg.error || !msg.result) return finish(fallback);
    if (!ready && event.origin && event.origin !== 'null') target = event.origin;
    done(msg.result);
  });
  if (host === window) return finish(fallback);
  rpc('ui/initialize', {
    protocolVersion:'2026-01-26', appInfo:{name:'dot-wechat-binding', version:'1.0.0'}, appCapabilities:{}
  }, () => {
    ready = true;
    post({method:'ui/notifications/initialized', params:{}});
    if (typeof ResizeObserver !== 'undefined') {
      resize = new ResizeObserver(() => {
        if (!closed) post({method:'ui/notifications/size-changed', params:{height:document.body.scrollHeight}});
      });
      resize.observe(document.body);
    }
    hint.textContent = '确认在本人的 Dot 私聊中，再点击生成。';
    start.disabled = false;
  }, 12000);
})();
</script></body></html>`,
};
