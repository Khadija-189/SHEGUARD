import { auditLogs } from '../../db/schema.ts';
import { getApiDb, type Db } from './db.ts';

/**
 * Allowlist of metadata keys that may be persisted. Anything else (emails, phones, passwords, tokens,
 * message contents, coordinates, ...) is dropped. Values must be short primitives.
 */
export const AUDIT_METADATA_ALLOWLIST = [
  'reason',
  'code',
  'status',
  'count',
  'role',
  'plan',
  'feature',
  'route',
  'method',
  'provider',
  'purpose',
  'field_count',
] as const;

const MAX_STRING = 64;
/** Only short, identifier-like strings are kept; rejects emails, tokens, free text, coordinates. */
const SAFE_STRING = /^[A-Za-z0-9_.:-]+$/;

export type AuditMetadata = Record<string, unknown>;

export function sanitizeAuditMetadata(metadata: AuditMetadata | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!metadata) return out;
  for (const key of AUDIT_METADATA_ALLOWLIST) {
    if (!Object.prototype.hasOwnProperty.call(metadata, key)) continue;
    const v = metadata[key];
    if (typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v)) out[key] = v;
    else if (typeof v === 'boolean') out[key] = v;
    else if (typeof v === 'string' && v.length <= MAX_STRING && SAFE_STRING.test(v)) out[key] = v;
  }
  return out;
}

/**
 * Appends an audit record. The `result` column holds `metadata.result` (default "success") and the
 * sanitized metadata is stored in the `metadata` jsonb column (null when empty).
 * `actor` is the acting user id (null for anonymous/system). Never throws on DB failure: audit failure
 * must not break the request; it returns false instead.
 */
export async function writeAuditLog(
  actor: string | null | undefined,
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata?: AuditMetadata,
  db?: Db,
): Promise<boolean> {
  try {
    const client = db ?? (await getApiDb());
    const rawResult = metadata?.result;
    const result = typeof rawResult === 'string' && /^[a-z_]{1,32}$/.test(rawResult) ? rawResult : 'success';
    const safe = sanitizeAuditMetadata(metadata);
    await client.insert(auditLogs).values({
      actorId: actor ?? null,
      action: action.slice(0, 100),
      targetType: entityType.slice(0, 100),
      targetId: entityId ? entityId.slice(0, 100) : null,
      result,
      metadata: Object.keys(safe).length ? safe : null,
    });
    return true;
  } catch {
    return false;
  }
}
