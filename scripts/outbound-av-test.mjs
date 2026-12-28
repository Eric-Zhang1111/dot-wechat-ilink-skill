// In-memory structural fixtures, not playback samples. No uploads or codecs.
import assert from 'node:assert/strict';
import {validAV} from '../assets/outbound-av.mjs';

import {examples,cat,box,hex,iso,track,frame,webm,ogg,flac,wav} from './output-fixtures.mjs';
for(const [ext,bytes] of Object.entries(examples)){
  const unaligned=Uint8Array.from(cat([0],bytes,[0])).subarray(1,-1);
  assert.equal(validAV(unaligned,ext),true,ext);
  for(const other of Object.keys(examples))assert.equal(validAV(bytes,other),ext===other,ext+' / '+other);
  for(const data of [bytes.subarray(0,-1),bytes.subarray(0,16),cat(bytes,'tail'),cat('MZ',bytes)])
    assert.equal(validAV(data,ext),false,ext+' changed length '+data.length);
}
for(const [ext,data] of [
  ['mp4',iso('isom',track(false))],['m4a',iso('isom',track(true),track(false))],
  ['mp4',cat(box('ftyp','isom',Buffer.alloc(4)),box('mdat',track(true)))],
  ['mp4',cat(box('ftyp','isom',Buffer.alloc(4)),hex('ffffffff6d6f6f76'))],
  ['webm',cat(webm.subarray(0,4),[0],webm.subarray(5))],
  ['mp3',frame],['mp3',cat(hex('4944330400007f7f7f7f'),frame,frame)],
  ['ogg',cat(ogg.subarray(0,28),'VideoTag',ogg.subarray(36))],
  ['ogg',cat(ogg.subarray(0,75),'NopeTags',ogg.subarray(83))],
  ['flac',cat(flac.subarray(0,-1),[0])],['wav',cat(wav.subarray(0,22),[0],wav.subarray(23))],
  ['wav',null],['wav',new Uint8Array(20*1024*1024+1)],['WAV',wav],['.wav',wav],['avi',wav]
])assert.equal(validAV(data,ext),false,ext);
console.log('Outbound media: eight containers, track checks, malformed and mislabeled inputs passed.');
