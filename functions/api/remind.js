import {json, sameOrigin, readJson, clip, TRIP_CODE_RE, vapidConfigured} from './_push.js';
import {cleanItems, put} from './_remind.js';

const PER_IP_PER_MIN = 20;

// Body: {code, items: [{key, at, tag, en: {title, body}, vi: {title, body}}]}
// Replaces the trip's reminder schedule (the schedule is derived from shared trip data, so every device sends the same one).
export async function onRequestPost({request, env}) {
  if (!vapidConfigured(env) || !env.PUSH_KV) return json({error: 'push not configured'}, 503);
  if (!sameOrigin(request)) return json({error: 'forbidden'}, 403);
  let b;
  try { b = await readJson(request, 12000); } catch { return json({error: 'bad request'}, 400); }
  const code = clip(b.code, 12).toUpperCase();
  if (!TRIP_CODE_RE.test(code)) return json({error: 'bad code'}, 400);
  // Only trips that already have a subscribed device can hold reminders.
  const subs = await env.PUSH_KV.list({prefix: `s:${code}:`, limit: 1});
  if (!subs.keys.length) return json({error: 'no subscribers'}, 404);
  const bucket = Math.floor(Date.now() / 60000), ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const rk = `r:rm:${ip}:${bucket}`, n = Number(await env.PUSH_KV.get(rk)) || 0;
  if (n >= PER_IP_PER_MIN) return json({error: 'rate limited'}, 429);
  await env.PUSH_KV.put(rk, String(n + 1), {expirationTtl: 120});
  const items = cleanItems(b.items);
  await put(env.PUSH_KV, `rm:${code}`, items);
  return json({ok: true, items: items.length});
}
