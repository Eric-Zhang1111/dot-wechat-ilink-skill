// Test the actual single-module output under workerd without a network or a Site.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bundle} from './bundle.mjs';

const dir=mkdtempSync(join(tmpdir(),'dot-site-test-'));
try {
  const src=bundle();
  if (src.split('export default ').length!==2) throw Error('Expected one Worker');
  const harness=src.replace('export default ','const site=')+`
    // Deliberately respond at Content-Length, without a final read for EOF.
    // No request leaves this test. Exercise the real workerd FixedLengthStream.
    let remaining=0,uploadCalls=0,arrivals=null;
    async function fetch(url,options){
      if(arrivals&&url===ILINK+'/ilink/bot/getupdates'){
        // Empty reads return immediately with the same cursor. Make new
        // messages visible only when the real Worker clock reaches them.
        const msgs=arrivals.filter(m=>m.create_time_ms<=Date.now());
        arrivals.splice(0,msgs.length);
        return Response.json({msgs,get_updates_buf:'same'})
      }
      if(url!=='https://example.invalid/synthetic'||!remaining||!(options.body instanceof ReadableStream))throw Error('unexpected upload');
      uploadCalls++;
      const reader=options.body.getReader();
      while(remaining>0){
        const {done,value}=await reader.read();
        if(done||!value.byteLength)throw Error('premature EOF');
        remaining-=value.byteLength;
      }
      if(remaining!==0)throw Error('length');
      return new Response(null,{status:200})
    }
    export default {async test(){
      const root='https://site.test';
      const call=async(method,params={})=>{
        const req=new Request(root+'/mcp',{method:'POST',body:JSON.stringify({id:1,method,params})});
        return (await (await site.fetch(req,{})).json()).result;
      };
      const html=await (await site.fetch(new Request(root+'/'),{})).text();
      if(!html.includes(VER)||!html.includes('进阶功能'))throw Error('page');
      if((await call('tools/list')).tools.length!==21)throw Error('tools');
      const uri=(await call('resources/list')).resources[0].uri;
      if(!(await call('resources/read',{uri})).contents[0].text.includes('ui/initialize'))throw Error('card');
      const r=new Request(root,{redirect:'error'});
      if(r.redirect!=='error'||!qrImage(root).startsWith('data:image/svg'))throw Error('request or QR');
      for(const [format,code] of Object.entries({pdf:null,docx:'6351',xlsx:'2743',pptx:'9175'})){
        const f=testDocument(format);
        const xml=docValidate(Buffer.from(f.data,'base64'),f.mimeType);
        const value=format==='docx'?docText(xml):xml?docWindow(xml):'';
        if(!f.fileName.endsWith(format)||(code&&!value.includes(code)))throw Error('documents '+format);
      }
      if(!createHash('md5').update('test').digest('hex'))throw Error('media digest');
      if(typeof FixedLengthStream!=='function')throw Error('missing fixed length stream');
      for(const size of [4*1048576+7,12*1048576]){
        remaining=size+16-size%16;
        const reply=await mediaPost('https://example.invalid/synthetic',Buffer.alloc(size,31),Buffer.alloc(16),remaining,Date.now()+12000);
        if(remaining!==0||reply.status!==200)throw Error('upload completion');
      }
      if(uploadCalls!==2)throw Error('unexpected retries');
      // Two empty reads can precede the second message. A new arrival must
      // renew the quiet window without using up all later empty reads.
      const trace={start:Date.now(),reads:0};
      arrivals=[0,2000,4000].map((offset,i)=>({
        message_type:1,message_id:'m'+i,from_user_id:'owner',to_user_id:'bot',
        create_time_ms:trace.start+offset,context_token:'context'+i,
        item_list:[{type:1,text_item:{text:'part'+i}}]
      }));
      const first={msgs:[arrivals.shift()],get_updates_buf:'same'};
      const state={seen:[],inbox:[],merge:true,sub:{stream:'events'},
        login:{owner:'owner',bot:'bot',generation:'binding',cursor:'same'}};
      await followUp(first,state.login,state,trace);
      accept(state,first,trace);
      const [group]=state.inbox;
      if(arrivals.length||trace.reads>7||state.inbox.length!==1||group.parts!==3||
         group.body!=='part0\\npart1\\npart2'||group.context!=='context2'||state.merged!==2)
        throw Error('real-clock burst grouping failed: '+trace.stop);
      arrivals=null;
      const bytes=Buffer.alloc(16);
      const cipher=createCipheriv('aes-128-ecb',bytes,null);
      const decipher=createDecipheriv('aes-128-ecb',bytes,null);
      if(decipher.update(cipher.final()).length+decipher.final().length!==0)throw Error('media interoperability');
    }};
  `;
  writeFileSync(join(dir,'test.mjs'),harness);
  writeFileSync(join(dir,'wrangler.json'),JSON.stringify({
    name:'site-test',main:'test.mjs',no_bundle:true,
    compatibility_date:'2026-12-22'
  }));
  execFileSync('workerd',['test','wrangler.json'],{cwd:dir,env:{...process.env,PWD:dir},stdio:'inherit'});
} finally {
  rmSync(dir,{recursive:true,force:true});
}
