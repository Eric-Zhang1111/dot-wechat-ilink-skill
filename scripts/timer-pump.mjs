// Run the real Cron handler offline. All timers, network I/O and credentials are fake.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import worker, { tick } from '../assets/timer.mjs';

const env = {SITE_ORIGIN:'https://demo.example.chatgpt.site', SITE_SERVICE:'offline'};
const limits = new WeakMap();
let clock, calls, reply, active, peak, retriesDisabled;
function reset(plan) {
  clock = active = peak = retriesDisabled = 0;
  calls = [];
  reply = plan;
}
const run = () => worker.scheduled({noRetry(){ retriesDisabled++; }}, env);
const starts = () => calls.map(c => c.at);
let count = 0;
const pass = label => console.log('ok', ++count, label);

mock.method(Date, 'now', () => clock);
mock.method(globalThis, 'setTimeout', (resume, ms) => { clock += ms; resume(); });
mock.method(AbortSignal, 'timeout', ms => {
  const controller = new AbortController();
  limits.set(controller.signal, {at:clock + ms, controller});
  return controller.signal;
});
mock.method(globalThis, 'fetch', async (url, init) => {
  const index = calls.length;
  calls.push({at:clock, url, init});
  peak = Math.max(peak, ++active);
  try {
    await Promise.resolve();
    const {duration = 0, status = 200, idle = false, body, error} = reply(index);
    const limit = limits.get(init.signal);
    if (limit && clock + duration >= limit.at) {
      clock = limit.at;
      limit.controller.abort();
      throw init.signal.reason;
    }
    clock += duration;
    if (error) throw error;
    return Response.json(body ?? {ok:true, idle}, {status});
  } finally { active--; }
});

try {
  reset(() => ({idle:true}));
  assert.equal(worker.fetch, undefined);
  await worker.scheduled({}, {});
  for (const origin of ['http://demo.chatgpt.site', 'https://demo.chatgpt.site/path',
    'https://demo.chatgpt.site.other.example', 'https://user@demo.chatgpt.site']) {
    await assert.rejects(tick({...env, SITE_ORIGIN:origin}), /configuration/);
  }
  assert.equal(calls.length, 0);
  assert.deepEqual(await tick(env), {idle:true});
  assert.equal(calls.length, 1);
  const {url, init} = calls[0];
  assert.equal(url, env.SITE_ORIGIN + '/tick');
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'error');
  assert.deepEqual(init.headers, {'OAI-Sites-Authorization':'Bearer offline', 'X-Dot-Timer':'1'});
  pass('single trigger is private, outbound only and preserves idle status');

  reset(i => ({duration:i === 0 ? 1_000 : 39_000}));
  await run();
  assert.deepEqual(starts(), [0, 3_000, 44_000]);
  assert.equal(clock, 83_000);
  assert.equal(peak, 1);
  pass('quick update reopens a sequential poll, final long poll can finish next minute');

  reset(() => ({}));
  await run();
  assert.deepEqual(starts(), Array.from({length:30}, (_, i) => i * 2_000));
  assert.equal(peak, 1);
  pass('instant responses never spin or exceed 30 calls');

  reset(i => ({idle:i !== 4}));
  await run();
  assert.deepEqual(starts(), [0, 3_000, 9_000, 21_000, 33_000, 35_000, 38_000, 44_000, 56_000]);
  pass('occupied leases back off to 12 seconds and a completed poll resets the delay');

  for (const failure of [{status:401}, {status:403}, {status:502}, {body:{ok:false}},
    {body:{ok:true, idle:'invalid'}}, {error:Error('private detail')}]) {
    reset(() => failure);
    const reason = failure.status ? 'HTTP ' + failure.status : failure.body ? 'invalid status' : 'network';
    await assert.rejects(run(), {message:'Check private Site auth and poll status ('+reason+')'});
    assert.deepEqual(starts(), [0]);
    assert.equal(retriesDisabled, 1);
  }
  pass('failed auth, invalid replies and network errors stop this run without leaking details');

  reset(i => ({duration:[35_500, 20_499, 90_000][i]}));
  await assert.rejects(run(), /poll status/);
  assert.deepEqual(starts(), [0, 37_500, 59_999]);
  assert.equal(calls.at(-1).init.signal.aborted, true);
  assert.equal(clock, 109_999);
  pass('a stalled request starting at the last millisecond is bounded to 50 seconds');
} finally {
  mock.restoreAll();
}
