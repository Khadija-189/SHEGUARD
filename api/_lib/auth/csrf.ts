import type { Request, Response } from 'express';
import { issueCsrfToken } from '../csrf.ts';
import { isProduction } from '../session.ts';
import { appendCookie } from './guard.ts';

/** GET /api/auth/csrf: issues the double-submit CSRF cookie and returns the token for the header. */
export function csrfHandler(_req: Request, res: Response): void {
  const { token, setCookie } = issueCsrfToken({ secure: isProduction() });
  appendCookie(res, setCookie);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ csrfToken: token });
}
