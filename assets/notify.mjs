// One owner's opt-in reminders. The bridge authenticates the UI and filters incoming DMs.
// Keep the most recent reservations per binding so the encrypted record stays
// bounded. This is a replay history, not a lifetime limit on reminders.
const noticeHistory = 4096;
// Returned on every status check and written with the sealed owner state.
// Budget the UTF-8 JSON list, so adding an ordinary sixth topic is harmless.
const noticeTopicBytes = 8192;
class NoticeError extends Error {
  constructor(code) { super(code); this.safe = code; }
}
function noticeTopic(t) {
  return typeof t === 'string' && t.length <= 64 && [...t].length <= 32 && t.trim() === t &&
    /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(t);
}
function noticeChannel(s) {
  const n = s.notifications;
  if (s.who && s.login?.owner && s.login.generation && n?.generation === s.login.generation &&
      n.who === s.who && n.owner === s.login.owner) return n;
}
// Only call from the authenticated owner UI. Changing topics requires a fresh
// DM. Preserve the context on unrelated edits, and history across revocation.
export function configureNotifications(s, topics, now) {
  // Even a one-byte name needs two quotes and one separator, plus the list.
  if (!Array.isArray(topics) || 4 * topics.length + 1 > noticeTopicBytes ||
      ![...topics].every(noticeTopic) ||
      new TextEncoder().encode(JSON.stringify(topics)).length > noticeTopicBytes)
    throw new NoticeError('notify_topics');
  const allowed = new Set(topics);
  if (allowed.size !== topics.length) throw new NoticeError('notify_topics');
  let n = noticeChannel(s);
  if (topics.length && (!s.who || !s.login?.owner || !s.login.generation || s.paused))
    throw new NoticeError('notify_inactive');
  if (!n && !topics.length) {
    delete s.notifications;
  } else {
    n ??= {generation:s.login.generation, owner:s.login.owner, who:s.who, ids:[], topics:[]};
    const same = topics.length === n.topics.length && n.topics.every(t => allowed.has(t));
    s.notifications = {...n, topics:[...topics]};
    delete s.notifications.times; // Legacy hourly usage, irrelevant after upgrade.
    if (!same || !topics.length || s.paused) {
      delete s.notifications.context;
      delete s.notifications.at;
      // Detect a switch away from and back to the same authorized topics.
      s.notifications.topicGrant = crypto.randomUUID();
    }
  }
  return notificationStatus(s, now);
}

// Pass null on pause (including an expired login). Never recover from the old inbox.
export function noteIncoming(s, context, now) {
  const n = noticeChannel(s);
  if (!n?.topics.length) return;
  delete n.times;
  if (s.paused || typeof context !== 'string' || !context.trim()) {
    // A later valid message must not revive an upload across a reset.
    n.contextEpoch = crypto.randomUUID();
    delete n.context;
    delete n.at;
    return;
  }
  if (!Number.isSafeInteger(now) || now <= 0 || now < (n.at ?? 0)) return;
  // Different tokens with the same timestamp have no reliable ordering.
  if (now === n.at && context !== n.context) n.contextEpoch = crypto.randomUUID();
  n.context = context;
  n.at = now;
}

export function notificationStatus(s, now) {
  const n = noticeChannel(s), topics = n ? [...n.topics] : [];
  const enabled = topics.length > 0;
  // Locally eligible. Only WeChat can confirm the context is still valid.
  const ready = enabled && !s.paused && typeof n.context === 'string' && !!n.context.trim() &&
    Number.isSafeInteger(n.at) && n.at > 0 && now >= n.at;
  return {enabled, topics, ready};
}

function noticeInput(input, fields) {
  const {topic, id} = input ?? {};
  if (!noticeTopic(topic) || typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(id) ||
      Array.isArray(input) || Object.keys(input).some(k => !['topic','id',...fields].includes(k)))
    throw new NoticeError('notify_input');
  return {topic, id};
}

function noticeAccess(s, topic, at, kind) {
  const n = noticeChannel(s);
  if (!n?.topics.length || s.paused) throw new NoticeError('notify_inactive');
  if (!n.topics.includes(topic)) throw new NoticeError('notify_topic');
  if (!notificationStatus(s, at).ready) throw new NoticeError('notify_context');
  if (kind) {
    const enabled = kind === 'image' ? s.images : s.documents;
    const grant = kind === 'image' ? s.imageGrant : s.documentGrant;
    if (s.rich !== true || enabled !== true || !s.richGrant || !grant)
      throw new NoticeError('notify_media_disabled');
  }
  return n;
}

async function noticeChange(change, fn) {
  try { return await change(fn); }
  catch (e) {
    if (e instanceof NoticeError) throw e;
    throw new NoticeError('notify_unavailable');
  }
}

