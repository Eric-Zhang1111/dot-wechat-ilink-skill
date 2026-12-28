// Synthetic archives only. No network, filesystem extraction or real uploads.
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {validZip} from '../assets/outbound-zip.mjs';
import {testDocument} from '../assets/samples.mjs';

import {archive} from './output-fixtures.mjs';
let total=0;
const check=(bytes,ok=false)=>{total++;assert.equal(validZip(bytes),ok,'ZIP case '+total)};
const one=(path='a.txt',data='test',opts)=>archive([[path,data,opts]]);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADklEQVQI12OsY2BiYAAAAogAgvUbKvUAAAAASUVORK5CYII=','base64');
const wav=Buffer.from('524946462800000057415645666d74201000000001000100401f0000803e000002001000646174610400000000000000','hex');
const files=[
  ['交付/','',{stored:true,attr:0x41ed0010}],
  ['交付/说明.md','给你',{descriptor:'signed',attr:0x81a40000}],
  ['交付/图像.PNG',png],['交付/音频.wav',wav,{descriptor:true}],
  ...['pdf','docx','xlsx','pptx'].map(ext=>['交付/报告.'+ext,Buffer.from(testDocument(ext).data,'base64')])
];
const batch=archive(files);
check(batch,true);
check(new Uint8Array(batch),true);
check(Buffer.concat([Buffer.from('prefix'),batch]).subarray(6),true);
check(one('a.txt','plain',{stored:true,flags:0}),true);
check(one('报告\\图表.csv','id,value\n1,2',{host:0,extra:Buffer.from('0a0020000000000001001800'+'00'.repeat(24),'hex')}),true);
check(one('M.json','[1,2]',{extra:Buffer.from('555405000100000000','hex')}),true);
check(archive([['f/a.md'],['f/','']]),true);

for(const x of [null,{},'not zip',new Uint8Array(0),archive([]),archive([['a/','']]),
  batch.subarray(1),batch.subarray(0,-1),Buffer.concat([batch,Buffer.from('junk')]),new Uint8Array(20*1024*1024+1)])check(x);
for(const path of ['../a.txt','../safe/a.txt','nested/../../a.txt','C:/a.txt','/a.txt','a//b.txt',
  'a/./b.txt','a\\b.txt','a/.. /b.txt','//server/a.txt','a./b.txt','a\u0000.txt',' .txt','.hidden/a.md',
  'file.txt:ads.txt','dir/%2e%2e/a.txt','AUX.txt','com¹.report.txt','bad\u202e.pdf.txt','文件.exe.txt',
  'thing.ps1','a.lnk','a.zip','a.docm','a.js','vbs.exe .txt','test.html','a/．．/b.txt','a'.repeat(240)+'.txt',
  '1/2/3/4/5/6/7/8/a.txt','a/／/b.txt'])check(one(path));
for(const path of ['..\\a.txt','a/..\\b.txt','\\\\server\\a.txt'])check(one(path,'x',{host:0}));
for(const names of [['a.md','A.MD'],['é.txt','e\u0301.txt'],['a.txt','a.txt/b.md'],['a.txt/b.md','a.txt'],['ß.txt','SS.TXT']])
  check(archive(names.map(n=>[n])));
for(const attr of [0xa1ff0000,0x10000000,0x81ed0000,0x89a40000,0x10,0x400,0x08])check(one('a.txt','x',{attr}));
for(const flags of [1,32,64,256,8192])check(one('a.txt','x',{flags}));
for(const extra of ['01000000','75700000','01700000','5554050001','0a002000','00000000'])
  check(one('a.txt','x',{extra:Buffer.from(extra,'hex')}));
check(one('中文.txt','x',{flags:0}));
check(one(Buffer.from('ff2e747874','hex')));
check(one('empty.txt',''));
check(one('nested.txt',batch));
check(one('script.txt','#!/bin/sh\necho HELLO'));
check(one('disguise.docx',batch));
check(one('report.txt','MZ\0\0'));
for(const ext of ['pdf','docx','xlsx','pptx','jpg','wav','mp4','json'])check(one('wrong.'+ext,png));
check(one('demo.txt','a'.repeat(1000000)));
check(one('demo.txt','a'.repeat(1000000),{size:1}));
check(one('demo.txt','a',{size:20*1024*1024+1}));
check(archive(Array.from({length:129},(_,i)=>[i+'.txt'])));
check(one('demo.txt','x',{junk:true}));

// Independently corrupt local/central names, sizes, offsets, CRCs,
// compression flags, descriptors, record counts and disk numbers.
const sign=one('a.txt','payload',{descriptor:'signed',stored:true});
const end=sign.length-22,dir=sign.readUInt32LE(end+16);
for(const off of [0,4,6,8,10,14,18,22,26,28,30,35,dir-16,dir-12,dir-8,dir-4,
  dir,dir+6,dir+8,dir+10,dir+16,dir+20,dir+24,dir+28,dir+30,dir+32,dir+34,dir+42,dir+46,
  end,end+4,end+6,end+8,end+10,end+12,end+16,end+20]){
  const bad=Buffer.from(sign);bad[off]^=1;check(bad);
}
console.log('OK:',total,'outbound ZIP checks');
