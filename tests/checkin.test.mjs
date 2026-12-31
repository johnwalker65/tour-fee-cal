// Tests the safety check-in backend (Telegram dead man's switch) with a fake KV and a fake Telegram API.
import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet as ciGet, onRequestPost as ciPost, sweep} from '../functions/api/_checkin.js';
import {onRequestPost as tgHook} from '../functions/api/tg.js';
import {onRequestPost as sweepHook} from '../functions/api/ci-sweep.js';

const ORIGIN = 'https://rideledger.test';
const TOKEN = 'a'.repeat(22);
class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k) { const e = this.m.get(k); return e ? e.value : null; }
  async getWithMetadata(k) { const e = this.m.get(k); return e ? {value: e.value, metadata: e.metadata} : {value: null, metadata: null}; }
  async put(k, value, o = {}) { this.m.set(k, {value, metadata: o.metadata}); }
  async delete(k) { this.m.delete(k); }
  async list({prefix = ''} = {}) { return {keys: [...this.m.entries()].filter(([k]) => k.startsWith(prefix)).map(([name, e]) => ({name, metadata: e.metadata})), list_complete: true}; }
}
const mkEnv = () => ({PUSH_KV: new FakeKV(), TELEGRAM_BOT_TOKEN: 't0k', TELEGRAM_BOT_USERNAME: 'RideBot', TELEGRAM_WEBHOOK_SECRET: 'whsec', SWEEP_KEY: 'sk'});
const post = (url, body, headers = {}) => new Request(ORIGIN + url, {method: 'POST', headers: {'content-type': 'application/json', Origin: ORIGIN, ...headers}, body: JSON.stringify(body)});
let sentMsgs, tgStatus;
const realFetch = globalThis.fetch;
test.beforeEach(() => { sentMsgs = []; tgStatus = 200; globalThis.fetch = async (url, init) => { sentMsgs.push(JSON.parse(init.body)); return new Response('{}', {status: tgStatus}); }; });
test.after(() => { globalThis.fetch = realFetch; });
const link = async (env, chat = 111, token = TOKEN) => tgHook({env, request: post('/api/tg', {message: {chat: {id: chat, type: 'private'}, from: {first_name: 'Mẹ'}, text: '/start ' + token}}, {'X-Telegram-Bot-Api-Secret-Token': 'whsec'})});

test('webhook rejects a wrong secret and links a contact with the right one', async () => {
  const env = mkEnv();
  const bad = await tgHook({env, request: post('/api/tg', {}, {'X-Telegram-Bot-Api-Secret-Token': 'nope'})});
  assert.equal(bad.status, 403);
  await link(env);
  const r = await (await ciGet({env, request: new Request(`${ORIGIN}/api/checkin?token=${TOKEN}`)})).json();
  assert.deepEqual(r.contacts, ['Mẹ']);
  assert.equal(r.bot, 'RideBot');
  assert.ok(sentMsgs.some(m => /Đã kết nối/.test(m.text)));
});

test('arm needs a linked contact, a sane time and text', async () => {
  const env = mkEnv();
  const due = Date.now() + 3600e3;
  assert.equal((await ciPost({env, request: post('/api/checkin', {action: 'arm', token: TOKEN, due, text: 'hi'})})).status, 409);
  await link(env);
  assert.equal((await ciPost({env, request: post('/api/checkin', {action: 'arm', token: TOKEN, due: Date.now() + 9 * 3600e3, text: 'hi'})})).status, 400);
  assert.equal((await ciPost({env, request: post('/api/checkin', {action: 'arm', token: TOKEN, due, text: ''})})).status, 400);
  assert.equal((await ciPost({env, request: post('/api/checkin', {action: 'arm', token: 'short', due, text: 'x'})})).status, 400);
  assert.equal((await ciPost({env, request: post('/api/checkin', {action: 'arm', token: TOKEN, due, text: 'x'}, {Origin: 'https://evil.test'})})).status, 403);
  assert.equal((await ciPost({env, request: post('/api/checkin', {action: 'arm', token: TOKEN, due, text: 'hi'})})).status, 200);
});

test('sweep sends the saved multi-line text only after due, once, and cancel prevents it', async () => {
  const env = mkEnv();
  await link(env); await link(env, 222);
  const due = Date.now() + 1000;
  await ciPost({env, request: post('/api/checkin', {action: 'arm', token: TOKEN, due, text: 'Line1\nLine2'})});
  sentMsgs = [];
  await sweep(env, due - 500);
  assert.equal(sentMsgs.length, 0);
  const r = await sweep(env, due + 1);
  assert.equal(r.sent, 2);
  assert.deepEqual(sentMsgs.map(m => m.chat_id).sort(), [111, 222]);
  assert.equal(sentMsgs[0].text, 'Line1\nLine2');
  sentMsgs = [];
  await sweep(env, due + 60000);
  assert.equal(sentMsgs.length, 0);
  // cancel
  await ciPost({env, request: post('/api/checkin', {action: 'arm', token: TOKEN, due: Date.now() + 1000, text: 'x'})});
  await ciPost({env, request: post('/api/checkin', {action: 'cancel', token: TOKEN})});
  await sweep(env, Date.now() + 5000);
  assert.equal(sentMsgs.length, 0);
});

test('a temporary Telegram failure is retried without duplicating deliveries', async () => {
  const env = mkEnv();
  await link(env);
  const due = Date.now() + 1000;
  await ciPost({env, request: post('/api/checkin', {action: 'arm', token: TOKEN, due, text: 'x'})});
  tgStatus = 500;
  assert.equal((await sweep(env, due + 1)).sent, 0);
  tgStatus = 200;
  assert.equal((await sweep(env, due + 2)).sent, 1);
  assert.equal((await sweep(env, due + 3)).sent, 0);
});

test('unlink removes a contact; sweep endpoint needs its key', async () => {
  const env = mkEnv();
  await link(env);
  const r = await (await ciPost({env, request: post('/api/checkin', {action: 'unlink', token: TOKEN, index: 0})})).json();
  assert.deepEqual(r.contacts, []);
  assert.equal((await sweepHook({env, request: post('/api/ci-sweep', {})})).status, 403);
  assert.equal((await sweepHook({env, request: post('/api/ci-sweep', {}, {'X-Sweep-Key': 'sk'})})).status, 200);
});

test('unconfigured server reports disabled', async () => {
  const r = await (await ciGet({env: {PUSH_KV: new FakeKV()}, request: new Request(`${ORIGIN}/api/checkin`)})).json();
  assert.equal(r.enabled, false);
});
