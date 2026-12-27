// One owner's opt-in reminders. The bridge authenticates the UI and filters incoming DMs.
const noticeHour = 3600000, noticeLimit = 3, noticeCapacity = 4096;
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
function noticeAttempts(n, now) {
  return n.times.filter(t => t > now - noticeHour);
}

// Only call from the authenticated owner UI. Saving always requires a fresh DM.
// Keep replay protection and the rolling quota across disable/re-enable.
export function configureNotifications(s, topics, now) {
  if (!Array.isArray(topics) || topics.length > 5 || new Set(topics).size !== topics.length ||
      ![...topics].every(noticeTopic)) throw new NoticeError('notify_topics');
  let n = noticeChannel(s);
  if (topics.length && (!s.who || !s.login?.owner || !s.login.generation || s.paused))
    throw new NoticeError('notify_inactive');
  if (!n && !topics.length) {
    delete s.notifications;
  } else {
    n ??= {generation:s.login.generation, owner:s.login.owner, who:s.who, ids:[], times:[]};
    s.notifications = {...n, topics:[...topics], times:noticeAttempts(n, now)};
    delete s.notifications.context;
    delete s.notifications.at;
  }
  return notificationStatus(s, now);
}

// Pass null on pause (including an expired login). Never recover from the old inbox.
export function noteIncoming(s, context, now) {
  const n = noticeChannel(s);
  if (!n?.topics.length) return;
  if (s.paused || typeof context !== 'string' || !context.trim()) {
    delete n.context;
    delete n.at;
    return;
  }
  n.context = context;
  n.at = now;
}

export function notificationStatus(s, now) {
  const n = noticeChannel(s), topics = n ? [...n.topics] : [];
  const enabled = topics.length > 0;
  // A local cutoff only. The provider may reject this context sooner.
  const fresh = enabled && !s.paused && n.context && now >= n.at && now < n.at + 4*noticeHour;
  const remaining = enabled ? Math.max(0, Math.min(noticeCapacity - n.ids.length,
    noticeLimit - noticeAttempts(n, now).length)) : 0;
  return {enabled, topics, ready:!!fresh && remaining > 0, expiresAt:fresh ? n.at + 4*noticeHour : 0, remaining};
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
    // Refuse new IDs at capacity instead of silently evicting replay protection.
    job = await change(s => {
      const at = now(), n = noticeChannel(s);
      if (!n?.topics.length || s.paused) throw new NoticeError('notify_inactive');
      if (!n.topics.includes(topic)) throw new NoticeError('notify_topic');
      if (n.ids.includes(hash)) throw new NoticeError('notify_duplicate');
      if (n.ids.length >= noticeCapacity) throw new NoticeError('notify_capacity');
      const status = notificationStatus(s, at);
      if (!status.expiresAt) throw new NoticeError('notify_context');
      if (!status.remaining) throw new NoticeError('notify_limit');
      n.ids.push(hash);
      n.times = [...noticeAttempts(n, at), at];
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
