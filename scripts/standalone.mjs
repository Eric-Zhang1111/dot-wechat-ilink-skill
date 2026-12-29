// Build an isolated, scheduled-only ESM Worker in memory. No upload, no
// network, no credentials. Fail closed if the private bridge layout changes.
import {readFileSync} from 'node:fs';
import {bundle} from './bundle.mjs';

export function standalone(){
  const source=bundle();
  const segment=(from,to)=>{
    const i=source.indexOf(from), j=source.indexOf(to,i);
    if(i<0 || j<=i || source.lastIndexOf(from)!==i) throw Error('Review standalone bridge boundaries');
    return source.slice(i,j);
  };
  // Keep the shared storage, parser, event signing, lease and delivery core.
  // Omit every UI template, QR operation, reply tool, RPC and HTTP gateway.
  let core=segment('// Private iLink media transport.', 'async function getQR(')+
    segment('function receipt(s,kind,stage,format,at=now())','async function followUp(')+
    segment('async function poll(e,background=', 'function acceptedReceipt(')+
    segment('const cbHosts=', 'async function verifyHook(')+
    segment('async function signalTyping(', 'function inboxEntry(');
  const patch=(anchor,replacement)=>{
    if (!core.includes(anchor) || core.indexOf(anchor)!==core.lastIndexOf(anchor))
      throw Error('Review standalone poll boundaries');
    core=core.replace(anchor,()=>replacement);
  };
  // Apply the identity and subscription check twice, also at lease acquisition.
  patch('const busy=s=>{',`const busy=s=>{
  if(s.who!==e.RECEIVER_OWNER || !s.login?.generation || !s.sub?.checked ||
    !Number.isSafeInteger(s.sub.until) || s.sub.until<=now() || s.schedule) return true;`);
  patch('const current=s=>s.login?.generation===login.generation',
    'const current=s=>s.who===e.RECEIVER_OWNER&&s.login?.generation===login.generation');
  // No second long poll even when adjacent message grouping is enabled.
  patch('const warning=follow&&await followUp(d,login,follow,trace);','const warning=null;');
  core=core.replaceAll('e.DB.prepare(', 'e.RECEIVER_DB.prepare(')
    .replaceAll('e.BRIDGE_KEY','e.RECEIVER_KEY');
  const result=core+readFileSync(new URL('../assets/standalone.mjs',import.meta.url),'utf8');
  if (/oai-authenticated|oai-sites-|siwc_bypass|site_service|bridge_key|\be\.DB\b|<script|\binlineTools\b|\brpc\(|get_bot_qrcode|const PAGE="<!doctype/i.test(result) ||
      result.match(/^export /gm)?.length!==1) throw Error('Unexpected standalone entry point or Site dependency');
  return result;
}
