import type { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { guardianLinks, notificationDeliveries, pushSubscriptions, trustedContacts } from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import { encryptField, randomToken } from '../crypto.js';
import { getApiDb } from '../db.js';
import { authorize, idParam, invalid, notFound } from '../ownedRoute.js';
import { isAllowedPushEndpoint } from '../providers/notification.js';
import { rateLimit } from '../rateLimit.js';
import { parseBody } from '../validation/index.js';
import {
  INVITE_TTL_MS,
  authAad,
  endpointAad,
  endpointHash,
  findLinkByToken,
  inviteStateOf,
  inviteTokenHash,
  p256dhAad,
  secretHash,
} from './links.js';

const MAX_ACTIVE_LINKS = 25;

function firstName(raw: string | undefined | null): string | null {
  const n = (raw ?? '').trim().split(/\s+/)[0]?.slice(0, 30) ?? '';
  return n || null;
}

const inviteSchema = z.object({
  contactId: z.uuid().optional(),
  ownerName: z.string().max(80).optional(),
});

/** POST /api/guardians/invites: single-use invite link, valid 7 days. Only the token hash is stored. */
export async function createInviteHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const parsed = parseBody(inviteSchema, req.body ?? {});
  if (!parsed.ok) return invalid(res, parsed.errors);
  const { contactId, ownerName } = parsed.data;
  if (contactId) {
    const [c] = await ctx.db
      .select({ id: trustedContacts.id })
      .from(trustedContacts)
      .where(and(eq(trustedContacts.id, contactId), eq(trustedContacts.userId, ctx.user.id)));
    if (!c) return invalid(res, { contactId: 'unknown_contact' });
  }
  const [{ n } = { n: 0 }] = await ctx.db
    .select({ n: count() })
    .from(guardianLinks)
    .where(and(eq(guardianLinks.userId, ctx.user.id), isNull(guardianLinks.revokedAt)));
  if (n >= MAX_ACTIVE_LINKS) {
    res.status(409).json({ error: 'too_many_guardians' });
    return;
  }
  // A new invite for the same contact replaces any still-unused invite for it.
  if (contactId) {
    await ctx.db
      .update(guardianLinks)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(guardianLinks.userId, ctx.user.id),
          eq(guardianLinks.trustedContactId, contactId),
          isNull(guardianLinks.acceptedAt),
          isNull(guardianLinks.revokedAt),
        ),
      );
  }
  const token = randomToken(24);
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const [row] = await ctx.db
    .insert(guardianLinks)
    .values({
      userId: ctx.user.id,
      trustedContactId: contactId ?? null,
      inviteTokenHash: inviteTokenHash(token),
      inviteExpiresAt: expiresAt,
      ownerName: firstName(ownerName),
    })
    .returning();
  await writeAuditLog(ctx.user.id, 'guardian.invite', 'guardian_link', row!.id, {}, ctx.db);
  const origin = typeof req.headers.origin === 'string' && req.headers.origin !== 'null' ? req.headers.origin : '';
  res.status(201).json({ id: row!.id, inviteUrl: `${origin}/guardian/${token}`, expiresAt: expiresAt.toISOString() });
}

/** GET /api/guardians: the signed-in user's own guardians. */
export async function listGuardiansHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const links = await ctx.db
    .select()
    .from(guardianLinks)
    .where(and(eq(guardianLinks.userId, ctx.user.id), isNull(guardianLinks.revokedAt)))
    .orderBy(desc(guardianLinks.createdAt));
  const ids = links.map((l) => l.id);
  const devices = ids.length
    ? await ctx.db
        .select({ linkId: pushSubscriptions.guardianLinkId, n: count() })
        .from(pushSubscriptions)
        .where(inArray(pushSubscriptions.guardianLinkId, ids))
        .groupBy(pushSubscriptions.guardianLinkId)
    : [];
  const lastAlerts = ids.length
    ? await ctx.db
        .select({
          linkId: notificationDeliveries.guardianLinkId,
          status: notificationDeliveries.status,
          at: notificationDeliveries.updatedAt,
        })
        .from(notificationDeliveries)
        .where(inArray(notificationDeliveries.guardianLinkId, ids))
        .orderBy(desc(notificationDeliveries.updatedAt))
    : [];
  const now = new Date();
  res.json({
    guardians: links.map((l) => {
      const last = lastAlerts.find((a) => a.linkId === l.id);
      return {
        id: l.id,
        contactId: l.trustedContactId,
        label: l.guardianLabel,
        accepted: l.acceptedAt !== null,
        expired: l.acceptedAt === null && l.inviteExpiresAt.getTime() <= now.getTime(),
        devices: devices.find((d) => d.linkId === l.id)?.n ?? 0,
        lastAlertStatus: last?.status ?? null,
        lastAlertAt: last ? last.at.toISOString() : null,
        createdAt: l.createdAt.toISOString(),
      };
    }),
  });
}

/** DELETE /api/guardians/:id: revokes the link and removes its devices. */
export async function revokeGuardianHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const [row] = await ctx.db
    .update(guardianLinks)
    .set({ revokedAt: new Date() })
    .where(and(eq(guardianLinks.id, id), eq(guardianLinks.userId, ctx.user.id), isNull(guardianLinks.revokedAt)))
    .returning({ id: guardianLinks.id });
  if (!row) return notFound(res);
  await ctx.db.delete(pushSubscriptions).where(eq(pushSubscriptions.guardianLinkId, id));
  await writeAuditLog(ctx.user.id, 'guardian.revoke', 'guardian_link', id, {}, ctx.db);
  res.json({ ok: true });
}

