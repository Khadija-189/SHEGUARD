import { and, eq, isNull } from 'drizzle-orm';
import { resources } from '../../../db/schema.js';
import { PAKISTAN_SERVICES } from '../../../src/data/pakistanServices.js';
import type { Db } from '../db.js';

/**
 * Loads the client seed directory into `resources`. Idempotent: an entry that already exists
 * (same category, name, region, contact) is not duplicated. Seed entries carry a
 * maintainer-checked verification (source URL and date); it is applied on insert, and applied to an
 * existing row only while that row has never been verified (no source, date or verifier), so admin
 * verification or edits to verification fields are never overwritten. Re-running is a no-op.
 * Returns the number of rows inserted.
 */
export const SEED_VERIFIER = 'seed verification by maintainer';

export async function seedResources(db: Db): Promise<number> {
  let inserted = 0;
  for (const s of PAKISTAN_SERVICES) {
    const [existing] = await db
      .select({ id: resources.id })
      .from(resources)
      .where(
        and(
          eq(resources.category, s.category),
          eq(resources.name, s.name),
          eq(resources.region, s.region),
          eq(resources.contact, s.number),
        ),
      )
      .limit(1);
    const verification =
      s.verificationStatus === 'verified' && s.lastVerifiedAt && s.source
        ? { source: s.source, lastVerifiedAt: new Date(`${s.lastVerifiedAt}T00:00:00Z`), verifiedBy: SEED_VERIFIER }
        : { source: null, lastVerifiedAt: null, verifiedBy: null };
    if (existing) {
      if (verification.source) {
        await db
          .update(resources)
          .set(verification)
          .where(
            and(
              eq(resources.id, existing.id),
              isNull(resources.source),
              isNull(resources.lastVerifiedAt),
              isNull(resources.verifiedBy),
            ),
          );
      }
      continue;
    }
    await db.insert(resources).values({
      category: s.category,
      name: s.name,
      contact: s.number,
      region: s.region,
      ...verification,
    });
    inserted += 1;
  }
  return inserted;
}
