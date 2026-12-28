// File-only delivery. Check bounded container structure, not playability,
// content safety or metadata privacy. Never decode, transcode or fetch URLs.
export function validAV(bytes,ext){
  if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>20*1024*1024||
     !['mp4','mov','m4a','webm','wav','mp3','ogg','flac'].includes(ext))return false;
  const b=bytes,n=b.length,v=new DataView(b.buffer,b.byteOffset,n);
  const u16=(p,le=false)=>v.getUint16(p,le),u32=(p,le=false)=>v.getUint32(p,le);
  const str=(p,len=4)=>String.fromCharCode(...b.subarray(p,p+len));
  const check=ok=>{if(!ok)throw Error('invalid_media')};
  let budget=200000; // Bound structural work even with tiny boxes, tags or frames.

  function iso(){
    // Only walk the required levels. Never look for a track name inside mdat.
    function boxes(p,end,visit){
      while(p<end){
        check(--budget>=0&&end-p>=8);
        let size=u32(p),header=8;
        const type=str(p+4);
        if(size===1){check(end-p>=16&&u32(p+8)===0);size=u32(p+12);header=16}
        check(size>=header&&size<=end-p);
        visit(type,p+header,p+size);
        p+=size;
      }
    }
    let video=false,audio=false,moov=false,media=false;
    function track(name,p,end){
      if(name!=='mdia')return;
      let handler,entry;
      boxes(p,end,(type,start,stop)=>{
        if(type==='hdlr'){
          check(!handler&&stop-start>=24);
          handler=str(start+8);
        }
        if(type==='minf')boxes(start,stop,(child,a,z)=>{
          if(child==='stbl')boxes(a,z,(tag,i,j)=>{
            if(tag!=='stsd')return;
            check(!entry&&j-i>=8&&u32(i+4)===1);
            boxes(i+8,j,(codec,s,t)=>{
              check(!entry&&t-s>=8&&u16(s+6)>0);
              entry={codec,s,t};
            });
          });
        });
      });
      if(handler==='vide'){
        check(entry&&entry.t-entry.s>=78&&u16(entry.s+24)>0&&u16(entry.s+26)>0);
        check(['avc1','avc3','hvc1','hev1','av01','vp09','mp4v','jpeg','apco','apcs','apcn','apch','ap4h','ap4x'].includes(entry.codec));
        video=true;
      }
      if(handler==='soun'){
        check(entry&&entry.t-entry.s>=28&&u16(entry.s+16)>0);
        check(['mp4a','alac','Opus','fLaC','ac-3','ec-3','lpcm','sowt','twos','in24','in32','fl32','fl64'].includes(entry.codec));
        audio=true;
      }
    }
    check(str(4)==='ftyp');
    boxes(0,n,(type,start,end)=>{
      if(type==='ftyp'){
        check((start===8||start===16&&u32(0)===1)&&end-start>=8&&(end-start)%4===0);
        const brand=str(start);
        if(ext==='mov')check(brand==='qt  ');
        else check(/^(isom|iso[2-9]|mp4[12]|avc1|dash|MSNV|M4V |M4A |F4V )$/.test(brand)&&
          !(ext==='mp4'&&brand==='M4A '||ext==='m4a'&&brand==='M4V '));
      }else if(type==='moov'){
        check(!moov);moov=true;
        boxes(start,end,(tag,a,z)=>{if(tag==='trak')boxes(a,z,track)});
      }else if(type==='mdat')media ||= end-start>=4;
      else check(['free','wide','skip','uuid','pnot','moof','mfra','sidx','styp','emsg','prft','meta'].includes(type));
    });
    return media&&(ext==='m4a'?audio&&!video:video);
  }

  function webm(){
    // EBML variable-length integers. Unknown length is allowed only for Segment.
    function vint(p,end,id=false){
      const first=b[p];
      check(p<end&&first);
      const width=Math.clz32(first)-23,marker=256>>width;
      check(p+width<=end&&(!id||width<=4));
      let value=id?first:first-marker,unknown=!id&&value===marker-1;
      for(let i=1;i<width;i++){unknown&&=b[p+i]===255;value=value*256+b[p+i]}
      return [unknown?-1:value,p+width];
    }
    function fields(p,end,visit){
      while(p<end){
        check(--budget>=0);
        const [id,t]=vint(p,end,true),[size,a]=vint(t,end);
        const z=size===-1&&id===0x18538067?end:a+size;
        check(z>=a&&z<=end);
        visit(id,a,z);p=z;
      }
    }
    function uint(a,z){
      check(z>a&&z-a<=4);
      let k=0;while(a<z)k=k*256+b[a++];return k;
    }
    const videos=new Set();
    let header=false,segment=false,frame=false;
    function entry(id,a,z){
      if(id!==0xae)return;
      let number,type,codec;
      fields(a,z,(tag,i,j)=>{
        if(tag===0xd7)number=uint(i,j);
        if(tag===0x83)type=uint(i,j);
        if(tag===0x86&&j-i<=24)codec=str(i,j-i);
      });
      if(type===1&&number&&['V_VP8','V_VP9','V_AV1'].includes(codec))videos.add(number);
    }
    function block(i,j){
      const [num,p]=vint(i,j);
      check(num>0&&p+3<j);
      if(videos.has(num))frame=true;
    }
    fields(0,n,(id,p,end)=>{
      if(id===0x1a45dfa3){
        check(!header&&u32(0)===id);
        fields(p,end,(tag,a,z)=>{if(tag===0x4282)header=z-a===4&&str(a)==='webm'});
      }else{
        check(id===0x18538067&&header&&!segment);segment=true;
        fields(p,end,(tag,a,z)=>{
          if(tag===0x1654ae6b)fields(a,z,entry);
          if(tag===0x1f43b675)fields(a,z,(key,i,j)=>{
            if(key===0xa3)block(i,j);
            if(key===0xa0)fields(i,j,(k,s,t)=>{if(k===0xa1)block(s,t)});
          });
        });
      }
    });
    return frame;
  }

  function wave(){
    check(str(0)==='RIFF'&&u32(4,true)===n-8&&str(8)==='WAVE');
    let align=0,found=false;
    for(let p=12;p<n;){
      check(--budget>=0&&n-p>=8);
      const tag=str(p),len=u32(p+4,true);p+=8;
      check(p+len+(len&1)<=n);
      if(tag==='fmt '){
        check(!align&&len>=16);
        let codec=u16(p,true);
        if(codec===65534){
          check(len>=40&&u16(p+16,true)>=22&&u32(p+28)===0x00001000&&
            u32(p+32)===0x800000aa&&u32(p+36)===0x00389b71);
          codec=u32(p+24,true);
        }
        const channels=u16(p+2,true),hz=u32(p+4,true),bits=u16(p+14,true);
        check(channels>=1&&channels<=32&&hz>=1000&&hz<=768000);
        check(codec===1&&[8,16,24,32].includes(bits)||codec===3&&[32,64].includes(bits));
        align=bits/8*channels;
        check(u16(p+12,true)===align&&u32(p+8,true)===hz*align);
      }else if(tag==='data'){
        check(align&&!found&&len&&len%align===0);found=true;
      }
      p+=len+(len&1);
    }
    return found;
  }

  function mp3(){
    let p=0,frames=0,hz=0;
    if(str(0,3)==='ID3'){
      check([2,3,4].includes(b[3])&&b[4]!==255&&!(b[5]&(b[3]===4?15:b[3]===3?31:63)));
      let size=0;
      for(let i=6;i<10;i++){check(b[i]<128);size=size*128+b[i]}
      p=10+size+(b[3]===4&&(b[5]&16)?10:0);
    }
    const high=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
    const low=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
    while(p<n){
      if(n-p===128&&str(p,3)==='TAG'){p=n;break}
      check(--budget>=0&&p+4<=n&&b[p]===255&&(b[p+1]&0xe6)===0xe2);
      const version=(b[p+1]>>3)&3,k=b[p+2]>>4,rate=(b[p+2]>>2)&3;
      check(version!==1&&k>0&&k<15&&rate<3&&(b[p+3]&3)!==2);
      const sample=[44100,48000,32000][rate]/(version===3?1:version===2?2:4);
      check(!hz||sample===hz);hz=sample;
      p+=Math.floor((version===3?144000*high[k]:72000*low[k])/hz)+((b[p+2]>>1)&1);
      frames++;
    }
    return p===n&&frames>=2;
  }

  function ogg(){
    let pages=0,stream,continued=false,eos=false,packets=0,headers=0,packetSize=0;
    for(let p=0;p<n;){
      check(--budget>=0&&!eos&&p+27<=n&&str(p)==='OggS'&&b[p+4]===0);
      const flags=b[p+5],count=b[p+26],a=p+27+count;
      check(flags<8&&Boolean(flags&2)===(pages===0)&&Boolean(flags&1)===continued&&a<=n);
      check(u32(p+18,true)===pages++);
      stream??=u32(p+14,true);check(stream===u32(p+14,true));
      let end=a;
      for(let i=p+27;i<a;i++){
        const len=b[i];
        check(end+len<=n);
        if(packetSize===0){
          if(!packets){
            if(len>=19&&str(end,8)==='OpusHead'&&b[end+8]===1&&b[end+9]>0)headers=2;
            else if(len>=30&&b[end]===1&&str(end+1,6)==='vorbis'&&b[end+11]>0&&u32(end+12,true)>0)headers=3;
            else return false;
          }else if(packets<headers){
            if(headers===2)check(len>=16&&str(end,8)==='OpusTags');
            else check(len>=7&&b[end]===2*packets+1&&str(end+1,6)==='vorbis');
          }else check(len>0);
        }
        end+=len;packetSize+=len;continued=len===255;
        if(!continued){packets++;packetSize=0}
      }
      eos=Boolean(flags&4);p=end;
    }
    return eos&&!continued&&packets>headers;
  }

  function flac(){
    check(n>=51&&str(0)==='fLaC'&&(u32(4)&0x7fffffff)===34);
    check(u16(8)>=16&&u16(10)>=u16(8)&&u32(18)>>>12&&((u32(18)>>>4)&31)>=3);
    let p=4,last=false;
    while(!last){
      check(--budget>=0&&n-p>=4&&(b[p]&127)<=6&&(p===4||(b[p]&127)!==0));
      last=Boolean(b[p]&128);p+=4+(u32(p)&0xffffff);
    }
    check(n-p>=9&&(u16(p)&0xfffe)===0xfff8&&(b[p+2]>>4)>0&&(b[p+2]&15)!==15&&
      (b[p+3]>>4)<=10&&!(b[p+3]&1));
    // Each complete FLAC frame including its CRC-16 has zero remainder.
    // The same holds for their concatenation without parsing subframes.
    const table=new Uint16Array(256);
    for(let i=0;i<256;i++){
      let x=i<<8;
      for(let j=0;j<8;j++)x=x&0x8000?(x<<1)^0x8005:x<<1;
      table[i]=x;
    }
    let crc=0;for(;p<n;p++)crc=((crc<<8)&65535)^table[(crc>>8)^b[p]];
    return crc===0;
  }
  try{
    if(ext==='webm')return webm();
    if(ext==='wav')return wave();
    if(ext==='mp3')return mp3();
    if(ext==='ogg')return ogg();
    if(ext==='flac')return flac();
    return iso();
  }catch{return false}
}
