// Tests the Cloudflare push functions end to end against a fake push service.
// Run: npm run test:push   (needs only Node 20+)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import {onRequestPost as subscribe} from '../functions/api/subscribe.js';
import {onRequestPost as unsubscribe} from '../functions/api/unsubscribe.js';
import {onRequestPost as notify} from '../functions/api/notify.js';
import {onRequestGet as vapid} from '../functions/api/vapid.js';
import {b64u} from '../functions/api/_push.js';

const ORIGIN = 'https://rideledger.test';

class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k) { const e = this.m.get(k); return e ? e.value : null; }
  async getWithMetadata(k) { const e = this.m.get(k); return e ? {value: e.value, metadata: e.metadata} : {value: null, metadata: null}; }
  async put(k, value, opts = {}) { this.m.set(k, {value, metadata: opts.metadata}); }
  async delete(k) { this.m.delete(k); }
  async list({prefix = '', limit = 1000} = {}) {
    const keys = [...this.m.entries()].filter(([k]) => k.startsWith(prefix)).slice(0, limit).map(([name, e]) => ({name, metadata: e.metadata}));
    return {keys};
  }
}

async function makeVapid() {
  const kp = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return {pub: b64u.enc(pub), priv: jwk.d, verifyKey: kp.publicKey};
}

// A "phone": subscriber keys plus a fake push service that decrypts what it receives.
function makePhone(statusToReturn = 201) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  const received = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => { received.push({headers: req.headers, body: Buffer.concat(chunks)}); res.statusCode = phone.status; res.end(); });
  });
  const phone = {
    status: statusToReturn, received, server,
    keys: {p256dh: b64u.enc(ecdh.getPublicKey()), auth: b64u.enc(auth)},
    decrypt(body) {
      const salt = body.subarray(0, 16);
      const idlen = body[20];
      const asPublic = body.subarray(21, 21 + idlen);
      const ct = body.subarray(21 + idlen);
      const secret = ecdh.computeSecret(asPublic);
      const ikm = Buffer.from(crypto.hkdfSync('sha256', secret, auth, Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), asPublic]), 32));
      const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
      const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
      const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
      d.setAuthTag(ct.subarray(ct.length - 16));
      const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
      assert.equal(plain[plain.length - 1], 2, 'last record delimiter');
      return JSON.parse(plain.subarray(0, plain.length - 1).toString());
    }
  };
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    phone.endpoint = `http://127.0.0.1:${server.address().port}/push/${crypto.randomBytes(6).toString('hex')}`;
    resolve(phone);
  }));
}

const post = (fn, env, body, headers = {}) => fn({
  env,
  request: new Request(ORIGIN + '/api/x', {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)})
});
const sub = (phone, uid, lang = 'en', code = 'ABCD2345') => ({code, uid, lang, sub: {endpoint: phone.endpoint, keys: phone.keys}});
const msg = {tag: 'stop-1', en: {title: '🚧 Unplanned stop: Flat tire', body: 'Added by Tom'}, vi: {title: '🚧 Điểm phát sinh: Nổ lốp', body: 'Thêm bởi Tom'}};

async function setup() {
  const v = await makeVapid();
  const env = {PUSH_KV: new FakeKV(), VAPID_PUBLIC_KEY: v.pub, VAPID_PRIVATE_KEY: v.priv, VAPID_SUBJECT: 'mailto:test@example.com', PUSH_ALLOW_ANY: '1'};
  return {env, v};
}

test('vapid endpoint returns the public key, 503 when not configured', async () => {
  const {env, v} = await setup();
  const ok = await vapid({env});
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).key, v.pub);
  assert.equal((await vapid({env: {}})).status, 503);
});

