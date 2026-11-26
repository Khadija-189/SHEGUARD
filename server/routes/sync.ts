import { Router } from 'express';

/**
 * Minimal reference sync target (Req 13.7).
 *
 * Accepts `{ records: SyncQueueRecord[] }` and acknowledges each record by id.
 * It does NOT persist anything: well-formed records are simply echoed back as
 * `synced`, and malformed records are reported as `error`. Record contents are
 * never logged.
 */

const ENTITY_TYPES = ['contact', 'sos', 'journey', 'incident', 'safePlace', 'resource'];
const OPERATIONS = ['create', 'update', 'delete'];
export const MAX_SYNC_BATCH = 500;

export interface SyncAck {
  id: string | null;
  status: 'synced' | 'error';
  error?: string;
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= 200;
}

function ackRecord(raw: unknown): SyncAck {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { id: null, status: 'error', error: 'invalid_record' };
  }
  const r = raw as Record<string, unknown>;
  if (!isNonEmptyString(r.id)) return { id: null, status: 'error', error: 'invalid_record' };
  if (
    !isNonEmptyString(r.entityId) ||
    typeof r.entityType !== 'string' ||
    !ENTITY_TYPES.includes(r.entityType) ||
    typeof r.operation !== 'string' ||
    !OPERATIONS.includes(r.operation)
  ) {
    return { id: r.id, status: 'error', error: 'invalid_record' };
  }
  return { id: r.id, status: 'synced' };
}

export function syncRouter(): Router {
  const router = Router();
  router.post('/sync', (req, res) => {
    const body: unknown = req.body;
    const records =
      typeof body === 'object' && body !== null ? (body as { records?: unknown }).records : undefined;
    if (!Array.isArray(records) || records.length > MAX_SYNC_BATCH) {
      res.status(400).json({ error: 'invalid_payload' });
      return;
    }
    res.json({ results: records.map(ackRecord) });
  });
  return router;
}
