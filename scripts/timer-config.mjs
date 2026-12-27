// Prepare a separate, secret-free cron project. No online actions.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const u=new URL(process.argv[2]),dir=path.resolve(process.argv[3]);
if(!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site\/$/.test(u.href))throw Error('Use the canonical private Site root URL');
fs.mkdirSync(dir,{recursive:true,mode:0o700});
if(fs.readdirSync(dir).length)throw Error('Use a new empty directory');
const conf={name:'dot-ilink-'+createHash('sha256').update(u.origin).digest('hex').slice(0,10),main:'timer.mjs',compatibility_date:'2026-09-01',workers_dev:false,preview_urls:false,observability:{enabled:false},triggers:{crons:['* * * * *']},vars:{SITE_ORIGIN:u.origin}};
fs.copyFileSync(new URL('../assets/timer.mjs',import.meta.url),path.join(dir,'timer.mjs'));
fs.writeFileSync(path.join(dir,'wrangler.json'),JSON.stringify(conf,null,2)+'\n');
fs.writeFileSync(path.join(dir,'.gitignore'),'.wrangler/\n.dev.vars*\n.env*\nnode_modules/\n');
console.log(conf.name+' prepared. No credentials written or remote changes made.');
