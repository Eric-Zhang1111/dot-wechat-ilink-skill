// Separate from incoming documents, reply tools and voice synthesis. Never
// interpret local paths or resolve an arbitrary URL. Only host file inputs.
import {createHash as outputHash} from 'node:crypto';
import {readAttachment, mediaTransport} from './media.mjs';
import {documentTypes, readDocumentAttachment} from './documents.mjs';
import {validAV} from './outbound-av.mjs';
import {validZip} from './outbound-zip.mjs';

const outputMimes=Object.freeze({
  zip:['application/zip','application/x-zip-compressed','application/x-zip'],
  mp4:['video/mp4','application/mp4'],mov:['video/quicktime'],webm:['video/webm'],
  mp3:['audio/mpeg','audio/mp3','audio/x-mp3'],m4a:['audio/mp4','audio/m4a','audio/x-m4a'],
  wav:['audio/wav','audio/x-wav','audio/wave','audio/vnd.wave'],
  ogg:['audio/ogg','application/ogg'],flac:['audio/flac','audio/x-flac']
});
export const outputExtras=Object.freeze(Object.keys(outputMimes));
export function outputFormats(s){
  if(!s.rich)return [];
  return [...(s.images?['jpeg','png']:[]),...(s.documents?(s.extended?
    [...Object.keys(documentTypes),...outputExtras]:['pdf','docx']):[])];
}
function badOutput(code='document_attachment_failed'){
  throw Object.assign(Error(code),{safe:code});
}
function outputSuffix(name){
  if(typeof name!=='string'||name.length>180||new TextEncoder().encode(name).length>240)
    badOutput();
  const s=name.normalize('NFKC');
  if(s!==s.trim()||/^[. ]|[\p{C}<>:"/\\|?*]/u.test(s)||
     /^(con|prn|aux|nul|com\d|lpt\d|conin\$|conout\$) *\./i.test(s)||
     /\.(exe|bat|com|cmd|dll|msi|ps1|vbs|js|mjs|jar|scr|lnk|app|sh|hta|docm) *\./i.test(s))
    badOutput();
  return /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
}
// A caller supplying an alternate transport name must bind it to a trusted
// digest. Never permit renaming across types. Do not persist digests or names.
export async function outputRead({file,kind,deadline,extended,sha256,outputName}){
  const f={...file};
  if(!f.mime_type||f.mime_type==='application/octet-stream')delete f.mime_type;
  if(!f.file_name)delete f.file_name;
  if(outputName!==undefined){
    if(!sha256||!outputSuffix(outputName))badOutput('output_metadata');
    if(f.file_name){
      const old=outputSuffix(f.file_name);
      if(old&&old.replace(/^jpg$/,'jpeg')!==outputSuffix(outputName).replace(/^jpg$/,'jpeg'))
        badOutput('output_metadata');
    }
    f.file_name=outputName;
  }
  const image=kind==='image';
  const named=f.file_name&&outputSuffix(f.file_name);
  const declared=f.mime_type?.split(';')[0].trim().toLowerCase();
  const mime=declared==='application/octet-stream'?undefined:declared;
  if(!mime)delete f.mime_type;
  else f.mime_type=mime;
  let result,ext;
  if(image){
    result=await readAttachment(f,deadline,true);
    ext=result.mimeType.split('/')[1];
    if(named&&named.replace(/^jpg$/,'jpeg')!==ext)badOutput('image_attachment_failed');
  }else{
    const special=named??(!f.file_name&&mime?outputExtras.find(k=>outputMimes[k].includes(mime)):undefined);
    if(Object.hasOwn(outputMimes,special)){
      if(!extended)badOutput('extended_disabled');
      if(mime&&!outputMimes[special].includes(mime))badOutput('output_metadata');
      let data;
      try{data=await mediaTransport.attachment(f,deadline,special==='zip'?mediaTransport.limit:mediaTransport.largeLimit)}catch{badOutput()}
      if(!(special==='zip'?validZip(data):validAV(data,special)))badOutput('output_format');
      result={fileName:f.file_name??'output.'+special,mimeType:outputMimes[special][0],data,special:true};
    }else{
      if(named&&!Object.hasOwn(documentTypes,named))badOutput();
      if(!extended&&((named&&!['pdf','docx'].includes(named))||
        (mime&&![documentTypes.pdf,documentTypes.docx].includes(mime))))badOutput('extended_disabled');
      result=await readDocumentAttachment(f,deadline,true);
    }
    ext=outputSuffix(result.fileName);
    if(!extended&&!['pdf','docx'].includes(ext))badOutput('extended_disabled');
  }
  if(sha256!==undefined&&outputHash('sha256').update(result.data).digest('hex')!==sha256)
    badOutput('output_mismatch');
  return {...result,ext,verified:sha256!==undefined};
}
// Same iLink file item as a document. Do not use a video card or voice bubble.
export async function uploadOutput({data,fileName,owner,wx,deadline}){
  const ext=outputSuffix(fileName);
  if(!Object.hasOwn(outputMimes,ext))badOutput();
  const media=await mediaTransport.upload(data,owner,wx,deadline,
    ext==='zip'?mediaTransport.limit:mediaTransport.largeLimit);
  return {type:4,file_item:{media,file_name:fileName,len:String(data.length)}};
}