test('encrypted payload decrypts on the device, VAPID JWT verifies, language is per device', async () => {
  const {env, v} = await setup();
  const alice = await makePhone(), bob = await makePhone();
  try {
    assert.equal((await post(subscribe, env, sub(alice, 'alice', 'en'))).status, 200);
    assert.equal((await post(subscribe, env, sub(bob, 'bob', 'vi'))).status, 200);
    const res = await post(notify, env, {code: 'ABCD2345', from: 'carol', ...msg});
    assert.deepEqual(await res.json(), {ok: true, sent: 2, gone: 0, failed: 0});

    const a = alice.received[0], b = bob.received[0];
    assert.equal(a.headers['content-encoding'], 'aes128gcm');
    assert.equal(a.headers['ttl'], '86400');
    assert.equal(alice.decrypt(a.body).title, msg.en.title);
    assert.equal(bob.decrypt(b.body).title, msg.vi.title);
    assert.equal(bob.decrypt(b.body).body, msg.vi.body);
    assert.equal(alice.decrypt(a.body).tag, 'stop-1');
    assert.equal(alice.decrypt(a.body).url, './?c=ABCD2345');

    // VAPID: "vapid t=<jwt>, k=<public key>", signature must verify with the public key.
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(a.headers.authorization);
    assert.ok(m, 'authorization format');
    assert.equal(m[4], v.pub);
    const claims = JSON.parse(Buffer.from(m[2], 'base64url').toString());
    assert.equal(claims.sub, 'mailto:test@example.com');
    assert.ok(claims.exp > Date.now() / 1000 && claims.exp <= Date.now() / 1000 + 13 * 3600);
    assert.equal(claims.aud, new URL(alice.endpoint).origin);
    const okSig = await crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, v.verifyKey, Buffer.from(m[3], 'base64url'), Buffer.from(m[1] + '.' + m[2]));
    assert.ok(okSig, 'JWT signature verifies');
  } finally { alice.server.close(); bob.server.close(); }
});

test('sender is not notified about their own event', async () => {
  const {env} = await setup();
  const alice = await makePhone(), bob = await makePhone();
  try {
    await post(subscribe, env, sub(alice, 'alice'));
    await post(subscribe, env, sub(bob, 'bob'));
    const r = await (await post(notify, env, {code: 'ABCD2345', from: 'alice', ...msg})).json();
    assert.equal(r.sent, 1);
    assert.equal(alice.received.length, 0);
    assert.equal(bob.received.length, 1);
  } finally { alice.server.close(); bob.server.close(); }
});

test('only devices of the same trip code are notified', async () => {
  const {env} = await setup();
  const alice = await makePhone(), bob = await makePhone();
  try {
    await post(subscribe, env, sub(alice, 'alice', 'en', 'ABCD2345'));
    await post(subscribe, env, sub(bob, 'bob', 'en', 'ZZZZ2345'));
    const r = await (await post(notify, env, {code: 'ABCD2345', from: 'x', ...msg})).json();
    assert.equal(r.sent, 1);
    assert.equal(bob.received.length, 0);
  } finally { alice.server.close(); bob.server.close(); }
});

test('expired subscription (410) is removed; unsubscribe removes too', async () => {
  const {env} = await setup();
  const dead = await makePhone(410), alive = await makePhone();
  try {
    await post(subscribe, env, sub(dead, 'd'));
    await post(subscribe, env, sub(alive, 'a'));
    assert.equal(env.PUSH_KV.m.size, 2);
    const r = await (await post(notify, env, {code: 'ABCD2345', from: 'x', ...msg})).json();
    assert.equal(r.gone, 1); assert.equal(r.sent, 1);
    assert.equal([...env.PUSH_KV.m.keys()].filter(k => k.startsWith('s:')).length, 1);
    await post(unsubscribe, env, {code: 'ABCD2345', endpoint: alive.endpoint});
    assert.equal([...env.PUSH_KV.m.keys()].filter(k => k.startsWith('s:')).length, 0);
  } finally { dead.server.close(); alive.server.close(); }
});

