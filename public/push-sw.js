/* SHEGUARD service worker additions, loaded into the Workbox service worker via importScripts:
 *  - guardian alerts (Web Push) that open the live alert page,
 *  - Background Sync that sends an SOS saved without a connection (Chrome/Android; iOS has no Background Sync). */
function clockTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = {};
  }
  const data = payload && typeof payload.data === 'object' && payload.data ? payload.data : {};
  let title = typeof payload.title === 'string' && payload.title ? payload.title : 'SOS alert';
  const body = typeof payload.body === 'string' && payload.body ? payload.body : 'Someone you protect needs help.';
  // A delayed alert (sent after she had no signal) shows the time she pressed SOS in this phone's own time zone.
  if (data.kind !== 'safe' && data.delayed === true && typeof data.sender === 'string' && data.time) {
    const at = clockTime(data.time);
    if (at) title = 'SOS from ' + data.sender + ' (sent at ' + at + ' – delayed, no signal)';
  }
  const tag = typeof data.eventId === 'string' && data.eventId ? 'sos-' + data.eventId : 'sos';
  const alertUrl = typeof data.alertUrl === 'string' && /^\/alert\/[A-Za-z0-9_-]+$/.test(data.alertUrl) ? data.alertUrl : null;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/favicon-32.png',
      tag,
      renotify: true,
      requireInteraction: data.kind !== 'safe',
      vibrate: data.kind === 'safe' ? [200] : [300, 150, 300, 150, 600],
      timestamp: Date.parse(data.time) || Date.now(),
      data: { mapUrl: typeof data.mapUrl === 'string' ? data.mapUrl : null, alertUrl, eventId: data.eventId || null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const info = event.notification.data || {};
  let target = '/';
  if (typeof info.alertUrl === 'string' && info.alertUrl.indexOf('/alert/') === 0) {
    target = info.alertUrl;
  } else {
    try {
      const u = new URL(info.mapUrl);
      if (u.protocol === 'https:') target = u.href;
    } catch (e) {
      // no usable link: open the app
    }
  }
  event.waitUntil(self.clients.openWindow(target));
});

/* ---- SOS outbox (same layout as src/services/sosOutbox.ts) ---- */
const OUTBOX_DB = 'sheguard-sos-outbox';
const OUTBOX_STORE = 'alerts';
const OUTBOX_SYNC_TAG = 'sheguard-sos-outbox';

function openOutbox() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OUTBOX_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(OUTBOX_STORE)) req.result.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function outboxAll(db) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(OUTBOX_STORE).objectStore(OUTBOX_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
function outboxGet(db, id) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(OUTBOX_STORE).objectStore(OUTBOX_STORE).get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function outboxPut(db, entry) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    tx.objectStore(OUTBOX_STORE).put(Object.assign({}, entry, { updatedAt: new Date().toISOString() }));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
function outboxDelete(db, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    tx.objectStore(OUTBOX_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** POST/PATCH with the CSRF token. Throws on anything that should be retried later. */
async function outboxApi(method, path, body) {
  const csrfRes = await fetch('/api/auth/csrf', { credentials: 'include' });
  if (!csrfRes.ok) throw new Error('csrf_unavailable');
  const csrf = (await csrfRes.json()).csrfToken;
  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-csrf-token': csrf },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = {};
  try {
    json = await res.json();
  } catch (e) {
    json = {};
  }
  if (res.status >= 500 || res.status === 429 || res.status === 401 || (res.status === 403 && json.error === 'csrf_failed')) {
    throw new Error('retry_' + res.status);
  }
  return { ok: res.ok, status: res.status, json };
}

async function sendOutboxEntry(db, id) {
  let e = await outboxGet(db, id);
  if (!e || e.done || e.failed) return false;
  if (e.safe && !e.eventId) {
    await outboxDelete(db, id);
    return false;
  }
  if (!e.eventId) {
    const created = await outboxApi('POST', '/api/sos', {
      mode: 'real',
      locationConsent: !!e.location,
      lat: e.location ? e.location.lat : undefined,
      lng: e.location ? e.location.lng : undefined,
      accuracy: e.location ? e.location.accuracy : undefined,
      battery: typeof e.battery === 'number' ? e.battery : undefined,
      message: String(e.message || '').slice(0, 2000),
      contactIds: e.contactIds || [],
      occurredAt: e.occurredAt,
    });
    if (!created.ok) {
      e = Object.assign({}, e, { failed: (created.json && created.json.error) || 'http_' + created.status });
      await outboxPut(db, e);
      return false;
    }
    e = Object.assign({}, e, { eventId: created.json.event.id });
    await outboxPut(db, e);
  }
  const notified = await outboxApi('POST', '/api/sos/' + encodeURIComponent(e.eventId) + '/notify');
  const benign = notified.status === 503 || notified.status === 422;
  if (!notified.ok && !benign) {
    await outboxPut(db, Object.assign({}, e, { failed: (notified.json && notified.json.error) || 'http_' + notified.status }));
    return false;
  }
  const g = (notified.json && notified.json.guardianResults) || [];
  await outboxPut(
    db,
    Object.assign({}, e, {
      done: true,
      guardiansSent: g.filter((x) => x.status === 'sent_to_provider').length,
      guardiansFailed: g.filter((x) => x.status !== 'sent_to_provider').length,
    }),
  );
  return true;
}

async function flushOutboxInWorker() {
  const db = await openOutbox();
  let sentAny = false;
  const entries = await outboxAll(db);
  for (const e of entries) {
    if (e.done || e.failed) continue;
    sentAny = (await sendOutboxEntry(db, e.id)) || sentAny;
  }
  db.close();
  if (sentAny) {
    const clients = await self.clients.matchAll({ includeUncontrolled: true });
    clients.forEach((c) => c.postMessage({ type: 'sheguard-sos-outbox-done' }));
    try {
      await self.registration.showNotification('SOS sent', {
        body: 'Your saved SOS was sent to your guardians.',
        icon: '/icons/icon-192.png',
        tag: 'sos-outbox-sent',
      });
    } catch (e) {
      // notifications not allowed on the sender's phone: the app shows the result when opened
    }
  }
}

self.addEventListener('sync', (event) => {
  if (event.tag !== OUTBOX_SYNC_TAG) return;
  // A rejected promise makes the browser retry the sync later.
  event.waitUntil(
    self.navigator && self.navigator.locks && self.navigator.locks.request
      ? self.navigator.locks.request('sheguard-sos-outbox', flushOutboxInWorker)
      : flushOutboxInWorker(),
  );
});
