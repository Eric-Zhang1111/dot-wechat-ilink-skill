// Offline. These bytes exercise the handoff metadata only. The Site validates media.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const bin = fileURLToPath(new URL('./collect-output.mjs', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wx-output-'));
const file = name => path.join(tmp,name);
const write = (name, data) => fs.writeFileSync(file(name), data);
let checks = 0;
function call(args, error) {
  const r = spawnSync(process.execPath,[bin,...args],{cwd:tmp,encoding:'utf8',timeout:15000});
  assert.ifError(r.error);
  checks++;
  if (error) {
    assert.equal(r.status,1,args.join(' '));
    assert.equal(r.stdout,'');
    assert.equal(r.stderr.trim(),'collect-output: ' + error + ' (see --help)');
    return;
  }
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stderr,'');
  return JSON.parse(r.stdout);
}

try {
  fs.mkdirSync(file('out'));
  fs.mkdirSync(file('received'));
  const formats = 'jpeg jpg png pdf docx xlsx pptx txt md csv tsv json log zip mp4 mov webm m4a mp3 wav ogg flac'.split(' ');
  const sources = formats.map(ext => 'out/成果 '+ext+'.'+ext.toUpperCase());
  const copies = sources.map(name => 'received/'+path.basename(name));
  for (const [i,src] of sources.entries()) {
    write(src,'示例'+formats[i]);
    fs.copyFileSync(file(src), file(copies[i]));
  }
  const manifest = call(['--',...sources]);
  assert.equal(manifest.schema,'wechat-outputs/v1');
  assert.equal(manifest.outputs.length,sources.length);
  assert(!JSON.stringify(manifest).includes('out/'));
  for (const [i,out] of manifest.outputs.entries()) {
    const data = fs.readFileSync(file(sources[i]));
    assert.equal(out.ordinal,i+1);
    assert.equal(out.name,path.basename(sources[i]));
    assert.equal(out.kind,i<3?'image':'document');
    assert.match(out.mimeType,/^(image|application|text|video|audio)\//);
    assert.equal(out.bytes,data.length);
    assert.equal(out.sha256,createHash('sha256').update(data).digest('hex'));
  }
  assert.equal(manifest.outputs.find(o=>o.name.endsWith('.MP3')).mimeType,'audio/mpeg');
  const verify = (...names) => ['--verify','delivery.json',...names];
  write('delivery.json', JSON.stringify(manifest));
  assert.deepEqual(call(verify(...copies)), {verified:true,outputs:manifest.outputs});
  for (const enc of ['utf8','utf16le']) {
    write('delivery.json',Buffer.from('\ufeff'+JSON.stringify(manifest),enc));
    assert.equal(call(verify(...copies)).verified,true);
  }
  call(verify(), 'missing_arguments');
  call(verify(...copies.slice(1)), 'manifest_mismatch');
  call(verify(...[...copies].reverse()), 'manifest_mismatch');
  write(copies[0],'示例abcd'); // Same byte length as "示例jpeg".
  call(verify(...copies), 'manifest_mismatch');
  write('delivery.json', '{"outputs":[{"name":"../unlisted.txt"}]}');
  call(verify(...copies), 'manifest_mismatch');
  write('delivery.json','not JSON');
  call(verify(...copies), 'unreadable_file_or_manifest');

  call([], 'missing_arguments');
  call(['missing.txt'], 'unreadable_file_or_manifest');
  write('result.txt','result');
  write('out/RESULT.TXT','different');
  write('copy.txt','result');
  call(['result.txt','out/RESULT.TXT'],'duplicate_output');
  call(['result.txt','copy.txt'],'duplicate_output');
  call(['result.txt','./result.txt'],'duplicate_output');
  call(['out'],'unsafe_file');
  for (const bad of ['../outside.txt','out/../result.txt','C:\\x.txt','/dev/null','out/.hidden.json',
    '.git/config','NUL.txt','COM1.csv','result.txt:stream','a\u202etxt','out//file.txt']) {
    call([bad], 'unsafe_path');
  }
  for (const bad of ['secret.txt','service_credentials.json','id_rsa.log','密钥.txt','ssh-key.json',
    'env.local.txt','private-key.pem.txt','serviceAccount.json','accessToken.txt']) call([bad],'sensitive_name');
  for (const bad of ['payload.exe.txt','x.sh','a.xls','file.pdf.js.png']) {
    write(bad,'x');
    call([bad],'unsupported_name');
  }
  for (const value of ['password=test','{"api_key":"example"}','Bearer example-value',
    '-----BEGIN RSA PRIVATE KEY-----','ACCESS_TOKEN=abc']) {
    write('debug.log', value);
    call(['result.txt','debug.log'],'possible_secret');
  }
  fs.linkSync(file('copy.txt'),file('hard.txt'));
  call(['hard.txt'],'unsafe_file');
  if (process.platform !== 'win32') {
    fs.symlinkSync('result.txt',file('link.txt'));
    call(['link.txt'],'unsafe_file');
    assert.equal(spawnSync('mkfifo',['pipe.txt'],{cwd:tmp}).status,0);
    call(['pipe.txt'],'unsafe_file');
  }
  fs.symlinkSync(file('out'),file('linkdir'),'junction');
  call(['linkdir/RESULT.TXT'],'unsafe_file');
  for (const [name,mib] of [['large.png',16],['large.zip',20],['large.mp4',32],['large.log',32],['large.json',20]]) {
    write(name,'');
    call([name],'invalid_size');
    const limit = mib*1024*1024;
    fs.truncateSync(file(name),limit);
    assert.equal(call([name]).outputs[0].bytes,limit);
    fs.truncateSync(file(name),limit+1);
    call([name],'invalid_size');
  }
  console.log('Output handoff: '+checks+' offline CLI checks passed, '+formats.length+' extensions.');
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