test('input validation and abuse protection', async () => {
  const {env} = await setup();
  const p = await makePhone();
  try {
    assert.equal((await post(subscribe, env, {...sub(p, 'u'), code: 'abc'})).status, 400, 'bad code');
    assert.equal((await post(subscribe, env, {code: 'ABCD2345', sub: {endpoint: 'not a url', keys: p.keys}})).status, 400, 'bad endpoint');
    assert.equal((await post(subscribe, env, {code: 'ABCD2345', sub: {endpoint: p.endpoint, keys: {p256dh: 'AAAA', auth: 'AAAA'}}})).status, 400, 'bad keys');
    assert.equal((await post(subscribe, env, sub(p, 'u'), {Origin: 'https://evil.example'})).status, 403, 'cross-origin subscribe');
    assert.equal((await post(notify, env, {code: 'ABCD2345', from: 'x', ...msg}, {Origin: 'https://evil.example'})).status, 403, 'cross-origin notify');
    assert.equal((await post(notify, env, {code: 'bad', ...msg})).status, 400);
    assert.equal((await post(notify, env, {code: 'ABCD2345', en: {title: '', body: ''}})).status, 400, 'empty message');
    // production endpoint allow-list (PUSH_ALLOW_ANY unset): only real push services over https
    const prod = {...env, PUSH_ALLOW_ANY: undefined};
    assert.equal((await post(subscribe, prod, sub(p, 'u'))).status, 400, 'local endpoint refused');
    const fcm = {code: 'ABCD2345', sub: {endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: p.keys}};
    assert.equal((await post(subscribe, prod, fcm)).status, 200, 'fcm accepted');
    const evil = {code: 'ABCD2345', sub: {endpoint: 'https://fcm.googleapis.com.evil.com/x', keys: p.keys}};
    assert.equal((await post(subscribe, prod, evil)).status, 400, 'lookalike host refused');
    const huge = {code: 'ABCD2345', from: 'x', en: {title: 'T'.repeat(500), body: 'B'.repeat(7000)}};
    assert.equal((await post(notify, env, huge)).status, 400, 'oversized body rejected');
  } finally { p.server.close(); }
});

test('rate limit per trip', async () => {
  const {env} = await setup();
  let last;
  for (let i = 0; i < 31; i++) last = await post(notify, env, {code: 'ABCD2345', from: 'x', ...msg});
  assert.equal(last.status, 429);
});

test('returns 503 when push is not configured', async () => {
  assert.equal((await post(subscribe, {}, {code: 'ABCD2345'})).status, 503);
  assert.equal((await post(notify, {}, {code: 'ABCD2345'})).status, 503);
});

/* ---- departure reminders while the app is closed ---- */
import {onRequestPost as remind} from '../functions/api/remind.js';
import {onRequestPost as rmSweep} from '../functions/api/rm-sweep.js';

const sweepReq = (env, key) => rmSweep({env, request: new Request(ORIGIN + '/api/rm-sweep', {method: 'POST', headers: key ? {'X-Sweep-Key': key} : {}})});
const item = (at, key = 'k1') => ({key, at, tag: 'depart-1', en: {title: '⏰ 30 min until departure', body: 'Day 1 · departs 06:30'}, vi: {title: '⏰ 30 phút nữa xuất phát', body: 'Ngày 1 · xuất phát 06:30'}});

test('reminders: stored, swept when due, sent per device language, then removed', async () => {
  const {env} = await setup(); env.SWEEP_KEY = 'secret-sweep-key';
  const en = await makePhone(), vi = await makePhone(), other = await makePhone();
  await post(subscribe, env, sub(en, 'u1', 'en')); await post(subscribe, env, sub(vi, 'u2', 'vi'));
  await post(subscribe, env, sub(other, 'u3', 'en', 'ZZZZ2345'));
  const now = Date.now();
  let r = await post(remind, env, {code: 'ABCD2345', items: [item(now + 60000), item(now + 3600000, 'k2')]});
  assert.equal(r.status, 200); assert.equal((await r.json()).items, 2);
  // nothing due yet
  r = await sweepReq(env, 'secret-sweep-key'); assert.equal((await r.json()).sent, 0);
  assert.equal(en.received.length, 0);
  // make the first one due
  const stored = JSON.parse(await env.PUSH_KV.get('rm:ABCD2345')); stored.items[0].at = now - 1000;
  await env.PUSH_KV.put('rm:ABCD2345', JSON.stringify(stored), {metadata: {next: stored.items[0].at}});
  r = await sweepReq(env, 'secret-sweep-key'); assert.equal((await r.json()).sent, 2);
  assert.match(en.decrypt(en.received[0].body).title, /30 min until/);
  assert.match(vi.decrypt(vi.received[0].body).title, /30 phút/);
  assert.equal(other.received.length, 0, 'other trip untouched');
  // sent only once, the later one is still scheduled
  r = await sweepReq(env, 'secret-sweep-key'); assert.equal((await r.json()).sent, 0);
  assert.equal(JSON.parse(await env.PUSH_KV.get('rm:ABCD2345')).items.length, 1);
  for (const p of [en, vi, other]) p.server.close();
});

