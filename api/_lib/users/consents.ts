import type { Request, Response } from 'express';
import { desc, eq } from 'drizzle-orm';
import { consentRecords } from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import { getApiDb } from '../db.js';
import { guardStateChanging } from '../auth/guard.js';
import { onConsentRevoked } from '../memory/memory.js';
import { requireSession } from '../session.js';
import { CONSENT_PURPOSES, consentChangeSchema, parseBody } from '../validation/index.js';

interface ConsentView {
  purpose: (typeof CONSENT_PURPOSES)[number];
  state: 'granted' | 'revoked' | 'not_set';
  policyVersion: string | null;
  updatedAt: string | null;
}

/** GET /api/users/consents: latest state per purpose (append-only history; newest wins). */
export async function getConsentsHandler(req: Request, res: Response): Promise<void> {
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  res.setHeader('Cache-Control', 'no-store');
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return;
  }
  const rows = await db
    .select()
    .from(consentRecords)
    .where(eq(consentRecords.userId, auth.user.id))
    .orderBy(desc(consentRecords.createdAt));
  const consents: ConsentView[] = CONSENT_PURPOSES.map((purpose) => {
    const latest = rows.find((r) => r.purpose === purpose);
    return {
      purpose,
      state: latest ? (latest.state as 'granted' | 'revoked') : 'not_set',
      policyVersion: latest?.policyVersion ?? null,
      updatedAt: latest ? latest.createdAt.toISOString() : null,
    };
  });
  res.json({ consents });
}

/** PUT /api/users/consents: appends a consent record for one purpose and audits the change. */
export async function putConsentHandler(req: Request, res: Response): Promise<void> {
  if (!(await guardStateChanging(req, res, 'default'))) return;
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return;
  }
  const parsed = parseBody(consentChangeSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const { purpose, state, policyVersion } = parsed.data;
  const [row] = await db
    .insert(consentRecords)
    .values({ userId: auth.user.id, purpose, state, policyVersion })
    .returning();
  await writeAuditLog(auth.user.id, 'consent.change', 'consent', row!.id, { result: 'success', purpose, status: state }, db);
  const consent = { purpose, state, policyVersion, updatedAt: row!.createdAt.toISOString() };
  if (purpose === 'ai_memory' && state === 'revoked') {
    const memory = await onConsentRevoked(auth.user.id, db);
    res.json({ consent, memory });
    return;
  }
  res.json({ consent });
}
