// Exercise the packaged Worker using synthetic streams. No external requests,
// credentials or real chat content. workerd is a runtime check, not a live
// measurement of cloud quotas or the chat client's response size limit.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bundle} from './bundle.mjs';

const dir=mkdtempSync(join(tmpdir(),'dot-media-test-'));
try{
  const src=bundle();
  if(src.split('export default ').length!==2)throw Error('Expected one Worker');
  const harness=src.replace('export default ','const site=')+`
    const mib=1024*1024, block=65536;
    const cdnURL=MEDIA_CDN+'download?encrypted_query_param=offline';
    const fileURL='https://files.oaiusercontent.com/fixture';
    let current,posted=0;
    function fixture(kind,n){
      const wire=kind==='png'||kind==='txt';
      const cipher=wire?createCipheriv('aes-128-ecb',Buffer.alloc(16),null):null;
      const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAIAAABMXPacAADAkElEQVR4AQBWgal+'+
        'A'.repeat(44147)+'BKj/Vw'+'A'.repeat(21560)+'MCAAAGgBsQLAAAAAElFTkSuQmCC','base64');
      let pos=0,checksum=0;
      return new Response(new ReadableStream({
        pull(c){
          if(pos===n){
            if(cipher)c.enqueue(cipher.final());
            c.close();return
          }
          const part=Buffer.alloc(Math.min(block,n-pos),kind==='txt'?65:0);
          if(!pos&&kind==='wav'){
            part.write('RIFF',0);part.writeUInt32LE(n-8,4);
            part.write('WAVEfmt ',8);
            Buffer.from('1000000001000100803e0000007d000002001000','hex').copy(part,16);
            part.write('data',36);part.writeUInt32LE(n-44,40)
          }
          if(kind==='png'){
            const tail=png.length-33;
            if(!pos){
              png.copy(part,0,0,33);part.writeUInt32BE(n-png.length-12,33);part.write('teSt',37)
            }
            const last=pos+part.length===n;
            checksum=crc32(part.subarray(pos?0:37,last?part.length-tail-4:part.length),checksum);
            if(last){part.writeUInt32BE(checksum,part.length-tail-4);png.copy(part,part.length-tail,33)}
          }
          pos+=part.length;
          c.enqueue(cipher?cipher.update(part):part)
        }
      }),{headers:{'content-length':String(n+(wire?16:0))}})
    }
    async function fetch(url,options){
      if(options.method==='GET'&&url===cdnURL)return fixture(current,current==='png'?16*mib:32*mib);
      if(options.method==='GET'&&url===fileURL)return fixture('wav',32*mib);
      if(options.method!=='POST'||!url.startsWith(MEDIA_CDN+'upload?')||
        !(options.body instanceof ReadableStream))throw Error('unexpected request');
      for await(const chunk of options.body)posted+=chunk.length;
      return new Response(null,{headers:{'x-encrypted-param':'offline'}})
    }
    export default {async test(){
      const desc={url:cdnURL,key:'0'.repeat(32)};
      current='png';
      const image=await mediaTransport.readPicture(desc);
      const len=Math.ceil(16*mib/3)*4;
      if(image.data.length!==16*mib||image.mimeType!=='image/png')throw Error('image');
      let count=0;
      const response=mediaTransport.imageResponse(1,{content:[image]},clean,mediaTransport.claim('wechat_image'));
      for await(const data of response.body){
        if(data.length>65536)throw Error('unbounded image chunk');
        count+=data.length
      }
      mediaTransport.claim('wechat_document')();
      if(count<=len||count>len+256)throw Error('image response');
      current='txt';
      const size=32*mib;
      const text=await readDocument({...desc,size,name:'fixture.txt',mimeType:'text/plain'},Infinity,'text',size-43);
      if(text.text!=='A'.repeat(43))throw Error('text page');
      const file={file_name:'fixture.wav',file_id:'offline',download_url:fileURL};
      const output=await outputRead({kind:'document',file,extended:true});
      if(output.data.length!==size||output.ext!=='wav')throw Error('delivery');
      const item=await uploadOutput({...output,deadline:Date.now()+45000,owner:'fixture',wx:async()=>({upload_param:'test'})});
      if(posted!==size+16||item.file_item.len!==String(size))throw Error('upload')
    }};
  `;
  writeFileSync(join(dir,'test.mjs'),harness);
  writeFileSync(join(dir,'wrangler.json'),JSON.stringify({
    name:'media-test',main:'test.mjs',no_bundle:true,compatibility_date:'2026-12-22'
  }));
  execFileSync('workerd',['test','wrangler.json'],{cwd:dir,env:{...process.env,PWD:dir},stdio:'inherit'});
}finally{
  rmSync(dir,{recursive:true,force:true});
}
