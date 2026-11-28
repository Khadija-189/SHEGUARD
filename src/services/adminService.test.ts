import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminErrorMessage, canSeeAdmin, listUsers, putFlag } from './adminService';

afterEach(() => vi.unstubAllGlobals());

describe('adminService', () => {
  it('builds the users query and encodes flag keys', async () => {
    const f = vi.fn(async (..._a: unknown[]) => new Response('{}'));
    vi.stubGlobal('fetch', f);
    document.cookie = 'sg_csrf=t';
    await listUsers(' ab ', 20, 40);
    await putFlag('a.b', true);
    expect(f.mock.calls[0]![0]).toBe('/api/admin/users?limit=20&offset=40&q=ab');
    expect(f.mock.calls[1]![0]).toBe('/api/admin/flags/a.b');
  });
  it('maps 409 codes and roles', () => {
    expect(adminErrorMessage({ kind: 'conflict', status: 409, code: 'last_admin' })).toMatch(/no active admin/);
    expect(canSeeAdmin('support')).toBe(true);
    expect(canSeeAdmin('user')).toBe(false);
  });
});
