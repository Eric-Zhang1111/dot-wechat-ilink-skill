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

const docSheet='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const docPresentation='application/vnd.openxmlformats-officedocument.presentationml.presentation';
const docInlineLimit=3*1024*1024;
const docOffice=new Map([[docWord,'word/document.xml'],[docSheet,'xl/workbook.xml'],[docPresentation,'ppt/presentation.xml']]);
const docPlain={txt:'text/plain',md:'text/markdown',csv:'text/csv',tsv:'text/tab-separated-values',json:'application/json',log:'text/plain'};
// Only streaming UTF-8 validation can use the larger budget. JSON/CSV/TSV
// require a full decoded string, PDF scans object names and Office inflates XML.
const docLimit=mime=>mime==='text/plain'||mime==='text/markdown'?mediaTransport.largeLimit:mediaTransport.limit;
const docMimeMap=Object.freeze({pdf:docPDF,docx:docWord,xlsx:docSheet,pptx:docPresentation,...docPlain});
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
  const ext=name.match(/\.([a-z]+)$/i)?.[1].toLowerCase();
  docCheck(Object.hasOwn(docMimeMap,ext));
  return docMimeMap[ext];
}

export function captureDocument(item,reportSize=false) {
  try {
    if(item?.type!==4 || !item.file_item)return null;
    const {file_name:name,len,media}=item.file_item;
    const mimeType=docType(name);
    if(len!=null){
      docCheck((typeof len==='string'||typeof len==='number')&&/^[1-9]\d{0,11}$/.test(String(len)));
      if(Number(len)>docLimit(mimeType))return reportSize===true?{tooLarge:true,mimeType}:null;
    }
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
  return text;
}

// Read a bounded, single-disk ZIP. Verify both headers, lengths, offsets and
// CRCs before trusting the Office parts. No ZIP64, encryption or path aliases.
function docOfficeBody(buf,mimeType) {
  const main=docOffice.get(mimeType),parts=new Map();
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
      size<=budget && !u16(offset+34) && (u32(offset+38)>>>28)!==10);
    budget-=size;
    const path=docUtf8(buf.subarray(offset+46,offset+46+nameLen));
    docCheck(!seen.has(path.toLowerCase()) && !/(?:^\/|\/\/|(?:^|\/)\.{1,2}(?:\/|$)|[\\:%\p{C}])/u.test(path));
    seen.add(path.toLowerCase());
    docCheck(!/(?:activex|vbaProject|embeddings|oleObject|externalLinks|macrosheets|connections\.xml|queryTables)/i.test(path));
    if(/\.(?:xml|rels)$/i.test(path))docCheck(size<=docMemberLimit);
    // Standard Office templates may include inert binary printer presets.
    const preset=/^(?:xl|ppt|word)\/printerSettings\/printerSettings\d+\.bin$/.test(path);
    docCheck(path.endsWith('/')?size===0:preset?size<=262144:/\.(?:xml|rels|png|jpe?g|gif|bmp|tiff?|webp|wmf|emf)$/i.test(path));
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
    const xml=docCleanXml(docUtf8(bytes));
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
    if(/^xl\//.test(path)){
      docCheck(!/<(?:\w+:)?(?:ddeLink|oleLink|externalBook|externalReference|queryTable)\b/i.test(xml));
      for(const f of xml.matchAll(/<(?:\w+:)?(?:f|definedName)(?=[\s>])[^<>]*>([^<]*)/gi)){
        const expression=docEntities(f[1]);
        docCheck(!/\b(?:DDE|DDEAUTO|WEBSERVICE|RTD|HYPERLINK|IMAGE|CALL|EXEC|REGISTER)\s*\(|\||\[[0-9]+\]/i.test(expression));
      }
    }
    if(path===main)body=xml;
    else if(/^(?:xl\/(?:_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)|ppt\/(?:_rels\/presentation\.xml\.rels|slides\/slide\d+\.xml))$/.test(path))
      parts.set(path,xml);
    if(path==='[Content_Types].xml')types=xml;
    if(path==='_rels/.rels')rels=xml;
  }
  docCheck(offset===central && types && rels && body);
  docCheck(types.includes(mimeType+'.main+xml') && types.includes('/'+main) &&
    !/(?:macroEnabled|vbaProject|activeX|oleObject|macroSheet|externalLink)/i.test(types));
  docCheck(rels.includes('/officeDocument') && rels.includes(main));
  if(mimeType===docWord){
    docCheck(/<w:document\b/.test(body) && /<w:body\b/.test(body) &&
      /<\/w:body\s*>/.test(body) && /<\/w:document\s*>/.test(body));
    const begin=body.search(/<w:body\b/),finish=body.indexOf('</w:body');
    docCheck(begin>=0 && finish>begin);
    return body.slice(begin,finish);
  }
  const ppt=mimeType===docPresentation;
  docCheck((ppt?/<p:presentation\b/:/<workbook\b/).test(body));
  const links=parts.get(ppt?'ppt/_rels/presentation.xml.rels':'xl/_rels/workbook.xml.rels');
  docCheck(links);
  const order=docParts(body,links,ppt);
  for(const {path} of order)docCheck(parts.has(path));
  return ppt?docSlideRuns(parts,order):docSheetRuns(parts,order);
}
function docCleanXml(xml){
  // Comments and CDATA are not ordinary text runs. Ignore both.
  let start=0,clean='',sections=0;
  for(let open;(open=xml.indexOf('<!',start))>=0;){
    const suffix=xml.startsWith('<!--',open)?'-->':xml.startsWith('<![CDATA[',open)?']]>':null;
    docCheck(suffix && ++sections<=4096);
    const close=xml.indexOf(suffix,open+2);
    docCheck(close>=0);
    clean+=xml.slice(start,open);
    start=close+suffix.length;
  }
  return clean+xml.slice(start);
}
function docEntities(value){
  const chars={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
  return value.replace(/&(amp|lt|gt|quot|apos|#x[0-9a-fA-F]{1,6}|#\d{1,7});/g,(_,name)=>{
    if(Object.hasOwn(chars,name))return chars[name];
    const cp=name[1]==='x'?parseInt(name.slice(2),16):Number(name.slice(1));
    return cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)?String.fromCodePoint(cp):'\uFFFD';
  });
}
function docAttr(tag,key){
  docCheck(tag.length<=16384);
  // Attribute keys are local constants. Decode the attribute value only.
  const m=new RegExp('(?:^|\\s)'+key+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)').exec(tag);
  return m?docEntities(m[1]??m[2]):'';
}
// Bounded forward scan: no DOM, XPath, entity resolver, network or XML execution.
// The selected elements never nest within the same element in these formats.
function* docElements(xml,name){
  const find=new RegExp('<'+name+'(?=[\\s/>])[^<>]*>','g');
  const closing='</'+name+'>';
  for(let m;(m=find.exec(xml));){
    const tag=m[0];
    if(tag.endsWith('/>')){yield [tag,''];continue}
    const start=find.lastIndex,end=xml.indexOf(closing,start);
    docCheck(end>=0);
    find.lastIndex=end+closing.length;
    yield [tag,xml.slice(start,end)];
  }
}
function docVisible(tag){return !/^(1|true)$/i.test(docAttr(tag,'hidden'))}
function docSheetText(fragment){
  const chunks=[];
  for(const [,s] of docElements(fragment,'t')){
    docCheck(!s.includes('<') && chunks.length<1024);
    chunks.push(docEntities(s));
  }
  return chunks.join('').replace(/[\t\r\n]+/g,' ').trim();
}
function docParts(order,xml,ppt){
  const paths=new Map(),prefix=ppt?'ppt':'xl';
  for(const m of xml.matchAll(/<Relationship(?=\s)[^<>]*>/g)){
    const tag=m[0],kind=docAttr(tag,'Type');
    if(!kind.endsWith(ppt?'/slide':'/worksheet'))continue;
    const path=docAttr(tag,'Target'),id=docAttr(tag,'Id');
    docCheck(id&&!paths.has(id)&&paths.size<256);
    const key=path.startsWith('/')?path.slice(1):prefix+'/'+path;
    docCheck((ppt?/^ppt\/slides\/slide\d+\.xml$/:/^xl\/worksheets\/sheet\d+\.xml$/).test(key));
    paths.set(id,key);
  }
  const out=[],seen=new Set();
  for(const m of order.matchAll(ppt?/<p:sldId(?=\s)[^<>]*>/g:/<sheet(?=\s)[^<>]*>/g)){
    const path=paths.get(docAttr(m[0],'r:id'));
    docCheck(path&&!seen.has(path));seen.add(path);
    if(!ppt&&/^(hidden|veryHidden)$/i.test(docAttr(m[0],'state')))continue;
    out.push({path,name:docAttr(m[0],'name'),number:seen.size});
  }
  return out;
}
function* docSlideRuns(parts,order){
  for(const {path,number} of order){
    const slide=parts.get(path);
    docCheck(slide && /<p:sld\b/.test(slide));
    const root=slide.match(/<p:sld\b[^<>]*>/)?.[0];
    if(/^(0|false)$/i.test(docAttr(root,'show')))continue;
    let headed=false;
    for(const [,paragraph] of docElements(slide,'a:p')){
      const pieces=[];
      for(const [,t] of docElements(paragraph,'a:t')){
        docCheck(!t.includes('<')&&pieces.length<4096);
        pieces.push(docEntities(t));
      }
      const line=pieces.join('').trim();
      if(!line)continue;
      if(!headed){yield '\n[幻灯片 '+number+']\n';headed=true}
      yield line+'\n';
    }
  }
}
function* docSheetRuns(parts,order){
  const strings=[];
  for(const [,entry] of docElements(parts.get('xl/sharedStrings.xml')||'','si')){
    docCheck(strings.length<100000);
    strings.push(docSheetText(entry));
  }
  let visits=0,expanded=0;
  for(const {path,name} of order){
    const sheet=parts.get(path);
    docCheck(sheet && /<worksheet\b/.test(sheet));
    let headed=false;
    const hidden=new Uint8Array(16385);
    for(const m of sheet.matchAll(/<col(?=\s)[^<>]*>/g)){
      if(docVisible(m[0]))continue;
      const first=Number(docAttr(m[0],'min')),last=Number(docAttr(m[0],'max'));
      docCheck(Number.isInteger(first)&&Number.isInteger(last)&&first>0&&last>=first&&last<=16384);
      docCheck((visits+=last-first+1)<=200000);
      hidden.fill(1,first,last+1);
    }
    for(const [row,fragment] of docElements(sheet,'row')){
      if(!docVisible(row))continue;
      let wrote=false,col=0;
      for(const [cell,entry] of docElements(fragment,'c')){
        docCheck(++visits<=200000);
        const label=docAttr(cell,'r');
        if(label){
          const address=/^([A-Z]{1,3})[1-9][0-9]{0,6}$/.exec(label);
          docCheck(address);
          col=0;for(const letter of address[1])col=26*col+letter.charCodeAt(0)-64;
        }else col++;
        docCheck(col<=16384);
        if(hidden[col])continue;
        const type=docAttr(cell,'t');
        let value=entry.match(/<v\s*>([^<]*)<\/v>/)?.[1]||'';
        if(/<f(?=[\s/>])/.test(entry))value='[公式已略过]';
        else if(type==='inlineStr')value=docSheetText(entry);
        else if(type==='s'){
          docCheck(/^\d{1,6}$/.test(value)&&Number(value)<strings.length);
          value=strings[Number(value)];
        }else if(type==='b')value=value==='1'?'TRUE':'FALSE';
        else value=docEntities(value).replace(/[\t\r\n]+/g,' ').trim();
        if(!value)continue;
        docCheck((expanded+=value.length)<=docExpandedLimit);
        if(!headed){yield '\n[工作表 '+name.replace(/[\r\n\t]/g,' ')+']\n';headed=true}
        yield (wrote?'\t':'')+(label?label+'=':'')+value;
        wrote=true;
      }
      if(wrote)yield '\n';
    }
  }
}
// Validate JSON syntax with bounded depth and no full in-memory object graph.
function docJSON(text){
  const scalar=/(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/y;
  const blanks=/[\t\n\r ]*/y;
  let pos=0,nodes=0;
  const space=()=>{blanks.lastIndex=pos;blanks.test(text);pos=blanks.lastIndex};
  function string(){
    docCheck(text[pos++]==='"');
    for(;pos<text.length;){
      const x=text[pos++];
      if(x==='"')return;
      docCheck(x.charCodeAt(0)>=32);
      if(x!=='\\')continue;
      const escape=text[pos++];
      if(escape==='u'){
        docCheck(/^[a-fA-F0-9]{4}$/.test(text.slice(pos,pos+4)));pos+=4;
      }else docCheck('"\\/bfnrt'.includes(escape));
    }
    docCheck(false);
  }
  function value(depth){
    docCheck(depth<=96 && ++nodes<=300000);
    space();
    const c=text[pos];
    if(c==='"')return string();
    if(c!=='['&&c!=='{'){scalar.lastIndex=pos;docCheck(scalar.test(text));pos=scalar.lastIndex;return}
    const end=c==='['?']':'}';
    pos++;space();
    if(text[pos]===end){pos++;return}
    for(;;){
      if(c==='{'){space();string();space();docCheck(text[pos++]===':')}
      value(depth+1);space();
      if(text[pos]===end){pos++;return}
      docCheck(text[pos++]===',');
    }
  }
  value(0);space();docCheck(pos===text.length);
}
// For large, unstructured text, validate every byte before exposing a page.
// Incremental fatal UTF-8 decoding also handles a multibyte code point split
// between chunks. Keep the Office/PDF expansion budget independent of raw text.
function* docUtf8Chunks(raw){
  const utf8=new TextDecoder('utf-8',{fatal:true});
  for(let pos=0;pos<raw.length;pos+=131072)
    yield utf8.decode(raw.subarray(pos,pos+131072),{stream:true});
  yield utf8.decode();
}
function docPlainText(raw,mime){
  if(raw.length>docInlineLimit&&(mime==='text/plain'||mime==='text/markdown')){
    let nonempty=false;
    for(const chunk of docUtf8Chunks(raw)){
      if(chunk.length)nonempty=true;
      docCheck(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(chunk));
    }
    docCheck(nonempty);
    return docUtf8Chunks(raw);
  }
  const value=docUtf8(raw);
  docCheck(value.length&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value));
  if(mime==='application/json')docJSON(value);
  // Never interpret delimited fields, Markdown, HTML or URLs. The response
  // is plain text. Suppress formula-based links to external resources.
  if(mime==='text/csv'||mime==='text/tab-separated-values'){
    docCheck(!/[=+@-][ \t]*(?:WEBSERVICE|HYPERLINK|IMPORT(?:XML|DATA|HTML|RANGE)|DDE|RTD|IMAGE)\s*\(/i.test(value));
    if(value.includes('|')&&value.includes('!')){
      let field=false,pipe=false;
      for(const c of value){
        if(c===','||c==='\t'||c==='\r'||c==='\n'){field=false;pipe=false}
        else if('=+@-'.includes(c))field=true;
        else if(c==='|'&&field)pipe=true;
        else if(c==='!'&&pipe)docCheck(false);
      }
    }
  }
  return value;
}
export function docValidate(raw,mimeType,keepPDF=false){
  docCheck(raw.length>0 && raw.length<=docLimit(mimeType));
  if(docOffice.has(mimeType))return docOfficeBody(raw,mimeType);
  if(mimeType===docPDF){
    const source=docPDFCheck(raw);
    return keepPDF?source:null;
  }
  docCheck(Object.values(docPlain).includes(mimeType));
  return docPlainText(raw,mimeType);
}
function* docWordRuns(xml){
  const run=/<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t\s*>|<w:(tab|br|cr)\b[^<>]*\/>|<\/w:(p|tc)\s*>/g;
  for(const m of xml.matchAll(run))yield m[1]!=null?docEntities(m[1]):m[2]==='tab'||m[3]==='tc'?'\t':'\n';
}
function docPage(offset,limit){
  let value='',cursor=0,started=false,more=false;
  function append(chunk){
    if(more)return;
    chunk=chunk.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'');
    if(!started){chunk=chunk.trimStart();if(!chunk)return;started=true}
    const start=cursor;
    cursor+=chunk.length;
    docCheck(cursor<=limit);
    if(cursor<=offset)return;
    const from=Math.max(0,offset-start);
    const take=Math.min(docTextLimit-value.length,chunk.length-from);
    if(take)value+=chunk.slice(from,from+take);
    // A paragraph ending exactly on the page boundary needs no empty page.
    if(/\S/.test(chunk.slice(from+take)))more=true;
    return more;
  }
  function finish(){
    if(!value||(!more&&!value.trimEnd())||/^[\uDC00-\uDFFF]/.test(value))
      throw docFailure('document_unavailable',offset?'offset':'text');
    if(more){
      value=value.slice(0,docTextLimit).replace(/[\uD800-\uDBFF]$/,'');
      return value+'\n[正文已截断，下一页 offset='+(offset+value.length)+']';
    }
    return value.trimEnd();
  }
  return {append,finish};
}
function docWindow(chunks,offset=0,limit=docExpandedLimit){
  const page=docPage(offset,limit);
  for(const chunk of chunks)if(page.append(chunk))break;
  return page.finish();
}
// Keep only one requested text page. Validate UTF-8 and controls through
// the end, including bytes after the page. Expose no partial results.
function docTextSink(offset,limit){
  const page=docPage(offset,limit);
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let valid=true;
  const consume=part=>{
    if(!valid)return;
    try{
      const text=part===undefined?decoder.decode():decoder.decode(part,{stream:true});
      docCheck(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text));
      page.append(text);
    }catch{valid=false}
  };
  return {consume,validate(){consume();docCheck(valid)},finish:page.finish};
}
// Used by the standalone workerd smoke test, too.
function docText(xml,offset=0){return docWindow(docWordRuns(xml),offset)}

