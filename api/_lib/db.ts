import { DatabaseNotConfiguredError, getDbAsync, type Db } from '../../db/index.ts';

export { DatabaseNotConfiguredError };
export type { Db };

let pending: { url: string; promise: Promise<Db> } | undefined;

/** True when DATABASE_URL is set to a non-empty value. */
export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Memoized Drizzle client for the serverless functions (Neon serverless driver for *.neon.tech,
 * node-postgres locally). Throws DatabaseNotConfiguredError when DATABASE_URL is unset so routes can
 * answer with the honest `not_configured` state.
 */
export async function getApiDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new DatabaseNotConfiguredError();
  if (pending && pending.url === url) return pending.promise;
  const promise = getDbAsync(url);
  pending = { url, promise };
  try {
    return await promise;
  } catch (err) {
    if (pending?.promise === promise) pending = undefined; // do not memoize failures
    throw err;
  }
}
