/* Retired: the app moved to https://rideledger.pages.dev/. This worker clears the old cache and removes itself. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map(k => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({type: 'window'});
    clients.forEach(c => { try { c.navigate(c.url); } catch (_) {} });
  })());
});
