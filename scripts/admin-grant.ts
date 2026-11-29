import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { getApiDb } from '../api/_lib/db.js';
import { grantAdmin } from '../api/_lib/admin/grant.js';

const envFile = fileURLToPath(new URL('../server/.env', import.meta.url));
if (existsSync(envFile) && !process.env.DATABASE_URL) process.loadEnvFile(envFile);
if (!process.env.DATABASE_URL) {
  console.error('database not configured: set DATABASE_URL');
  process.exit(1);
}
const email = process.argv[2];
if (!email) {
  console.error('usage: npm run admin:grant -- <email>');
  process.exit(1);
}
const result = await grantAdmin(await getApiDb(), email);
const messages = {
  granted: 'user promoted to admin (their sessions were revoked; they must sign in again)',
  already_admin: 'user is already an admin',
  not_found: 'no user with that email (sign up first)',
  invalid_email: 'invalid email address',
} as const;
console.log(messages[result]);
process.exit(result === 'granted' || result === 'already_admin' ? 0 : 1);
