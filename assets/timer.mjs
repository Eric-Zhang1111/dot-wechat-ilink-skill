// Optional Cloudflare Worker. No HTTP endpoint, access to message data, or QR logic.
// Uses a Site service credential. Only install on an owner-controlled account.
const WINDOW_MS = 60_000, REQUEST_MS = 50_000, MAX_CALLS = 30;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function tick(env, send = fetch) {
  let site;
  try { site = new URL(env.SITE_ORIGIN); } catch {}
  if (!site || !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site\/$/.test(site.href) || !env.SITE_SERVICE) {
    throw Error('Incorrect private Site configuration');
  }
  // Never forward a redirect or surface private response bodies in Worker errors.
  let response;
  const error = reason => Error('Check private Site auth and poll status (' + reason + ')');
  try {
    response = await send(site.origin + '/tick', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(REQUEST_MS),
      headers: {'OAI-Sites-Authorization': 'Bearer ' + env.SITE_SERVICE, 'X-Dot-Timer': '1',
        ...(env.DEVICE === true ? {'X-Dot-Source':'device'} : {})}
    });
  } catch (e) {
    throw error(e?.name === 'TimeoutError' ? 'timeout' : 'network');
  }
  if (!response.ok) {
    // Keep the diagnostic restricted to a status, a known edge error or a challenge.
    const edge = response.headers.get('cf-mitigated') === 'challenge' ? ' challenge' : '';
    const code = (await response.text().catch(() => '')).match(/^error code: (1[0-9]{3})\s*$/i);
    throw error('HTTP ' + response.status + edge + (code ? ' edge ' + code[1] : ''));
  }
  let data;
  try { data = await response.json(); } catch { throw error('invalid response'); }
  if (data?.ok !== true || (data.idle !== undefined && typeof data.idle !== 'boolean')) {
    throw error('invalid status');
  }
  return {idle: data.idle === true};
}

export default {
  async scheduled(controller, env) {
    if (!env.SITE_SERVICE) return;
    // An error ends this run. The next Cron event can try again.
    controller?.noRetry?.();
    const cutoff = Date.now() + WINDOW_MS;
    // Start for one minute. Let the last long poll finish (at most 110 s total).
    // The Site's lease arbitrates overlap with the next Cron or an open page.
    let backoff = 3_000;
    for (let n = 1; n <= MAX_CALLS && Date.now() < cutoff; n++) {
      const {idle} = await tick(env);
      // Idle includes an occupied lease or an inactive account. Only the Site
      // can record a heartbeat, after an actual successful WeChat poll.
      const delay = idle ? backoff : 2_000;
      backoff = idle ? Math.min(backoff * 2, 12_000) : 3_000;
      if (n === MAX_CALLS || Date.now() + delay >= cutoff) return;
      await sleep(delay);
    }
  }
};
