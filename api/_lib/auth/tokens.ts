import { randomToken } from '../crypto.js';
import { isProduction, hashToken } from '../session.js';
import { getEmailProvider, type EmailSendResult } from '../providers/email.js';
import type { Db } from '../db.js';
import { emailVerificationTokens, passwordResetTokens } from '../../../db/schema.js';
export const RESET_TTL_MS = 60 * 60 * 1000;
export const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
/** Public site origin used to build links in emails. */
export function siteUrl(): string {
  return (process.env.SITE_URL?.trim() || 'http://localhost:5173').replace(/\/+$/, '');
}
type Kind = 'reset' | 'verify';
/** Creates a token, stores only its SHA-256 hash, and returns the raw token. */
export async function issueToken(kind: Kind, userId: string, db: Db, now = new Date()): Promise<string> {
  const token = randomToken(32);
  const table = kind === 'reset' ? passwordResetTokens : emailVerificationTokens;
  const ttl = kind === 'reset' ? RESET_TTL_MS : VERIFY_TTL_MS;
  await db.insert(table).values({ userId, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + ttl) });
  return token;
}
/**
 * Emails the link when a provider is configured. Without one nothing is sent. For local development
 * only (NODE_ENV !== 'production' and EMAIL_DEV_LOG_LINKS=true) the link is printed to the server console.
 */
export async function deliverLink(kind: Kind, to: string, token: string): Promise<EmailSendResult> {
  const path = kind === 'reset' ? '/reset-password' : '/verify-email';
  const link = `${siteUrl()}${path}?token=${encodeURIComponent(token)}`;
  const provider = getEmailProvider();
  if (!provider.configured) {
    if (!isProduction() && process.env.EMAIL_DEV_LOG_LINKS === 'true') {
      // eslint-disable-next-line no-console -- explicit opt-in dev-only logging (EMAIL_DEV_LOG_LINKS)
      console.log(`[dev email] ${kind} link for ${to}: ${link}`);
    }
    return { status: 'not_configured' };
  }
  const reset = kind === 'reset';
  const subject = reset ? 'Reset your SHEGUARD password' : 'Verify your SHEGUARD email';
  const mins = reset ? 'This link works once and expires in 60 minutes.' : 'This link works once and expires in 24 hours.';
  const lead = reset ? 'Use this link to choose a new password.' : 'Use this link to verify your email address.';
  const ignore = 'If you did not ask for this, you can ignore this email.';
  return provider.send({
    to,
    subject,
    text: `${lead}\n\n${link}\n\n${mins} ${ignore}`,
    html: `<p>${lead}</p><p><a href="${link}">${link}</a></p><p>${mins} ${ignore}</p>`,
  });
}
