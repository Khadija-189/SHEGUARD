import { apiDelete, apiGet, apiPost } from './apiClient';
import { getServerId, processQueue } from './syncService';

/** Owner side: guardians the signed-in user has invited. */
export interface GuardianSummary {
  id: string;
  /** Server id of the linked trusted contact, if any. */
  contactId: string | null;
  label: string | null;
  accepted: boolean;
  expired: boolean;
  devices: number;
  lastAlertStatus: string | null;
  lastAlertAt: string | null;
}

export async function listGuardians(): Promise<GuardianSummary[] | null> {
  const res = await apiGet<{ guardians?: GuardianSummary[] }>('/api/guardians');
  return res.ok && Array.isArray(res.data.guardians) ? res.data.guardians : null;
}

export async function revokeGuardian(id: string): Promise<boolean> {
  const res = await apiDelete(`/api/guardians/${encodeURIComponent(id)}`);
  return res.ok;
}

/** Wording of the invite message shared with a guardian. */
export function inviteMessage(ownerName: string, inviteUrl: string): string {
  const name = ownerName.trim().split(/\s+/)[0] || 'Someone';
  return `${name} added you as a trusted contact on SHEGUARD. Open this link and tap Allow so you get an alert with her location if she ever presses SOS: ${inviteUrl}`;
}

export function whatsappLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function smsInviteLink(phone: string | null, message: string): string {
  return `sms:${phone ? phone.replace(/[^\d+]/g, '') : ''}?&body=${encodeURIComponent(message)}`;
}

export type CreateInviteResult = { ok: true; inviteUrl: string } | { ok: false; code: string };

/** Creates a single-use invite. `localContactId` is mapped to the server contact when it has synced. */
export async function createGuardianInvite(localContactId: string | undefined, ownerName: string): Promise<CreateInviteResult> {
  let contactId: string | undefined;
  if (localContactId) {
    await processQueue({ force: true }).catch(() => undefined);
    contactId = (await getServerId('contact', localContactId))?.serverId;
  }
  const res = await apiPost<{ inviteUrl?: string }>('/api/guardians/invites', {
    ...(contactId ? { contactId } : {}),
    ...(ownerName ? { ownerName } : {}),
  });
  if (!res.ok) return { ok: false, code: res.error.kind === 'unauthenticated' ? 'unauthenticated' : res.error.code };
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const url = res.data.inviteUrl ?? '';
  // The server builds the URL from the request Origin; fall back to the current origin when it was missing.
  return { ok: true, inviteUrl: url.startsWith('/') ? `${origin}${url}` : url };
}

// ---------------------------------------------------------------------------------------------
// Guardian side (public page, no account)
// ---------------------------------------------------------------------------------------------

export type InviteInfo =
  | { valid: true; ownerName: string | null }
  | { valid: false; reason: 'unknown' | 'expired' | 'used' | 'revoked' | 'network' };

export async function fetchInvite(token: string): Promise<InviteInfo> {
  const res = await apiGet<{ valid?: boolean; ownerName?: string | null; reason?: string }>(
    `/api/guardians/invite/${encodeURIComponent(token)}`,
  );
  if (!res.ok) return { valid: false, reason: 'network' };
  if (res.data.valid) return { valid: true, ownerName: res.data.ownerName ?? null };
  const r = res.data.reason;
  return { valid: false, reason: r === 'expired' || r === 'used' || r === 'revoked' ? r : 'unknown' };
}

export type PushSupport = 'ready' | 'denied' | 'ios_install' | 'unsupported';

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function detectPushSupport(): PushSupport {
  const capable = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!capable) return isIos() && !isStandaloneDisplay() ? 'ios_install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'ready';
}

function urlBase64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const padded = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (!existing) await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

const secretKey = (token: string) => `sheguard.guardian.${token.slice(0, 12)}`;
export function storedUnsubscribe(token: string): { endpoint: string; secret: string } | null {
  try {
    const raw = localStorage.getItem(secretKey(token));
    if (!raw) return null;
    const v = JSON.parse(raw) as { endpoint?: unknown; secret?: unknown };
    return typeof v.endpoint === 'string' && typeof v.secret === 'string' ? { endpoint: v.endpoint, secret: v.secret } : null;
  } catch {
    return null;
  }
}

export type EnableResult =
  | { ok: true }
  | { ok: false; code: 'denied' | 'unsupported' | 'not_configured' | 'invite_invalid' | 'subscribe_failed' | 'network' };

/** Asks permission, subscribes this browser with the server's VAPID key, and consumes the invite. */
export async function enableGuardianAlerts(token: string, label: string): Promise<EnableResult> {
  if (detectPushSupport() === 'unsupported' || detectPushSupport() === 'ios_install') return { ok: false, code: 'unsupported' };
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, code: 'denied' };
  const keyRes = await apiGet<{ publicKey?: string }>('/api/push/public-key');
  if (!keyRes.ok || !keyRes.data.publicKey) return { ok: false, code: keyRes.ok || keyRes.error.status === 503 ? 'not_configured' : 'network' };
  let sub: PushSubscription;
  try {
    const reg = await getRegistration();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(keyRes.data.publicKey) });
  } catch {
    return { ok: false, code: 'subscribe_failed' };
  }
  const json = sub.toJSON();
  const res = await apiPost<{ unsubscribeSecret?: string }>(`/api/guardians/invite/${encodeURIComponent(token)}/accept`, {
    subscription: { endpoint: json.endpoint, keys: json.keys },
    ...(label.trim() ? { label: label.trim() } : {}),
  });
  if (!res.ok) {
    await sub.unsubscribe().catch(() => undefined);
    return { ok: false, code: res.error.kind === 'network' ? 'network' : 'invite_invalid' };
  }
  try {
    localStorage.setItem(secretKey(token), JSON.stringify({ endpoint: json.endpoint, secret: res.data.unsubscribeSecret }));
  } catch {
    // Storage unavailable: the guardian can still turn alerts off in browser settings.
  }
  return { ok: true };
}

/** Stops alerts for this device. */
export async function disableGuardianAlerts(token: string): Promise<boolean> {
  const stored = storedUnsubscribe(token);
  if (!stored) return false;
  const res = await apiPost('/api/guardians/unsubscribe', { endpoint: stored.endpoint, secret: stored.secret });
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    // ignore
  }
  if (res.ok) localStorage.removeItem(secretKey(token));
  return res.ok;
}

/** Self-test: shows a local notification only. Nothing is sent to the server. */
export async function showTestAlert(): Promise<boolean> {
  try {
    if (Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission !== 'granted') return false;
    const reg = await getRegistration();
    await reg.showNotification('SHEGUARD test alert', {
      body: 'This is only a test. Alerts will look like this.',
      icon: '/icons/icon-192.png',
      tag: 'sheguard-test',
    });
    return true;
  } catch {
    return false;
  }
}
