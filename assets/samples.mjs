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
  return demoArchive(parts);
}
function demoArchive(parts){
  // Fixed, uncompressed ZIP members with matching local/central headers.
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
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length/2,8);end.writeUInt16LE(entries.length/2,10);
  end.writeUInt32LE(index.length,12);end.writeUInt32LE(offset,16);
  return TestBytes.concat([...data,index,end])
}

const demoNs='http://schemas.openxmlformats.org/';
const demoR=demoNs+'officeDocument/2006/relationships';
const demoMime='application/vnd.openxmlformats-officedocument.';
function demoLinks(...items){
  return '<Relationships xmlns="'+demoNs+'package/2006/relationships">'+
   items.map(([kind,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+demoR+'/'+kind+'" Target="'+path+'"/>').join('')+
   '</Relationships>'
}
function demoPackage(main,parts){
  return demoArchive({
    '[Content_Types].xml':'<Types xmlns="'+demoNs+'package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Default Extension="xml" ContentType="application/xml"/>'+
      Object.entries(parts).filter(([path])=>path.endsWith('.xml')).map(([path,[type]])=>
        '<Override PartName="/'+path+'" ContentType="'+demoMime+type+'+xml"/>').join('')+'</Types>',
    '_rels/.rels':demoLinks(['officeDocument',main]),
    ...Object.fromEntries(Object.entries(parts).map(([path,[,xml]])=>[path,xml]))
  });
}

function demoXLSX(){
  const sheetNs=demoNs+'spreadsheetml/2006/main';
  const fonts=[['203D36',12],['FFFFFF',16,true],['11664B',12,true],['FFFFFF',12,true],['113D33',20,true],['516E64',10]];
  const fills=['none','gray125','123F35','E7F5EF','157255','F3F7F5'];
  const styles=[[0,0],[1,2],[2,3],[3,4],[0,5],[4,3],[5,0]];
  const styleXML='<styleSheet xmlns="'+sheetNs+'">'+
    '<fonts count="'+fonts.length+'">'+fonts.map(([color,size,bold])=>'<font><name val="Microsoft YaHei"/>'+
      (bold?'<b/>':'')+'<color rgb="FF'+color+'"/><sz val="'+size+'"/></font>').join('')+'</fonts>'+
    '<fills count="'+fills.length+'">'+fills.map((fill,i)=>'<fill><patternFill patternType="'+(i<2?fill:'solid')+'">'+
      (i<2?'':'<fgColor rgb="FF'+fill+'"/><bgColor indexed="64"/>')+'</patternFill></fill>').join('')+'</fills>'+
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="'+styles.length+'">'+styles.map(([font,fill])=>
      '<xf numFmtId="0" fontId="'+font+'" fillId="'+fill+'" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">'+
      '<alignment horizontal="center" vertical="center"/></xf>').join('')+'</cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  function row(r,ht,style,...cells){
    return '<row r="'+r+'" ht="'+ht+'" customHeight="1">'+cells.map((value,i)=>
      '<c r="'+'ABC'[i]+r+'" s="'+(Array.isArray(style)?style[i]:style)+'" '+
      (typeof value==='number'?'t="n"><v>'+value+'</v>':'t="inlineStr"><is><t>'+value+'</t></is>')+'</c>').join('')+'</row>';
  }
  const worksheet='<worksheet xmlns="'+sheetNs+'"><dimension ref="A1:C9"/>'+
    '<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>'+
    '<cols><col min="1" max="3" width="19" customWidth="1"/></cols><sheetData>'+
    row(1,46,1,'DOT   /   WECHAT     03')+row(2,33,2,'表格读取测试')+
    row(4,29,3,'树种','叶色','样本数')+row(5,29,4,'白桦','浅绿',4)+row(6,29,0,'银杏','金黄',7)+
    row(8,46,[3,5],'测试代号','白桦 2743')+row(9,32,6,'示例数据，不包含个人资料。')+
    '</sheetData><mergeCells count="4"><mergeCell ref="A1:C1"/><mergeCell ref="A2:C2"/>'+
    '<mergeCell ref="B8:C8"/><mergeCell ref="A9:C9"/></mergeCells></worksheet>';
  return demoPackage('xl/workbook.xml',{
    'xl/workbook.xml':['spreadsheetml.sheet.main','<workbook xmlns="'+sheetNs+'" xmlns:r="'+demoR+'">'+
      '<bookViews><workbookView/></bookViews><sheets><sheet name="样本记录" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    'xl/_rels/workbook.xml.rels':['',demoLinks(['worksheet','worksheets/sheet1.xml'],['styles','styles.xml'])],
    'xl/worksheets/sheet1.xml':['spreadsheetml.worksheet',worksheet],
    'xl/styles.xml':['spreadsheetml.styles',styleXML]
  });
}

function demoPPTX(){
  const drawing=demoNs+'drawingml/2006/main';
  const ns=' xmlns:a="'+drawing+'" xmlns:p="'+demoNs+'presentationml/2006/main" xmlns:r="'+demoR+'"';
  const color=v=>'<a:solidFill><a:srgbClr val="'+v+'"/></a:solidFill>';
  const group='<p:nvGrpSpPr><p:cNvPr id="1" name="Group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'+
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  // Slide coordinates in points, scaled to DrawingML units.
  let next=2;
  function box(title,x,y,w,h,fill,text='',size=14,ink='FFFFFF',bold=false,center=false){
    const tx=text?'<p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/><a:lstStyle/>'+
      '<a:p><a:pPr algn="'+(center?'ctr':'l')+'"/><a:r><a:rPr lang="zh-CN" sz="'+size*100+'" b="'+Number(bold)+'">'+
      color(ink)+'<a:latin typeface="Arial"/><a:ea typeface="Microsoft YaHei"/></a:rPr><a:t>'+text+'</a:t></a:r></a:p></p:txBody>':'';
    return '<p:sp><p:nvSpPr><p:cNvPr id="'+(next++)+'" name="'+title+'"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>'+
      '<p:spPr><a:xfrm><a:off x="'+x*12700+'" y="'+y*12700+'"/><a:ext cx="'+w*12700+'" cy="'+h*12700+'"/></a:xfrm>'+
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'+(fill?color(fill):'<a:noFill/>')+
      '<a:ln><a:noFill/></a:ln></p:spPr>'+tx+'</p:sp>';
  }
  const canvas='<p:cSld><p:spTree>'+group+'</p:spTree></p:cSld>';
  const slide='<p:sld'+ns+'><p:cSld><p:bg><p:bgPr>'+color('F3F8F5')+'<a:effectLst/></p:bgPr></p:bg><p:spTree>'+group+
    box('Panel',0,0,388,540,'123F35')+
    box('Mark',48,48,8,22,'B1F7CB')+
    box('Brand',70,42,290,34,null,'DOT   /   WECHAT    +    04',14,'D7F7E5',true)+
    box('Title',48,184,326,56,null,'幻灯片读取测试',32,'FFFFFF',true)+
    box('Question',48,250,326,42,null,'这页的测试代号是什么？',18,'D7F7E5')+
    box('Note',48,456,326,42,null,'仅供测试，不包含个人资料。',13,'B7D7C9')+
    box('Badge',578,174,192,42,'D6EDE2','测试代号',17,'14654B',true,true)+
    box('Code',414,224,520,110,null,'银杏 9175',57,'103E32',true,true)+
    box('Rule',632,357,84,4,'67B28A')+
    '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
  const palette={dk1:'111D1A',lt1:'FFFFFF',dk2:'123F35',lt2:'F3F8F5',accent1:'11664B',accent2:'67B28A',
    accent3:'F0C45C',accent4:'2E577C',accent5:'866CA1',accent6:'CA7357',hlink:'1562A2',folHlink:'866CA1'};
  const fonts='<a:latin typeface="Arial"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Arial"/>';
  const ph='<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const theme='<a:theme xmlns:a="'+drawing+'" name="Dot"><a:themeElements><a:clrScheme name="Dot">'+
    Object.entries(palette).map(([k,v])=>'<a:'+k+'><a:srgbClr val="'+v+'"/></a:'+k+'>').join('')+'</a:clrScheme>'+
    '<a:fontScheme name="Dot"><a:majorFont>'+fonts+'</a:majorFont><a:minorFont>'+fonts+'</a:minorFont></a:fontScheme>'+
    '<a:fmtScheme name="Dot"><a:fillStyleLst>'+ph.repeat(3)+'</a:fillStyleLst>'+
    '<a:lnStyleLst>'+('<a:ln w="12700">'+ph+'<a:prstDash val="solid"/></a:ln>').repeat(3)+'</a:lnStyleLst>'+
    '<a:effectStyleLst>'+'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)+'</a:effectStyleLst>'+
    '<a:bgFillStyleLst>'+ph.repeat(3)+'</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>';
  return demoPackage('ppt/presentation.xml',{
    'ppt/presentation.xml':['presentationml.presentation.main','<p:presentation'+ns+'>'+
      '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'+
      '<p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/>'+
      '<p:notesSz cx="6858000" cy="9144000"/></p:presentation>'],
    'ppt/_rels/presentation.xml.rels':['',demoLinks(['slideMaster','slideMasters/slideMaster1.xml'],['slide','slides/slide1.xml'])],
    'ppt/slideMasters/slideMaster1.xml':['presentationml.slideMaster','<p:sldMaster'+ns+'>'+canvas+
      '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" '+
      'accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'+
      '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>'],
    'ppt/slideMasters/_rels/slideMaster1.xml.rels':['',demoLinks(['slideLayout','../slideLayouts/slideLayout1.xml'],['theme','../theme/theme1.xml'])],
    'ppt/slideLayouts/slideLayout1.xml':['presentationml.slideLayout','<p:sldLayout'+ns+' type="blank" preserve="1">'+canvas+
      '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'],
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels':['',demoLinks(['slideMaster','../slideMasters/slideMaster1.xml'])],
    'ppt/theme/theme1.xml':['theme',theme],
    'ppt/slides/slide1.xml':['presentationml.slide',slide],
    'ppt/slides/_rels/slide1.xml.rels':['',demoLinks(['slideLayout','../slideLayouts/slideLayout1.xml'])]
  });
}
export function testDocument(format){
  if(format==='xlsx'||format==='pptx'){
    const sheet=format==='xlsx';
    return {fileName:'dot-test.'+format,mimeType:demoMime+(sheet?'spreadsheetml.sheet':'presentationml.presentation'),
      data:(sheet?demoXLSX():demoPPTX()).toString('base64')}
  }
  if(format!=='pdf'&&format!=='docx')throw Error('sample');
  const pdf=format==='pdf';
  return {fileName:'dot-test.'+format,mimeType:pdf?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    data:(pdf?demoPDF():demoDOCX()).toString('base64')}
}