test('reminders: sweep needs the key; stale and invalid items are dropped; no subscribers = 404', async () => {
  const {env} = await setup(); env.SWEEP_KEY = 'secret-sweep-key';
  assert.equal((await sweepReq(env, '')).status, 403);
  assert.equal((await sweepReq(env, 'wrong-sweep-key!')).status, 403);
  assert.equal((await sweepReq({...env, SWEEP_KEY: ''}, 'x')).status, 503);
  assert.equal((await post(remind, env, {code: 'ABCD2345', items: [item(Date.now() + 1000)]})).status, 404);
  const ph = await makePhone(); await post(subscribe, env, sub(ph, 'u1'));
  assert.equal((await post(remind, env, {code: 'bad', items: []})).status, 400);
  assert.equal((await post(remind, env, {code: 'ABCD2345', items: []}, {Origin: 'https://evil.test'})).status, 403);
  const now = Date.now();
  const r = await post(remind, env, {code: 'ABCD2345', items: [item(now - 3600000, 'old'), item(now + 30 * 86400000, 'far'), {key: 'x', at: now + 1000}, 'junk', item(now + 5000, 'good')]});
  assert.equal((await r.json()).items, 1);
  ph.server.close();
});

test('reminders: a reminder more than 10 minutes late is discarded, not sent', async () => {
  const {env} = await setup(); env.SWEEP_KEY = 'secret-sweep-key';
  const ph = await makePhone(); await post(subscribe, env, sub(ph, 'u1'));
  await env.PUSH_KV.put('rm:ABCD2345', JSON.stringify({items: [item(Date.now() - 3600000)]}), {metadata: {next: 1}});
  const r = await sweepReq(env, 'secret-sweep-key'); assert.equal((await r.json()).sent, 0);
  assert.equal(ph.received.length, 0); assert.equal(await env.PUSH_KV.get('rm:ABCD2345'), null);
  ph.server.close();
});

/* ---- Vietcombank exchange rates ---- */
import {onRequestGet as fxGet, parseVcb} from '../functions/api/fx.js';
const XML = `<!--x--><ExrateList><DateTime>12/31/2026 9:30:50 AM</DateTime>
<Exrate CurrencyCode="USD" CurrencyName="US DOLLAR    " Buy="25,100.00" Transfer="25,130.00" Sell="25,450.00" />
<Exrate CurrencyCode="THB" CurrencyName="THAI BAHT" Buy="-" Transfer="700.5" Sell="740.25" />
<Exrate CurrencyCode="XXX" Buy="-" Transfer="-" Sell="-" /><Exrate CurrencyCode="bad!" Sell="5" /></ExrateList>`;

test('fx: parses the Vietcombank feed (commas, dashes, bad rows)', () => {
  const r = parseVcb(XML);
  assert.equal(r.updated, '12/31/2026 9:30:50 AM');
  assert.deepEqual(Object.keys(r.rates).sort(), ['THB', 'USD']);
  assert.equal(r.rates.USD.sell, 25450); assert.equal(r.rates.USD.buy, 25100);
  assert.equal(r.rates.THB.buy, null); assert.equal(r.rates.THB.sell, 740.25);
});

test('fx: endpoint returns rates, 502 when the bank is down', async () => {
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(XML, {status: 200});
    let r = await fxGet({request: new Request(ORIGIN + '/api/fx'), env: {}});
    assert.equal(r.status, 200); const j = await r.json();
    assert.equal(j.source, 'Vietcombank'); assert.equal(j.rates.USD.sell, 25450);
    globalThis.fetch = async () => new Response('nope', {status: 500});
    r = await fxGet({request: new Request(ORIGIN + '/api/fx'), env: {}});
    assert.equal(r.status, 502);
    globalThis.fetch = async () => new Response('<html>blocked</html>', {status: 200});
    r = await fxGet({request: new Request(ORIGIN + '/api/fx'), env: {}});
    assert.equal(r.status, 502);
  } finally { globalThis.fetch = real; }
});
