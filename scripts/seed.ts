import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { getApiDb } from '../api/_lib/db.ts';
import { seedResources } from '../api/_lib/resources/seed.ts';

const envFile = fileURLToPath(new URL('../server/.env', import.meta.url));
if (existsSync(envFile) && !process.env.DATABASE_URL) process.loadEnvFile(envFile);
if (!process.env.DATABASE_URL) {
  console.error('database not configured: set DATABASE_URL');
  process.exit(1);
}
seedResources(await getApiDb()).then(
  (n) => {
    console.log(`seeded ${n} resource(s), all unverified`);
    process.exit(0);
  },
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
