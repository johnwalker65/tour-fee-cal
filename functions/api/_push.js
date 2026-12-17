// Web Push helpers for Cloudflare Pages Functions (no dependencies, WebCrypto only).
// RFC 8291 (aes128gcm payload encryption) + RFC 8292 (VAPID).

const enc = new TextEncoder();

export const b64u = {
  enc(buf) {
    const u = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec(str) {
    let s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
};

const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

export const TRIP_CODE_RE = /^[A-Z2-9]{6,12}$/;

// Push services we are willing to call (prevents the endpoint field being used for SSRF).
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9.-]+\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9.-]+\.push\.apple\.com$/,
  /^[a-z0-9.-]+\.notify\.windows\.com$/
];

export function validEndpoint(endpoint, env) {
  let u;
  try { u = new URL(endpoint); } catch { return false; }
  if (endpoint.length > 600) return false;
  if (env && env.PUSH_ALLOW_ANY === '1') return u.protocol === 'https:' || u.protocol === 'http:';
  return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some(re => re.test(u.hostname));
}

export function validKeys(keys) {
  if (!keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') return false;
  try {
    const p = b64u.dec(keys.p256dh), a = b64u.dec(keys.auth);
    return p.length === 65 && p[0] === 4 && a.length === 16;
  } catch { return false; }
}

export async function endpointId(endpoint) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(endpoint));
  return b64u.enc(h).slice(0, 32);
}

async function hkdf(ikm, salt, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256', salt, info}, key, bytes * 8));
}

export async function encryptPayload(keys, plaintext) {
  const uaPublic = b64u.dec(keys.p256dh);
  const authSecret = b64u.dec(keys.auth);
  const asKeys = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asKeys.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, {name: 'ECDH', namedCurve: 'P-256'}, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({name: 'ECDH', public: uaKey}, asKeys.privateKey, 256));
  const ikm = await hkdf(ecdh, authSecret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const padded = concat(plaintext, new Uint8Array([2]));
  const ct = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv: nonce}, aes, padded));
  // header: salt(16) | record size (4096, big endian) | key id length | key id (server public key)
  return concat(salt, new Uint8Array([0, 0, 0x10, 0]), new Uint8Array([asPublic.length]), asPublic, ct);
}

let signKeyCache = null;
async function vapidSignKey(env) {
  const id = env.VAPID_PUBLIC_KEY + '|' + env.VAPID_PRIVATE_KEY;
  if (signKeyCache && signKeyCache.id === id) return signKeyCache.key;
  const pub = b64u.dec(env.VAPID_PUBLIC_KEY);
  const jwk = {kty: 'EC', crv: 'P-256', x: b64u.enc(pub.slice(1, 33)), y: b64u.enc(pub.slice(33, 65)), d: env.VAPID_PRIVATE_KEY, ext: true};
  const key = await crypto.subtle.importKey('jwk', jwk, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
  signKeyCache = {id, key};
  return key;
}

export async function vapidHeader(env, endpoint, siteOrigin) {
  const aud = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const header = b64u.enc(enc.encode(JSON.stringify({typ: 'JWT', alg: 'ES256'})));
  const claims = b64u.enc(enc.encode(JSON.stringify({aud, exp, sub: env.VAPID_SUBJECT || siteOrigin})));
  const input = header + '.' + claims;
  const sig = await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, await vapidSignKey(env), enc.encode(input));
  return 'vapid t=' + input + '.' + b64u.enc(sig) + ', k=' + env.VAPID_PUBLIC_KEY;
}

export const vapidConfigured = env => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

// Returns the push service's HTTP status (201 = accepted, 404/410 = subscription gone).
export async function sendWebPush(env, sub, payloadObj, siteOrigin) {
  const body = await encryptPayload(sub.keys, enc.encode(JSON.stringify(payloadObj)));
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'TTL': '86400',
      'Urgency': 'high',
      'Authorization': await vapidHeader(env, sub.endpoint, siteOrigin)
    },
    body,
    signal: AbortSignal.timeout(8000)
  });
  return res.status;
}

export const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), {
  status, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra}
});

// Browsers always send Origin on cross-origin POSTs. Refuse any that is not this site.
export function sameOrigin(request) {
  const o = request.headers.get('Origin');
  return !o || o === new URL(request.url).origin;
}

export async function readJson(request, maxBytes = 4096) {
  const text = await request.text();
  if (text.length > maxBytes) throw new Error('too large');
  return JSON.parse(text);
}

export const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
