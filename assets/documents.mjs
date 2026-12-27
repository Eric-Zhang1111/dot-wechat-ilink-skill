// Transport only. Never run a viewer, evaluate document instructions, open a
// referenced URL or extract an archive to disk. Checks cover a conservative
// subset of ordinary documents, not full format validation or malware scanning.
// https://github.com/Tencent/openclaw-weixin/blob/main/src/messaging/send.ts
import {Buffer as DocBuffer} from 'node:buffer';
import {inflateRawSync, inflateSync, crc32} from 'node:zlib';
import {mediaTransport} from './media.mjs';

const docPDF='application/pdf';
const docWord='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const docMemberLimit=4*1024*1024, docExpandedLimit=12*1024*1024, docTextLimit=12000;
const docUtf8=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
function docCheck(value) {
  if(!value)throw Error('document_format');
}
function docFailure(code,stage) {
  // Deliberately discard names, decoder errors, upstream responses and links.
  return Object.assign(Error(code),{safe:code,stage});
}
function docType(name) {
  docCheck(typeof name==='string' && name===name.trim() && name.length<=180 &&
    DocBuffer.byteLength(name)<=240 && !/^[. ]|[\p{C}<>:"/\\|?*]/u.test(name) &&
    !/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(name) &&
    !/\.(exe|bat|com|cmd|msi|ps1|vbs|js|jar|scr|lnk|app|sh|hta|docm)\./i.test(name));
  if(/\.docx$/i.test(name))return docWord;
  if(/\.pdf$/i.test(name))return docPDF;
  throw Error('document_extension');
}

export function captureDocument(item) {
  try {
    if(item?.type!==4 || !item.file_item)return null;
    const {file_name:name,len,media}=item.file_item;
    const mimeType=docType(name);
    if(len!=null)docCheck((typeof len==='string'||typeof len==='number')&&/^[1-9]\d{0,6}$/.test(String(len))&&Number(len)<=mediaTransport.limit);
    const ref=mediaTransport.capture(media);
    return ref?{name,mimeType,size:len==null?null:Number(len),...ref}:null;
  } catch {return null;}
}

function docPDFNames(text) {
  // Decode PDF name escapes only for passive inspection. Bound replacement work.
  let escapes=0;
  for(const _ of text.matchAll(/#[a-f0-9]{2}/gi))docCheck(++escapes<=8192);
  const decoded=text.replace(/#([a-f0-9]{2})/gi,(_,n)=>String.fromCharCode(parseInt(n,16)));
  docCheck(!/\/(?:JS|JavaScript|Launch|EmbeddedFiles?|RichMedia|AA|XFA|Encrypt|SubmitForm|ImportData|GoToR|GoToE|Sound|Movie|Rendition)\b/i.test(decoded));
  return decoded;
}
function docPDFCheck(buf) {
  const text=buf.toString('latin1');
  docCheck(/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(text));
  const end=/startxref\s+([0-9]{1,10})\s+%%EOF\s*$/.exec(text.slice(-1024));
  docCheck(end && +end[1]>0 && +end[1]<buf.length);
  const xref=text.slice(+end[1]);
  docCheck((/^xref\b/.test(xref) && /\btrailer\s*<</.test(xref)) ||
    (/^\d+\s+\d+\s+obj\b/.test(xref) && /\/Type\s*\/XRef\b/.test(xref.slice(0,4096))));
  docCheck(/\/Root\s+\d+\s+\d+\s+R\b/.test(xref) && /\bendobj\b/.test(text));
  let budget=docExpandedLimit, count=0, catalog=false;
  const inspect=value=>{
    const checked=docPDFNames(value);
    if(/\/Type\s*\/Catalog\b/.test(checked))catalog=true;
    return checked;
  };
  const checked=inspect(text);
  let streams=0;
  for(const _ of checked.matchAll(/\/ObjStm\b/g))docCheck(++streams<=128);
  // Common PDF producers compress object dictionaries. Inspect only direct
  // Flate streams with bounded output. Reject unfamiliar object-stream layouts.
  for(const match of text.matchAll(/\/ObjStm\b/g)){
    docCheck(++count<=128 && budget>0);
    const pos=match.index, part=text.slice(Math.max(0,pos-2048),pos+2048);
    const at=Math.min(pos,2048), start=part.lastIndexOf('<<',at);
    const mark=/\bstream(?:\r\n?|\n)/.exec(part.slice(at));
    docCheck(start>=0 && mark);
    const dict=part.slice(start,at+mark.index);
    const size=/\/Length\s+(\d{1,8})\b/.exec(dict);
    docCheck(size && /\/Filter\s*\/FlateDecode\b/.test(dict) && !dict.includes('/DecodeParms'));
    const offset=pos+mark.index+mark[0].length, length=+size[1];
    docCheck(length>0 && length<=buf.length-offset);
    const inflated=inflateSync(buf.subarray(offset,offset+length),{maxOutputLength:Math.min(docMemberLimit,budget)});
    budget-=inflated.length;
    inspect(inflated.toString('latin1'));
  }
  docCheck(count===streams && catalog);
}

// Read a bounded, single-disk ZIP. Verify both headers, lengths, offsets and
// CRCs before trusting the Word parts. No ZIP64, encryption or path aliases.
function docWordBody(buf) {
  const u16=i=>buf.readUInt16LE(i),u32=i=>buf.readUInt32LE(i);
  const end=buf.length-22;
  docCheck(end>=30 && u32(end)===0x06054b50 && !u32(end+4) && !u16(end+20));
  const count=u16(end+10), central=u32(end+16);
  docCheck(count>=3 && count<=256 && count===u16(end+8) && central+u32(end+12)===end);
  let offset=central, budget=docExpandedLimit;
  const seen=new Set(), entries=[];
  for(let i=0;i<count;i++){
    docCheck(u32(offset)===0x02014b50 && offset+46<=end);
    const flags=u16(offset+8), method=u16(offset+10), crc=u32(offset+16);
    const packed=u32(offset+20), size=u32(offset+24), nameLen=u16(offset+28);
    const local=u32(offset+42);
    docCheck(nameLen>0 && nameLen<=256 && !(flags&~0x080e) && [0,8].includes(method) &&
      size<=docMemberLimit && size<=budget && !u16(offset+34) && (u32(offset+38)>>>28)!==10);
    budget-=size;
    const path=docUtf8(buf.subarray(offset+46,offset+46+nameLen));
    docCheck(!seen.has(path.toLowerCase()) && !/(?:^\/|\/\/|(?:^|\/)\.{1,2}(?:\/|$)|[\\:%\p{C}])/u.test(path));
    seen.add(path.toLowerCase());
    docCheck(!/(?:activex|vbaProject|embeddings|oleObject)/i.test(path));
    docCheck(path.endsWith('/')?size===0:/\.(?:xml|rels|png|jpe?g|gif|bmp|tiff?|webp|wmf|emf)$/i.test(path));
    entries.push({path,local,flags,method,crc,packed,size,nameLen});
    offset+=46+nameLen+u16(offset+30)+u16(offset+32);
  }
  docCheck(offset===end);
  let body, types, rels;
  offset=0;
  for(const {path,local,flags,method,crc,packed,size,nameLen} of entries.sort((a,b)=>a.local-b.local)){
    docCheck(local===offset && u32(local)===0x04034b50 && u16(local+6)===flags &&
      u16(local+8)===method && u16(local+26)===nameLen &&
      docUtf8(buf.subarray(local+30,local+30+nameLen))===path);
    const dataStart=local+30+nameLen+u16(local+28);
    offset=dataStart+packed;
    docCheck(offset<=central);
    let checksum=local+14;
    if(flags&8){
      if(u32(offset)===0x08074b50)offset+=4;
      checksum=offset;
      offset+=12;
    }
    docCheck(u32(checksum)===crc && u32(checksum+4)===packed && u32(checksum+8)===size);
    const data=buf.subarray(dataStart,dataStart+packed);
    const bytes=method===8?inflateRawSync(data,{maxOutputLength:Math.max(1,size)}):data;
    docCheck(bytes.length===size && crc32(bytes)===crc);
    if(!/\.(?:rels|xml)$/i.test(path))continue;
    const xml=docUtf8(bytes);
    docCheck(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet|<\w+:include\b|<(?:\w+:)?(?:altChunk|object|oleObject)\b/i.test(xml));
    if(path.endsWith('.rels')){
      docCheck(!/(?:attachedTemplate|oleObject|externalLink|vbaProject|aFChunk|&#)/i.test(xml));
      // Retain ordinary web hyperlinks as inert document content only.
      for(const tag of xml.matchAll(/<(?:\w+:)?Relationship\b[^<>]*>/g)){
        if(!/\bTargetMode\s*=\s*["']External["']/i.test(tag[0]))continue;
        docCheck(/\bType\s*=\s*["'][^"']*\/hyperlink["']/i.test(tag[0]) &&
          /\bTarget\s*=\s*["']https?:\/\//i.test(tag[0]));
      }
    }
    if(/^word\//.test(path)){
      // Ordinary discussion of field names is not itself a field instruction.
      for(const field of xml.matchAll(/<\w+:(?:instrText\b[^<>]*>[^<]*|fldSimple\b[^<>]*)/gi))
        docCheck(!/\b(?:DDEAUTO|DDE|INCLUDETEXT|INCLUDEPICTURE)\b/i.test(field[0]));
    }
    if(path==='word/document.xml')body=xml;
    if(path==='[Content_Types].xml')types=xml;
    if(path==='_rels/.rels')rels=xml;
  }
  docCheck(offset===central && types && rels && body);
  docCheck(types.includes(docWord+'.main+xml') && types.includes('/word/document.xml') &&
    !/(?:macroEnabled|vbaProject|activeX|oleObject)/i.test(types));
  docCheck(rels.includes('/officeDocument') && rels.includes('word/document.xml'));
  docCheck(/<w:document\b/.test(body) && /<w:body\b/.test(body) &&
    /<\/w:body\s*>/.test(body) && /<\/w:document\s*>/.test(body));
  // Only inspect the main document body. Ignore XML comments and CDATA.
  let start=0,clean='',sections=0;
  for(let open;(open=body.indexOf('<!',start))>=0;){
    const suffix=body.startsWith('<!--',open)?'-->':body.startsWith('<![CDATA[',open)?']]>':null;
    docCheck(suffix && ++sections<=4096);
    const close=body.indexOf(suffix,open+2);
    docCheck(close>=0);
    clean+=body.slice(start,open);
    start=close+suffix.length;
  }
  clean+=body.slice(start);
  const begin=clean.search(/<w:body\b/),finish=clean.indexOf('</w:body');
  docCheck(begin>=0 && finish>begin);
  return clean.slice(begin,finish);
}
function docValidate(raw,mimeType){
  docCheck(raw.length>0 && raw.length<=mediaTransport.limit);
  if(mimeType===docWord)return docWordBody(raw);
  docCheck(mimeType===docPDF);
  docPDFCheck(raw);
  return null;
}

// Extract literal Word runs only. No external XML resolver or field execution.
function docText(xml){
  const chars={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
  const unescape=(_,name)=>{
    if(name in chars)return chars[name];
    const cp=name[1]==='x'?parseInt(name.slice(2),16):Number(name.slice(1));
    return cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)?String.fromCodePoint(cp):'\uFFFD';
  };
  const decode=s=>s.replace(/&(amp|lt|gt|quot|apos|#x[0-9a-fA-F]{1,6}|#\d{1,7});/g,unescape);
  let value='',truncated=false;
  const run=/<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t\s*>|<w:(tab|br|cr)\b[^<>]*\/>|<\/w:(p|tc)\s*>/g;
  for(const m of xml.matchAll(run)){
    value+=m[1]!=null?decode(m[1].slice(0,10*(docTextLimit+1))):m[2]==='tab'||m[3]==='tc'?'\t':'\n';
    if(value.length>docTextLimit){truncated=true;break;}
  }
  value=value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').trim();
  docCheck(value.length);
  return truncated?value.slice(0,docTextLimit).replace(/[\uD800-\uDBFF]$/,'')+'\n[正文已截断]':value;
}

export async function readDocument(descriptor,deadline=Infinity,mode='resource'){
  let stage='descriptor';
  try{
    const {name,mimeType,size}=descriptor;
    docCheck(docType(name)===mimeType && (mode==='resource'||(mode==='text'&&mimeType===docWord)));
    stage='download';
    const raw=await mediaTransport.read(descriptor,deadline);
    stage='size';
    docCheck(size===null||size===raw.length);
    stage='format';
    const xml=docValidate(raw,mimeType);
    if(mode==='text'){
      stage='text';
      return {type:'text',text:docText(xml)};
    }
    const uri='wechat-document://private/'+crypto.randomUUID()+'/'+encodeURIComponent(name);
    return {type:'resource',resource:{uri,mimeType,blob:raw.toString('base64')}};
  }catch{throw docFailure('document_unavailable',stage);}
}

export async function uploadDocument({data,mimeType,fileName,owner,wx,deadline=Infinity}){
  let raw;
  try{
    docCheck(typeof owner==='string' && owner && typeof wx==='function' && Date.now()<deadline);
    docCheck(docType(fileName)===mimeType && typeof data==='string' && data.length<=4*mediaTransport.limit/3);
    raw=DocBuffer.from(data,'base64');
    docCheck(raw.toString('base64')===data);
    docValidate(raw,mimeType);
  }catch{throw docFailure('invalid_document','format');}
  const media=await mediaTransport.upload(raw,owner,wx,deadline);
  return {type:4,file_item:{media,file_name:fileName,len:String(raw.length)}};
}

export async function readDocumentAttachment(file,deadline=Infinity){
  try{
    docCheck(file && Date.now()<deadline);
    const {file_name:provided,mime_type:mime}=file;
    if(provided!==undefined)docType(provided);
    docCheck(mime===undefined||mime===docPDF||mime===docWord);
    const raw=await mediaTransport.attachment(file,deadline);
    const mimeType=raw.subarray(0,5).toString('latin1')==='%PDF-'?docPDF:docWord;
    const fileName=provided??(mimeType===docPDF?'document.pdf':'document.docx');
    docCheck(docType(fileName)===mimeType && (mime===undefined||mime===mimeType));
    docValidate(raw,mimeType);
    return {data:raw.toString('base64'),mimeType,fileName};
  }catch{throw docFailure('document_attachment_failed','attachment');}
}
