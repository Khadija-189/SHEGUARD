import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { notificationDeliveries, pushSubscriptions } from '../../../db/schema.js';
import type { Db } from '../db.js';
import type { PushProvider } from '../providers/notification.js';
import { activeGuardianTargets } from './links.js';

export interface GuardianAlertInput {
  eventId: string;
  userId: string;
  createdAt: Date;
  lat: number | null;
  lng: number | null;
}
export interface GuardianAlertResult {
  guardianLinkId: string;
  label: string;
  /** 'sent_to_provider' = the push service accepted it (never "delivered": browsers give no receipt). */
  status: 'sent_to_provider' | 'failed';
}

export function mapUrlFor(lat: number | null, lng: number | null): string | null {
  return lat !== null && lng !== null ? `https://www.google.com/maps?q=${lat},${lng}` : null;
}

/**
 * Sends a Web Push to every device of every accepted, non-revoked guardian and records one delivery row
 * per device. Subscriptions the push service reports as gone (404/410) are removed.
 */
export async function sendGuardianAlerts(
  db: Db,
  provider: PushProvider,
  input: GuardianAlertInput,
  skipLinkIds: ReadonlySet<string> = new Set(),
): Promise<GuardianAlertResult[]> {
  const guardians = (await activeGuardianTargets(db, input.userId)).filter((g) => !skipLinkIds.has(g.link.id));
  const mapUrl = mapUrlFor(input.lat, input.lng);
  const results: GuardianAlertResult[] = [];
  const gone: string[] = [];
  for (const { link, targets } of guardians) {
    const label = link.guardianLabel ?? 'Guardian';
    for (const t of targets) {
      const r = await provider.send(
        { endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth },
        {
          title: `SOS from ${link.ownerName ?? 'a SHEGUARD user'}`,
          body: mapUrl ? 'I need help. Tap to see my location.' : 'I need help. My location is unavailable, please call me.',
          data: { mapUrl, time: input.createdAt.toISOString(), eventId: input.eventId },
        },
      );
      const status = r.status === 'accepted' ? 'sent_to_provider' : 'failed';
      await db.insert(notificationDeliveries).values({
        emergencyEventId: input.eventId,
        guardianLinkId: link.id,
        channel: 'push',
        providerMessageId: `push:${randomUUID()}`,
        status,
      });
      if (r.status === 'gone') gone.push(t.subscriptionId);
      else if (status === 'sent_to_provider') {
        await db.update(pushSubscriptions).set({ lastSuccessAt: new Date(), failureCount: 0 }).where(eq(pushSubscriptions.id, t.subscriptionId));
      } else {
        await db
          .update(pushSubscriptions)
          .set({ lastFailureAt: new Date(), failureCount: sql`${pushSubscriptions.failureCount} + 1` })
          .where(eq(pushSubscriptions.id, t.subscriptionId));
      }
      results.push({ guardianLinkId: link.id, label, status });
    }
  }
  if (gone.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone));
  return results;
}