async function publicLimit(req: Request, res: Response): Promise<Awaited<ReturnType<typeof getApiDb>> | null> {
  res.setHeader('Cache-Control', 'no-store');
  const db = await getApiDb();
  const limit = await rateLimit(req, 'guardianPublic', db);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({ error: 'rate_limited' });
    return null;
  }
  return db;
}

const tokenSchema = z.string().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/);

/** GET /api/guardians/invite/:token (public): whether the invite is usable and the owner's first name. */
export async function inviteInfoHandler(req: Request, res: Response): Promise<void> {
  const db = await publicLimit(req, res);
  if (!db) return;
  const token = tokenSchema.safeParse(req.params.token);
  if (!token.success) {
    res.json({ valid: false, reason: 'unknown' });
    return;
  }
  const link = await findLinkByToken(db, token.data);
  const state = inviteStateOf(link);
  res.json(state === 'valid' ? { valid: true, ownerName: link!.ownerName } : { valid: false, reason: state });
}

const acceptSchema = z.object({
  subscription: z.object({
    endpoint: z.string().max(2048),
    keys: z.object({ p256dh: z.string().min(8).max(256), auth: z.string().min(8).max(128) }),
  }),
  label: z.string().max(60).optional(),
});

/** POST /api/guardians/invite/:token/accept (public): stores the push subscription and consumes the invite. */
export async function acceptInviteHandler(req: Request, res: Response): Promise<void> {
  const db = await publicLimit(req, res);
  if (!db) return;
  const token = tokenSchema.safeParse(req.params.token);
  if (!token.success) {
    res.status(404).json({ error: 'invalid_invite', reason: 'unknown' });
    return;
  }
  const parsed = parseBody(acceptSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const { subscription, label } = parsed.data;
  if (!isAllowedPushEndpoint(subscription.endpoint)) return invalid(res, { 'subscription.endpoint': 'invalid_value' });
  const link = await findLinkByToken(db, token.data);
  const state = inviteStateOf(link);
  if (state !== 'valid' || !link) {
    res.status(state === 'unknown' ? 404 : 410).json({ error: 'invalid_invite', reason: state });
    return;
  }
  // Consume the invite atomically: only one request can flip accepted_at from null.
  const consumed = await db
    .update(guardianLinks)
    .set({ acceptedAt: new Date() })
    .where(
      and(
        eq(guardianLinks.id, link.id),
        isNull(guardianLinks.acceptedAt),
        isNull(guardianLinks.revokedAt),
        sql`${guardianLinks.inviteExpiresAt} > now()`,
      ),
    )
    .returning({ id: guardianLinks.id });
  if (consumed.length === 0) {
    res.status(410).json({ error: 'invalid_invite', reason: 'used' });
    return;
  }
  let guardianLabel = firstName(label) ? (label ?? '').trim().slice(0, 60) : null;
  if (link.trustedContactId) {
    const [c] = await db
      .select({ name: trustedContacts.name })
      .from(trustedContacts)
      .where(eq(trustedContacts.id, link.trustedContactId));
    if (c) guardianLabel = c.name;
  }
  guardianLabel ||= 'Guardian';
  const secret = randomToken(24);
  // The same browser endpoint can only belong to one guardian link; re-linking moves it.
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpointHash, endpointHash(subscription.endpoint)));
  await db.insert(pushSubscriptions).values({
    guardianLinkId: link.id,
    endpointHash: endpointHash(subscription.endpoint),
    endpointEnc: encryptField(subscription.endpoint, endpointAad(link.id)),
    p256dhEnc: encryptField(subscription.keys.p256dh, p256dhAad(link.id)),
    authEnc: encryptField(subscription.keys.auth, authAad(link.id)),
    secretHash: secretHash(secret),
    userAgent: String(req.headers['user-agent'] ?? '').slice(0, 120) || null,
  });
  await db.update(guardianLinks).set({ guardianLabel }).where(eq(guardianLinks.id, link.id));
  await writeAuditLog(link.userId, 'guardian.accept', 'guardian_link', link.id, {}, db);
  res.status(201).json({ ok: true, ownerName: link.ownerName, unsubscribeSecret: secret });
}

const unsubscribeSchema = z.object({
  endpoint: z.string().max(2048),
  secret: z.string().min(8).max(128),
});

function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** POST /api/guardians/unsubscribe (public): the guardian stops alerts using the secret issued at accept time. */
export async function unsubscribeHandler(req: Request, res: Response): Promise<void> {
  const db = await publicLimit(req, res);
  if (!db) return;
  const parsed = parseBody(unsubscribeSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const [sub] = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.endpointHash, endpointHash(parsed.data.endpoint)));
  if (!sub || !safeEqualHex(sub.secretHash, secretHash(parsed.data.secret))) return notFound(res);
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
  res.json({ ok: true });
}

/** GET /api/push/public-key: the VAPID public key (not a secret). */
export function publicKeyHandler(_req: Request, res: Response): void {
  const key = process.env.VAPID_PUBLIC_KEY?.trim();
  if (!key || !process.env.VAPID_PRIVATE_KEY?.trim()) {
    res.status(503).json({ error: 'push_not_configured' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json({ publicKey: key });
}
