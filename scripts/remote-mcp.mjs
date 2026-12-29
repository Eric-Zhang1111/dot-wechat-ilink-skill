// Build a SEPARATE MCP resource for the independent receiver. No Site routes,
// visitor authentication headers, frontend, service credentials or provisioner.
import {readFileSync} from 'node:fs';
import {bundle} from './bundle.mjs';

export function remoteCore() {
  const source=bundle(), boundary='export default {async fetch(req,e,ctx){';
  const end=source.indexOf(boundary);
  if (end<0 || end!==source.lastIndexOf(boundary)) throw Error('Review MCP boundary');
  const asset=name=>readFileSync(new URL('../assets/'+name,import.meta.url),'utf8').replaceAll('\r\n','\n');
  const core=source.slice(0,end).replaceAll('e.DB.prepare(', 'e.RECEIVER_DB.prepare(')
    .replaceAll('e.BRIDGE_KEY','e.RECEIVER_KEY');
  const result=[core,asset('qr.mjs'),asset('remote-mcp.mjs')].join('\n');
  if (/oai-authenticated|oai-sites-|siwc_bypass|site_service|bridge_key|\be\.DB\b|const PAGE="<!doctype|export default/i.test(result))
    throw Error('Unexpected Site dependency');
  return result;
}

// Always use the official resource server in the actual Worker entry point.
// Its issuer must have a private Service Binding. This is not an OAuth issuer.
export function remoteMcp() {
  return "import {OAuthResourceServer} from '@cloudflare/workers-oauth-provider';\n"+
    remoteCore()+"\nexport default remoteHandler(OAuthResourceServer);\n";
}
