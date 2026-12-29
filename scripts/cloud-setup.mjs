// Compatibility check only. No child processes, network, service credentials,
// cloud account lookups or mutations. An idle snapshot does not prove absence.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const disabled = 'Legacy deployment is disabled. Use --check for offline inspection only.';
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
    'Check the binding, subscription, pause state and last error before checking the receiver.');
}

function needsScheduleReview(s, confirmed) {
  // v1.7 predates the schedule field. A past check alone never proves a stop.
  if (s.schedule === undefined || s.schedule === 0) return false;
  const at = s.receiver?.checkedAt;
  return confirmed !== true || !Number.isSafeInteger(s.schedule) || s.schedule < 0 ||
    !Number.isSafeInteger(at) || at - s.schedule <= 130_000;
}

export async function setup(input, options = {}) {
  // Reject old programmatic callers before reading any snapshot or adapter.
  requireState(!options?.deploy, disabled);
  const {site, status, taskVerified, scheduleInactive} = input ?? {};
  privateOrigin(site);
  checkStatus(status);
  requireState(taskVerified === true, 'Confirm the saved task in the intended Dot.');
  if (needsScheduleReview(status, scheduleInactive)) return {state:'inspect_schedule'};
  if (status.timer > 0) return {state:'existing'};
  return {state:'inspection_only'};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    // A deprecated caller may already have a private payload waiting on stdin.
    // Never open that stream on the retired path.
    requireState(!process.argv.slice(2).includes('--deploy'), disabled);
    requireState(process.argv.length <= 3 && (process.argv[2] ?? '--check') === '--check' &&
      !process.stdin.isTTY, 'Use --check with a redacted status snapshot only.');
    const input = parse(readFileSync(0,'utf8'), 'Invalid status snapshot.');
    console.log(JSON.stringify(await setup(input)));
  } catch (e) {
    console.error(e instanceof SetupError ? e.message : 'Cannot inspect the receiver snapshot.');
    process.exitCode = 1;
  }
}
