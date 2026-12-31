// Scheduled departure reminders that arrive even when the app is closed.
// Client keeps the schedule in KV (key `rm:<CODE>`), a once-a-minute sweep sends whatever is due.
import {clip, sendWebPush} from './_push.js';

export const MAX_ITEMS = 20;
export const MAX_AHEAD_MS = 8 * 24 * 3600 * 1000;
export const LATE_MS = 10 * 60 * 1000; // never send a reminder more than 10 min late
const message = m => ({title: clip(m && m.title, 90), body: clip(m && m.body, 220)});

// Validates client input -> clean items sorted by time.
export function cleanItems(raw, now = Date.now()) {
  const out = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const at = Math.round(Number(x && x.at));
    if (!(at > now - LATE_MS) || at > now + MAX_AHEAD_MS) continue;
    const key = clip(x.key, 80).replace(/[^\w|:.-]/g, '');
    const en = message(x.en);
    if (!key || (!en.title && !en.body)) continue;
    const vi = x.vi ? message(x.vi) : en;
    out.push({key, at, en, vi: vi.title || vi.body ? vi : en, tag: clip(x.tag, 40).replace(/[^\w.-]/g, '') || 'depart'});
    if (out.length >= MAX_ITEMS) break;
  }
  return out.sort((a, b) => a.at - b.at);
}

// Sends due reminders for one trip; returns {sent, gone, failed, due}.
export async function sweepTrip(env, code, origin, now = Date.now()) {
  const kv = env.PUSH_KV, key = `rm:${code}`;
  const cur = await kv.get(key);
  if (!cur) return {due: 0, sent: 0, gone: 0, failed: 0};
  let items; try { items = JSON.parse(cur).items || []; } catch { items = []; }
  const due = items.filter(i => i.at <= now), rest = items.filter(i => i.at > now);
  let sent = 0, gone = 0, failed = 0;
  if (due.length) {
    // Claim first so two overlapping sweeps never send twice.
    await put(kv, key, rest);
    const list = await kv.list({prefix: `s:${code}:`, limit: 150});
    const targets = list.keys.filter(k => k.metadata && k.metadata.endpoint);
    for (const it of due) {
      if (now - it.at > LATE_MS) continue;
      await Promise.all(targets.map(async k => {
        const m = k.metadata.lang === 'vi' ? it.vi : it.en;
        try {
          const st = await sendWebPush(env, k.metadata, {title: m.title || 'Ride Ledger', body: m.body, tag: it.tag, url: './?c=' + code, ts: now}, origin);
          if (st === 404 || st === 410) { gone++; await kv.delete(k.name); }
          else if (st >= 200 && st < 300) sent++;
          else failed++;
        } catch { failed++; }
      }));
    }
  }
  return {due: due.length, sent, gone, failed};
}

export async function put(kv, key, items) {
  if (!items.length) { await kv.delete(key); return; }
  await kv.put(key, JSON.stringify({items}), {expirationTtl: 9 * 24 * 3600, metadata: {next: items[0].at}});
}
