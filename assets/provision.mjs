// Server-side, single attempt. The caller verifies the owner, OAuth grant,
// selected account, private Site and absence of another receiver first.
// Never use PUT on a script name to upload code. POST reserves a fresh Worker
// atomically; an existing Worker is never adopted, changed or deleted.
const cfTimerDigest = '8a525a4b7148571905171337657676457034e802e6535de3c01e4530a195de99';
const cfHexId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const cfCredential = value => typeof value === 'string' && /^[!-~]{16,8192}$/.test(value);

function cfPrivateWorker(worker, name) {
  return worker?.name === name && cfHexId(worker.id) &&
    worker.subdomain?.enabled === false && worker.subdomain.previews_enabled === false &&
    !worker.logpush && !worker.observability?.enabled &&
    !worker.tail_consumers?.length && !worker.references?.domains?.length;
}

async function cfTimerModule(source) {
  // Pin the reviewed, scheduled-only timer before sending any credential.
  // Changes to assets/timer.mjs must be reviewed and re-pinned together.
  if (typeof source !== 'string' || source.length > 16_384) return;
  const bytes = new TextEncoder().encode(source.replaceAll('\r\n','\n'));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if (Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('') !== cfTimerDigest) return;
  return {name:'timer.mjs', content_type:'application/javascript+module',
    content_base64:btoa(String.fromCharCode(...bytes))};
}

export async function provisionReceiver(input, send = fetch) {
  let stage = 'input', state = 'blocked', http;
  const stop = () => ({state,stage,...(Number.isInteger(http) && http >= 100 && http < 600 ? {http} : {})});
  try {
    const {token, accountId, name, origin, service, source} = input ?? {};
    if (!cfCredential(token) || !cfCredential(service) || token === service || !cfHexId(accountId) ||
        typeof name !== 'string' || !/^dot-ilink-[a-f0-9]{10,32}$/.test(name) ||
        typeof origin !== 'string' || origin.length > 261 ||
        !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site$/.test(origin) ||
        new URL(origin).origin !== origin) return stop();
    stage = 'timer_source';
    const module = await cfTimerModule(source);
    if (!module) return stop();

    const root = 'https://api.cloudflare.com/client/v4/accounts/'+accountId+'/workers/';
    const signal = AbortSignal.timeout(45_000);
    async function request(step, method, path, data) {
      stage = step;
      http = undefined;
      const response = await send(root + path, {
        method, redirect:'error', signal,
        headers:{Authorization:'Bearer '+token, Accept:'application/json',
          ...(data ? {'Content-Type':'application/json'} : {})},
        ...(data ? {body:JSON.stringify(data)} : {})
      });
      http = response.status;
      if (response.redirected) throw Error();
      const json = await response.json();
      if (!response.ok || json?.success !== true || json.errors?.length || !json.result) {
        if (step === 'worker_create' && json?.success === false) {
          if (http === 409 && json.errors?.some(e=>e?.code === 10040)) state = 'existing';
          else if ([400,401,403,429].includes(http)) state = 'blocked';
        }
        throw Error();
      }
      return json.result;
    }

    // Any ambiguous write, including a lost create response, requires review.
    state = 'partial';
    const worker = await request('worker_create','POST','workers',{
      name, subdomain:{enabled:false,previews_enabled:false},
      logpush:false, observability:{enabled:false}
    });
    if (!cfPrivateWorker(worker,name) || worker.deployed_on != null) return stop();

    // The GA Versions API supports JSON modules and an atomic deploy flag.
    // Only this request carries the Site secret, and only as a secret binding.
    const path = 'workers/'+worker.id;
    const version = await request('worker_version','POST',path+'/versions?deploy=true',{
      main_module:module.name, modules:[module], compatibility_date:'2026-12-22',
      bindings:[{name:'SITE_ORIGIN',type:'plain_text',text:origin},
        {name:'SITE_SERVICE',type:'secret_text',text:service}]
    });
    if (!version.id || !Array.isArray(version.bindings) || version.bindings.length !== 2 ||
        !version.bindings.some(b=>b.name==='SITE_SERVICE' && b.type==='secret_text') ||
        !version.bindings.some(b=>b.name==='SITE_ORIGIN' && b.type==='plain_text' && b.text===origin)) return stop();

    // The GA schedules API replaces the entire list and uses the script name.
    // Reject any prior schedule and re-check the immutable ID immediately before enabling it.
    const schedules = 'scripts/'+name+'/schedules';
    const before = await request('cron_check','GET',schedules);
    if (!Array.isArray(before.schedules) || before.schedules.length) return stop();
    const current = await request('worker_verify','GET',path);
    if (!cfPrivateWorker(current,name) || current.id !== worker.id || current.deployed_on === null) return stop();
    const cron = '* * * * *';
    await request('cron_create','PUT',schedules,[{cron}]);
    const after = await request('cron_verify','GET',schedules);
    if (!Array.isArray(after.schedules) || after.schedules.length !== 1 ||
        after.schedules[0].cron !== cron) return stop();
    return {state:'deployed_unverified'};
  } catch {
    // Do not echo provider errors, codes, headers, account identifiers or stack traces.
    return stop();
  }
}
