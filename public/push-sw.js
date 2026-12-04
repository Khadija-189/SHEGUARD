/* SHEGUARD guardian alerts: Web Push handlers, loaded into the Workbox service worker via importScripts. */
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = {};
  }
  const data = payload && typeof payload.data === 'object' && payload.data ? payload.data : {};
  const title = typeof payload.title === 'string' && payload.title ? payload.title : 'SOS alert';
  const body = typeof payload.body === 'string' && payload.body ? payload.body : 'Someone you protect needs help.';
  const tag = typeof data.eventId === 'string' && data.eventId ? 'sos-' + data.eventId : 'sos';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/favicon-32.png',
      tag,
      renotify: true,
      requireInteraction: true,
      vibrate: [300, 150, 300, 150, 600],
      timestamp: Date.parse(data.time) || Date.now(),
      data: { mapUrl: typeof data.mapUrl === 'string' ? data.mapUrl : null, eventId: data.eventId || null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const mapUrl = event.notification.data && event.notification.data.mapUrl;
  let target = '/';
  try {
    const u = new URL(mapUrl);
    if (u.protocol === 'https:') target = u.href;
  } catch (e) {
    // no usable map link: open the app
  }
  event.waitUntil(self.clients.openWindow(target));
});
