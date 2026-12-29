// Server-side PKCE helpers for a registered Cloudflare authorization-code client.
// The caller supplies the fixed client configuration, generates a fresh state
// and verifier, and consumes the matching owner/session exactly once BEFORE exchange.
// https://developers.cloudflare.com/fundamentals/oauth/integrate-with-cloudflare/
const coIssuer = 'https://dash.cloudflare.com/oauth2/';
const coScope = 'workers-scripts.write';
const coClient = v => typeof v === 'string' && /^[a-zA-Z0-9._~-]{1,256}$/.test(v);
const coOpaque = v => typeof v === 'string' && /^[!-~]{1,8192}$/.test(v);
const coBearer = v => coOpaque(v) && /^[a-zA-Z0-9._~+/-]+=*$/.test(v);

function coCheck(valid,code) {
  if (!valid) throw new Error(code);
}

function coValidate(clientId,redirectUri,verifier) {
  let u;
  try { u = new URL(redirectUri); } catch {}
  // Configured by the operator. Never derive the callback URL from user input.
  coCheck(coClient(clientId) && u?.protocol === 'https:' && !u.username && !u.password &&
    u.href === redirectUri && !/[?#]/.test(redirectUri), 'oauth_config');
  coCheck(typeof verifier === 'string' && /^[a-zA-Z0-9._~-]{43,128}$/.test(verifier), 'oauth_verifier');
}

export async function cloudAuthorize({clientId,redirectUri,scopes,state,verifier}) {
  coValidate(clientId,redirectUri,verifier);
  // Workers Scripts Write also permits listing accessible accounts.
  coCheck(scopes === coScope || (Array.isArray(scopes) && scopes.length === 1 &&
    scopes[0] === coScope), 'oauth_scope');
  coCheck(typeof state === 'string' && /^(?:[A-Za-z0-9_-]{1,360}\.)?[A-Za-z0-9_-]{43}$/.test(state), 'oauth_state');
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const query = new URLSearchParams({
    response_type:'code', response_mode:'fragment', client_id:clientId, redirect_uri:redirectUri,
    scope:coScope, state, code_challenge:challenge, code_challenge_method:'S256'
  });
  return coIssuer+'auth?'+query;
}

function coForm(fields) {
  return {method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams(fields).toString()};
}

async function coRequest(send,url,options,stage) {
  try {
    const r = await send(url,{...options,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
    if (r.status === 200 && !r.redirected) {
      if (stage === 'oauth_revoke') return true;
      return await r.json();
    }
  } catch {}
  // Neither remote error text nor lower-level exceptions may cross the boundary.
  throw new Error(stage);
}

export async function cloudExchange({clientId,redirectUri,code,verifier},send=fetch) {
  coValidate(clientId,redirectUri,verifier);
  coCheck(coOpaque(code),'oauth_code');
  const d = await coRequest(send,coIssuer+'token',coForm({
    grant_type:'authorization_code',client_id:clientId,redirect_uri:redirectUri,
    code,code_verifier:verifier
  }),'oauth_exchange');
  const token = d?.access_token, refreshToken = d?.refresh_token;
  const valid = coBearer(token) && typeof d.token_type === 'string' && /^bearer$/i.test(d.token_type) &&
    (refreshToken === undefined || coOpaque(refreshToken)) &&
    (d.expires_in === undefined || (Number.isSafeInteger(d.expires_in) && d.expires_in > 0));
  // RFC 6749 permits omitting scope when identical to the original grant.
  if (!valid || (d.scope !== undefined && d.scope !== coScope)) {
    await cloudRevoke({clientId,token,refreshToken},send);
    throw new Error(valid ? 'oauth_scope' : 'oauth_exchange');
  }
  return refreshToken ? {token,refreshToken} : {token};
}

export async function cloudAccounts(token,send=fetch) {
  coCheck(coBearer(token),'oauth_accounts');
  const accounts = [], seen = new Set();
  // Never infer a single account from an incomplete first page. Bound the
  // number of subrequests, and fail closed on inconsistent pagination.
  const size = 50, limit = 20;
  let expected;
  for (let page=1;page<=limit;page++) {
    const url = 'https://api.cloudflare.com/client/v4/accounts?page='+page+'&per_page='+size;
    const d = await coRequest(send,url,{method:'GET',headers:{Authorization:'Bearer '+token}},'oauth_accounts');
    const info = d?.result_info ?? {}, rows = d?.result;
    coCheck(d?.success === true && Array.isArray(rows) && rows.length <= size &&
      (info.page === undefined || info.page === page) &&
      (info.count === undefined || info.count === rows.length), 'oauth_accounts');
    if (info.total_count !== undefined) {
      coCheck(Number.isSafeInteger(info.total_count) && info.total_count >= 0 &&
        (expected === undefined || expected === info.total_count), 'oauth_accounts');
      expected = info.total_count;
    }
    for (const row of rows) {
      const id = row?.id, name = row?.name;
      coCheck(typeof id === 'string' && /^[a-f0-9]{32}$/.test(id) && !seen.has(id) &&
        typeof name === 'string' && name.trim().length > 0 && name.length <= 256 &&
        !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name), 'oauth_accounts');
      seen.add(id);
      accounts.push({id,name});
    }
    if (expected !== undefined) {
      if (expected === accounts.length) return accounts;
      coCheck(expected > accounts.length && rows.length > 0, 'oauth_accounts');
    } else {
      const perPage = info.per_page ?? size;
      coCheck(Number.isSafeInteger(perPage) && perPage >= 1 && perPage <= size &&
        rows.length <= perPage, 'oauth_accounts');
      if (rows.length < perPage) return accounts;
    }
  }
  throw new Error('oauth_accounts');
}

export async function cloudRevoke({clientId,token,refreshToken},send=fetch) {
  if (!coClient(clientId)) return false;
  let ok = true;
  // Do not request offline access. If issued anyway, revoke both tokens,
  // including when one of the two operations fails.
  for (const [value,hint] of [[refreshToken,'refresh_token'],[token,'access_token']]) {
    if (value === undefined && hint === 'refresh_token') continue;
    if (!coOpaque(value)) { ok = false; continue; }
    try {
      await coRequest(send,coIssuer+'revoke',coForm({
        client_id:clientId,token:value,token_type_hint:hint
      }),'oauth_revoke');
    } catch { ok = false; }
  }
  return ok;
}
