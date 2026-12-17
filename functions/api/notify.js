import {json, sameOrigin, readJson, clip, sendWebPush, TRIP_CODE_RE, vapidConfigured} from './_push.js';

const PER_TRIP_PER_MIN = 30;
const PER_IP_PER_MIN = 60;
const MAX_SEND = 150;

async function overLimit(kv, key, limit) {
  const n = Number(await kv.get(key)) || 0;
  if (n >= limit) return true;
  await kv.put(key, String(n + 1), {expirationTtl: 120});
  return false;
}

const message = m => ({title: clip(m && m.title, 90), body: clip(m && m.body, 220)});

// Body: {code, from, tag, en: {title, body}, vi: {title, body}}
// Sends a push to every device subscribed to the trip, except the sender's own devices.
export async function onRequestPost({request, env}) {
  if (!vapidConfigured(env) || !env.PUSH_KV) return json({error: 'push not configured'}, 503);
  if (!sameOrigin(request)) return json({error: 'forbidden'}, 403);
  let b;
  try { b = await readJson(request, 6000); } catch { return json({error: 'bad request'}, 400); }
  const code = clip(b.code, 12).toUpperCase();
  if (!TRIP_CODE_RE.test(code)) return json({error: 'bad code'}, 400);
  const from = clip(b.from, 128);
  const tag = clip(b.tag, 60).replace(/[^\w.-]/g, '') || 'ride-ledger';

  const bucket = Math.floor(Date.now() / 60000);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (await overLimit(env.PUSH_KV, `r:${code}:${bucket}`, PER_TRIP_PER_MIN)
    || await overLimit(env.PUSH_KV, `r:ip:${ip}:${bucket}`, PER_IP_PER_MIN)) {
    return json({error: 'rate limited'}, 429);
  }

  const en = message(b.en);
  if (!en.title && !en.body) return json({error: 'empty'}, 400);
  const vi = b.vi ? message(b.vi) : en;
  if (!vi.title && !vi.body) Object.assign(vi, en);
  en.title = en.title || 'Ride Ledger';
  vi.title = vi.title || en.title;
  const origin = new URL(request.url).origin;
  const url = './?c=' + code;

  const list = await env.PUSH_KV.list({prefix: `s:${code}:`, limit: MAX_SEND});
  const targets = list.keys.filter(k => k.metadata && k.metadata.endpoint && !(from && k.metadata.uid === from));

  let sent = 0, gone = 0, failed = 0;
  await Promise.all(targets.map(async k => {
    const sub = k.metadata;
    const m = sub.lang === 'vi' ? vi : en;
    try {
      const status = await sendWebPush(env, sub, {title: m.title, body: m.body, tag, url, ts: Date.now()}, origin);
      if (status === 404 || status === 410) { gone++; await env.PUSH_KV.delete(k.name); }
      else if (status >= 200 && status < 300) sent++;
      else failed++;
    } catch { failed++; }
  }));
  return json({ok: true, sent, gone, failed});
}
