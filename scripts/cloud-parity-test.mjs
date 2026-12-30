// Schema baseline from v1.8.0 /mcp tools/list. Descriptions can mention a
// different deployment, but input schemas, file metadata and annotations must
// stay compatible. The cloud API additionally requires an explicit event ref.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {rpc,view,endSubscription} from '../cloud/bridge.generated.mjs';
import * as features from '../cloud/features.mjs';

export function compareTools(tools,publicApi=false) {
 assert.equal(tools.length,21);
 const schema=structuredClone(tools).map(({name,inputSchema,annotations,_meta})=>({name,inputSchema,annotations,_meta}));
 if(publicApi){
  const inbox=schema.find(t=>t.name==='wechat_inbox').inputSchema;
  assert.deepEqual(inbox.required,['ref']);
  assert.equal(inbox.properties.ref.minLength,1);
  inbox.required=[];delete inbox.properties.ref.minLength;
  for(const t of tools)assert.equal(t.securitySchemes[0].type,'oauth2');
 }
 assert.equal(createHash('sha256').update(JSON.stringify(schema)).digest('hex'),
  '3e1d692755af922f64680d360a90b18241cc4be532b9bc6ac3e564493354dd15');
}

const {result:{tools}}=await (await rpc({},{id:1,method:'tools/list'})).json();
compareTools(tools);
console.log('OK: 21 tool schemas, attachment metadata and annotations match the v1.8.0 baseline');

const s={who:'owner',login:{owner:'owner',generation:'login'},mediaRevision:'media',inbox:[]};
const e={owner:'owner',grant:'grant',advancedSince:Date.now(),mediaRevision:'media'};
function subscribe(refresh=false) {
 s.sub={grant:e.grant,checked:Date.now(),stream:'stream'};
 features.attach(s,e,refresh);
}
subscribe();
const options={images:false,voice:true,audio:false,documents:true,extended:false,gallery:false,
 generated:false,voiceReply:false,merge:false,memory:true,memoryMode:'extended',taskCenter:true,
 quote:true,quoteCache:false,typing:false,topics:['测试'],rich:true};
features.mutate(s,'/owner/settings',{settings:options,ifSettingsAt:s.settingsAt});
assert.equal(view(s).documents,true);
assert.equal(view(s).images,false);
const first=s.settingsAt;
subscribe(true);
assert.equal(first,s.settingsAt);
for(const k of Object.keys(options).filter(k=>k!=='topics'))assert.equal(s[k],options[k],k);
endSubscription(s,{stage:'expired',at:Date.now()});
features.disableAdvanced(s);
subscribe();
assert.equal(features.advancedLive(s),false);
assert.equal(features.mediaLive(s),true);
assert.equal(s.taskCenter,false);
assert.equal(s.memory,false);
assert.equal(s.rich,false);
assert.equal(view(s).notifications.enabled,false);
for(const k of ['documents','voice','images','merge','audio','gallery','generated','voiceReply','extended'])
 assert.equal(s[k],options[k],k);
features.disableMedia(s);
subscribe(true);
assert.equal(features.mediaLive(s),false);
assert.equal(s.documents,false);
assert.equal(s.voice,false);
console.log('OK: selective media settings persist across renewal and offline revocation without restoring advanced data');
