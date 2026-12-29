// Native Cron entry helper. No fetch route or process-global scheduler.
// The caller authenticates the instance. The shared bridge guards its owner,
// consent, binding and event subscription before acquiring the 48 s DB lease.
//
// Only *starts* are inside this minute. The last long poll must be allowed to
// finish, commit its cursor and deliver events even across the next boundary.
// Never race a timeout against it or start parallel calls. The next invocation
// may wait for the previous lease, but never takes it over by writing to D1.
const MINUTE = 60_000;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Workers Free has separate external and internal request limits.
// https://developers.cloudflare.com/workers/platform/limits/
// Each round uses one iLink read, up to seven follow-ups with merge, and
// up to five deliveries. Three merged rounds fit 39 external requests.
// Keep typing to two rounds since
// each delivery may require two extra calls. D1 retries are bounded by change().
// This is a ceiling, not a CPU or latency guarantee.
export async function runWindow(event, env, poll, {now = Date.now, sleep = pause} = {}) {
  event?.noRetry?.();
  if (env?.RECEIVER_ENABLED !== '1') return;
  const start = now();
  const scheduled = event?.scheduledTime;
  const deadline = Math.min(start, Number.isSafeInteger(scheduled) ? scheduled : start) + MINUTE;
  const e = {DB:env.DB, BRIDGE_KEY:env.BRIDGE_KEY};
  let rounds = 0, maxRounds = 4, lease = 0, probes = 0;
  try {
    if (!e.DB || !e.BRIDGE_KEY) throw Error();
    while (now() < deadline && rounds < maxRounds) {
      const before = now();
      const s = await poll(e, true);
      const time = now();
      let delay;
      if (s?.idle === true) {
        // Only a live, matching lease permits another check. On pause,
        // revocation, an unknown receiver or a new lease, exit immediately.
        const until = s.receiver?.leaseUntil;
        if (s.bound !== true || s.paused !== false || s.subscribed !== true || s.error ||
            s.schedule || (s.timer && s.timerSource !== 'worker') ||
            !Number.isSafeInteger(until) || until <= time || until - time > 48_000 ||
            (lease && lease !== until) || probes >= 6) return;
        lease = until;
        delay = Math.min(until - time + 50, 12_000, 2_000 * 2 ** probes++);
      } else {
        if (!s || s.error) throw Error();
        if (s.bound !== true || s.paused !== false || s.subscribed !== true ||
            !s.timer || s.timerSource !== 'worker' || s.schedule) return;
        rounds++;
        if (s.merge) maxRounds = Math.min(maxRounds, 3);
        if (s.typing) maxRounds = 2;
        if (rounds >= maxRounds) return;
        // Reopen promptly after messages or a normal long poll. Spread
        // repeated instant empty responses across the remaining minute.
        const fresh = s.received > 0 && s.received >= before;
        delay = fresh || time - before >= 8_000 ? 1_000 :
          Math.max(1_000, Math.floor((deadline - time) / (maxRounds - rounds + 1)));
      }
      if (time + delay >= deadline) return;
      await sleep(delay);
    }
  } catch {
    // The next scheduled minute can recover. Never surface provider messages,
    // payloads, request URLs or a raw exception cause in the invocation log.
    throw Error('WeChat receiver check failed');
  }
}
