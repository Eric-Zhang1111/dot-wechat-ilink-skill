// Run every dependency-free suite against isolated state and mock providers.
// Add --runtime when workerd and esbuild are available on PATH.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const suites=['verify','lifecycle','onboarding','timer-pump','cloud-setup-test',
  'connect-test','background-test','receiver-test','inline-test','media-test','notify-test','health-test','doctor-test','install-test','documents-test','typing-test','quote-test','audio-test','voice-reply-test','grouping-test','memory-test','tasks-test','tasks-integration','features',
  'outbound-av-test','outbound-zip-test','collect-output-test','project-delivery-test'];
if(process.argv.includes('--runtime'))suites.push('site-runtime','timer-runtime','media-runtime');
for(const suite of suites){
  console.log('\n# '+suite);
  execFileSync(process.execPath,[fileURLToPath(new URL('./'+suite+'.mjs',import.meta.url))],{stdio:'inherit'});
}
console.log('\nPassed '+suites.length+' suites.');
