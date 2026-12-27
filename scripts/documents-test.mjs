// Generated PDF and OOXML fixtures. Every transport call below is simulated.
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {crc32,deflateRawSync} from 'node:zlib';
import {captureDocument,readDocument,readDocumentAttachment,uploadDocument} from '../assets/documents.mjs';

const pdfMime='application/pdf',docxMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const owner='owner',cdn='https://novac2c.cdn.weixin.qq.com/c2c/',url='https://files.oaiusercontent.com/private?fixture';
const resourceUrl=cdn+'download?encrypted_query_param=private%2Bparam';
const key=Buffer.alloc(16,4),encodedKey=key.toString('base64');
const base64=b=>b.toString('base64');
const bytes=s=>Buffer.from(s,'utf8');
const metadata=(name,data,mimeType)=>({fileName:name,data:base64(data),mimeType});
const desc=(name,data,media={})=>captureDocument({type:4,file_item:{file_name:name,len:String(data.length),
  media:{aes_key:encodedKey,encrypt_query_param:'private+param',...media}}});
const fail=(promise,code)=>assert.rejects(promise,e=>e.safe===code && e.message===code &&
  !/private|filename|https:|fixture/.test(String(e.stack)));
let count=0, calls=0;
const pass=label=>console.log('ok',++count,label);

// A one-page PDF with byte-accurate xref and trailer.
function makePdf(extra=''){
  let out='%PDF-1.7\n';
  const offsets=[];
  const ops='BT /F1 12 Tf 20 30 Td (hello) Tj ET';
  for(const value of [
    '<</Type /Catalog /Pages 2 0 R '+extra+'>>',
    '<</Type /Pages /Count 1 /Kids [3 0 R]>>',
    '<</Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources <</Font <</F1 4 0 R>>>> /Contents 5 0 R>>',
    '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
    '<</Length '+ops.length+'>>\nstream\n'+ops+'\nendstream'
  ]){
    offsets.push(out.length);
    out+=offsets.length+' 0 obj\n'+value+'\nendobj\n';
  }
  const start=out.length;
  out+='xref\n0 6\n0000000000 65535 f \n';
  for(const offset of offsets)out+=String(offset).padStart(10,'0')+' 00000 n \n';
  return bytes(out+'trailer\n<</Size 6 /Root 1 0 R>>\nstartxref\n'+start+'\n%%EOF\n');
}