// Fallback for simple digital PDFs only. Use the catalog/page tree and
// declared text streams, never strings found in metadata, binary or images.
// Complex font encodings, incremental files, XObjects and scans need a viewer.
function docPdfText(raw,source){
  const start=Number(/startxref\s+(\d{1,10})\s+%%EOF\s*$/.exec(source.slice(-1024))?.[1]);
  const xref=source.slice(start);
  const header=/^xref\s+0\s+(\d+)\s*/.exec(xref);
  docCheck(header && Number(header[1])<=4096);
  const line=/(\d{10})[ \t](\d{5})[ \t]([nf])\s*/y;
  line.lastIndex=header[0].length;
  const pointers=new Map(),positions=[start];
  for(let i=0;i<Number(header[1]);i++){
    const info=line.exec(xref);
    docCheck(info);
    if(info[3]!=='n')continue;
    const p=Number(info[1]);
    docCheck(p>0 && p<start && info[2]==='00000');
    pointers.set(i,p);positions.push(p);
  }
  const trailer=xref.slice(line.lastIndex);
  docCheck(/^trailer\s*<</.test(trailer)&&!/\/(?:Prev|XRefStm)\b/.test(trailer));
  positions.sort((a,b)=>a-b);
  const stops=new Map(positions.slice(0,-1).map((p,i)=>[p,positions[i+1]]));
  let work=0;
  const object=id=>{
    const pos=pointers.get(+id),stop=stops.get(pos);
    docCheck(pos && stop>pos && (work+=stop-pos)<=docExpandedLimit);
    const obj=source.slice(pos,stop),head=/^(\d+)\s+0\s+obj\b\s*/.exec(obj);
    docCheck(head&&+head[1]===+id&&/\bendobj\s*$/.test(obj));
    return {src:obj.slice(head[0].length,obj.lastIndexOf('endobj')),at:pos+head[0].length};
  };
  function reference(src,key){
    const found=new RegExp('/'+key+'\\s+(\\d{1,5})\\s+0\\s+R\\b').exec(src);
    docCheck(found);
    return found[1];
  }
  const catalog=object(reference(trailer,'Root')).src;
  docCheck(/\/Type\s*\/Catalog\b/.test(catalog));
  const stack=[reference(catalog,'Pages')],pages=[],seen=new Set();
  while(stack.length){
    const id=stack.pop();
    docCheck(!seen.has(id)&&seen.size<512);seen.add(id);
    const page=object(id).src;
    if(/\/Type\s*\/Pages\b/.test(page)){
      const kids=/\/Kids\s*\[([^\]]*)\]/.exec(page)?.[1];
      docCheck(kids);
      const items=[];
      for(const ref of kids.matchAll(/(\d{1,5})\s+0\s+R\b/g)){
        docCheck(items.length<512);items.push(ref[1]);
      }
      docCheck(stack.length+items.length<=512);
      stack.push(...items.reverse());
    }else{
      docCheck(/\/Type\s*\/Page\b/.test(page)&&pages.length<256);
      pages.push(page);
    }
  }
  let budget=docExpandedLimit,out='';
  for(const page of pages){
    const res=/\/Resources\s*<</.test(page)?page:object(reference(page,'Resources')).src;
    const fonts=/\/Font\s*<</.test(res)?res:object(reference(res,'Font')).src;
    const stream=object(reference(page,'Contents'));
    const open=/\bstream(?:\r\n?|\n)/.exec(stream.src);
    docCheck(open && open.index<4096);
    const dict=stream.src.slice(0,open.index),idx=open.index+open[0].length;
    const size=Number(/\/Length\s+(\d{1,8})\b/.exec(dict)?.[1]);
    docCheck(size>0 && size<=stream.src.length-idx && /^\s*endstream\s*$/.test(stream.src.slice(idx+size)));
    let bytes=raw.subarray(stream.at+idx,stream.at+idx+size);
    if(/\/Filter\b/.test(dict)){
      docCheck(/\/Filter\s*\/FlateDecode\b/.test(dict)&&!/\/DecodeParms\b/.test(dict)&&budget>0);
      bytes=inflateSync(bytes,{maxOutputLength:Math.min(budget,docMemberLimit)});
    }
    docCheck((budget-=bytes.length)>=0);
    const text=bytes.toString('latin1');
    // A literal text-showing operator with a conventional single-byte font.
    // Reject arbitrary operators, inline images and invisible text.
    const op=/\s*(?:\/([A-Za-z][A-Za-z0-9_.-]{0,60})\s+[-+0-9.]+\s+Tf\b|(\((?:[^()\\]|\\.){0,8192}\))\s*Tj\b|([-+0-9.]+|BT|ET|Tm|Td|TD|T\*|Tc|Tw|TL|Ts|Tz|cm|rg|RG|g|G|k|K|re|f|F|S|m|l|w|q|Q)(?=\s|$))/y;
    let pos=0,active=false,font=false,wrote=false,count=0;
    while(pos<text.length){
      op.lastIndex=pos;
      const m=op.exec(text);
      if(!m){docCheck(!text.slice(pos).trim());break}
      docCheck(++count<=100000);pos=op.lastIndex;
      if(m[1]){
        const f=object(reference(fonts,m[1].replaceAll('.','\\.'))).src;
        docCheck(active&&/\/Subtype\s*\/Type1\b/.test(f)&&
          /\/BaseFont\s*\/(?:Helvetica|Times|Courier)(?:-[A-Za-z]+)?\b/.test(f)&&
          !/\/(?:ToUnicode|Differences)\b/.test(f)&&(!/\/Encoding\b/.test(f)||/\/Encoding\s*\/WinAnsiEncoding\b/.test(f)));
        font=true;
      }else if(m[2]){
        const literal=m[2].slice(1,-1);
        docCheck(active&&font&&!/[^ -~]|\\[^\\()]/.test(literal));
        out+=literal.replace(/\\([\\()])/g,'$1');
        if(literal.trim())wrote=true;
      }else if(m[3]==='BT'){docCheck(!active);active=true;font=false}
      else if(m[3]==='ET'){docCheck(active);active=false;out+='\n'}
      else if(active&&['Td','TD','T*','Tm'].includes(m[3]))out+='\n';
    }
    docCheck(wrote&&!active);
  }
  docCheck(out.trim().length);
  return out;
}

