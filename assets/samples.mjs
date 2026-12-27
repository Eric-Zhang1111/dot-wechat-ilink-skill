// Local, synthetic smoke tests. No Site state, user input, clocks or network.
// Keep the code different in each file so receipt alone cannot answer the test.
import {Buffer as TestBytes} from 'node:buffer';
import {crc32 as zipChecksum} from 'node:zlib';

function demoPDF(){
  const content=[
    '0.04 0.26 0.20 rg 0 460 420 100 re f',
    '1 1 1 rg BT /F1 11 Tf 30 520 Td (DOT   /   WECHAT    +    01) Tj ET',
    'BT /F1 24 Tf 30 482 Td (Document check) Tj ET',
    '0.09 0.20 0.16 rg BT /F1 14 Tf 30 410 Td (What is the code on this page?) Tj ET',
    '0.91 0.96 0.94 rg 30 300 360 75 re f',
    '0.04 0.32 0.23 rg BT /F1 32 Tf 53 326 Td (PINE 4826) Tj ET',
    '0.3 0.4 0.35 rg BT /F1 11 Tf 30 50 Td (Test data only   /   No personal information) Tj ET'
  ].join('\n')+'\n';
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 560] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length '+content.length+' >>\nstream\n'+content+'endstream'
  ];
  let pdf='%PDF-1.4\n',table='0000000000 65535 f \n';
  objects.forEach((obj,i)=>{
    table+=String(pdf.length).padStart(10,'0')+' 00000 n \n';
    pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
  });
  return TestBytes.from(pdf+'xref\n0 6\n'+table+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF\n')
}
function demoDOCX(){
  const ns='http://schemas.openxmlformats.org/';
  const pkg=ns+'package/2006/';
  const type='application/vnd.openxmlformats-';
  const paragraph=(value,color,size,bold=false)=>
   '<w:p><w:pPr><w:spacing w:after="300"/></w:pPr><w:r><w:rPr>'+
   (bold?'<w:b/>':'')+'<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/></w:rPr><w:t>'+value+'</w:t></w:r></w:p>';
  const parts={
    '[Content_Types].xml':'<Types xmlns="'+pkg+'content-types"><Default Extension="rels" ContentType="'+type+'package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="'+type+'officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="'+pkg+'relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml':'<w:document xmlns:w="'+ns+'wordprocessingml/2006/main"><w:body>'+
      paragraph('DOT   /   WECHAT    +    02','16674B',22,true)+
      paragraph('文档读取测试','13372C',46,true)+
      paragraph('请告诉我这份文档里的测试代号。','354F48',26)+
      paragraph('青松 6351','11664B',54,true)+
      paragraph('本文件只含测试文字，不包含个人资料。','50635A',22)+
      '<w:sectPr><w:pgSz w:w="9000" w:h="11600"/></w:sectPr></w:body></w:document>'
  };
  // Three fixed, uncompressed ZIP members with matching local/central headers.
  const data=[],entries=[];let offset=0;
  for(const [path,xml] of Object.entries(parts)){
    const name=TestBytes.from(path),raw=TestBytes.from(xml);
    const local=TestBytes.alloc(30),central=TestBytes.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x21,12);
    local.writeUInt32LE(zipChecksum(raw),14);
    local.writeUInt32LE(raw.length,18);local.writeUInt32LE(raw.length,22);
    local.writeUInt16LE(name.length,26);data.push(local,name,raw);
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);
    local.copy(central,6,4,30);central.writeUInt32LE(offset,42);entries.push(central,name);
    offset+=local.length+name.length+raw.length
  }
  const end=TestBytes.alloc(22),index=TestBytes.concat(entries);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(3,8);end.writeUInt16LE(3,10);
  end.writeUInt32LE(index.length,12);end.writeUInt32LE(offset,16);
  return TestBytes.concat([...data,index,end])
}
export function testDocument(format){
  if(format!=='pdf'&&format!=='docx')throw Error('sample');
  const pdf=format==='pdf';
  return {fileName:'dot-test.'+format,mimeType:pdf?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    data:(pdf?demoPDF():demoDOCX()).toString('base64')}
}
