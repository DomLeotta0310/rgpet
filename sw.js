self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (_) {}
  const title = typeof payload.title === 'string' ? payload.title.slice(0,120) : 'RG Pet';
  const body = typeof payload.body === 'string' ? payload.body.slice(0,300) : 'Você tem um novo aviso no RG Pet.';
  let url = '/';
  try { const target = new URL(payload.url || '/', self.location.origin); if(target.origin === self.location.origin) url = target.pathname + target.search + target.hash; } catch (_) {}
  event.waitUntil(self.registration.showNotification(title, {body, data:{url}, tag: typeof payload.tag === 'string' ? payload.tag.slice(0,120) : undefined}));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin);
  if(url.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    for(const client of windows) { if(client.url === url.href && 'focus' in client) return client.focus(); }
    return self.clients.openWindow(url.href);
  })());
});
