// One owner's opt-in reminders. The bridge authenticates the UI and filters incoming DMs.
// Keep the most recent reservations per binding so the encrypted record stays
// bounded. This is a replay history, not a lifetime limit on reminders.
const noticeHistory = 4096;
class NoticeError extends Error {
  constructor(code) { super(code); this.safe = code; }
}
function noticeTopic(t) {
  return typeof t === 'string' && t.length <= 32 && t.trim() === t &&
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
  if (!Array.isArray(topics) || topics.length > 5 || new Set(topics).size !== topics.length ||
      ![...topics].every(noticeTopic)) throw new NoticeError('notify_topics');
  let n = noticeChannel(s);
  if (topics.length && (!s.who || !s.login?.owner || !s.login.generation || s.paused))
    throw new NoticeError('notify_inactive');
  if (!n && !topics.length) {
    delete s.notifications;
  } else {
    n ??= {generation:s.login.generation, owner:s.login.owner, who:s.who, ids:[], topics:[]};
    const same = topics.length === n.topics.length && topics.every(t => n.topics.includes(t));
    s.notifications = {...n, topics:[...topics]};
    delete s.notifications.times; // Legacy hourly usage, irrelevant after upgrade.
    if (!same || !topics.length || s.paused) {
      delete s.notifications.context;
      delete s.notifications.at;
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
    delete n.context;
    delete n.at;
    return;
  }
  if (!Number.isSafeInteger(now) || now <= 0 || now < (n.at ?? 0)) return;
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

export async function notify(input, {change, send, now}) {
  const {topic, id, text} = input ?? {};
  if (!noticeTopic(topic) || typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(id) ||
      typeof text !== 'string' || !text.trim() || text.length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text) ||
      Object.keys(input).some(k => !['topic','id','text'].includes(k))) throw new NoticeError('notify_input');

  let job;
  try {
    const bytes = new TextEncoder().encode(JSON.stringify([topic,id]));
    const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));
    const clientId = 'dot-' + crypto.randomUUID();
    // Reserve before any I/O. Even a crash or ambiguous delivery consumes this ID.
    job = await change(s => {
      const at = now(), n = noticeChannel(s);
      if (!n?.topics.length || s.paused) throw new NoticeError('notify_inactive');
      if (!n.topics.includes(topic)) throw new NoticeError('notify_topic');
      if (n.ids.includes(hash)) throw new NoticeError('notify_duplicate');
      if (!notificationStatus(s, at).ready) throw new NoticeError('notify_context');
      n.ids = [...n.ids, hash].slice(-noticeHistory);
      delete n.times;
      return {login:s.login, context:n.context, clientId};
    });
  } catch (e) {
    if (e instanceof NoticeError) throw e;
    throw new NoticeError('notify_unavailable');
  }
  let confirmed = false;
  try { confirmed = await send({...job,text}) === true; } catch {}
  if (!confirmed) throw new NoticeError('uncertain');
  return {accepted:true};
}
