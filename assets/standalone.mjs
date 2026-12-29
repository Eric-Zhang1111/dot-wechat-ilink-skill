// Entry point for the isolated receiver experiment. Only a native scheduled
// event may initiate intake. No browser login, configuration or MCP ingress.
// Provisioning an independent identity, binding and event grant is deliberately
// outside this prototype. Never copy another installation's database or grants.
export default {
  fetch() {
    return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  },
  async scheduled(event,env) {
    event?.noRetry?.();
    if (env?.RECEIVER_ENABLED !== '1' ||
        typeof env.RECEIVER_OWNER !== 'string' || !/^receiver_[a-f0-9]{32}$/.test(env.RECEIVER_OWNER) ||
        typeof env.RECEIVER_KEY !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(env.RECEIVER_KEY) ||
        typeof env.RECEIVER_DB?.prepare !== 'function') return;
    // Pass exactly the independent bindings, never inherited request metadata.
    const e={RECEIVER_OWNER:env.RECEIVER_OWNER,RECEIVER_DB:env.RECEIVER_DB,RECEIVER_KEY:env.RECEIVER_KEY};
    try {
      const result=await poll(e,true);
      if (!result.idle && result.error) throw Error();
    } catch {
      throw Error('Standalone receiver check failed');
    }
  }
};
