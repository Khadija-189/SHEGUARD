// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkCsrf, getAllowedOrigins, issueCsrfToken } from './csrf.js';

const allowedOrigins = ['https://app.example.com'];
const good = (token: string) => ({
  method: 'POST',
  headers: { origin: 'https://app.example.com', cookie: `a=b; sg_csrf=${token}`, 'x-csrf-token': token },
});

describe('csrf', () => {
  it('issues a non-HttpOnly cookie', () => {
    const { token, setCookie } = issueCsrfToken();
    expect(setCookie).toContain(`sg_csrf=${token}`);
    expect(setCookie).not.toMatch(/HttpOnly/i);
    expect(setCookie).toContain('SameSite=Lax');
  });

  it('passes safe methods without checks', () => {
    expect(checkCsrf({ method: 'GET', headers: {} }, { allowedOrigins })).toEqual({ ok: true });
  });

  it('accepts matching origin and token', () => {
    const { token } = issueCsrfToken();
    expect(checkCsrf(good(token), { allowedOrigins })).toEqual({ ok: true });
  });

  it('falls back to Referer when Origin is absent', () => {
    const { token } = issueCsrfToken();
    const req = good(token);
    const headers = { ...req.headers, origin: undefined, referer: 'https://app.example.com/page' };
    expect(checkCsrf({ ...req, headers }, { allowedOrigins })).toEqual({ ok: true });
  });

  it('rejects missing or foreign origin', () => {
    const { token } = issueCsrfToken();
    const req = good(token);
    expect(checkCsrf({ ...req, headers: { ...req.headers, origin: undefined } }, { allowedOrigins })).toEqual({
      ok: false,
      reason: 'origin_missing',
    });
    expect(
      checkCsrf({ ...req, headers: { ...req.headers, origin: 'https://evil.example' } }, { allowedOrigins }),
    ).toEqual({ ok: false, reason: 'origin_not_allowed' });
  });

  it('rejects missing and mismatched tokens on every state-changing method', () => {
    const { token } = issueCsrfToken();
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const req = { ...good(token), method };
      expect(checkCsrf({ ...req, headers: { ...req.headers, 'x-csrf-token': undefined } }, { allowedOrigins })).toEqual({
        ok: false,
        reason: 'token_missing',
      });
      expect(checkCsrf({ ...req, headers: { ...req.headers, 'x-csrf-token': 'other' } }, { allowedOrigins })).toEqual({
        ok: false,
        reason: 'token_mismatch',
      });
    }
  });

  it('builds the allowlist from ALLOWED_ORIGINS and the site URL', () => {
    expect(getAllowedOrigins({ ALLOWED_ORIGINS: 'http://localhost:5173/, junk', SITE_URL: 'https://x.test/' })).toEqual([
      'http://localhost:5173',
      'https://x.test',
    ]);
    expect(getAllowedOrigins({})).toEqual(['https://sheguard-phi.vercel.app']);
  });
});
