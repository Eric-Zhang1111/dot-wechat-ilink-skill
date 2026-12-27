// Optional runtime check. Uses a local workerd binary and a throwaway project.
// No real Site, login, credentials or outgoing requests.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'dot-timer-test-'));
try {
  const prepare = fileURLToPath(new URL('./timer-config.mjs', import.meta.url));
  execFileSync(process.execPath, [prepare, 'https://demo.example.chatgpt.site', dir]);
  const config = JSON.parse(readFileSync(join(dir, 'wrangler.json'), 'utf8'));
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.deepEqual(config.triggers.crons, ['* * * * *']);
  assert.deepEqual(Object.keys(config.vars), ['SITE_ORIGIN']);
  // Keep the real compatibility date and any flags when exercising the Request constructor.
  writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({
    name: 'receiver-test', main:'test.mjs',
    compatibility_date: config.compatibility_date, compatibility_flags: config.compatibility_flags || []
  }));
  writeFileSync(join(dir,'test.mjs'), `
    import {tick} from './timer.mjs';
    export default {async test() {
      const env = {SITE_ORIGIN:'https://demo.example.chatgpt.site', SITE_SERVICE:'test-only'};
      const result = await tick(env, async (url, init) => {
        const req = new Request(url, init);
        if (req.redirect !== 'error' || req.method !== 'POST') throw Error('Request policy');
        return Response.json({ok:true, idle:true});
      });
      if (!result.idle) throw Error('Expected idle response');
    }};
  `);
  execFileSync('workerd', ['test','wrangler.json'], {cwd:dir, env:{...process.env,PWD:dir}, stdio:'inherit'});
} finally {
  rmSync(dir, {recursive:true, force:true});
}
