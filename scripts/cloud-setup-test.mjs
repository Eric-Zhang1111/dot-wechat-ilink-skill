// Offline only. All account, Site and Wrangler responses are synthetic.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

globalThis.fetch = () => assert.fail('Unexpected network request');
const {setup} = await import('./cloud-setup.mjs');
const accountId = 'a'.repeat(32), origin = 'https://demo.example.chatgpt.site';
const credential = 'fake-site-credential-ONLY';
const fixture = {
  site: {
    id:'s1', current_user_role:'owner', status:'active', access_mode:'custom',
    current_live_url:origin, platform_live_url:origin, siwc_bypass_bearer_token:credential,
    access_policy:{
      project_id:'s1', access_mode:'custom', allowed_account_user_ids:['u1'],
      allowed_users:[{account_user_id:'u1', role:'owner', is_external:false}],
      allowed_editors:[], allowed_groups:[], allowed_workspace_group_ids:[],
      allowed_tenant_group_ids:[], external_visitor_count:0
    }
  },
  accountId, status:{bound:true, subscribed:true, paused:false, error:null, timer:0},
  taskVerified:true, allowServiceSecret:true
};
const ok = data => ({status:0, stdout:JSON.stringify(data), stderr:''});
const missing = {status:1, stdout:'', stderr:'This Worker does not exist on your account. [code: 10007]'};
const clean = value => assert.ok(!JSON.stringify(value).includes(credential), 'Credential leaked');
const preview = ['whoami','list','dry-run'];
async function check({edit, deploy, replies = {}, state, expect, heartbeat = 0, latest = {}} = {}) {
  const input = structuredClone(fixture), calls = [], checks = [];
  edit?.(input);
  let config, mockError;
  function health(url, token) {
    checks.push([url === input.site.platform_live_url, token === credential]);
    return {available:true, bound:true, subscribed:true, paused:false, timer:heartbeat, poll:1, error:null,...latest};
  }
  function run(...args) {
    try { return mock(...args); } catch (e) { mockError = e; throw e; }
  }
  function mock(args, {cwd, env, input:stdin}) {
    const [cmd, sub] = args;
    const name = cmd === 'deployments' ? 'list' : cmd === 'secret' ? 'secret '+sub :
      args.includes('--dry-run') ? 'dry-run' : cmd;
    calls.push(name);
    clean({args,cwd,env});
    if (name === 'secret put') {
      assert.equal(args[2], 'SITE_SERVICE');
      assert.equal(String(stdin).trim(), credential);
    } else clean([stdin]);
    if (name === 'whoami' || name === 'list') assert.ok(args.includes('--json'));
    if (name === 'secret list') assert.deepEqual(args.slice(2), ['--format','json']);
    if (name === 'list' && calls.includes('dry-run') && replies.recheck) return replies.recheck;
    if (name === 'dry-run' || name === 'deploy') {
      config = JSON.parse(readFileSync(join(cwd,'wrangler.json'),'utf8'));
      clean(config);
      assert.equal(config.account_id, accountId);
      assert.equal(config.vars.SITE_ORIGIN, input.site.platform_live_url);
    }
    return replies[name] ?? ({
      whoami:ok({loggedIn:true, accounts:[{id:accountId}]}), list:missing,
      'dry-run':ok({}), deploy:ok({}), 'secret put':ok({}),
      'secret list':ok([{name:'SITE_SERVICE',type:'secret_text'}])
    })[name] ?? assert.fail('Unexpected command');
  }
  const result = setup(input, {deploy, run, health});
  if (state) {
    const out = await result;
    clean(out);
    assert.equal(out.state, state);
    if (state === 'deployed_unverified') assert.ok(checks.length);
  } else await assert.rejects(result, error => {
    assert.notEqual(error.code, 'ERR_ASSERTION');
    clean([String(error),error.stack,error]);
    return true;
  });
  if (mockError) throw mockError;
  assert.ok(checks.every(([url,token]) => url && token));
  if (expect) assert.deepEqual(calls, expect);
  else assert.ok(calls.every(c => ['whoami','list','dry-run'].includes(c)), 'Unexpected write');
  return config?.name;
}

for (const edit of [
  i => i.site.current_user_role = 'editor',
  i => i.site.access_mode = 'public',
  i => i.site.access_policy.allowed_account_user_ids.push('u2'),
  i => i.site.access_policy.external_visitor_count++,
  i => i.status.bound = false,
  i => i.status.subscribed = false,
  i => i.status.paused = true,
  i => i.taskVerified = false,
  i => i.allowServiceSecret = false,
  i => i.accountId = 'b'.repeat(32)
]) await check({edit, deploy:true});

await check({deploy:true, edit:i => i.status.timer = 1, state:'existing'});
await check({deploy:true, heartbeat:1, state:'existing'});
// Even a sparse check can belong to an active task. Require affirmative review
// and an unchanged record outside the cooldown using the Site's own clock.
const at = 2_000_000;
const scheduled = age => ({schedule:at-age,receiver:{checkedAt:at}});
const reviewed = (snapshot,confirmed=true) => i => {
  Object.assign(i.status,snapshot);
  i.scheduleInactive=confirmed;
};
const old = scheduled(130_001);
await check({edit:i=>Object.assign(i.status,old),state:'inspect_schedule',expect:[]});
await check({deploy:true,edit:reviewed(old,'yes'),state:'inspect_schedule',expect:[]});
for (const snapshot of [scheduled(130_000),scheduled(-1),{schedule:1},{schedule:'0'},{schedule:-1}])
  await check({deploy:true,edit:reviewed(snapshot),state:'inspect_schedule',expect:[]});
await check({deploy:true,latest:old,state:'inspect_schedule',expect:preview});
for (const latest of [scheduled(129_999),scheduled(150_000),{schedule:0},{schedule:old.schedule},
  {...old,receiver:{checkedAt:at-1}}])
  await check({deploy:true,edit:reviewed(old),latest,state:'inspect_schedule',expect:preview});
await check({edit:reviewed({schedule:0},false),state:'ready',expect:preview});
await check({deploy:true, replies:{list:ok([])}, state:'existing', expect:['whoami','list']});
for (const list of [{...missing,status:2}, {...missing,stderr:'Unknown failure [code: 10007]'},
  {...missing,stderr:'Permission denied '+credential}])
  await check({deploy:true, replies:{list}, expect:['whoami','list']});

const first = await check({state:'ready', expect:preview, edit:i => {
  delete i.site.siwc_bypass_bearer_token;
  delete i.allowServiceSecret;
}});
const second = await check({state:'ready', expect:preview, edit:i => {
  i.site.current_live_url = i.site.platform_live_url = 'https://other.example.chatgpt.site';
  i.site.id = i.site.access_policy.project_id = 's2';
}});
assert.ok(first && second && first !== second);
const verified = [...preview,'list'];
await check({deploy:true, replies:{recheck:ok([])}, state:'existing', expect:verified});
const writes = [...verified,'deploy','secret put'];
await check({deploy:true, replies:{'secret put':{status:1,stdout:credential,stderr:credential}}, expect:writes});
await check({deploy:true, replies:{'secret list':ok([])}, expect:[...writes,'secret list']});
await check({deploy:true, state:'deployed_unverified', expect:[...writes,'secret list']});
await check({deploy:true, edit:reviewed(old), latest:old,
  state:'deployed_unverified', expect:[...writes,'secret list']});
console.log('OK: private Site checks, scheduled polling, account, collisions, dry run, deployment and secret handling');
