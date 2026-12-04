/**
 * Client for the account API (/api/auth/*). Accounts are optional: when the backend has no database
 * the API answers 503 database_not_configured and the app keeps working in local-only mode.
 */

export const ACCOUNTS_UNAVAILABLE_MESSAGE = 'Accounts not available (backend not configured).';

export interface AuthUser {
  id: string;
  email: string;
  role: string;
  emailVerified: boolean;
  displayName?: string | null;
  phone?: string | null;
}

export type ApiErrorCode =
  | 'unavailable'
  | 'network'
  | 'unauthenticated'
  | 'invalid_credentials'
  | 'invalid_password'
  | 'invalid_request'
  | 'invalid_token'
  | 'csrf_failed'
  | 'rate_limited'
  | 'email_not_configured'
  | 'account_not_empty'
  | 'payload_too_large'
  | 'invalid_file'
  | 'encryption_not_configured'
  | 'unknown';

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: ApiErrorCode; message: string; fields?: Record<string, string> };

const MESSAGES: Record<ApiErrorCode, string> = {
  unavailable: ACCOUNTS_UNAVAILABLE_MESSAGE,
  network: 'Could not reach the server. Check your connection and try again.',
  unauthenticated: 'You are not signed in.',
  invalid_credentials: 'Email or password is incorrect.',
  invalid_password: 'That password is not correct.',
  invalid_request: 'Please check the highlighted fields.',
  invalid_token: 'This link is invalid or has expired.',
  csrf_failed: 'Your session security check failed. Reload the page and try again.',
  rate_limited: 'Too many attempts. Please wait a bit and try again.',
  email_not_configured: 'Email delivery is not configured on this server, so no email was sent.',
  account_not_empty: 'This account already has data. A file can only be imported into an empty account.',
  payload_too_large: 'That file is too large to import (limit 2 MB).',
  invalid_file: 'That file is not a valid SHEGUARD export, so nothing was imported.',
  encryption_not_configured: 'The server cannot encrypt data right now (encryption is not configured), so nothing was imported.',
  unknown: 'Something went wrong. Please try again.',
};

const CSRF_COOKIE = 'sg_csrf';

export function readCsrfCookie(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  for (const part of document.cookie.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === CSRF_COOKIE) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

type Json = Record<string, unknown>;

function failure(code: ApiErrorCode, fields?: Record<string, string>): ApiResult<never> {
  return { ok: false, code, message: MESSAGES[code], ...(fields ? { fields } : {}) };
}

async function errorFromResponse(res: Response): Promise<ApiResult<never>> {
  let body: Json = {};
  try {
    body = (await res.json()) as Json;
  } catch {
    // non-JSON error body
  }
  const err = typeof body.error === 'string' ? body.error : '';
  if (res.status === 503 && err === 'database_not_configured') return failure('unavailable');
  if (res.status === 503 && err === 'email_not_configured') return failure('email_not_configured');
  if (res.status === 503 && err === 'encryption_not_configured') return failure('encryption_not_configured');
  if (res.status === 409 && err === 'account_not_empty') return failure('account_not_empty');
  if (res.status === 413) return failure('payload_too_large');
  if (res.status === 400 && (err === 'invalid_export_file' || err === 'unsupported_source')) return failure('invalid_file');
  if (res.status === 429) return failure('rate_limited');
  if (res.status === 401 && err === 'invalid_credentials') return failure('invalid_credentials');
  if (res.status === 401) return failure('unauthenticated');
  if (res.status === 403 && err === 'invalid_password') return failure('invalid_password');
  if (res.status === 403 && err === 'csrf_failed') return failure('csrf_failed');
  if (res.status === 400 && err === 'invalid_token') return failure('invalid_token');
  if (res.status === 400) {
    const fields = body.fields && typeof body.fields === 'object' ? (body.fields as Record<string, string>) : undefined;
    return failure('invalid_request', fields);
  }
  return failure('unknown');
}

/** Makes sure the double-submit CSRF cookie exists; returns the token for the x-csrf-token header. */
export async function ensureCsrfToken(): Promise<string | undefined> {
  const existing = readCsrfCookie();
  if (existing) return existing;
  const res = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
  if (!res.ok) return undefined;
  const body = (await res.json().catch(() => ({}))) as { csrfToken?: string };
  return readCsrfCookie() ?? body.csrfToken;
}

/** Shared request helper: same-origin cookies, CSRF header on state-changing methods. */
export async function apiRequest<T = Json>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const headers: Record<string, string> = {};
    if (method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      const token = await ensureCsrfToken();
      if (token) headers['x-csrf-token'] = token;
    }
    const res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) return await errorFromResponse(res);
    return { ok: true, data: (await res.json().catch(() => ({}))) as T };
  } catch {
    return failure('network');
  }
}

export async function me(): Promise<ApiResult<{ user: AuthUser }>> {
  return apiRequest('GET', '/api/auth/me');
}

export async function login(email: string, password: string): Promise<ApiResult<{ user: AuthUser }>> {
  return apiRequest('POST', '/api/auth/login', { email, password });
}

/** The server answers the same way for new and existing emails, so a success only means "request accepted". */
export async function signup(email: string, password: string, displayName?: string): Promise<ApiResult<{ ok: true }>> {
  const name = displayName?.trim();
  return apiRequest('POST', '/api/auth/signup', { email, password, ...(name ? { displayName: name } : {}) });
}

export async function logout(): Promise<ApiResult<{ ok: true }>> {
  return apiRequest('POST', '/api/auth/logout', {});
}

export async function requestPasswordReset(email: string): Promise<ApiResult<{ ok: true; message: string }>> {
  return apiRequest('POST', '/api/auth/request-reset', { email });
}

export async function resetPassword(token: string, password: string): Promise<ApiResult<{ ok: true }>> {
  return apiRequest('POST', '/api/auth/reset', { token, password });
}

export async function verifyEmail(token: string): Promise<ApiResult<{ ok: true }>> {
  return apiRequest('POST', '/api/auth/verify-email', { token });
}

export async function requestVerification(): Promise<ApiResult<{ ok: true; emailSent?: boolean; alreadyVerified?: boolean }>> {
  return apiRequest('POST', '/api/auth/request-verification', {});
}
