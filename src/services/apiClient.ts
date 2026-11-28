/**
 * Shared fetch wrapper for the SheGuard account API (`/api/*`).
 *
 * - Sends cookies (`credentials: 'include'`), JSON bodies and, on state-changing methods, the
 *   double-submit CSRF header (`x-csrf-token`, taken from the `sg_csrf` cookie, fetched via
 *   `GET /api/auth/csrf` when missing).
 * - Never throws from `apiRequest`: every outcome is an `ApiClientResult`. Use `apiRequestOrThrow`
 *   when exceptions are more convenient.
 * - Errors are typed by `kind` so callers can tell "sign in again" (401), "backend has no database"
 *   (503 database_not_configured), "slow down" (429 with Retry-After), validation (400/4xx),
 *   server (5xx) and network failures apart.
 */

export type ApiErrorKind =
  | 'network' // fetch failed or timed out; nothing reached the server (or no answer came back)
  | 'unauthenticated' // 401
  | 'backend_not_configured' // 503 database_not_configured
  | 'rate_limited' // 429
  | 'csrf_failed' // 403 csrf_failed (after one automatic token refresh)
  | 'validation' // 400 (and 422)
  | 'not_found' // 404
  | 'conflict' // 409
  | 'client' // any other 4xx
  | 'server'; // 5xx other than database_not_configured

export interface ApiError {
  kind: ApiErrorKind;
  /** HTTP status, 0 for network failures. */
  status: number;
  /** Machine code from the response body (`error`), or a client-side code such as `network_error` / `timeout`. */
  code: string;
  /** Per-field codes for 400 invalid_request responses. */
  fields?: Record<string, string>;
  /** Seconds from the `Retry-After` header (429 and some 503 responses). */
  retryAfterSeconds?: number;
}

export type ApiClientResult<T> = { ok: true; status: number; data: T } | { ok: false; error: ApiError };

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Serialised as JSON. */
  body?: unknown;
  /** Sent as-is instead of JSON (see `apiUploadRaw`). Takes precedence over `body`. */
  rawBody?: Blob;
  /** Extra request headers (raw uploads: `Content-Type` of the raw body is set by `apiUploadRaw`). */
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Default 10000 ms. */
  timeoutMs?: number;
}

export const CSRF_COOKIE = 'sg_csrf';
export const CSRF_HEADER = 'x-csrf-token';
const DEFAULT_TIMEOUT_MS = 10000;

export function readCsrfCookie(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  for (const part of document.cookie.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === CSRF_COOKIE) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

let fallbackToken: string | undefined;

/** Returns the CSRF token, requesting a fresh cookie from `/api/auth/csrf` when needed. */
export async function ensureCsrfToken(forceRefresh = false): Promise<string | undefined> {
  if (!forceRefresh) {
    const existing = readCsrfCookie();
    if (existing) return existing;
  }
  try {
    const res = await fetch('/api/auth/csrf', { credentials: 'include' });
    if (!res.ok) return undefined;
    const body = (await res.json().catch(() => ({}))) as { csrfToken?: unknown };
    const fromBody = typeof body.csrfToken === 'string' ? body.csrfToken : undefined;
    fallbackToken = readCsrfCookie() ?? fromBody;
    return fallbackToken;
  } catch {
    return undefined;
  }
}

function parseRetryAfter(res: Response): number | undefined {
  const raw = res.headers?.get?.('Retry-After');
  if (!raw) return undefined;
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs >= 0) return Math.ceil(secs);
  const date = Date.parse(raw);
  if (!Number.isNaN(date)) return Math.max(0, Math.ceil((date - Date.now()) / 1000));
  return undefined;
}

async function toApiError(res: Response): Promise<ApiError> {
  let body: { error?: unknown; fields?: unknown } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    // non-JSON error body
  }
  const code = typeof body.error === 'string' ? body.error : `http_${res.status}`;
  const fields =
    body.fields && typeof body.fields === 'object' && !Array.isArray(body.fields)
      ? (body.fields as Record<string, string>)
      : undefined;
  const retryAfterSeconds = parseRetryAfter(res);
  const base = { status: res.status, code, ...(fields ? { fields } : {}), ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}) };
  const s = res.status;
  if (s === 503 && code === 'database_not_configured') return { kind: 'backend_not_configured', ...base };
  if (s === 401) return { kind: 'unauthenticated', ...base };
  if (s === 429) return { kind: 'rate_limited', ...base };
  if (s === 403 && code === 'csrf_failed') return { kind: 'csrf_failed', ...base };
  if (s === 400 || s === 422) return { kind: 'validation', ...base };
  if (s === 404) return { kind: 'not_found', ...base };
  if (s === 409) return { kind: 'conflict', ...base };
  if (s >= 500) return { kind: 'server', ...base };
  return { kind: 'client', ...base };
}

