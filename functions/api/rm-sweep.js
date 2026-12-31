import {json, vapidConfigured} from './_push.js';
import {sweepTrip} from './_remind.js';

// Called once a minute by an external scheduler (Cloudflare Pages has no cron).
// Protected by the SWEEP_KEY secret, sent in the X-Sweep-Key header.
async function sweep({request, env}) {
  if (!env.SWEEP_KEY || !vapidConfigured(env) || !env.PUSH_KV) return json({error: 'not configured'}, 503);
  const given = request.headers.get('X-Sweep-Key') || '';
  if (given.length !== env.SWEEP_KEY.length) return json({error: 'forbidden'}, 403);
  let diff = 0; for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ env.SWEEP_KEY.charCodeAt(i);
  if (diff !== 0) return json({error: 'forbidden'}, 403);
  const now = Date.now(), origin = new URL(request.url).origin;
  const list = await env.PUSH_KV.list({prefix: 'rm:', limit: 1000});
  const dueKeys = list.keys.filter(k => !k.metadata || !(k.metadata.next > now));
  let sent = 0, trips = 0;
  for (const k of dueKeys.slice(0, 50)) {
    const r = await sweepTrip(env, k.name.slice(3), origin, now);
    if (r.due) trips++;
    sent += r.sent;
  }
  return json({ok: true, trips, sent});
}
export const onRequestPost = sweep;
export const onRequestGet = sweep;