export async function readDocument(descriptor,deadline=Infinity,mode='resource',offset=0){
  let stage='descriptor';
  try{
    const {name,mimeType,size}=descriptor;
    docCheck(docType(name)===mimeType && ['resource','text','auto'].includes(mode));
    stage='offset';
    docCheck(Number.isSafeInteger(offset)&&offset>=0&&offset<=docLimit(mimeType)&&!(mode==='resource'&&offset));
    if(mode==='resource'&&size>docInlineLimit){stage='use_text';docCheck(false)}
    stage='download';
    const limit=docLimit(mimeType);
    if(mode!=='resource'&&limit===mediaTransport.largeLimit){
      const page=docTextSink(offset,limit);
      const bytes=await mediaTransport.read(descriptor,deadline,limit,page.consume);
      stage='size';
      docCheck(size===null||size===bytes);
      stage='format';
      page.validate();
      stage='text';
      return {type:'text',text:page.finish()};
    }
    // If the sender omitted or understated the length, stop at the smaller
    // resource budget. A large text page never needs the whole raw document.
    let raw;
    try{
      raw=await mediaTransport.read(descriptor,deadline,mode==='resource'?docInlineLimit:limit);
    }catch(e){
      if(mode==='resource'&&e?.stage==='size')stage='use_text';
      throw e;
    }
    stage='size';
    docCheck(size===null||size===raw.length);
    if(mode==='auto')mode=mimeType===docPDF&&raw.length<=docInlineLimit&&!offset?'resource':'text';
    if(mode==='resource'&&raw.length>docInlineLimit){stage='use_text';docCheck(false)}
    stage='format';
    const content=docValidate(raw,mimeType,mode==='text');
    if(mode==='text'){
      stage='text';
      if(mimeType===docPDF){
        stage='pdf_text';
        const value=docWindow([docPdfText(raw,content)],offset);
        return {type:'text',text:'[仅提取可识别的 PDF 文字层，不含图片或排版]\n'+value};
      }
      const text=mimeType===docWord?docText(content,offset):docWindow(
        typeof content==='string'?[content]:content,offset,docOffice.has(mimeType)?docExpandedLimit:docLimit(mimeType));
      return {type:'text',text};
    }
    const uri='wechat-document://private/'+crypto.randomUUID()+'/'+encodeURIComponent(name);
    return {type:'resource',resource:{uri,mimeType,blob:raw.toString('base64')}};
  }catch(e){throw docFailure('document_unavailable',e?.stage==='offset'?'offset':stage);}
}

