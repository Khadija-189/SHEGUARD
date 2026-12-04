import { and, eq, inArray, isNull } from 'drizzle-orm';
import { guardianLinks, pushSubscriptions } from '../../../db/schema.js';
import { decryptField, sha256Hex } from '../crypto.js';
import type { Db } from '../db.js';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function inviteTokenHash(token: string): string {
  return sha256Hex(`guardian-invite:v1:${token}`);
}
export function endpointHash(endpoint: string): string {
  return sha256Hex(`push-endpoint:v1:${endpoint}`);
}
export function secretHash(secret: string): string {
  return sha256Hex(`push-secret:v1:${secret}`);
}
export const endpointAad = (linkId: string) => `push_subscriptions.endpoint_enc:${linkId}`;
export const p256dhAad = (linkId: string) => `push_subscriptions.p256dh_enc:${linkId}`;
export const authAad = (linkId: string) => `push_subscriptions.auth_enc:${linkId}`;

export type InviteState = 'valid' | 'unknown' | 'expired' | 'used' | 'revoked';
export type GuardianLinkRow = typeof guardianLinks.$inferSelect;

export function inviteStateOf(link: GuardianLinkRow | undefined, now: Date = new Date()): InviteState {
  if (!link) return 'unknown';
  if (link.revokedAt) return 'revoked';
  if (link.acceptedAt) return 'used';
  if (link.inviteExpiresAt.getTime() <= now.getTime()) return 'expired';
  return 'valid';
}

export async function findLinkByToken(db: Db, token: string): Promise<GuardianLinkRow | undefined> {
  const [link] = await db.select().from(guardianLinks).where(eq(guardianLinks.inviteTokenHash, inviteTokenHash(token)));
  return link;
}

export interface DecryptedTarget {
  subscriptionId: string;
  guardianLinkId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Accepted, non-revoked guardians of a user with their decrypted devices. Undecryptable rows are skipped. */
export async function activeGuardianTargets(
  db: Db,
  userId: string,
): Promise<{ link: GuardianLinkRow; targets: DecryptedTarget[] }[]> {
  const links = await db
    .select()
    .from(guardianLinks)
    .where(and(eq(guardianLinks.userId, userId), isNull(guardianLinks.revokedAt)));
  const accepted = links.filter((l) => l.acceptedAt);
  if (accepted.length === 0) return [];
  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.guardianLinkId, accepted.map((l) => l.id)));
  return accepted.map((link) => ({
    link,
    targets: subs
      .filter((s) => s.guardianLinkId === link.id)
      .flatMap((s) => {
        try {
          return [
            {
              subscriptionId: s.id,
              guardianLinkId: link.id,
              endpoint: decryptField(s.endpointEnc, endpointAad(link.id)),
              p256dh: decryptField(s.p256dhEnc, p256dhAad(link.id)),
              auth: decryptField(s.authEnc, authAad(link.id)),
            },
          ];
        } catch {
          return [];
        }
      }),
  }));
}
