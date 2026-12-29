// Pure JS for a trusted, in-memory tool orchestrator (no terminal, files,
// network, imports, URL constructor or process globals). Never run in the web
// page. Pass the output directly to Sites update_environment_variables in the
// same protected call. Never log, serialize for display, save or return it.
// The caller must pin projectId independently, review the exact release code,
// use a fresh owner-only Site and environment snapshot, and serialize writers.
// Sites has no compare-and-set parameter. Verify the revision after the write.
export function cloudConfig(input) {
  let reason = 'cloud_config_input';
  try {
    const {projectId, site, environment, status, clientId, redirectUri,
      ownerApproved, privateVerified, taskVerified, noOtherReceiver} = input ?? {};
    const check = (condition, code) => {
      if (!condition) { reason = code; throw Error(); }
    };
    check(ownerApproved === true && privateVerified === true && taskVerified === true &&
      noOtherReceiver === true, 'cloud_config_consent');
    check(typeof projectId === 'string' && /^[A-Za-z0-9_.-]{1,192}$/.test(projectId) &&
      site?.id === projectId && environment?.project_id === projectId &&
      site.access_policy?.project_id === projectId, 'cloud_config_project');

    const p = site.access_policy, owner = p.allowed_users?.[0];
    check(site.current_user_role === 'owner' && site.status === 'active' && !site.disabled_by &&
      site.access_mode === 'custom' && p.access_mode === 'custom' &&
      Array.isArray(p.allowed_users) && p.allowed_users.length === 1 &&
      Array.isArray(p.allowed_account_user_ids) && p.allowed_account_user_ids.length === 1 &&
      owner?.role === 'owner' && !owner.is_external && !owner.pending &&
      typeof owner.account_user_id === 'string' && owner.account_user_id.length > 0 &&
      owner.account_user_id === p.allowed_account_user_ids[0] && p.external_visitor_count === 0 &&
      [p.allowed_editors,p.allowed_groups,p.allowed_workspace_group_ids,p.allowed_tenant_group_ids]
        .every(list=>Array.isArray(list) && list.length === 0), 'cloud_config_private');

    // Only canonical lower-case production hosts. No ports, userinfo, paths,
    // URL normalization, wildcard redirects, or requester-supplied return targets.
    const dns = host => host.length <= 253 && host.split('.').every(label=>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
    const live = site.platform_live_url;
    const host = typeof live === 'string' && live.match(/^https:\/\/([a-z0-9.-]+\.chatgpt\.site)\/?$/)?.[1];
    check(host && dns(host) && live === site.current_live_url, 'cloud_config_origin');
    const origin = 'https://'+host;
    const redirect = redirectUri === undefined ? origin+'/' : redirectUri;
    const callback = typeof redirect === 'string' &&
      redirect.match(/^https:\/\/([a-z0-9.-]+\.[a-z]{2,63})\/cloud-return$/)?.[1];
    check(typeof clientId === 'string' && /^[A-Za-z0-9._~-]{1,256}$/.test(clientId) &&
      (redirect === origin+'/' || (callback && dns(callback))), 'cloud_config_oauth');

    // Both first-time (pre-QR) and bound installations need the one original
    // verified subscription. Do not assume absent fields mean an idle receiver.
    const now = Date.now(), checked = status?.receiver?.checkedAt, until = status?.receiver?.subscriptionUntil;
    check(typeof status?.bound === 'boolean' && status.subscribed === true &&
      status.subscriptionCheck?.stage === 'verified' &&
      Number.isSafeInteger(checked) && checked >= now-130000 && checked <= now+5000 &&
      Number.isSafeInteger(until) && until > Math.max(now,checked) &&
      status.paused === false && status.error === null && status.pending === 0 && status.uncertain === 0 &&
      status.timer === 0 && status.schedule === 0 && !status.timerSource &&
      status.receiver.timerAt === 0 && status.receiver.background === 'unseen' &&
      (status.bound ? ['waiting','foreground'].includes(status.receiver.state)
        : status.receiver.state === 'unbound'), 'cloud_config_status');

    check(Number.isSafeInteger(environment.revision) && environment.revision >= 0 &&
      Array.isArray(environment.entries), 'cloud_config_environment');
    const keys = new Map();
    for (const entry of environment.entries) {
      check(typeof entry?.key === 'string' && entry.key.length > 0 && !keys.has(entry.key),
        'cloud_config_environment');
      keys.set(entry.key,entry.is_secret);
    }
    check(keys.get('BRIDGE_KEY') === true,'cloud_config_bridge');
    const names = ['CLOUD_SITE_SERVICE','CLOUD_SITE_ORIGIN','CF_OAUTH_CLIENT_ID','CF_OAUTH_REDIRECT_URI'];
    const present = names.filter(name=>keys.has(name));
    check(!present.length, present.length === names.length && present.every(name=>keys.get(name)===true)
      ? 'cloud_config_exists' : 'cloud_config_partial');

    // Read the existing service credential only after all non-secret checks.
    const service = site.siwc_bypass_bearer_token;
    check(typeof service === 'string' && /^[!-~]{16,8192}$/.test(service) &&
      service !== clientId, 'cloud_config_service');
    const values = [service,origin,clientId,redirect];
    return {project_id:projectId,set_values:names.map((key,i)=>({key,value:values[i],is_secret:true}))};
  } catch {
    // Keep even unexpected getter/host exceptions out of diagnostic messages.
    throw new Error(reason);
  }
}

// Host capability adapter for an already published, reviewed v2 Site.
// io returns *structured* provider results, and must never print arguments.
// Submission is single-shot. A transport error after a write means inspect,
// never retry or roll back. Reading status and deploying are separate grants.
export async function enableCloud(plan,io) {
  let stage='approval', attempted=false;
  const stop=()=>({state:attempted?'inspect':'blocked',stage});
  try {
    const {projectId,versionId,commitSha,ownerApproved,privateVerified,taskVerified,
      noOtherReceiver,republishApproved,clientId,redirectUri}=plan;
    if(![ownerApproved,privateVerified,taskVerified,noOtherReceiver,republishApproved].every(v=>v===true) ||
       !/^[a-f0-9]{40}$/.test(commitSha) || !projectId || !versionId)return stop();
    const project={project_id:projectId},target={...project,version_id:versionId};
    async function source(){
      const v=await io.get_site_version(target);
      return v?.id===versionId && v.project_id===projectId && v.source?.commit_sha===commitSha && v.deployment_id?v:null;
    }
    stage='source';
    const v=await source();
    if(!v)return stop();
    stage='deployment';
    const live=await io.get_deployment_status({...project,deployment_id:v.deployment_id});
    if(live?.project_id!==projectId || live.id!==v.deployment_id || live.version_id!==versionId ||
       live.status!=='succeeded' || live.type!=='publish' || !live.has_mcp)return stop();
    stage='private_site';
    const site=await io.get_site(project);
    if(!site || site.latest_version_number!==v.version_number || !Number.isSafeInteger(v.version_number) ||
       live.url?.replace(/\/$/,'')!==site.platform_live_url?.replace(/\/$/,'') || site.publish_on_push_accepted)return stop();
    stage='status';
    const status=await io.wechat_status({});
    if(status?.version!=='2.0.0-alpha.1')return stop();
    stage='environment';
    const environment=await io.get_environment_variables(project);
    if(environment?.revision!==live.env_set_revision)return stop();
    stage='configuration';
    const args=cloudConfig({site,status,environment,projectId,ownerApproved,privateVerified,
      taskVerified,noOtherReceiver,clientId,redirectUri});
    const checked=(r,rev)=>r?.project_id===projectId && r.revision===rev && Array.isArray(r.entries) &&
      args.set_values.every(({key})=>r.entries.some(k=>k.key===key&&k.is_secret===true&&k.value==null)) &&
      environment.entries.every(({key,is_secret})=>r.entries.some(k=>k.key===key&&k.is_secret===is_secret));
    stage='write';
    attempted=true;
    const saved=await io.update_environment_variables(args);
    if(!Number.isSafeInteger(saved?.revision) || saved.revision<=environment.revision || !checked(saved,saved.revision))return stop();
    stage='verify';
    const renewed=await io.get_site(project);
    // Revalidate privacy, owner, credential, release, current publication and
    // subscription. The original environment is used for the no-overwrite rule.
    if(renewed?.latest_version_number!==v.version_number || renewed.publish_on_push_accepted ||
       renewed.siwc_bypass_bearer_token!==site.siwc_bypass_bearer_token ||
       renewed.platform_live_url!==site.platform_live_url ||
       renewed.access_policy?.allowed_account_user_ids?.[0]!==site.access_policy.allowed_account_user_ids[0] ||
       (await source())?.deployment_id!==live.id)return stop();
    const fresh=await io.wechat_status({});
    if(fresh?.version!==status.version || fresh.bound!==status.bound)return stop();
    cloudConfig({site:renewed,status:fresh,environment,projectId,ownerApproved,privateVerified,
      taskVerified,noOtherReceiver,clientId,redirectUri});
    if(!checked(await io.get_environment_variables(project),saved.revision))return stop();
    stage='publish';
    const result=await io.deploy_private_site_version(target);
    if(result?.project_id!==projectId || result.version_id!==versionId ||
       result.env_set_revision!==saved.revision || result.type!=='publish' || !result.id ||
       !['succeeded','pending','building','publishing'].includes(result.status))return stop();
    return {state:result.status==='succeeded'?'verify_private_site':'wait_for_private_site',
      deploymentId:result.id,revision:saved.revision};
  } catch(error) {
    if(stage==='configuration' && /^cloud_config_(exists|partial|service|private|status|bridge|oauth)$/.test(error?.message))
      stage=error.message;
    return stop();
  }
}
