// Chốt Cung - service worker: lưu app, font và Firebase SDK để chạy offline trên đèo.
const VERSION = 'v7.13.6';
const SHELL = `shell-${VERSION}`;
const RUNTIME = 'runtime-v4';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './icons/logo-emblem.png', './icons/logo-full.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== RUNTIME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts & Firebase ESM SDK (gstatic): ưu tiên cache, cập nhật ngầm khi có sóng
  if (
    url.hostname.endsWith('fonts.googleapis.com') ||
    url.hostname.endsWith('fonts.gstatic.com') ||
    (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'))
  ) {
    e.respondWith(caches.open(RUNTIME).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }

  if (url.origin !== location.origin) return;

  // Trang chính (kể cả khi có query ?cung=XXXXXX): ưu tiên mạng, mất sóng dùng bản lưu ./index.html
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(r => { const copy = r.clone(); caches.open(SHELL).then(c => c.put('./index.html', copy)); return r; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});

// ---- Web Push: crew alerts when the app is closed ----
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) {}
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    const ios = /iphone|ipad|ipod/i.test(self.navigator.userAgent || '');
    // App is open on screen: its own banner already shows this. iOS insists every push is shown.
    if (!ios && wins.some(w => w.visibilityState === 'visible')) return;
    await self.registration.showNotification(d.title || 'Ride Ledger', {
      body: d.body || '',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: d.tag || 'ride-ledger',
      renotify: true,
      data: {url: d.url || './'}
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    const open = wins.find(w => new URL(w.url).origin === new URL(url).origin);
    if (open) { try { await open.focus(); return; } catch (_) {} }
    await self.clients.openWindow(url);
  })());
});
