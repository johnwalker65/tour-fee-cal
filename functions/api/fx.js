import {json} from './_push.js';

// Vietcombank exchange rates (VND per 1 unit of foreign currency), proxied because the bank's feed has no CORS headers.
// Their feed asks for at most one request per 5 minutes, so the answer is cached for 10 minutes at the edge.
const SOURCE = 'https://portal.vietcombank.com.vn/Usercontrols/TVPortal.TyGia/pXML.aspx';
const num = v => { const n = Number(String(v || '').replace(/,/g, '')); return isFinite(n) && n > 0 ? n : null; };

export function parseVcb(xml) {
  const rates = {};
  for (const m of String(xml).matchAll(/<Exrate\s+([^>]*?)\/?>/g)) {
    const at = {};
    for (const a of m[1].matchAll(/(\w+)="([^"]*)"/g)) at[a[1]] = a[2];
    const code = String(at.CurrencyCode || '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) continue;
    const buy = num(at.Buy), transfer = num(at.Transfer), sell = num(at.Sell);
    if (!sell && !transfer) continue;
    rates[code] = {buy, transfer, sell: sell || transfer, name: String(at.CurrencyName || '').trim().slice(0, 40)};
  }
  const when = /<DateTime>([^<]*)<\/DateTime>/.exec(xml);
  return {updated: when ? when[1].trim() : '', rates};
}

export async function onRequestGet({request, env}) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL('/api/fx', request.url).toString());
  if (cache) { const hit = await cache.match(key); if (hit) return hit; }
  let data;
  try {
    const res = await fetch(env && env.FX_SOURCE || SOURCE, {signal: AbortSignal.timeout(8000), headers: {'Accept': 'application/xml,text/xml'}});
    if (!res.ok) throw new Error('upstream ' + res.status);
    data = parseVcb(await res.text());
  } catch { return json({error: 'rates unavailable'}, 502); }
  if (!Object.keys(data.rates).length) return json({error: 'rates unavailable'}, 502);
  const out = new Response(JSON.stringify({source: 'Vietcombank', ...data}), {headers: {'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600'}});
  if (cache) await cache.put(key, out.clone());
  return out;
}
