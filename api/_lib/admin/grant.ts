import { eq } from 'drizzle-orm';
import { users } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { revokeAllUserSessions } from '../session.ts';
import type { Db } from '../db.ts';

export type GrantResult = 'granted' | 'already_admin' | 'not_found' | 'invalid_email';

/** Promotes an existing user to the admin role (CLI bootstrap; no admin exists by default). */
export async function grantAdmin(db: Db, emailInput: string): Promise<GrantResult> {
  const email = emailInput.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'invalid_email';
  const [u] = await db.select().from(users).where(eq(users.email, email));
  if (!u) return 'not_found';
  if (u.role === 'admin') return 'already_admin';
  await db.update(users).set({ role: 'admin' }).where(eq(users.id, u.id));
  await revokeAllUserSessions(u.id, { db });
  await writeAuditLog(null, 'admin.grant_cli', 'user', u.id, { result: 'success', role: 'admin' }, db);
  return 'granted';
}
