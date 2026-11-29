import type { Request, Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { consentRecords } from '../../../db/schema.js';
import type { Db } from '../db.js';
import { authorize } from '../ownedRoute.js';
import { detectImageType, IMAGE_EXT, stripImageMetadata } from '../incidents/imageMeta.js';
import { createVisionProvider, type VisionProvider } from '../providers/vision.js';
/** 4 MB: stays under Vercel's ~4.5 MB request body limit for serverless functions. */
export const MAX_VISION_BYTES = 4 * 1024 * 1024;
export const MAX_QUESTION_CHARS = 500;
/** The optional question travels in this header, URL-encoded (headers are ASCII only). */
export const QUESTION_HEADER = 'x-vision-question';
export async function hasImageAnalysisConsent(db: Db, userId: string): Promise<boolean> {
  const [latest] = await db
    .select({ state: consentRecords.state })
    .from(consentRecords)
    .where(and(eq(consentRecords.userId, userId), eq(consentRecords.purpose, 'image_analysis')))
    .orderBy(desc(consentRecords.createdAt))
    .limit(1);
  return latest?.state === 'granted';
}
/** Reads the raw body up to `max` bytes; returns null when exceeded (the rest is drained, not buffered). */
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
function readQuestion(req: Request): string | null | undefined {
  const raw = req.headers[QUESTION_HEADER];
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  // Control characters are not valid in a question.
  // eslint-disable-next-line no-control-regex
  if (decoded.length > MAX_QUESTION_CHARS || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(decoded)) return null;
  return decoded.trim() || undefined;
}
/**
 * POST /api/vision/analyze. Body: the raw image bytes (JPEG, PNG or WebP, <= 4 MB). Optional header
 * `X-Vision-Question` (URL-encoded, <= 500 chars). Nothing is stored: the bytes live in memory for the
 * duration of the request only and are never logged.
 */
export function analyzeHandler(getProvider: () => VisionProvider = () => createVisionProvider()) {
  return async (req: Request, res: Response): Promise<void> => {
    const ctx = await authorize(req, res, { write: true, route: 'vision' });
    if (!ctx) return;
    if (!(await hasImageAnalysisConsent(ctx.db, ctx.user.id))) {
      res.status(403).json({ error: 'consent_required', purpose: 'image_analysis' });
      return;
    }
    const provider = getProvider();
    if (!provider.configured) {
      res.status(503).json({ error: 'vision_not_configured' });
      return;
    }
    const question = readQuestion(req);
    if (question === null) {
      res.status(400).json({ error: 'invalid_request', fields: { question: 'invalid_value' } });
      return;
    }
    if ((req.headers['content-type'] ?? '').toLowerCase().includes('json')) {
      res.status(415).json({ error: 'unsupported_media_type', allowed: Object.keys(IMAGE_EXT) });
      return;
    }
    const body = await readBody(req, MAX_VISION_BYTES);
    if (!body) {
      res.status(413).json({ error: 'payload_too_large', maxBytes: MAX_VISION_BYTES });
      return;
    }
    // The declared Content-Type is ignored; the real type comes from the magic bytes.
    const type = detectImageType(body);
    if (!type) {
      res.status(415).json({ error: 'unsupported_media_type', allowed: Object.keys(IMAGE_EXT) });
      return;
    }
    const stripped = stripImageMetadata(body, type);
    if (!stripped) {
      res.status(400).json({ error: 'invalid_image' });
      return;
    }
    const result = await provider.analyze({ image: stripped.data, mimeType: type, ...(question ? { question } : {}) });
    if (result.status === 'not_configured') {
      res.status(503).json({ error: 'vision_not_configured' });
      return;
    }
    if (result.status !== 'ok') {
      res.status(502).json({ error: 'vision_failed' });
      return;
    }
    res.json({ analysis: result.analysis });
  };
}
