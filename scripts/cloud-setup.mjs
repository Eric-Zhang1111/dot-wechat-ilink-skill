// Advanced setup only. Never persist a Site response, credentials or CLI output.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

class SetupError extends Error {}
function requireState(ok, message) {
  if (!ok) throw new SetupError(message);
}
function parse(raw, message) {
  try { return JSON.parse(raw); } catch { throw new SetupError(message); }
}

export function privateOrigin(site) {
  const p = site?.access_policy;
  const user = p?.allowed_users?.[0];
  const empty = v => Array.isArray(v) && v.length === 0;
  requireState(site?.id && site.current_user_role === 'owner' && site.status === 'active' &&
    site.access_mode === 'custom' && p?.project_id === site.id && p.access_mode === 'custom' &&
    p.allowed_account_user_ids?.length === 1 && p.allowed_users?.length === 1 &&
    user?.role === 'owner' && !user.is_external && user.account_user_id &&
    user.account_user_id === p.allowed_account_user_ids[0] && p.external_visitor_count === 0 &&
    [p.allowed_editors, p.allowed_groups, p.allowed_workspace_group_ids, p.allowed_tenant_group_ids].every(empty),
    'Confirm the Site is active, owned by this user and accessible only to them.');
  const url = site.platform_live_url;
  requireState(typeof url === 'string' && url === site.current_live_url &&
    /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site\/?$/.test(url),
    'Use the canonical private Site origin from Sites.');
  return new URL(url).origin;
}

function checkStatus(s) {
  requireState(s?.bound === true && s.subscribed === true && s.paused === false &&
    s.error === null && Number.isSafeInteger(s.timer) && s.timer >= 0,
    'Check the binding, subscription, pause state and last error before setup.');
}

function needsScheduleReview(s, confirmed, previous = s) {
  // v1.7 predates schedule. A change after preflight invalidates the review.
  if ((s.schedule ?? 0) !== (previous.schedule ?? 0)) return true;
  if (s.schedule === undefined || s.schedule === 0) return false;
  const at = s.receiver?.checkedAt;
  return confirmed !== true || !Number.isSafeInteger(s.schedule) || s.schedule < 0 ||
    !Number.isSafeInteger(at) || at - s.schedule <= 130_000;
}

async function readHealth(origin, token) {
  const response = await fetch(origin + '/health', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{'X-Dot-Timer':'1','OAI-Sites-Authorization':'Bearer ' + token}
  });
  requireState(response.ok, 'Private Site health check failed.');
  return response.json();
}

const wrangler = (args, opts) => spawnSync('wrangler', args, {
  ...opts, encoding:'utf8', timeout:120000, windowsHide:true, shell:false
});

export async function setup(input, {deploy=false, run=wrangler, health=readHealth}={}) {
  const {site, accountId, status, taskVerified, allowServiceSecret, scheduleInactive} = input ?? {};
  const origin = privateOrigin(site);
  checkStatus(status);
  requireState(taskVerified === true, 'Confirm the saved task in the intended Dot.');
  if (needsScheduleReview(status, scheduleInactive)) return {state:'inspect_schedule'};
  if (status.timer > 0) return {state:'existing'};
  requireState(typeof accountId === 'string' && /^[a-f0-9]{32}$/.test(accountId),
    'Select a specific Cloudflare account.');
  const token = site.siwc_bypass_bearer_token;
  if (deploy) requireState(allowServiceSecret === true && typeof token === 'string' &&
    token.length >= 16 && !/\s/.test(token), 'Owner consent and protected service input required.');

  const cwd = mkdtempSync(join(tmpdir(),'dot-receiver-'));
  let stage = 'configuration';
  try {
    const configPath = join(cwd,'wrangler.json');
    const prepare = fileURLToPath(new URL('./timer-config.mjs', import.meta.url));
    requireState(spawnSync(process.execPath,[prepare,origin,cwd],{stdio:'ignore'}).status === 0,
      'Receiver preparation failed.');
    const config = JSON.parse(readFileSync(configPath,'utf8'));
    config.account_id = accountId;
    writeFileSync(configPath,JSON.stringify(config));
    const env = {...process.env, CLOUDFLARE_ACCOUNT_ID:accountId, WRANGLER_SEND_METRICS:'false',
      WRANGLER_LOG_PATH:join(cwd,'logs'), WRANGLER_HIDE_BANNER:'true', NO_COLOR:'1', CI:'true'};
    delete env.SITE_SERVICE;
    const invoke = (args, data) => run(args, {cwd,env,input:data});
    const command = async (args, data) => {
      const r = await invoke(args,data);
      requireState(r.status === 0, 'Wrangler failed during ' + stage + '. Inspect the deployment before retrying.');
      return r.stdout;
    };
    stage = 'account verification';
    const identity = parse(await command(['whoami','--json']), 'Cannot verify Cloudflare login.');
    requireState(identity?.loggedIn === true && identity.accounts?.some(a => a.id === accountId),
      'Selected account is not available to this Wrangler login.');
    const exists = async () => {
      stage = 'receiver lookup';
      const r = await invoke(['deployments','list','--json']);
      if (r.status === 0) return true;
      // Cloudflare returns 10007 for a missing script. Other failures are not absence.
      requireState(r.status === 1 && /This Worker does not exist on your account\.\s*\[code:\s*10007\]/.test(r.stderr),
        'Cannot confirm the receiver name is unused. Check Cloudflare access.');
      return false;
    };
    if (await exists()) return {state:'existing'};
    stage = 'build';
    await command(['deploy','--dry-run']);
    if (!deploy) return {state:'ready'};

    stage = 'private Site health check';
    const latest = await health(origin,token);
    requireState(latest?.available === true,'Private Site health check failed.');
    checkStatus(latest);
    if (needsScheduleReview(latest, scheduleInactive, status)) return {state:'inspect_schedule'};
    if (latest.timer > 0 || await exists()) return {state:'existing'};
    stage = 'worker creation';
    await command(['deploy']);
    stage = 'secret installation';
    await command(['secret','put','SITE_SERVICE'],token);
    stage = 'secret verification';
    const keys = parse(await command(['secret','list','--format','json']), 'Cannot verify the receiver secret.');
    requireState(Array.isArray(keys) && keys.some(k => k.name === 'SITE_SERVICE' && k.type === 'secret_text'),
      'Receiver secret is unconfirmed. Inspect the existing Worker before retrying.');
    return {state:'deployed_unverified'};
  } catch (e) {
    if (e instanceof SetupError) throw e;
    throw new SetupError('Setup stopped during ' + stage + '. Check the existing resources before retrying.');
  } finally {
    rmSync(cwd,{recursive:true,force:true});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const mode = process.argv[2] ?? '--check';
    requireState(!process.stdin.isTTY && process.argv.length <= 3 && ['--check','--deploy'].includes(mode),
      'Use protected JSON input and --check or --deploy.');
    const input = parse(readFileSync(0,'utf8'), 'Invalid protected setup input.');
    console.log(JSON.stringify(await setup(input,{deploy:mode === '--deploy'})));
  } catch (e) {
    console.error(e instanceof SetupError ? e.message : 'Setup failed. Inspect the existing resources.');
    process.exitCode = 1;
  }
}
