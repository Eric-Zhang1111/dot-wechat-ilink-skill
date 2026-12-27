// Build an isolated Site from the portable assets, without moving Site IDs or credentials.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const home=fileURLToPath(new URL('../assets/',import.meta.url));
const asset=name=>fs.readFileSync(path.join(home,name),'utf8');
const dest=path.resolve(process.argv[2]);
const file=p=>path.join(dest,p);
const manifest=JSON.parse(fs.readFileSync(file('.openai/hosting.json'),'utf8'));
if(!manifest.project_id||manifest.static||manifest.d1&&manifest.d1!=='DB')throw Error('Use a dedicated private Worker ESM project');
manifest.d1='DB';manifest.capabilities=['mcp'];
fs.writeFileSync(file('.openai/hosting.json'),JSON.stringify(manifest,null,2)+'\n');
fs.mkdirSync(file('drizzle'),{recursive:true});
fs.writeFileSync(file('drizzle/0000_bridge.sql'),asset('schema.sql'));
const source=asset('bridge.mjs')+'\nconst PAGE='+JSON.stringify(asset('page.html'))+';\n'+asset('qr.mjs');
fs.writeFileSync(file('worker/index.js'),source);
const build=file('scripts/build.sh');
if(!fs.readFileSync(build,'utf8').includes('dist_root/drizzle'))fs.appendFileSync(build,'\ncp -r "$project_root/drizzle" "$dist_root/drizzle"\n');
for(const license of ['qr-mit.txt','qr-apache.txt'])fs.copyFileSync(path.resolve(home,'../references/',license),file(license));
