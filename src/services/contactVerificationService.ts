import { apiPost } from './apiClient';
import { getServerId, processQueue } from './syncService';
export type VerifyResult = { ok: true } | { ok: false; code: string };
async function serverId(localId: string): Promise<string | null> {
  await processQueue({ force: true }).catch(() => undefined);
  return (await getServerId('contact', localId))?.serverId ?? null;
}
/** Ask the server to text a 6-digit code to the contact's number. Requires sign-in and a configured provider. */
export async function requestContactVerification(localId: string): Promise<VerifyResult> {
  const id = await serverId(localId);
  if (!id) return { ok: false, code: 'not_synced' };
  const res = await apiPost(`/api/contacts/${encodeURIComponent(id)}/verify/request`, { channel: 'sms' });
  return res.ok ? { ok: true } : { ok: false, code: res.error.code };
}
/** Confirm the code the contact read out. */
export async function confirmContactVerification(localId: string, code: string): Promise<VerifyResult> {
  const id = await serverId(localId);
  if (!id) return { ok: false, code: 'not_synced' };
  const res = await apiPost(`/api/contacts/${encodeURIComponent(id)}/verify/confirm`, { code: code.trim() });
  return res.ok ? { ok: true } : { ok: false, code: res.error.code };
}
