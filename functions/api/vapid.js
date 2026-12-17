import {json, vapidConfigured} from './_push.js';

// The app asks for the public key here, so the key never needs to be pasted into index.html.
export async function onRequestGet({env}) {
  if (!vapidConfigured(env) || !env.PUSH_KV) return json({error: 'push not configured'}, 503);
  return json({key: env.VAPID_PUBLIC_KEY}, 200, {'Cache-Control': 'public, max-age=3600'});
}
