// The Sites Worker ESM starter ships one server/index.js. Keep the local imports
// executable for unit tests, and inline only the explicitly listed modules.
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

// Normalize before embedding HTML as a JSON string. CRLF must not affect
// the full template fingerprint when the same tag is built on Windows.
const asset = name => readFileSync(new URL('../assets/'+name, import.meta.url),'utf8').replaceAll('\r\n','\n');
export function bundle() {
  let bridge = asset('bridge.mjs');
  // Include only fixed provider code and the reviewed, scheduled-only module.
  // No runtime project identity or secret is part of the bundle.
  const timer=Buffer.from(asset('timer.mjs'),'utf8').toString('base64');
  const sources = ["const CLOUD_TIMER_SOURCE=new TextDecoder().decode(Uint8Array.from(atob('"+timer+"'),x=>x.charCodeAt(0)));"];
  let cloud = asset('cloud.mjs');
  for (const name of ['cloud-oauth','provision','cloud']) {
    const src=name==='cloud'?cloud:asset(name+'.mjs');
    const names=[...src.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(x=>x[1]);
    const line="import {"+names.join(', ')+"} from './"+name+".mjs';";
    if(!names.length || !(name==='cloud'?bridge:cloud).includes(line))throw Error('Check cloud import '+name);
    if(name==='cloud')bridge=bridge.replace(line,'');
    else cloud=cloud.replace(line,'');
    sources.push(src.replace(/^export /gm,''));
  }
  for (const name of ['inline','media','notify','documents','health','samples','typing','quotes','audio','memory','tasks','voice-reply','outbound-av','outbound-zip','outbound']) {
    let src = asset(name+'.mjs');
    if(name==='voice-reply')src=src.replace("import {audioParseWav, audioMp3} from './audio.mjs';",'');
    if(['documents','audio','voice-reply'].includes(name))src=src.replace("import {mediaTransport} from './media.mjs';",'');
    if(name.startsWith('outbound'))src=src.replace(/^import \{[^}]+\} from '\.\/(?:documents|media|outbound-av|outbound-zip)\.mjs';$/gm,'');
    const symbols = [...src.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(m => m[1]);
    const statement = "import {"+symbols.join(', ')+"} from './"+name+".mjs';";
    if (!symbols.length || !bridge.includes(statement)) throw Error('Check bridge imports for '+name);
    bridge = bridge.replace(statement,'');
    sources.push(src.replace(/^export /gm,''));
  }
  if (/^import .* from ['"]\./m.test([...sources,bridge].join('\n'))) throw Error('Unbundled import');
  return [...sources,bridge,"const PAGE="+JSON.stringify(asset('page.html'))+";",asset('qr.mjs')].join('\n');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw Error('Usage: node scripts/bundle.mjs /path/to/site/worker/index.js');
  writeFileSync(process.argv[2],bundle());
}
