import {json, sameOrigin, readJson, clip, endpointId, TRIP_CODE_RE} from './_push.js';

export async function onRequestPost({request, env}) {
  if (!env.PUSH_KV) return json({error: 'push not configured'}, 503);
  if (!sameOrigin(request)) return json({error: 'forbidden'}, 403);
  let b;
  try { b = await readJson(request); } catch { return json({error: 'bad request'}, 400); }
  const code = clip(b.code, 12).toUpperCase();
  const endpoint = clip(b.endpoint, 600);
  if (!TRIP_CODE_RE.test(code) || !endpoint) return json({error: 'bad request'}, 400);
  await env.PUSH_KV.delete(`s:${code}:${await endpointId(endpoint)}`);
  return json({ok: true});
}
