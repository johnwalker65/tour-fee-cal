import {json, sameOrigin, readJson, clip, endpointId, validEndpoint, validKeys, TRIP_CODE_RE, vapidConfigured} from './_push.js';

const MAX_SUBS_PER_TRIP = 150;
const TTL_SECONDS = 60 * 60 * 24 * 90; // refreshed every time the app is opened

export async function onRequestPost({request, env}) {
  if (!vapidConfigured(env) || !env.PUSH_KV) return json({error: 'push not configured'}, 503);
  if (!sameOrigin(request)) return json({error: 'forbidden'}, 403);
  let b;
  try { b = await readJson(request); } catch { return json({error: 'bad request'}, 400); }
  const code = clip(b.code, 12).toUpperCase();
  const sub = b.sub || {};
  if (!TRIP_CODE_RE.test(code)) return json({error: 'bad code'}, 400);
  if (!validEndpoint(sub.endpoint, env) || !validKeys(sub.keys)) return json({error: 'bad subscription'}, 400);

  const id = await endpointId(sub.endpoint);
  const key = `s:${code}:${id}`;
  const value = {
    endpoint: sub.endpoint,
    keys: {p256dh: sub.keys.p256dh, auth: sub.keys.auth},
    uid: clip(b.uid, 128),
    lang: b.lang === 'vi' ? 'vi' : 'en'
  };
  const text = JSON.stringify(value);
  if (text.length > 950) return json({error: 'subscription too large'}, 400);

  const existing = await env.PUSH_KV.getWithMetadata(key);
  if (!existing.value) {
    const list = await env.PUSH_KV.list({prefix: `s:${code}:`, limit: MAX_SUBS_PER_TRIP + 1});
    if (list.keys.length > MAX_SUBS_PER_TRIP) return json({error: 'too many devices for this trip'}, 429);
  }
  // Metadata carries the same data so /api/notify can read every subscriber with a single list() call.
  await env.PUSH_KV.put(key, text, {expirationTtl: TTL_SECONDS, metadata: value});
  return json({ok: true});
}
