import { createHmac, timingSafeEqual } from 'node:crypto';

/** Signed download links live for 5 minutes. */
export const ATTACHMENT_URL_TTL_SECONDS = 300;

/** ATTACHMENT_SIGNING_KEY, falling back to SESSION_SECRET. Null when neither is set. */
export function signingKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const k = env.ATTACHMENT_SIGNING_KEY?.trim() || env.SESSION_SECRET?.trim();
  return k || null;
}

function mac(key: string, attachmentId: string, userId: string, exp: number): string {
  return createHmac('sha256', key).update(`attachment:${attachmentId}:${userId}:${exp}`).digest('base64url');
}

/** Token format: `<expiresAtUnixSeconds>.<hmac>`. Bound to one attachment and one user. */
export function signAttachmentToken(
  key: string,
  attachmentId: string,
  userId: string,
  nowMs: number = Date.now(),
  ttlSeconds: number = ATTACHMENT_URL_TTL_SECONDS,
): { token: string; expiresAt: Date } {
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  return { token: `${exp}.${mac(key, attachmentId, userId, exp)}`, expiresAt: new Date(exp * 1000) };
}

export function verifyAttachmentToken(
  key: string,
  token: unknown,
  attachmentId: string,
  userId: string,
  nowMs: number = Date.now(),
): boolean {
  if (typeof token !== 'string' || token.length > 200) return false;
  const [expStr, sig, ...rest] = token.split('.');
  if (!expStr || !sig || rest.length > 0 || !/^\d{1,12}$/.test(expStr)) return false;
  const exp = Number(expStr);
  const expected = Buffer.from(mac(key, attachmentId, userId, exp));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  return Math.floor(nowMs / 1000) <= exp;
}
