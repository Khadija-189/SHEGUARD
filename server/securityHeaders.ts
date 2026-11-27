import type { NextFunction, Request, Response } from 'express';

/**
 * CSP for the SHEGUARD SPA. The Vite build emits only same-origin module scripts; the prerendered
 * JSON-LD blocks are `application/ld+json` data (not executed, so script-src does not apply).
 * Inline styles are allowed because React and the prerendered HTML use style attributes.
 * No 'unsafe-eval'. The service worker (/sw.js) and workbox files are same-origin.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const PERMISSIONS_POLICY = 'geolocation=(self), microphone=(self), camera=(self)';
export const HSTS = 'max-age=63072000; includeSubDomains';

/** Headers applied to every response; HSTS only in production (it must not stick to http://localhost). */
export function securityHeaderValues(production: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': PERMISSIONS_POLICY,
  };
  if (production) headers['Strict-Transport-Security'] = HSTS;
  return headers;
}

export function securityHeaders() {
  return (_req: Request, res: Response, next: NextFunction): void => {
    for (const [k, v] of Object.entries(securityHeaderValues(process.env.NODE_ENV === 'production'))) res.setHeader(k, v);
    next();
  };
}