// Real ZIP headers, optionally a data descriptor as used by non-seekable writers.
function zip(parts,{stored=false,descriptor=false}={}){
  let pos=0;
  const records=[],directory=[];
  for(const [path,text] of parts){
    const name=bytes(path),data=bytes(text),payload=stored?data:deflateRawSync(data);
    const local=Buffer.alloc(30),entry=Buffer.alloc(46),details=Buffer.alloc(12);
    details.writeUInt32LE(crc32(data));details.writeUInt32LE(payload.length,4);details.writeUInt32LE(data.length,8);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);
    local.writeUInt16LE(descriptor?8:0,6);local.writeUInt16LE(stored?0:8,8);
    if(!descriptor)details.copy(local,14);
    local.writeUInt16LE(name.length,26);
    entry.writeUInt32LE(0x02014b50);entry.writeUInt16LE(20,4);
    local.copy(entry,6,4,30);details.copy(entry,16);
    entry.writeUInt32LE(pos,42);
    records.push(local,name,payload);directory.push(entry,name);
    if(descriptor)records.push(details);
    pos+=local.length+name.length+payload.length+(descriptor?12:0);
  }
  const dir=Buffer.concat(directory),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(parts.length,8);end.writeUInt16LE(parts.length,10);
  end.writeUInt32LE(dir.length,12);end.writeUInt32LE(pos,16);
  return Buffer.concat([...records,dir,end]);
}
const ns='http://schemas.openxmlformats.org/';
const types='<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="'+docxMime+'.main+xml"/></Types>';
const rels='<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
const para=(text)=>'<w:document xmlns:w="'+ns+'wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>'+text+'</w:t></w:r></w:p></w:body></w:document>';
const body=para('hello &amp; 微信</w:t><w:tab/><w:t>&#x4E16;&#30028;</w:t><w:br/><w:t>next');
const parts=(xml=body)=>[['[Content_Types].xml',types],['_rels/.rels',rels],['word/document.xml',xml]];
const pdf=makePdf(),docx=zip(parts());
const png=Buffer.from('89504e470d0a1a0a','hex');
const file={file_id:'file_test',download_url:url};
const original=globalThis.fetch;
let mock=()=>{throw Error('unexpected fixture request')};
globalThis.fetch=async(target,options)=>{
  calls++;
  assert.equal(options.redirect,'error');
  assert.equal(options.headers?.Authorization,undefined);
  assert.ok(options.signal);
  return mock(target,options);
};
function encrypted(raw){
  const cipher=createCipheriv('aes-128-ecb',key,null);
  return Buffer.concat([cipher.update(raw),cipher.final()]);
}
function inbound(raw){
  mock=target=>{assert.equal(target,resourceUrl);return new Response(encrypted(raw))};
}
try{
  const pdfRef=desc('组会 1.PDF',pdf);
  assert.equal(pdfRef.mimeType,pdfMime);assert.equal(pdfRef.size,pdf.length);
  for(const name of ['bad.exe','../bad.pdf','C:\\tmp.pdf','file.exe.docx','x\u202e.docx','a.docm','NUL.pdf','x.pdf '])
    assert.equal(desc(name,pdf),null);
  for(const bad of [{aes_key:null},{aes_key:'bad'},{full_url:'https://other.test/p'},{full_url:resourceUrl+'#evil'}])
    assert.equal(desc('a.pdf',pdf,bad),null);
  assert.equal(desc('a.docx',{length:3145729}),null);
  assert.equal(captureDocument({type:2,file_item:{}}),null);
  await fail(readDocument({...pdfRef,url:'https://other.test/p'}),'document_unavailable');
  await fail(readDocument(pdfRef,0),'document_unavailable');
  assert.equal(calls,0);
  pass('descriptor, filename, size, key, deadline and fixed CDN checks');

  for(const [name,data,mimeType] of [['会.pdf',pdf,pdfMime],['课件.docx',docx,docxMime]]){
    inbound(data);
    const ref=desc(name,data,{aes_key:base64(bytes(key.toString('hex')))});
    const output=await readDocument(ref);
    assert.equal(output.type,'resource');
    assert.equal(output.resource.mimeType,mimeType);
    assert.equal(output.resource.blob,base64(data));
    assert.ok(!output.resource.uri.includes('param')&&!output.resource.uri.includes(encodedKey));
    assert.equal(decodeURIComponent(output.resource.uri.split('/').at(-1)),name);
    await fail(readDocument({...ref,size:data.length+1}),'document_unavailable');
  }
  await fail(readDocument(pdfRef,Infinity,'text'),'document_unavailable');
  pass('PDF and DOCX resource round trips, both key encodings, size mismatch');

  for(const opts of [{},{stored:true},{descriptor:true}]){
    const b=zip(parts(),opts);inbound(b);
    assert.deepEqual(await readDocument(desc('ok.docx',b),Infinity,'text'),{type:'text',text:'hello & 微信\t世界\nnext'});
  }
  const comments=zip(parts(para('visible').replace('<w:p>','<!-- <w:t>ignored</w:t> --><w:p>')));
  inbound(comments);
  assert.equal((await readDocument(desc('comment.docx',comments),Infinity,'text')).text,'visible');
  const large=zip(parts(para('中'.repeat(13500))));
  inbound(large);
  const result=await readDocument(desc('long.docx',large),Infinity,'text');
  assert.equal(result.text,'中'.repeat(12000)+'\n[正文已截断]');
  pass('stored/deflated OOXML, data descriptors, inert Unicode text and output bound');

  let tickets=0;
  const noTicket=async()=>{tickets++;throw Error('unexpected private ticket')};
  const invalid=async(name,b,mime)=>fail(uploadDocument({...metadata(name,b,mime),owner,wx:noTicket}),'invalid_document');
  const badCRC=Buffer.from(docx);badCRC[14]^=1;
  const badLocal=Buffer.from(docx);badLocal[30]^=1;
  const badFlag=Buffer.from(docx);badFlag[6]|=1;
  const external='<Relationships><Relationship TargetMode="External" Type="http://example.test/attachedTemplate" Target="https://other.test"/></Relationships>';
  const macro=parts();macro[0][1]=types.replace(docxMime,'application/vnd.ms-word.document.macroEnabled');
  for(const b of [
    badCRC,badLocal,badFlag,Buffer.concat([docx,png]),zip(parts().slice(0,2)),zip(macro),
    zip([...parts(),['../bad.xml','x']]),zip([...parts(),['word/vbaProject.bin','bin']]),
    zip([...parts(),['word/_rels/document.xml.rels',external]]),
    zip(parts('<!DOCTYPE doc [<!ENTITY foo SYSTEM "https://other.test">]>'+body)),
    zip(parts(body.replace('<w:p>','<w:p><w:instrText>DDEAUTO example</w:instrText>'))),
    zip(parts(para('x'.repeat(4194305)))),zip([...parts(),['word/document.xml',body]]),
    zip([...parts(),['word/linked.exe','MZ']]),pdf
  ])await invalid('file.docx',b,docxMime);
  assert.equal(tickets,0);
  pass('reject unsafe or malformed archives, oversized expansion, external templates and macros');

  for(const b of [png,docx,pdf.subarray(0,-8),Buffer.concat([pdf,bytes('trailer')]),
    makePdf('/JS (private)'),makePdf('/Java#53cript'),makePdf('/EmbeddedFile'),makePdf('/Encrypt 2 0 R'),
    bytes('MZ executable %PDF-1.7'),bytes('%PDF-1.7\n%%EOF\n')])await invalid('file.pdf',b,pdfMime);
  await invalid('file.docx',pdf,pdfMime);
  await fail(uploadDocument({...metadata('file.pdf',pdf,pdfMime),data:'A'.repeat(4194305),owner,wx:noTicket}),'invalid_document');
  assert.equal(tickets,0);
  pass('reject active PDFs, format confusion, invalid trailer and oversized base64 before network');

  for(const [name,raw,mime] of [['Example.pdf',pdf,pdfMime],['资料.docx',docx,docxMime]]){
    let ticket;
    const wx=async(path,body)=>{
      assert.equal(path,'getuploadurl');
      assert.equal(body.media_type,3);
      assert.equal(body.to_user_id,owner);
      assert.equal(body.rawsize,raw.length);
      assert.equal(body.rawfilemd5,createHash('md5').update(raw).digest('hex'));
      assert.equal(body.no_need_thumb,true);
      ticket=body;
      return {upload_param:'p+'};
    };
    mock=(target,opts)=>{
      assert.equal(target,cdn+'upload?encrypted_query_param=p%2B&filekey='+ticket.filekey);
      assert.equal(opts.method,'POST');assert.equal(opts.body.length,ticket.filesize);
      const decoder=createDecipheriv('aes-128-ecb',Buffer.from(ticket.aeskey,'hex'),null);
      assert.deepEqual(Buffer.concat([decoder.update(opts.body),decoder.final()]),raw);
      return new Response(null,{headers:{'x-encrypted-param':'private+param'}});
    };
    const item=await uploadDocument({...metadata(name,raw,mime),owner,wx});
    assert.deepEqual(item,{type:4,file_item:{file_name:name,len:String(raw.length),
      media:{encrypt_query_param:'private+param',aes_key:base64(bytes(ticket.aeskey)),encrypt_type:1}}});
    const uploadArgs={...metadata(name,raw,mime),owner,wx};
    mock=()=>new Response(null);
    await fail(uploadDocument(uploadArgs),'document_upload_failed');
    await fail(uploadDocument({...uploadArgs,wx:async()=>({upload_full_url:'https://bad.test/upload'})}),'document_upload_failed');
  }
  pass('iLink media_type 3, item type 4, raw length and encrypted CDN receipt');

  mock=target=>{assert.equal(target,url);return new Response(docx)};
  const parsed=await readDocumentAttachment({...file,file_name:'A.docx'});
  assert.deepEqual(parsed,metadata('A.docx',docx,docxMime));
  assert.deepEqual(await readDocumentAttachment(file),metadata('document.docx',docx,docxMime));
  await fail(readDocumentAttachment({...file,file_name:'bad.pdf'}),'document_attachment_failed');
  const before=calls;
  for(const input of [{...file,mime_type:'text/html'},{...file,file_name:'x.exe'},
    {...file,download_url:'https://files.oaiusercontent.com.evil.test/docx'},{...file,download_url:'file:///tmp/f'},{...file,file_id:''}])
    await fail(readDocumentAttachment(input),'document_attachment_failed');
  assert.equal(calls,before);
  mock=()=>new Response(null,{status:302,headers:{Location:'https://other.test'}});
  await fail(readDocumentAttachment(file),'document_attachment_failed');
  mock=()=>new Response(null,{headers:{'content-length':'3145730'}});
  await fail(readDocumentAttachment(file),'document_attachment_failed');
  mock=()=>new Response(pdf);
  assert.deepEqual(await readDocumentAttachment(file),metadata('document.pdf',pdf,pdfMime));
  pass('ChatGPT attachment hosts, MIME mismatch, redirects and size bounds');

  mock=()=>new Response(bytes('private-error-description'),{status:403});
  await fail(readDocument(pdfRef),'document_unavailable');
  mock=()=>new Response(Buffer.alloc(15));
  await fail(readDocument(pdfRef),'document_unavailable');
  mock=()=>new Response(pdf);
  await fail(readDocument(pdfRef),'document_unavailable');
  inbound(makePdf('/Launch'));
  await fail(readDocument({...pdfRef,size:null}),'document_unavailable');
  pass('reject failed downloads, malformed or plaintext files and active content without leaking diagnostics');
} finally {globalThis.fetch=original}
