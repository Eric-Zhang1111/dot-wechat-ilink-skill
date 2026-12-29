// Execute the actual callback page with synthetic browser navigation.
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
import callback from '../deploy/cloud-return.mjs';
const root='https://connect.example.org/cloud-return',site='https://alpha.chatgpt.site';
const env={ALLOWED_SITE_HASHES:createHash('sha256').update(site).digest('hex')};
const page=(url=root,e=env,method='GET')=>callback.fetch(new Request(url,{method}),e);
for(const config of ['','*',site,'x</script>'])assert.equal((await page(root,{ALLOWED_SITE_HASHES:config})).status,503);
assert.equal((await page(root+'?code=no')).status,400);
assert.equal((await page(root,env,'POST')).status,400);
assert.equal((await page(root+'/extra')).status,400);
const res=await page();
assert.equal(res.headers.get('Referrer-Policy'),'no-referrer');
const html=await res.text();
assert.ok(!html.includes(site));
const [,nonce,script]=html.match(/<script nonce="([a-f0-9]+)">([\s\S]+?)<\/script>/);
assert.ok(res.headers.get('Content-Security-Policy').includes('nonce-'+nonce));
const input=(target=site)=>'state='+Buffer.from(target).toString('base64url')+'.'+'a'.repeat(43);
async function simulate(hash,embedded=false) {
  const log=[],win={};
  const location={hash:'#'+hash,protocol:'https:',pathname:'/cloud-return',replace:u=>log.push(u)};
  await runInNewContext(script,{window:win,top:embedded?{}:win,URL,URLSearchParams,location,crypto,TextEncoder,atob,
    history:{replaceState(a,b,c){log.push(c);location.hash=''}},document:{getElementById(){return {}}}});
  assert.equal(log.shift(),'/cloud-return');
  return log[0];
}
assert.equal(await simulate(input()+'&code=a%2Bb&ignored=private'),site+'/#cloud-return='+input()+'&code=a%2Bb');
assert.equal(await simulate(input()+'&error=bad&error_description=private'),site+'/#cloud-return='+input()+'&error=denied');
for(const target of ['https://other.chatgpt.site','https://alpha.chatgpt.site.example','https://x@alpha.chatgpt.site',site+'/','http://alpha.chatgpt.site'])
  assert.equal(await simulate(input(target)+'&code=a'),undefined);
for(const hash of ['',input(),input()+'&code=first&code=other',input()+'&code=a&error=b',input()+'&code=a&state=b',input()+'&code=a&iss=https://example.org'])
  assert.equal(await simulate(hash),undefined);
assert.equal(await simulate(input()+'&code=first',true),undefined);
console.log('OK: dedicated callback, exact enrolled origin, fragment cleanup and hostile return rejection');
