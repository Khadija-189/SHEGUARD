import { and, eq } from 'drizzle-orm';
import { resources } from '../../../db/schema.js';
import { PAKISTAN_SERVICES } from '../../../src/data/pakistanServices.js';
import type { Db } from '../db.js';

/**
 * Loads the client seed directory into `resources`. Idempotent: an entry that already exists
 * (same category, name, region, contact) is left untouched. Entries are always inserted
 * unverified (no source, no date, no verifier); this function never verifies anything.
 * Returns the number of rows inserted.
 */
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
    if (existing) continue;
    await db.insert(resources).values({
      category: s.category,
      name: s.name,
      contact: s.number,
      region: s.region,
      source: null,
      lastVerifiedAt: null,
      verifiedBy: null,
    });
    inserted += 1;
  }
  return inserted;
}
