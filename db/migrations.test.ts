// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { is, Table } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, pgliteExecutor } from './migrate.js';
import * as schema from './schema.js';

const tables = Object.values(schema).filter((v) => is(v, Table)) as PgTable[];
let db: PGlite;

beforeAll(async () => {
  db = await PGlite.create({ extensions: { citext } });
}, 120000);
afterAll(async () => {
  await db?.close();
});

describe('migrations on PGlite', () => {
  it('applies all migrations in order, and is idempotent', async () => {
    const first = await applyMigrations(pgliteExecutor(db));
    expect(first.length).toBeGreaterThan(0);
    expect(await applyMigrations(pgliteExecutor(db))).toEqual([]);
  });

  it('creates every table declared in schema.ts', async () => {
    const { rows } = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public'`,
    );
    const have = new Set(rows.map((r) => r.table_name));
    const want = tables.map((t) => getTableConfig(t).name);
    expect(want.length).toBeGreaterThanOrEqual(22);
    for (const name of want) expect(have.has(name), name).toBe(true);
  });

  it('creates every foreign key declared in schema.ts', async () => {
    const { rows } = await db.query<{ conname: string }>(
      `select conname from pg_constraint where contype = 'f'`,
    );
    const have = new Set(rows.map((r) => r.conname));
    const want = tables.flatMap((t) => getTableConfig(t).foreignKeys.map((f) => f.getName()));
    expect(want.length).toBeGreaterThan(0);
    for (const name of want) expect(have.has(name), name).toBe(true);
  });

  it('rejects a second primary contact for the same user', async () => {
    const u = await db.query<{ id: string }>(
      `insert into users (email, password_hash) values ('a@example.com', 'x') returning id`,
    );
    const userId = u.rows[0]!.id;
    const ins = (primary: boolean) =>
      db.query(`insert into trusted_contacts (user_id, name, phone, is_primary) values ($1, 'c', '1', $2)`, [
        userId,
        primary,
      ]);
    await ins(true);
    await ins(false);
    await expect(ins(true)).rejects.toThrow(/trusted_contacts_one_primary_idx/);
  });

  it('treats emails case-insensitively (citext)', async () => {
    await expect(
      db.query(`insert into users (email, password_hash) values ('A@Example.com', 'x')`),
    ).rejects.toThrow(/duplicate key/);
  });

  it('rejects a cycle record whose end date precedes its start date', async () => {
    const { rows } = await db.query<{ id: string }>(`select id from users limit 1`);
    const userId = rows[0]!.id;
    await expect(
      db.query(`insert into cycle_records (user_id, start_date, end_date) values ($1, '2025-05-10', '2025-05-01')`, [
        userId,
      ]),
    ).rejects.toThrow(/cycle_records_dates_check/);
    await db.query(
      `insert into cycle_records (user_id, start_date, end_date) values ($1, '2025-05-01', '2025-05-10')`,
      [userId],
    );
  });

  it('rolls back everything when a migration statement fails', async () => {
    const fresh = await PGlite.create({ extensions: { citext } });
    const ex = pgliteExecutor(fresh);
    await expect(
      ex.transaction(async (q) => {
        await q('create table t (id int)');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const { rows } = await fresh.query(`select 1 from information_schema.tables where table_name = 't'`);
    expect(rows).toHaveLength(0);
    await fresh.close();
  });
});

describe('plan seed migration', () => {
  it('seeds three plans and is idempotent when re-run', async () => {
    const count = async () => Number((await db.query<{ n: string }>(`select count(*) n from plans`)).rows[0]!.n);
    expect(await count()).toBe(3);
    await db.query(
      `INSERT INTO plans (name, girl_ai_daily_limit, max_contacts) VALUES ('Free', 1, 1) ON CONFLICT (name) DO NOTHING`,
    );
    expect(await count()).toBe(3);
  });
});
