// One-time: point your Telegram bot at the site.  Usage (PowerShell):
//   $env:TELEGRAM_BOT_TOKEN="123:abc"; $env:TELEGRAM_WEBHOOK_SECRET="long-random-string"; node tools/tg-setup.mjs https://rideledger.pages.dev
const [site] = process.argv.slice(2);
const token = process.env.TELEGRAM_BOT_TOKEN, secret = process.env.TELEGRAM_WEBHOOK_SECRET;
if (!site || !token || !secret) { console.error('Need site URL argument, TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET env vars.'); process.exit(1); }
const r = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: 'POST', headers: {'content-type': 'application/json'},
  body: JSON.stringify({url: site.replace(/\/$/, '') + '/api/tg', secret_token: secret, allowed_updates: ['message']})
});
console.log(await r.json());