export async function uploadDocument({data,mimeType,fileName,owner,wx,deadline=Infinity}){
  let raw;
  try{
    docCheck(typeof owner==='string' && owner && typeof wx==='function' && Date.now()<deadline);
    docCheck(docType(fileName)===mimeType);
    if(DocBuffer.isBuffer(data))raw=data;
    else{
      docCheck(typeof data==='string' && data.length<=4*docInlineLimit/3);
      raw=DocBuffer.from(data,'base64');
      docCheck(raw.toString('base64')===data);
    }
    docValidate(raw,mimeType);
  }catch{throw docFailure('invalid_document','format');}
  const media=await mediaTransport.upload(raw,owner,wx,deadline,docLimit(mimeType));
  return {type:4,file_item:{media,file_name:fileName,len:String(raw.length)}};
}

export async function readDocumentAttachment(file,deadline=Infinity,direct=false){
  try{
    docCheck(file && Date.now()<deadline);
    const {file_name:provided,mime_type:mime}=file;
    const declared=typeof mime==='string'?mime.split(';')[0].trim().toLowerCase():mime;
    const hinted=provided!==undefined?docType(provided):declared;
    docCheck(declared===undefined||Object.values(docMimeMap).includes(declared)||declared==='application/octet-stream');
    const raw=await mediaTransport.attachment(file,deadline,direct?docLimit(hinted):docInlineLimit);
    let fileName=provided;
    if(fileName===undefined){
      let ext=Object.keys(docMimeMap).find(k=>docMimeMap[k]===declared);
      if(!ext){
        if(raw.subarray(0,5).toString('latin1')==='%PDF-')ext='pdf';
        else if(raw.length>=4&&raw.readUInt32LE(0)===0x04034b50){
          const has=part=>raw.includes(DocBuffer.from(part));
          ext=has('xl/workbook.xml')?'xlsx':has('ppt/presentation.xml')?'pptx':'docx';
        }else ext='txt';
      }
      fileName='document.'+ext;
    }
    const mimeType=docType(fileName);
    docCheck(!declared||declared===mimeType||declared==='application/octet-stream'||
      (declared==='text/plain'&&Object.values(docPlain).includes(mimeType)));
    docValidate(raw,mimeType);
    // Direct ChatGPT attachments avoid a second full-size Base64 string.
    docCheck(direct || raw.length<=docInlineLimit);
    return {data:direct?raw:raw.toString('base64'),mimeType,fileName};
  }catch{throw docFailure('document_attachment_failed','attachment');}
}

export const documentTypes=docMimeMap;
