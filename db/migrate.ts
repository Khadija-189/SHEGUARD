import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Runs one SQL string (optionally with parameters) and returns rows. */
export type SqlQuery = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

/** Minimal driver abstraction: run `fn` inside a single transaction (commit on success, rollback on throw). */
export interface MigrationExecutor {
  transaction<T>(fn: (query: SqlQuery) => Promise<T>): Promise<T>;
}

export interface JournalEntry {
  idx: number;
  when: number;
  tag: string;
}

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MIGRATIONS_DIR = resolve(here, 'migrations');

/** Same tracking table drizzle-kit uses, so both tools agree on what is applied. */
const TABLE = '"drizzle"."__drizzle_migrations"';

export function readMigrations(dir = DEFAULT_MIGRATIONS_DIR) {
  const journal = JSON.parse(readFileSync(resolve(dir, 'meta/_journal.json'), 'utf8')) as {
    entries: JournalEntry[];
  };
  return [...journal.entries]
    .sort((a, b) => a.idx - b.idx)
    .map((e) => {
      const sql = readFileSync(resolve(dir, `${e.tag}.sql`), 'utf8');
      return {
        tag: e.tag,
        when: e.when,
        hash: createHash('sha256').update(sql).digest('hex'),
        statements: sql
          .split('--> statement-breakpoint')
          .map((s) => s.trim())
          .filter(Boolean),
      };
    });
}

/**
 * Applies every pending migration in journal order. All pending migrations run in ONE
 * transaction: if any statement fails, nothing is applied. Returns the tags applied.
 */
export async function applyMigrations(
  executor: MigrationExecutor,
  dir = DEFAULT_MIGRATIONS_DIR,
): Promise<string[]> {
  const migrations = readMigrations(dir);
  return executor.transaction(async (query) => {
    await query('CREATE SCHEMA IF NOT EXISTS "drizzle"');
    await query(
      `CREATE TABLE IF NOT EXISTS ${TABLE} (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)`,
    );
    const rows = await query(`SELECT created_at FROM ${TABLE} ORDER BY created_at DESC LIMIT 1`);
    const last = rows[0] ? Number(rows[0].created_at) : -1;
    const applied: string[] = [];
    for (const m of migrations) {
      if (m.when <= last) continue;
      for (const stmt of m.statements) await query(stmt);
      await query(`INSERT INTO ${TABLE} (hash, created_at) VALUES ($1, $2)`, [m.hash, m.when]);
      applied.push(m.tag);
    }
    return applied;
  });
}

/** Executor for a PGlite instance (tests and `pglite://` local dev). */
export function pgliteExecutor(db: {
  transaction<T>(fn: (tx: {
    query<R>(sql: string, params?: unknown[]): Promise<{ rows: R[] }>;
  }) => Promise<T>): Promise<T>;
}): MigrationExecutor {
  return {
    transaction: (fn) =>
      db.transaction((tx) =>
        fn(async (sql, params) => (await tx.query<Record<string, unknown>>(sql, params)).rows),
      ),
  };
}

/** Executor for a node-postgres connection string. */
export async function withPgExecutor<T>(
  url: string,
  fn: (executor: MigrationExecutor) => Promise<T>,
): Promise<T> {
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn({
      async transaction(run) {
        await client.query('BEGIN');
        try {
          const out = await run(async (sql, params) => (await client.query(sql, params)).rows);
          await client.query('COMMIT');
          return out;
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        }
      },
    });
  } finally {
    await client.end();
  }
}

export async function migrateFromEnv(url = process.env.DATABASE_URL): Promise<string[]> {
  if (!url) throw new Error('database not configured: set DATABASE_URL');
  if (url.startsWith('pglite://')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { citext } = await import('@electric-sql/pglite/contrib/citext');
    const { mkdirSync } = await import('node:fs');
    const path = url.slice('pglite://'.length);
    mkdirSync(dirname(resolve(path)), { recursive: true });
    const db = await PGlite.create(path, { extensions: { citext } });
    try {
      return await applyMigrations(pgliteExecutor(db));
    } finally {
      await db.close();
    }
  }
  return withPgExecutor(url, (ex) => applyMigrations(ex));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  migrateFromEnv().then(
    (applied) => {
      console.log(applied.length ? `applied: ${applied.join(', ')}` : 'no pending migrations');
    },
    (err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
