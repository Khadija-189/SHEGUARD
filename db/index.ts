import { neon } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('database not configured: set DATABASE_URL');
    this.name = 'DatabaseNotConfiguredError';
  }
}

export type Db = ReturnType<typeof drizzlePg<typeof schema>>;

/** True for the explicit local dev/test mode `DATABASE_URL=pglite://./.data/pglite` (or `pglite://memory`). */
export function isPgliteUrl(url: string): boolean {
  return url.startsWith('pglite://');
}

let cached: { url: string; db: Db } | undefined;

/** True for hosted Neon URLs, which use the serverless HTTP driver. */
export function isNeonUrl(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith('.neon.tech');
  } catch {
    return false;
  }
}

/**
 * Returns a Drizzle client for DATABASE_URL: Neon serverless driver for
 * *.neon.tech hosts (production), node-postgres otherwise (local Docker/Postgres).
 * Throws DatabaseNotConfiguredError when DATABASE_URL is missing.
 */
export function getDb(url: string | undefined = process.env.DATABASE_URL): Db {
  if (!url) throw new DatabaseNotConfiguredError();
  if (cached && cached.url === url) return cached.db;
  if (isPgliteUrl(url)) throw new Error('pglite:// URLs must be opened with getDbAsync()');
  const db = (
    isNeonUrl(url)
      ? drizzleNeon(neon(url), { schema })
      : drizzlePg(new pg.Pool({ connectionString: url }), { schema })
  ) as unknown as Db;
  cached = { url, db };
  return db;
}

/**
 * Async variant that also supports the optional local `pglite://<dir>` mode (embedded Postgres,
 * dev/test only; `@electric-sql/pglite` is a devDependency). Missing DATABASE_URL still throws
 * DatabaseNotConfiguredError, so the API never silently falls back to PGlite.
 */
export async function getDbAsync(url: string | undefined = process.env.DATABASE_URL): Promise<Db> {
  if (!url) throw new DatabaseNotConfiguredError();
  if (!isPgliteUrl(url)) return getDb(url);
  if (cached && cached.url === url) return cached.db;
  const { PGlite } = await import('@electric-sql/pglite');
  const { citext } = await import('@electric-sql/pglite/contrib/citext');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { applyMigrations, pgliteExecutor } = await import('./migrate.js');
  const dir = url.slice('pglite://'.length);
  const persistent = dir && dir !== 'memory' ? dir : undefined;
  // PGlite only creates the last path segment, so create parent directories (fresh checkouts have no .data/).
  if (persistent) (await import('node:fs')).mkdirSync(persistent, { recursive: true });
  const client = await PGlite.create(persistent, { extensions: { citext } });
  await applyMigrations(pgliteExecutor(client));
  const db = drizzle(client, { schema }) as unknown as Db;
  cached = { url, db };
  return db;
}

export { schema };