// Reserve one occurrence across text, image and document before any attachment
// transfer. Preparation failures and uncertain sends both consume this ID.
async function noticeReserve({topic,id}, {change,now,canReserve}, kind) {
  const bytes = new TextEncoder().encode(JSON.stringify([topic,id]));
  const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));
  const clientId = 'dot-' + crypto.randomUUID();
  const {job, auth} = await noticeChange(change, s => {
    const n = noticeAccess(s,topic,now(),kind);
    if (kind && canReserve && !canReserve(s,kind)) throw new NoticeError('notify_inactive');
    if (n.ids.includes(hash)) throw new NoticeError('notify_duplicate');
    n.ids = [...n.ids, hash].slice(-noticeHistory);
    n.sequence = (n.sequence ?? 0) + 1;
    delete n.times;
    return {
      job:{login:s.login, context:n.context, clientId},
      auth:kind && {who:s.who, owner:s.login.owner, generation:s.login.generation,
        grant:kind === 'image' ? s.imageGrant : s.documentGrant, rich:s.richGrant, extended:s.extended===true,
        topics:n.topicGrant, contextEpoch:n.contextEpoch, at:n.at, sequence:n.sequence}
    };
  });
  const check = async () => {
    const latest = await noticeChange(change, s => {
      const n = noticeAccess(s,topic,now(),kind);
      const grant = kind === 'image' ? s.imageGrant : s.documentGrant;
      // A recycled digest after eviction is a different reservation.
      const offset = n.sequence - auth.sequence;
      if (s.who !== auth.who || s.login.owner !== auth.owner || s.login.generation !== auth.generation ||
          (kind==='document' && (s.extended===true)!==auth.extended) ||
          grant !== auth.grant || s.richGrant !== auth.rich || n.topicGrant !== auth.topics ||
          !Number.isSafeInteger(offset) || offset < 0 || offset >= noticeHistory ||
          n.ids.at(-1 - offset) !== hash)
        throw new NoticeError('notify_inactive');
      if (n.contextEpoch !== auth.contextEpoch || n.at < auth.at ||
          (n.at === auth.at && n.context !== job.context))
        throw new NoticeError('notify_context_changed');
      return {context:n.context, at:n.at};
    });
    // Only adopt a newer owner DM after the optimistic transaction commits.
    // The upload and the single send keep their original recipient and ID.
    auth.at = latest.at;
    job.context = latest.context;
  };
  return {job, check, extended:auth?.extended===true};
}

async function noticeSend(send, job) {
  let confirmed = false;
  try { confirmed = await send(job) === true; } catch {}
  if (!confirmed) throw new NoticeError('uncertain');
  return {accepted:true};
}

export async function notify(input, deps) {
  const occurrence = noticeInput(input,['text']);
  const {text} = input;
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text))
    throw new NoticeError('notify_input');
  const {job} = await noticeReserve(occurrence,deps);
  return noticeSend(deps.send,{...job,text});
}

// Accept the client's attachment object only. The media loader independently
// checks the download allowlist, byte cap, content and file type before upload.
function noticeFile(file) {
  const {download_url:url, file_id:id, mime_type:mime, file_name:name} = file ?? {};
  if (!file || typeof file !== 'object' || Array.isArray(file) ||
      Object.keys(file).some(k => !['download_url','file_id','file_name','mime_type'].includes(k)) ||
      typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(id) ||
      typeof url !== 'string' || url.length > 8192 || !/^[!-~]+$/.test(url) ||
      !/^https:\/\/(?:files|sdmntpr[a-z0-9-]*)\.oaiusercontent\.com\//.test(url) || /[#\\]/.test(url) ||
      (mime !== undefined && typeof mime !== 'string') || (name !== undefined && typeof name !== 'string'))
    throw new NoticeError('notify_input');
  const target = new URL(url);
  if (target.pathname === '/' || target.hostname.split('.')[0].length > 63) throw new NoticeError('notify_input');
  return {...file};
}

export function outputInput(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(k=>!['file','kind','sha256','outputName'].includes(k))||
     (input.sha256!==undefined&&(typeof input.sha256!=='string'||!/^[0-9a-f]{64}$/.test(input.sha256)))||
     (input.outputName!==undefined&&(!input.sha256||typeof input.outputName!=='string'||!input.outputName||input.outputName.length>180)))
    throw new NoticeError('notify_input');
  const {kind} = input;
  if (kind !== 'image' && kind !== 'document') throw new NoticeError('notify_input');
  return {file:noticeFile(input.file),kind,sha256:input.sha256,outputName:input.outputName};
}

export async function notifyMedia(input, deps) {
  const occurrence = noticeInput(input,['kind','file','sha256','outputName']);
  const {topic,id,...rest}=input;
  const checked=outputInput(rest),{kind}=checked;
  const {job,check,extended} = await noticeReserve(occurrence,deps,kind);
  let item;
  try {
    await check();
    // prepare must call check again after fetching the attachment and before
    // uploading bytes. Never let a transport exception expose a signed URL.
    item = await deps.prepare({login:job.login,...checked,check,extended});
    const valid = kind === 'image' ? item?.type === 2 && item.image_item : item?.type === 4 && item.file_item;
    if (!valid || typeof valid !== 'object' || Array.isArray(valid)) throw new NoticeError('notify_prepare');
    await check();
  } catch (e) {
    try{await deps.failed?.(e)}catch{}
    if (e instanceof NoticeError) throw e;
    throw new NoticeError('notify_prepare');
  }
  return noticeSend(deps.send,{...job,item});
}
