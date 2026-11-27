// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { DatabaseNotConfiguredError, getApiDb, isDatabaseConfigured } from './db.ts';

const original = process.env.DATABASE_URL;
afterEach(() => {
  if (original === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = original;
});

describe('api db', () => {
  it('reports not configured and throws when DATABASE_URL is unset', async () => {
    delete process.env.DATABASE_URL;
    expect(isDatabaseConfigured()).toBe(false);
    await expect(getApiDb()).rejects.toBeInstanceOf(DatabaseNotConfiguredError);
  });

  it('memoizes the client when configured', async () => {
    process.env.DATABASE_URL = 'pglite://memory';
    expect(isDatabaseConfigured()).toBe(true);
    const a = await getApiDb();
    const b = await getApiDb();
    expect(a).toBe(b);
  }, 90000);
});
