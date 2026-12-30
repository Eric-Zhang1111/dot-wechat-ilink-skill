// Run every dependency-free suite against isolated state and mock providers.
// Add --runtime when workerd and esbuild are available on PATH.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const flags=process.argv.slice(2);
if(flags.length>1||flags.some(x=>!['--setup','--runtime'].includes(x)))throw Error('Usage: node scripts/test.mjs [--setup|--runtime]');
const setup=flags.includes('--setup');
const suites=setup?['doctor-test','install-test','connect-test','verify','onboarding','background-test','cloud-setup-test','native-schedule-test','cloud-ui-test']:['verify','lifecycle','onboarding','timer-pump','cloud-setup-test',
  'native-schedule-test','cloud-oauth-test','standalone-test','cloud-ui-test','page-cloud-test','receiver-cloud-test',
  'connect-test','background-test','receiver-test','inline-test','media-test','notify-test','health-test','doctor-test','install-test','documents-test','typing-test','quote-test','audio-test','voice-reply-test','grouping-test','memory-test','tasks-test','tasks-integration','features',
  'outbound-av-test','outbound-zip-test','collect-output-test','project-delivery-test'];
if(setup){
  const {doctor}=await import('./doctor.mjs');
  const {local}=await doctor();
  if(!local.node||!local.files)throw Error('Check Node.js 22.13+ and the complete release checkout');
  console.log('Offline setup checks. No live login or private deployment.');
}
if(!setup){
  execFileSync(process.execPath,[fileURLToPath(new URL('./cloud-build.mjs',import.meta.url))],{stdio:'inherit'});
  suites.push('cloud-settlement-test','cloud-parity-test');
}
if(flags.includes('--runtime'))suites.push('site-runtime','timer-runtime','media-runtime');
for(const suite of suites){
  console.log('\n# '+suite);
  execFileSync(process.execPath,[fileURLToPath(new URL('./'+suite+'.mjs',import.meta.url))],{stdio:'inherit'});
}
console.log('\nPassed '+suites.length+' suites.');
