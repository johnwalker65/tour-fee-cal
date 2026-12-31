// Optional: lets an external cron service call the sweep instead of the Worker in worker/.
import {json} from './_push.js';
import {sweep, tgConfigured} from './_checkin.js';

export async function onRequestPost({request, env}) {
  if (!tgConfigured(env) || !env.SWEEP_KEY) return json({error: 'not configured'}, 503);
  if (request.headers.get('X-Sweep-Key') !== env.SWEEP_KEY) return json({error: 'forbidden'}, 403);
  return json({ok: true, ...(await sweep(env))});
}
