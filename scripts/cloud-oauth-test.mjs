// No Cloudflare account, user information, network requests or real grants.
import assert from 'node:assert/strict';
import {cloudAuthorize,cloudExchange,cloudAccounts,cloudRevoke} from '../assets/cloud-oauth.mjs';
globalThis.fetch = () => assert.fail('Unexpected network request');

// Public interoperability example from RFC 7636 Appendix B.
const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const clientId = 'fake-client', redirectUri = 'https://app.example/callback';
const state = 'x'.repeat(43), scopes = 'workers-scripts.write';
const token = 'demo-opaque.fake-token', refreshToken = 'demo-refresh', code = 'fake+code=value';
const input = {clientId,redirectUri,verifier,scopes,state};
const auth = new URL(await cloudAuthorize(input));
assert.equal(auth.origin+auth.pathname,'https://dash.cloudflare.com/oauth2/auth');
assert.deepEqual(Object.fromEntries(auth.searchParams),{
  client_id:clientId,response_type:'code',response_mode:'fragment',scope:scopes,
  redirect_uri:redirectUri,state,code_challenge:challenge,code_challenge_method:'S256'
});
assert.equal(auth.href.includes(verifier),false);
const relayState = 'aHR0cHM6Ly9kZW1vLmNoYXRncHQuc2l0ZQ.'+state;
const relay = await cloudAuthorize({...input,state:relayState,scopes:[scopes]});
assert.equal(new URL(relay).searchParams.get('state'),relayState);
for (const [key,value,reason] of [
  ['clientId','','config'],['redirectUri','http://app.example/','config'],
  ['redirectUri',redirectUri+'?dest=evil','config'],['redirectUri',redirectUri+'#fragment','config'],
  ['redirectUri','https://user@app.example/cb','config'],['redirectUri','invalid','config'],
  ['verifier',verifier.slice(1),'verifier'],['verifier',verifier+'+','verifier'],
  ['verifier','a'.repeat(129),'verifier'],['state',state.slice(1),'state'],
  ['state','bad!.'+state,'state'],['scopes',[scopes,'offline_access'],'scope'],
  ['scopes','workers_scripts:write','scope'],['scopes','workers-scripts.read','scope']
]) await assert.rejects(cloudAuthorize({...input,[key]:value}),{message:'oauth_'+reason});

function mock(...replies) {
  const calls = [];
  const send = async (url,opts)=>{
    calls.push({url,opts});
    const result = replies.shift();
    if (result instanceof Error) throw result;
    return result;
  };
  return {send,calls};
}

const grant = {token_type:'Bearer',access_token:token,expires_in:3600,scope:scopes};
const args = {clientId,redirectUri,verifier,code};
const m = mock(Response.json({...grant,refresh_token:refreshToken}),Response.json({...grant,scope:undefined}));
assert.deepEqual(await cloudExchange(args,m.send),{token,refreshToken});
assert.deepEqual(await cloudExchange(args,m.send),{token});
for (const {url,opts} of m.calls) {
  assert.equal(url,'https://dash.cloudflare.com/oauth2/token');
  assert.equal(opts.method,'POST');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.credentials,'omit');
  assert.ok(opts.signal instanceof AbortSignal);
  assert.deepEqual(opts.headers,{'Content-Type':'application/x-www-form-urlencoded'});
  assert.deepEqual(Object.fromEntries(new URLSearchParams(opts.body)),{
    client_id:clientId,redirect_uri:redirectUri,grant_type:'authorization_code',code,code_verifier:verifier
  });
}
await assert.rejects(cloudExchange({...args,code:'bad\ncode'},m.send),{message:'oauth_code'});
assert.equal(m.calls.length,2);
for (const reply of [new Error(token),Response.json({error:refreshToken},{status:400}),
  Response.redirect('https://other.example/'),new Response(token),Response.json(null),
  {status:200,redirected:true,json:()=>grant}]) {
  const bad = mock(reply);
  await assert.rejects(cloudExchange(args,bad.send),{message:'oauth_exchange'});
  assert.equal(bad.calls.length,1);
}
for (const [patch,reason] of [
  [{scope:'workers-scripts.read'},'oauth_scope'],[{scope:scopes+' zone.read'},'oauth_scope'],
  [{token_type:'other'},'oauth_exchange'],[{expires_in:0},'oauth_exchange']
]) {
  const bad = mock(Response.json({...grant,...patch}),new Response(''));
  await assert.rejects(cloudExchange(args,bad.send),{message:reason});
  assert.equal(bad.calls[1].url,'https://dash.cloudflare.com/oauth2/revoke');
}

const a = {id:'a'.repeat(32),name:'测试账户'}, b = {id:'b'.repeat(32),name:'Team'};
const paged = (result,result_info)=>Response.json({success:true,result,result_info});
const two = mock(paged([{...a,settings:{email:'private'}}],{page:1,count:1,total_count:2}),
  paged([b],{page:2,count:1,total_count:2}));
assert.deepEqual(await cloudAccounts(token,two.send),[a,b]);
for (const [i,{url,opts}] of two.calls.entries()) {
  assert.equal(url,'https://api.cloudflare.com/client/v4/accounts?page='+(i+1)+'&per_page=50');
  assert.equal(opts.method,'GET');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.credentials,'omit');
  assert.deepEqual(opts.headers,{Authorization:'Bearer '+token});
}
assert.deepEqual(await cloudAccounts(token,mock(paged([a])).send),[a]);
assert.deepEqual(await cloudAccounts(token,mock(paged([])).send),[]);
for (const replies of [
  [new Error(token)],[Response.json({error:token},{status:403})],[Response.json({success:false,result:[a]})],
  [paged([a,a])],[paged([{...a,id:'wrong'}])],[paged([{...a,name:'bad\u202e'}])],
  [paged([a],{page:2})],[paged([a],{total_count:2}),paged([],{total_count:2})],
  [paged([a],{total_count:2}),paged([b],{total_count:3})],[paged([a],{per_page:1}),paged([a])]
]) await assert.rejects(cloudAccounts(token,mock(...replies).send),{message:'oauth_accounts'});
await assert.rejects(cloudAccounts(token+'\r\n',m.send),{message:'oauth_accounts'});
assert.equal(m.calls.length,2);

const rev = mock(new Error(refreshToken),new Response(''),new Response(''));
assert.equal(await cloudRevoke({clientId,token,refreshToken},rev.send),false);
assert.equal(await cloudRevoke({clientId,token},rev.send),true);
assert.equal(rev.calls.length,3);
for (const [i,{url,opts}] of rev.calls.entries()) {
  assert.equal(url,'https://dash.cloudflare.com/oauth2/revoke');
  assert.equal(opts.method,'POST');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.credentials,'omit');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(opts.body)),{
    client_id:clientId,token:i ? token : refreshToken,token_type_hint:i ? 'access_token' : 'refresh_token'
  });
}
assert.equal(await cloudRevoke({clientId,token},mock(new Response('',{status:403})).send),false);
assert.equal(await cloudRevoke({clientId,token:''},rev.send),false);
assert.equal(rev.calls.length,3);
console.log('Cloudflare authorization, PKCE, scope, account selection and revocation tests passed (offline)');
