import type { Request, Response } from 'express';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { attachments, incidents } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { getApiDb, type Db } from '../db.ts';
import { authorize, idParam, notFound } from '../ownedRoute.ts';
import { rateLimit } from '../rateLimit.ts';
import { createStorage, type BlobStorage } from '../providers/storage.ts';
import { signAttachmentToken, signingKey, verifyAttachmentToken, ATTACHMENT_URL_TTL_SECONDS } from './attachmentToken.ts';
import { detectImageType, IMAGE_EXT, stripImageMetadata } from './imageMeta.ts';

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_INCIDENT = 10;

type Row = typeof attachments.$inferSelect;
const view = (r: Row) => ({ id: r.id, incidentId: r.incidentId, contentType: r.contentType, sizeBytes: r.sizeBytes, metadataStripped: r.stripMetadata });

async function ownedIncident(db: Db, userId: string, incidentId: string) {
  const [row] = await db
    .select({ id: incidents.id })
    .from(incidents)
    .where(and(eq(incidents.id, incidentId), eq(incidents.userId, userId)));
  return row ?? null;
}

async function ownedAttachment(db: Db, userId: string, incidentId: string, attId: string) {
  const [row] = await db
    .select({ att: attachments })
    .from(attachments)
    .innerJoin(incidents, eq(incidents.id, attachments.incidentId))
    .where(and(eq(attachments.id, attId), eq(attachments.incidentId, incidentId), eq(incidents.userId, userId)));
  return row?.att ?? null;
}

function storageOrFail(res: Response): BlobStorage | null {
  const storage = createStorage();
  if (!storage.configured) {
    res.status(503).json({ error: 'storage_not_configured' });
    return null;
  }
  return storage;
}

/**
 * Reads the raw request body up to `max` bytes. Returns null when the limit is exceeded. An oversize
 * body is drained (not buffered) before answering so the client sees the 413 instead of a broken pipe.
 */
function readBody(req: Request, max: number): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let over = false;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (over || size > max) {
        over = true;
        chunks.length = 0;
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** POST /api/incidents/:id/attachments. Body: the raw image bytes (JPEG, PNG or WebP). */
export async function uploadAttachmentHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const incidentId = idParam(req, res);
  if (!incidentId) return;
  if (!(await ownedIncident(ctx.db, ctx.user.id, incidentId))) return notFound(res);
  const storage = storageOrFail(res);
  if (!storage) return;

  const [{ n } = { n: 0 }] = await ctx.db
    .select({ n: sql<number>`count(*)::int` })
    .from(attachments)
    .where(eq(attachments.incidentId, incidentId));
  if (n >= MAX_ATTACHMENTS_PER_INCIDENT) {
    res.status(409).json({ error: 'attachment_limit_reached', max: MAX_ATTACHMENTS_PER_INCIDENT });
    return;
  }

  const body = await readBody(req, MAX_ATTACHMENT_BYTES);
  if (!body) {
    res.status(413).json({ error: 'payload_too_large', maxBytes: MAX_ATTACHMENT_BYTES });
    return;
  }
  // The declared Content-Type is ignored; the real type comes from the magic bytes.
  const type = Buffer.isBuffer(body) ? detectImageType(body) : null;
  if (!type) {
    res.status(415).json({ error: 'unsupported_media_type', allowed: Object.keys(IMAGE_EXT) });
    return;
  }
  const stripped = stripImageMetadata(body, type);
  if (!stripped) {
    res.status(400).json({ error: 'invalid_image' });
    return;
  }

  const put = await storage.put(stripped.data, type, IMAGE_EXT[type]);
  if (put.status !== 'stored') {
    res.status(put.status === 'not_configured' ? 503 : 502).json({ error: put.status === 'not_configured' ? 'storage_not_configured' : 'storage_failed' });
    return;
  }

  const inserted = await ctx.db.transaction(async (tx) => {
    // Lock the incident so concurrent uploads cannot exceed the cap.
    await tx.select({ id: incidents.id }).from(incidents).where(eq(incidents.id, incidentId)).for('update');
    const [{ n: count } = { n: 0 }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(attachments)
      .where(eq(attachments.incidentId, incidentId));
    if (count >= MAX_ATTACHMENTS_PER_INCIDENT) return null;
    const [r] = await tx
      .insert(attachments)
      .values({ incidentId, blobKey: put.key, contentType: type, sizeBytes: stripped.data.length, stripMetadata: true })
      .returning();
    return r!;
  });
  if (!inserted) {
    await storage.delete(put.key);
    res.status(409).json({ error: 'attachment_limit_reached', max: MAX_ATTACHMENTS_PER_INCIDENT });
    return;
  }
  await writeAuditLog(ctx.user.id, 'attachment.create', 'attachment', inserted.id, {}, ctx.db);
  const out: Record<string, unknown> = { attachment: view(inserted) };
  if (stripped.removed.length > 0) {
    out.metadataWarning = `Embedded metadata (${stripped.removed.join(', ')}), which can include location, was found and removed before storing.`;
  }
  res.status(201).json(out);
}

/** GET /api/incidents/:id/attachments */
export async function listAttachmentsHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const incidentId = idParam(req, res);
  if (!incidentId) return;
  if (!(await ownedIncident(ctx.db, ctx.user.id, incidentId))) return notFound(res);
  const rows = await ctx.db.select().from(attachments).where(eq(attachments.incidentId, incidentId));
  res.json({ attachments: rows.map(view) });
}

