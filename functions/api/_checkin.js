// Safety check-in dead man's switch. The phone arms a timer here; if it is not re-armed or cancelled by the
// due time, a cron sweep sends the saved message to the user's Telegram contacts (works with the app closed).
import {json, sameOrigin, readJson, clip} from './_push.js';

export const TOKEN_RE = /^[A-Za-z0-9_-]{22,43}$/;
export const MAX_CONTACTS = 3;
const DAY = 86400;
export const tgConfigured = env => !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_BOT_USERNAME && env.PUSH_KV);

export async function tgCall(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)
  });
  return r.status;
}

async function getJson(kv, key, fallback) {
  const v = await kv.get(key);
  if (!v) return fallback;
  try { return JSON.parse(v); } catch { return fallback; }
}

// Called by the cron Worker (or /api/ci-sweep) every minute.
export async function sweep(env, now = Date.now()) {
  const kv = env.PUSH_KV;
  let sent = 0, dropped = 0, cursor;
  for (let guard = 0; guard < 20; guard++) {
    const page = await kv.list({prefix: 'ci:', limit: 200, cursor});
    for (const k of page.keys) {
      if (!k.metadata || !(k.metadata.due <= now)) continue;
      const token = k.name.slice(3);
      const job = await getJson(kv, k.name, null);
      const contacts = await getJson(kv, 'tg:' + token, []);
      if (!job || !contacts.length) { await kv.delete(k.name); dropped++; continue; }
      const done = new Set(job.sent || []);
      let allOk = true;
      for (const c of contacts) {
        if (done.has(c.chat)) continue;
        let status = 0;
        try { status = await tgCall(env, 'sendMessage', {chat_id: c.chat, text: job.text}); } catch {}
        if (status >= 200 && status < 300) { done.add(c.chat); sent++; }
        else if (status === 403 || status === 400) done.add(c.chat); // blocked the bot or chat gone: do not retry forever
        else allOk = false;
      }
      if (allOk) await kv.delete(k.name);
      else await kv.put(k.name, JSON.stringify({...job, sent: [...done]}), {metadata: k.metadata, expirationTtl: DAY});
    }
    if (!page.cursor || page.list_complete) break;
    cursor = page.cursor;
  }
  return {sent, dropped};
}

// GET  /api/checkin?token=...           -> {enabled, bot, contacts:[names]}
// POST /api/checkin {action:'arm', token, due, text, lang} | {action:'cancel', token} | {action:'unlink', token, index}
export async function onRequestGet({request, env}) {
  if (!tgConfigured(env)) return json({enabled: false});
  if (!sameOrigin(request)) return json({error: 'forbidden'}, 403);
  const token = new URL(request.url).searchParams.get('token') || '';
  if (!TOKEN_RE.test(token)) return json({enabled: true, bot: env.TELEGRAM_BOT_USERNAME, contacts: []});
  const contacts = await getJson(env.PUSH_KV, 'tg:' + token, []);
  const job = await env.PUSH_KV.getWithMetadata('ci:' + token);
  return json({enabled: true, bot: env.TELEGRAM_BOT_USERNAME, contacts: contacts.map(c => c.name || 'Telegram'), armed: job.value ? job.metadata && job.metadata.due : null});
}

export async function onRequestPost({request, env}) {
  if (!tgConfigured(env)) return json({error: 'not configured'}, 503);
  if (!sameOrigin(request)) return json({error: 'forbidden'}, 403);
  let b;
  try { b = await readJson(request, 6000); } catch { return json({error: 'bad request'}, 400); }
  const token = String(b.token || '');
  if (!TOKEN_RE.test(token)) return json({error: 'bad token'}, 400);
  const kv = env.PUSH_KV;

  const bucket = Math.floor(Date.now() / 60000);
  const rk = `r:ci:${token}:${bucket}`;
  const n = Number(await kv.get(rk)) || 0;
  if (n >= 20) return json({error: 'rate limited'}, 429);
  await kv.put(rk, String(n + 1), {expirationTtl: 120});

  if (b.action === 'cancel') { await kv.delete('ci:' + token); return json({ok: true}); }
  if (b.action === 'unlink') {
    const list = await getJson(kv, 'tg:' + token, []);
    const i = Number(b.index);
    if (Number.isInteger(i) && i >= 0 && i < list.length) list.splice(i, 1);
    await kv.put('tg:' + token, JSON.stringify(list), {expirationTtl: 90 * DAY});
    return json({ok: true, contacts: list.map(c => c.name || 'Telegram')});
  }
  if (b.action === 'arm') {
    const now = Date.now(), due = Number(b.due);
    if (!(due > now - 60000 && due < now + 8 * 3600 * 1000 + 60000)) return json({error: 'bad time'}, 400);
    const text = String(b.text == null ? '' : b.text).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, 1500);
    if (!text) return json({error: 'empty'}, 400);
    const contacts = await getJson(kv, 'tg:' + token, []);
    if (!contacts.length) return json({error: 'no contact'}, 409);
    await kv.put('ci:' + token, JSON.stringify({text, lang: b.lang === 'vi' ? 'vi' : 'en'}), {metadata: {due}, expirationTtl: Math.max(120, Math.ceil((due - now) / 1000) + DAY)});
    await kv.put('tg:' + token, JSON.stringify(contacts), {expirationTtl: 90 * DAY});
    return json({ok: true, contacts: contacts.length});
  }
  return json({error: 'unknown action'}, 400);
}