async function attempt<T>(path: string, opts: ApiRequestOptions, token: string | undefined): Promise<ApiClientResult<T>> {
  const method = opts.method ?? 'GET';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onAbort);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.body !== undefined && opts.rawBody === undefined) headers['Content-Type'] = 'application/json';
    Object.assign(headers, opts.headers);
    if (method !== 'GET' && token) headers[CSRF_HEADER] = token;
    const res = await fetch(path, {
      method,
      credentials: 'include',
      headers,
      ...(opts.rawBody !== undefined
        ? { body: opts.rawBody }
        : opts.body !== undefined
          ? { body: JSON.stringify(opts.body) }
          : {}),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, error: await toApiError(res) };
    if (res.status === 204) return { ok: true, status: 204, data: undefined as T };
    return { ok: true, status: res.status, data: (await res.json().catch(() => ({}))) as T };
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    return { ok: false, error: { kind: 'network', status: 0, code: aborted ? 'timeout' : 'network_error' } };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

/** Perform a request. Never throws. */
export async function apiRequest<T = unknown>(path: string, opts: ApiRequestOptions = {}): Promise<ApiClientResult<T>> {
  const method = opts.method ?? 'GET';
  const needsCsrf = method !== 'GET';
  const token = needsCsrf ? (readCsrfCookie() ?? (await ensureCsrfToken())) : undefined;
  const first = await attempt<T>(path, opts, token);
  if (!first.ok && first.error.kind === 'csrf_failed' && needsCsrf) {
    // Stale or missing token: fetch a fresh one and retry once.
    const fresh = await ensureCsrfToken(true);
    if (fresh) return attempt<T>(path, opts, fresh);
  }
  return first;
}

/** Error thrown by `apiRequestOrThrow`. */
export class ApiRequestError extends Error {
  readonly error: ApiError;
  constructor(error: ApiError) {
    super(`${error.kind}:${error.code}`);
    this.name = 'ApiRequestError';
    this.error = error;
  }
}

/** Like `apiRequest`, but returns the data and throws `ApiRequestError` on failure. */
export async function apiRequestOrThrow<T = unknown>(path: string, opts: ApiRequestOptions = {}): Promise<T> {
  const res = await apiRequest<T>(path, opts);
  if (!res.ok) throw new ApiRequestError(res.error);
  return res.data;
}

export const apiGet = <T = unknown>(path: string, opts: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
  apiRequest<T>(path, { ...opts, method: 'GET' });
export const apiPost = <T = unknown>(path: string, body?: unknown, opts: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
  apiRequest<T>(path, { ...opts, method: 'POST', body: body ?? {} });
/** POST a raw body (e.g. an image file). Same CSRF handling and error typing as `apiPost`. */
export const apiUploadRaw = <T = unknown>(
  path: string,
  file: Blob,
  opts: Omit<ApiRequestOptions, 'method' | 'body' | 'rawBody'> = {},
) =>
  apiRequest<T>(path, {
    timeoutMs: 45000,
    ...opts,
    method: 'POST',
    rawBody: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream', ...opts.headers },
  });
export const apiPut = <T = unknown>(path: string, body?: unknown, opts: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
  apiRequest<T>(path, { ...opts, method: 'PUT', body: body ?? {} });
export const apiPatch = <T = unknown>(path: string, body?: unknown, opts: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
  apiRequest<T>(path, { ...opts, method: 'PATCH', body: body ?? {} });
export const apiDelete = <T = unknown>(path: string, opts: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
  apiRequest<T>(path, { ...opts, method: 'DELETE' });

/** Short human-readable summary of an error, safe to store in `lastError` (codes only, no input echoes). */
export function describeApiError(error: ApiError): string {
  const fields = error.fields
    ? Object.entries(error.fields)
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(', ')
    : '';
  return fields ? `${error.code} (${fields})` : error.code;
}

/** Test helper: forget the cached fallback token. */
export function resetApiClientForTests(): void {
  fallbackToken = undefined;
}