async function sendBlob(res: Response, storage: BlobStorage, row: Row, db: Db, actorId: string): Promise<void> {
  const got = await storage.get(row.blobKey);
  if (got.status === 'not_found') return notFound(res);
  if (got.status === 'not_configured') {
    res.status(503).json({ error: 'storage_not_configured' });
    return;
  }
  if (got.status !== 'ok') {
    res.status(502).json({ error: 'storage_failed' });
    return;
  }
  // Requirement 7.10: reading an attachment is a sensitive action. No content or key is recorded.
  await writeAuditLog(actorId, 'attachment.read', 'attachment', row.id, { result: 'success' }, db);
  const ext = row.contentType === 'image/png' ? 'png' : row.contentType === 'image/webp' ? 'webp' : 'jpg';
  res.setHeader('Content-Type', row.contentType);
  res.setHeader('Content-Length', String(got.data.length));
  res.setHeader('Content-Disposition', `attachment; filename="attachment-${row.id}.${ext}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).end(got.data);
}

/** GET /api/incidents/:id/attachments/:attId: session required, streams the file. */
export async function downloadAttachmentHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const incidentId = idParam(req, res);
  const attId = incidentId ? idParam(req, res, 'attId') : null;
  if (!incidentId || !attId) return;
  const row = await ownedAttachment(ctx.db, ctx.user.id, incidentId, attId);
  if (!row) return notFound(res);
  const storage = storageOrFail(res);
  if (!storage) return;
  await sendBlob(res, storage, row, ctx.db, ctx.user.id);
}

/** GET /api/incidents/:id/attachments/:attId/url: session required, returns a 5-minute signed link. */
export async function attachmentUrlHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const incidentId = idParam(req, res);
  const attId = incidentId ? idParam(req, res, 'attId') : null;
  if (!incidentId || !attId) return;
  const row = await ownedAttachment(ctx.db, ctx.user.id, incidentId, attId);
  if (!row) return notFound(res);
  const key = signingKey();
  if (!key) {
    res.status(503).json({ error: 'signing_not_configured' });
    return;
  }
  const { token, expiresAt } = signAttachmentToken(key, row.id, ctx.user.id);
  res.json({
    url: `/api/incidents/${incidentId}/attachments/${row.id}/file?token=${encodeURIComponent(token)}`,
    expiresAt: expiresAt.toISOString(),
    expiresInSeconds: ATTACHMENT_URL_TTL_SECONDS,
  });
}

/** GET /api/incidents/:id/attachments/:attId/file?token=...: authorised by the HMAC token alone. */
export async function signedFileHandler(req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const incidentId = idParam(req, res);
  const attId = incidentId ? idParam(req, res, 'attId') : null;
  if (!incidentId || !attId) return;
  const db = await getApiDb();
  const limit = await rateLimit(req, 'default', db);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({ error: 'rate_limited' });
    return;
  }
  const key = signingKey();
  if (!key) {
    res.status(503).json({ error: 'signing_not_configured' });
    return;
  }
  const [found] = await db
    .select({ att: attachments, userId: incidents.userId })
    .from(attachments)
    .innerJoin(incidents, eq(incidents.id, attachments.incidentId))
    .where(and(eq(attachments.id, attId), eq(attachments.incidentId, incidentId)));
  // Same response for unknown attachment and bad/expired token, so ids cannot be probed.
  if (!found || !verifyAttachmentToken(key, req.query.token, attId, found.userId)) {
    res.status(403).json({ error: 'invalid_or_expired_token' });
    return;
  }
  const storage = storageOrFail(res);
  if (!storage) return;
  await sendBlob(res, storage, found.att, db, found.userId);
}

/** DELETE /api/incidents/:id/attachments/:attId */
export async function deleteAttachmentHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const incidentId = idParam(req, res);
  const attId = incidentId ? idParam(req, res, 'attId') : null;
  if (!incidentId || !attId) return;
  const row = await ownedAttachment(ctx.db, ctx.user.id, incidentId, attId);
  if (!row) return notFound(res);
  const storage = storageOrFail(res);
  if (!storage) return;
  if (!(await storage.delete(row.blobKey))) {
    res.status(502).json({ error: 'storage_failed' });
    return;
  }
  await ctx.db.delete(attachments).where(eq(attachments.id, row.id));
  await writeAuditLog(ctx.user.id, 'attachment.delete', 'attachment', row.id, {}, ctx.db);
  res.status(204).end();
}

/** Blob keys of every attachment under the given incidents (used before cascading deletes). */
export async function blobKeysForIncidents(db: Db, incidentIds: string[]): Promise<string[]> {
  if (incidentIds.length === 0) return [];
  const rows = await db.select({ k: attachments.blobKey }).from(attachments).where(inArray(attachments.incidentId, incidentIds));
  return rows.map((r) => r.k);
}

export async function blobKeysForUser(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ k: attachments.blobKey })
    .from(attachments)
    .innerJoin(incidents, eq(incidents.id, attachments.incidentId))
    .where(eq(incidents.userId, userId));
  return rows.map((r) => r.k);
}

/** Deletes blobs; returns how many could not be deleted. Skips when there is nothing to delete. */
export async function deleteBlobs(keys: string[]): Promise<number> {
  if (keys.length === 0) return 0;
  const storage = createStorage();
  let failed = 0;
  for (const k of keys) if (!(await storage.delete(k))) failed++;
  return failed;
}
