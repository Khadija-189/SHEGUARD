import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { notificationDeliveries, pushSubscriptions } from '../../../db/schema.js';
import type { Db } from '../db.js';
import type { PushProvider } from '../providers/notification.js';
import { activeGuardianTargets } from './links.js';

export interface GuardianAlertInput {
  eventId: string;
  userId: string;
  /** When the user pressed SOS: the server's creation time, or the device time for an alert queued offline. */
  createdAt: Date;
  lat: number | null;
  lng: number | null;
  /** Account display name; falls back to the name given on the invite, then "a SHEGUARD user". */
  senderName?: string | null;
  /** Relative path of the guardian live page, e.g. /alert/<token>. */
  alertPath?: string | null;
  /** True when the alert was sent noticeably later than it was triggered (no signal at the time). */
  delayed?: boolean;
  /** 'safe' sends the "is safe now" follow-up instead of the SOS alert. */
  kind?: 'sos' | 'safe';
}
export interface GuardianAlertResult {
  guardianLinkId: string;
  label: string;
  /** 'sent_to_provider' = the push service accepted it (never "delivered": browsers give no receipt). */
  status: 'sent_to_provider' | 'failed';
}

function utcHhmm(d: Date): string {
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}

/** Title and body of a guardian push. The service worker re-renders delayed times in the guardian's own time zone. */
export function guardianMessage(name: string, input: Pick<GuardianAlertInput, 'createdAt' | 'delayed' | 'kind'> & { hasMap: boolean }): { title: string; body: string } {
  if (input.kind === 'safe') {
    return { title: `${name} is safe now`, body: `${name} is safe now. The SOS alert was cancelled.` };
  }
  const title = input.delayed ? `SOS from ${name} (sent at ${utcHhmm(input.createdAt)} – delayed, no signal)` : `SOS from ${name}`;
  const body = input.hasMap ? 'I need help. Tap to see my live location.' : 'I need help. My location is unavailable, please call me.';
  return { title, body };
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
  options: { onlyLinkIds?: ReadonlySet<string>; recordDeliveries?: boolean } = {},
): Promise<GuardianAlertResult[]> {
  const recordDeliveries = options.recordDeliveries !== false;
  const guardians = (await activeGuardianTargets(db, input.userId)).filter(
    (g) => !skipLinkIds.has(g.link.id) && (!options.onlyLinkIds || options.onlyLinkIds.has(g.link.id)),
  );
  const mapUrl = mapUrlFor(input.lat, input.lng);
  const results: GuardianAlertResult[] = [];
  const gone: string[] = [];
  for (const { link, targets } of guardians) {
    const label = link.guardianLabel ?? 'Guardian';
    const name = input.senderName?.trim() || link.ownerName || 'a SHEGUARD user';
    const { title, body } = guardianMessage(name, { ...input, hasMap: mapUrl !== null });
    for (const t of targets) {
      const r = await provider.send(
        { endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth },
        {
          title,
          body,
          data: {
            mapUrl,
            time: input.createdAt.toISOString(),
            eventId: input.eventId,
            alertUrl: input.alertPath ?? null,
            sender: name,
            delayed: input.delayed === true,
            kind: input.kind ?? 'sos',
          },
        },
      );
      const status = r.status === 'accepted' ? 'sent_to_provider' : 'failed';
      if (recordDeliveries) {
        await db.insert(notificationDeliveries).values({
          emergencyEventId: input.eventId,
          guardianLinkId: link.id,
          channel: 'push',
          providerMessageId: `push:${randomUUID()}`,
          status,
        });
      }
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
