// D1 primary reads give the OAuth issuer and the cron handler a consistent
// view even immediately after registration, redemption, revocation or logout.
// Implements the subset of the KV interface used by the pinned provider.
const schema=[
 'CREATE TABLE IF NOT EXISTS wx_install (slot INTEGER PRIMARY KEY CHECK(slot=1),epoch TEXT UNIQUE NOT NULL)',
 'CREATE TABLE IF NOT EXISTS wx_state (epoch TEXT PRIMARY KEY, rev INTEGER NOT NULL, sealed TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS wx_auth (epoch TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, meta TEXT, expires INTEGER, ver INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(epoch,k))',
 'CREATE INDEX IF NOT EXISTS wx_expiry ON wx_auth(expires)',
 'CREATE TABLE IF NOT EXISTS wx_limit (bucket TEXT PRIMARY KEY, minute INTEGER NOT NULL, hits INTEGER NOT NULL)',
];
const uid=()=>crypto.randomUUID().replaceAll('-','');
const seconds=()=>Math.floor(Date.now()/1000);
const text=new TextEncoder();
export function configured(key){
 return typeof key==='string' && key.length>=24 && key.length<=128 && /^[!-~]+$/.test(key) &&
   new Set(key).size>=8 && !/^(?:replace|example|change[-_]?me|your[-_])/i.test(key);
}
export async function setup(db,key) {
 if(!db||!configured(key))throw Error('unconfigured');
 let row;
 try{row=await db.prepare('SELECT epoch FROM wx_install WHERE slot=1').first()}
 catch(e){if(!String(e?.message).includes('no such table'))throw e}
 if(!row){
  await db.batch([...schema.map(sql=>db.prepare(sql)),
   db.prepare('INSERT OR IGNORE INTO wx_install(slot,epoch) VALUES(1,?)').bind(uid())]);
  row=await db.prepare('SELECT epoch FROM wx_install WHERE slot=1').first();
 }
 const epoch=row.epoch;
 const material=await crypto.subtle.importKey('raw',text.encode(key),'HKDF',false,['deriveBits']);
 const bytes=new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',
  salt:text.encode(epoch),info:text.encode('dot-wechat/independent/v2')},material,512));
 const owner='receiver_'+Array.from(bytes.subarray(32,48),n=>n.toString(16).padStart(2,'0')).join('');
 const BRIDGE_KEY=btoa(String.fromCharCode(...bytes.subarray(0,32)));
 const kv=oauthStore(db,epoch);
 return {DB:db,epoch,owner,BRIDGE_KEY,GRANT_EPOCH:epoch,RECEIVER_OWNER:owner,
   OWNER_KEY:key,OAUTH_KV:kv,RECEIVER_ENABLED:'1'};
}

export async function erase({DB:db,epoch}){
 // Rotation plus deletion is one transaction. A running request from the old
 // session can neither repopulate the new state nor authorize a new tool call.
 const [first]=await db.batch([
  db.prepare('UPDATE wx_install SET epoch=? WHERE slot=1 AND epoch=?').bind(uid(),epoch),
  db.prepare('DELETE FROM wx_auth WHERE epoch=?').bind(epoch),
  db.prepare('DELETE FROM wx_state WHERE epoch=?').bind(epoch)
 ]);
 if(first.meta.changes!==1)throw Error('stale');
}

export async function allowed(db,bucket,max){
 const minute=Math.floor(Date.now()/60000);
 const row=await db.prepare('INSERT INTO wx_limit(bucket,minute,hits) VALUES(?,?,1) '+
  'ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN wx_limit.minute=excluded.minute THEN wx_limit.hits+1 ELSE 1 END, minute=excluded.minute RETURNING hits')
  .bind(bucket,minute).first();
 return row?.hits<=max;
}
export async function cleanup(db){
 await db.prepare('DELETE FROM wx_auth WHERE rowid IN (SELECT rowid FROM wx_auth WHERE expires<=? LIMIT 128)').bind(seconds()).run();
}
function oauthStore(db,epoch) {
 const versions=new Map();
 return {
  async get(k,options={}){
   const row=await db.prepare('SELECT v,ver FROM wx_auth WHERE epoch=? AND k=? AND (expires IS NULL OR expires>?)')
    .bind(epoch,k,seconds()).first();
   if(!row)return null;
   if(k.startsWith('grant:'))versions.set(k,row.ver);
   return (typeof options==='string'?options:options.type)==='json'?JSON.parse(row.v):row.v;
  },
  async put(k,v,{expiration,expirationTtl,metadata}={}){
   if(typeof v!=='string'||v.length>131072||k.length>2048)throw Error('storage limit');
   const ttl=expiration??(expirationTtl!=null?seconds()+expirationTtl:null);
   const args=[v,JSON.stringify(metadata??null),ttl];
   // Reject a race with another redemption/refresh or grant deletion.
   const r=versions.has(k)
    ? await db.prepare('UPDATE wx_auth SET v=?,meta=?,expires=?,ver=ver+1 WHERE epoch=? AND k=? AND ver=?')
        .bind(...args,epoch,k,versions.get(k)).run()
    : await db.prepare('INSERT INTO wx_auth(v,meta,expires,epoch,k) SELECT ?,?,?,epoch,? FROM wx_install WHERE epoch=? '+
        'ON CONFLICT(epoch,k) DO UPDATE SET v=excluded.v,meta=excluded.meta,expires=excluded.expires,ver=wx_auth.ver+1')
        .bind(...args,k,epoch).run();
   if(r.meta.changes!==1)throw Error('stale');
   if(versions.has(k))versions.set(k,versions.get(k)+1);
  },
  async delete(k){
   const r=await db.prepare('DELETE FROM wx_auth WHERE epoch=? AND k=?').bind(epoch,k).run();
   if(k.startsWith('transaction:')&&!r.meta.changes)throw Error('already consumed');
  },
  async list({prefix='',limit=1000,cursor=''}={}){
   const max=Math.min(Math.max(limit,1),1000);
   const {results}=await db.prepare('SELECT k,meta,expires FROM wx_auth WHERE epoch=? AND k>? AND substr(k,1,length(?))=? '+
    'AND (expires IS NULL OR expires>?) ORDER BY k LIMIT ?')
    .bind(epoch,cursor??'',prefix,prefix,seconds(),max+1).all();
   const keys=results.slice(0,max).map(r=>({name:r.k,metadata:JSON.parse(r.meta),...(r.expires?{expiration:r.expires}:{})}));
   return {keys,list_complete:results.length<=max,...(results.length>max?{cursor:keys.at(-1).name}:{})};
  }
 };
}
