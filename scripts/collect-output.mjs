#!/usr/bin/env node
// Local inventory only. The owner-approved task must review each new output
// and transfer the files separately. Never treat a manifest as a file selector.
import * as fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

const usage = `Run from a trusted project or delivery directory:
  node /path/to/collect-output.mjs out/report.pdf out/demo.mp4 > delivery.json
  node /path/to/collect-output.mjs --verify delivery.json report.pdf demo.mp4
Use the same filenames and order, with explicit relative paths on each side.
Use a trusted copy of the original manifest. No upload, sync or send is performed.
Names determine MIME hints. Review the contents yourself, including archives.
Checks for common secrets cannot certify a file as safe to share.`;

const mime = {
  jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', pdf:'application/pdf',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt:'text/plain', log:'text/plain', md:'text/markdown', csv:'text/csv',
  tsv:'text/tab-separated-values', json:'application/json', zip:'application/zip',
  mp4:'video/mp4', mov:'video/quicktime', webm:'video/webm', m4a:'audio/mp4',
  mp3:'audio/mpeg', wav:'audio/wav', ogg:'audio/ogg', flac:'audio/flac'
};
const root = fs.realpathSync.native(process.cwd());
const MiB = 1024 * 1024;
const sensitiveName = /(?:^|[. _-])(?:env|auth|credentials?|secrets?|passwords?|tokens?|cookies?|service[ _-]?accounts?|(?:api|client|access|refresh)[ _-]?(?:tokens?|secrets?)|(?:private|api|ssh)[ _-]?keys?|id_(?:rsa|dsa|ecdsa|ed25519)|pem|pfx|p12|key|keystore|netrc|npmrc|kubeconfig)(?:$|[. _-])|密钥|密码|凭据|令牌/iu;
const secret = /-----BEGIN [A-Z0-9 ]{0,30}PRIVATE KEY-----|\bBearer\s+[\w.\-+/=]{6,}|\b(?:[a-z_0-9-]{0,48}[_-])?(?:password|passwd|token|secret|api[_-]?key|private[_-]?key|access[_-]?key(?:[_-]?id)?|authorization|cookie)["']?\s{0,40}[:=]\s{0,40}["']?[^\s"',}]+|\b(?:gh[pousr]_|github_pat_|sk-[\w-]*|xox[baprs]-)[\w-]{16,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/i;
function requireSafe(value, code) {
  if (!value) throw Object.assign(new Error(code), {reason:code});
}

function locate(relative) {
  // Portable names only. A Windows drive, UNC path or NTFS stream cannot be a component.
  const parts = relative.split(process.platform === 'win32' ? /[\\/]/ : '/');
  if (parts[0] === '.') parts.shift();
  let full = root;
  for (const [i, part] of parts.entries()) {
    const name = part.normalize('NFKC');
    requireSafe(name && name === name.trim() && !/^[.-]|\.$|[\p{C}<>:"/\\|?*]/u.test(name) &&
      !/^(?:con|prn|aux|nul|com\d|lpt\d|conin\$|conout\$) *(?:\.|$)/i.test(name), 'unsafe_path');
    requireSafe(!sensitiveName.test(name), 'sensitive_name');
    full = path.join(full, part);
    const info = fs.lstatSync(full);
    requireSafe(!info.isSymbolicLink() &&
      (i === parts.length - 1 ? info.isFile() && info.nlink === 1 : info.isDirectory()), 'unsafe_file');
  }
  requireSafe(parts.length && fs.realpathSync.native(full) === full, 'unsafe_path');
  return full;
}

function inspect(relative, ordinal) {
  const full = locate(relative), name = path.basename(full);
  const ext = path.extname(name).slice(1).toLowerCase();
  requireSafe(name.length <= 180 && Buffer.byteLength(name) <= 240 &&
    !/\.(exe|bat|com|cmd|msi|ps1|vbs|js|jar|scr|lnk|app|sh|hta|docm)\./i.test(name) &&
    Object.hasOwn(mime,ext) && (ordinal || ext === 'json'), 'unsupported_name');
  const mimeType = mime[ext], kind = mimeType.startsWith('image/') ? 'image' : 'document';
  const large = ['txt','log','md'].includes(ext) || /^(?:audio|video)\//.test(mimeType);
  const max = (ordinal ? (kind === 'image' ? 16 : large ? 32 : 20) : 1) * MiB;
  const before = fs.lstatSync(full, {bigint:true});
  const fd = fs.openSync(full, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = () => fs.fstatSync(fd, {bigint:true});
    const same = s => s.isFile() && s.nlink === 1n && s.ino === before.ino && s.dev === before.dev &&
      s.size === before.size && s.mtimeNs === before.mtimeNs && s.ctimeNs === before.ctimeNs;
    requireSafe(same(stat()), 'changed_file');
    const bytes = Number(before.size);
    requireSafe(bytes > 0 && bytes <= max, 'invalid_size');
    const data = Buffer.alloc(bytes);
    for (let at = 0; at < bytes;) {
      const n = fs.readSync(fd, data, at, bytes - at, null);
      requireSafe(n > 0, 'changed_file');
      at += n;
    }
    requireSafe(same(stat()) && same(fs.lstatSync(locate(relative), {bigint:true})), 'changed_file');
    if (!ordinal) {
      // PowerShell may redirect output as UTF-16LE or UTF-8 with a BOM.
      const encoding = data[0] === 0xff && data[1] === 0xfe ? 'utf-16le' : 'utf-8';
      return JSON.parse(new TextDecoder(encoding, {fatal:true}).decode(data));
    }
    // Heuristic for obvious plaintext secrets only. No opening archived members or executing files.
    requireSafe(!secret.test(data.toString('latin1')), 'possible_secret');
    return {ordinal, name, kind, mimeType, bytes, sha256:createHash('sha256').update(data).digest('hex')};
  } finally {
    fs.closeSync(fd);
  }
}

function run(args) {
  if (args.length === 1 && args[0] === '--help') return console.log(usage);
  const verify = args[0] === '--verify';
  const original = verify ? args.splice(0,2)[1] : null;
  if (args[0] === '--') args.shift();
  requireSafe(args.length && (!verify || original), 'missing_arguments');
  const expected = verify ? inspect(original, 0) : null;
  const names = new Set(), hashes = new Set();
  const outputs = args.map((relative, index) => {
    const output = inspect(relative, index+1);
    const key = output.name.normalize('NFKC').toLowerCase();
    requireSafe(!names.has(key) && !hashes.has(output.sha256), 'duplicate_output');
    names.add(key);
    hashes.add(output.sha256);
    return output;
  });
  const manifest = {schema:'wechat-outputs/v1', outputs};
  if (verify) requireSafe(isDeepStrictEqual(expected, manifest), 'manifest_mismatch');
  console.log(JSON.stringify(verify ? {verified:true, outputs} : manifest, null, 2));
}
try {
  run(process.argv.slice(2));
} catch (error) {
  // Avoid sending file paths, document fragments or OS errors into the task log.
  console.error('collect-output: ' + (error.reason || 'unreadable_file_or_manifest') + ' (see --help)');
  process.exitCode = 1;
}
