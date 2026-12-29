// Use the same clock as the Site. All outputs are fixed codes or timestamps.
// A timer advances only on a successful background poll. A lease, a recent
// foreground check or an accepted event does not establish unattended service.
export function receiverHealth(s, now) {
  const time = x => Number.isSafeInteger(x) && x > 0 && x <= 8640000000000000 ? x : 0;
  const checkedAt = time(now);
  const past = x => time(x) <= checkedAt ? time(x) : 0;
  const pollAt = past(s?.poll);
  const timerAt = past(s?.timer);
  const lease = time(s?.lease?.until);
  const leaseUntil = lease > checkedAt && lease - checkedAt <= 48000 ? lease : 0;
  const subscriptionUntil = time(s?.sub?.until);
  const recent = x => x > 0 && checkedAt - x < 130000;
  const background = recent(timerAt) && pollAt >= timerAt ? 'recent' :
    s?.timer ? 'stale' : 'unseen';
  const result = (state, action) => ({
    state, action, background, checkedAt, pollAt, timerAt, leaseUntil, subscriptionUntil
  });
  if (!s?.login) return result('unbound', 'bind');
  if (s.error === 'expired') return result('expired', 'reconnect');
  if (s.paused) return result('paused', 'resume');
  if (s.error === 'full' || (Array.isArray(s.inbox) && s.inbox.length >= 50))
    return result('queue_full', 'review_inbox');
  if (s.error) return result('poll_error', 'check_wechat');
  if (!s.sub || (s.sub.until !== undefined && subscriptionUntil <= checkedAt))
    return result('unsubscribed', 'check_subscription');
  if (s.delivery != null && !(Number.isInteger(s.delivery) && s.delivery >= 200 && s.delivery < 300))
    return result('delivery_error', 'check_callback');
  if (background === 'stale') return result('stale', 'check_receiver');
  if (background === 'recent') return result('recent', 'verify_reply');
  if (recent(pollAt)) return result('foreground', 'keep_open');
  return result('waiting', 'wait_poll');
}

// Count each outstanding reply once, without exposing refs, message contents
// or conversations. A callback receipt alone says nothing about a task read.
export function replyQueue(s, now) {
  const q = {waiting:0, notified:0, opened:0, blocked:0, exhausted:0,
    sending:0, uncertain:0, oldestAt:0};
  const active = !s.paused && s.sub?.stream && (s.sub.until === undefined || s.sub.until > now);
  for (const m of s.inbox) {
    if (m.state !== 'pending') {
      // After a Worker restart an old reservation may remain in 'sending'.
      // Leave it locked and request a manual check after the transport budget.
      if (m.state === 'sending' && Number.isSafeInteger(m.sendingAt) &&
          m.sendingAt <= now && m.sendingAt > now - 60000) q.sending++;
      else q.uncertain++;
      continue;
    }
    if (Number.isSafeInteger(m.ts) && m.ts > 0 && m.ts <= now &&
        (!q.oldestAt || m.ts < q.oldestAt)) q.oldestAt = m.ts;
    if (m.opened) q.opened++;
    else if (m.ack) q.notified++;
    else if (!active || m.stream !== s.sub.stream) q.blocked++;
    else if (m.tries >= 5 && !(m.dispatchUntil > now)) q.exhausted++;
    else q.waiting++;
  }
  return q;
}
