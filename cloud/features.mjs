// Cloud settings are enabled by the owner on the verified Worker only.
// No MCP tool can write policy. All mutations run inside a bridge CAS.
import {settings,configureTasks,resetDialog,configureQuotes,noteIncoming,forgetGallery,
  hasContent,signalTyping,stopTyping} from './bridge.generated.mjs';

const mediaFields=['images','voice','audio','documents','extended','gallery','generated','voiceReply'];
const fields=[...mediaFields,'merge','memory','taskCenter','quote','quoteCache','typing','rich'];
const flags=(s,keys=fields)=>Object.fromEntries(keys.map(k=>[k,s[k]===true]));
const uuid=()=>crypto.randomUUID();
const requireSetting=(value,code='settings')=>{
 if(!value)throw Object.assign(Error(code),{safe:code});
};
const stamp=s=>s.settingsAt=Math.max(Date.now(),(s.settingsAt||0)+1);
const prefs=s=>({...flags(s),memoryMode:s.memoryMode||'standard',topics:s.notifications?.topics||[]});
export const consented=(s,at)=>Number.isSafeInteger(at)&&at>(s.advancedDisabledAt||0);
export const advancedLive=s=>!!s.sub?.checked&&consented(s,s.sub.advancedSince);
export const mediaLive=s=>!!s.sub?.checked&&!!s.mediaRevision&&s.mediaRevision===s.sub.mediaRevision;
const owns=(s,e)=>s.who===e.owner&&s.sub?.grant===e.grant&&!!s.sub.stream;
export function ensureCurrent(s,e) {
 if(!e.userCall)return;
 requireSetting(owns(s,e)&&!s.paused&&s.sub.stream===e.stream,'subscription_changed');
 if(e.advancedRequest)requireSetting(advancedLive(s)&&s.sub.advancedSince===e.advancedSince,'advanced_changed');
 if(e.mediaRequest)requireSetting(mediaLive(s)&&s.mediaRevision===e.mediaRevision,'media_changed');
 if(e.pendingRef){
  const item=s.inbox.find(m=>m.ref===e.pendingRef);
  requireSetting(!item||item.stream===e.stream,'subscription_changed');
 }
}

function defaults(withMedia){
 return {...flags({}),...Object.fromEntries(mediaFields.map(k=>[k,withMedia])),
  merge:withMedia,memoryMode:'standard',topics:[]};
}
function mediaOff(options) {
 for(const k of mediaFields)options[k]=false;
 options.rich=false;
 return options;
}
// Called when a webhook is verified. Renewal of the same stream preserves
// custom switches and history. A new grant must have its own consent.
export function attach(s,e,refresh) {
 const media=!!e.mediaRevision&&s.mediaRevision===e.mediaRevision;
 const advanced=consented(s,e.advancedSince);
 if(media)s.sub.mediaRevision=e.mediaRevision;
 if(advanced)s.sub.advancedSince=e.advancedSince;
 if(refresh)return;
 const options=advanced&&s.advancedConfigured?prefs(s):defaults(media);
 if(media&&s.customMedia)Object.assign(options,flags(s,mediaFields),{merge:!!s.merge});
 if(!media)mediaOff(options);
 if(!advanced)delete s.advancedConfigured;
 if(advanced&&media&&!s.customMedia)Object.assign(options,flags(defaults(true),mediaFields));
 // Old replies, reminder contexts and quote IDs must not cross event streams.
 noteIncoming(s,null,Date.now());
 configureQuotes(s,false,false,Date.now(),true);
 if(s.images||s.documents||s.voice||s.audio||s.voiceReply)
  settings(s,s.who,mediaOff({...options}));
 settings(s,s.who,options);
}
export function disableMedia(s) {
 delete s.customMedia;
 s.mediaBlocked=true;
 delete s.mediaRevision;
 if(s.sub)delete s.sub.mediaRevision;
 const options=mediaOff(prefs(s));
 if(!s.advancedConfigured)options.merge=false;
 settings(s,s.who,options);
}
export function disableAdvanced(s){
 s.advancedDisabledAt=Math.max(Date.now(),s.advancedDisabledAt||0,s.advancedRequestedAt||0,s.sub?.advancedSince||0);
 delete s.advancedRequestedAt;
 if(s.sub)delete s.sub.advancedSince;
 delete s.advancedConfigured;
 const options=defaults(false);
 if(s.mediaRevision){
  Object.assign(options,flags(s,mediaFields));
  options.merge=!!s.merge;
 }
 settings(s,s.who,options);
 configureQuotes(s,false,false,Date.now(),true);
}
export function mutate(s,path,body) {
 requireSetting(Number.isSafeInteger(body.ifSettingsAt)&&body.ifSettingsAt===(s.settingsAt||0),'settings_changed');
 if(path==='/owner/settings'){
  const input=body.settings;
  requireSetting(input&&typeof input==='object'&&!Array.isArray(input)&&
   Object.keys(input).length===fields.length+2&&fields.every(k=>typeof input[k]==='boolean')&&
   ['standard','extended','long'].includes(input.memoryMode)&&Array.isArray(input.topics));
  requireSetting((!input.gallery||input.images&&input.merge)&&(!input.generated||input.images)&&
   (!input.extended||input.documents)&&(!input.quoteCache||input.quote)&&
   (!input.rich||input.topics.length>0&&(input.images||input.documents)),'dependencies');
  requireSetting(mediaLive(s)||!mediaFields.some(k=>input[k]),'media_required');
  settings(s,s.who,{...input,ifSettingsAt:body.ifSettingsAt});
  s.advancedConfigured=true;
  if(mediaLive(s))s.customMedia=true;
 }else if(path==='/owner/memory/clear'){
  resetDialog(s,Date.now());stamp(s);
 }else if(path==='/owner/tasks/clear'){
  requireSetting(s.taskCenter,'task_inactive');
  const at=Date.now();
  configureTasks(s,false,at);configureTasks(s,true,at);stamp(s);
 }else requireSetting(false);
}
export function pause(s,value){
 if(!!s.paused===value)return;
 s.paused=value;
 delete s.lease;
 const at=Date.now();
 configureQuotes(s,!!s.quote,!!s.quoteCache,at,true);
 noteIncoming(s,null,at);stamp(s);
 for(const [feature,key] of [['images','image'],['documents','document'],['rich','rich']])
  if(s[feature])s[key+'Grant']=uuid();
 for(const key of ['typing','generated','audio','voiceReply'])
  if(s[key]){s[key+'Since']=at;s[key+'Grant']=uuid()}
 if(s.gallery)s.gallerySince=at;
 resetDialog(s,at);forgetGallery(s);
 for(const m of s.inbox){
  delete m.generatedEligible;delete m.voiceReplyEligible;delete m.audio;
  delete m.taskSource;delete m.registration;
 }
 s.inbox=s.inbox.filter(m=>hasContent(m)||m.state!=='pending');
 if(!value)delete s.error;
}
export async function cancelTyping(e,ctx){
 await signalTyping(e,e.owner,ctx,stopTyping,null);
}
