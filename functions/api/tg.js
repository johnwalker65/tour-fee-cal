// Telegram webhook: a contact taps t.me/<bot>?start=<token> and is linked to that token.
import {json, readJson, clip} from './_push.js';
import {TOKEN_RE, MAX_CONTACTS, tgConfigured, tgCall} from './_checkin.js';

export async function onRequestPost({request, env}) {
  if (!tgConfigured(env)) return json({error: 'not configured'}, 503);
  if (!env.TELEGRAM_WEBHOOK_SECRET || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) return json({error: 'forbidden'}, 403);
  let u;
  try { u = await readJson(request, 20000); } catch { return json({ok: true}); }
  const m = u && u.message;
  if (!m || !m.chat || m.chat.type !== 'private' || typeof m.text !== 'string') return json({ok: true});
  const chat = m.chat.id;
  const hit = /^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{22,43})\s*$/.exec(m.text.trim());
  if (!hit || !TOKEN_RE.test(hit[1])) {
    await tgCall(env, 'sendMessage', {chat_id: chat, text: 'Ride Ledger: hãy mở liên kết mời mà người thân gửi cho bạn để nhận thông báo an toàn.\nOpen the invite link your friend sent you to receive safety alerts.'}).catch(() => {});
    return json({ok: true});
  }
  const key = 'tg:' + hit[1];
  let list = [];
  try { list = JSON.parse(await env.PUSH_KV.get(key) || '[]'); } catch {}
  const name = clip([m.from && m.from.first_name, m.from && m.from.last_name].filter(Boolean).join(' '), 40) || 'Telegram';
  let text;
  if (list.some(c => c.chat === chat)) text = 'Đã kết nối rồi. / Already connected.';
  else if (list.length >= MAX_CONTACTS) text = 'Đã đủ số người nhận. / Contact limit reached.';
  else {
    list.push({chat, name});
    await env.PUSH_KV.put(key, JSON.stringify(list), {expirationTtl: 90 * 86400});
    text = '✅ Đã kết nối. Nếu người thân của bạn lỡ giờ báo bình an, bạn sẽ nhận tin ở đây.\n✅ Connected. If your friend misses a safety check-in, you will get a message here.';
  }
  await tgCall(env, 'sendMessage', {chat_id: chat, text}).catch(() => {});
  return json({ok: true});
}
