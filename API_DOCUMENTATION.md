# API Documentation

The optional Backend_Proxy lives in `server/` (Express). Start it with `npm run server` (default port `8787`). All routes are under `/api`. Bodies are JSON (limit 256 kb). Source: `server/index.ts`, `server/routes/*.ts`, `server/validation.ts`.

Nothing here is required for the app to work. Without it the app uses Local Demo Mode and a "local only" sync queue.

## Cross-cutting behaviour

- **CORS / origin check:** a browser request whose `Origin` header is not in `ALLOWED_ORIGINS` gets `403 {"error":"origin_not_allowed"}`. Requests without an `Origin` header (curl) pass.
- **Malformed JSON:** `400 {"error":"invalid_payload"}`. Body over 256 kb: `413 {"error":"invalid_payload"}`. Any other error: `500 {"error":"internal_error"}`.
- **Logging:** the server does not log message content, provider bodies or credentials.
- **Auth:** `/api/chat`, `/api/health` and `/api/sync` are unauthenticated. Account endpoints are under `/api/auth` (see below).
- **Security headers** on every response: `Content-Security-Policy` (same-origin only, no `unsafe-eval`), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (geolocation, microphone and camera for self) and, when `NODE_ENV=production`, `Strict-Transport-Security`. `vercel.json` sends the same headers for static assets. Source: `server/securityHeaders.ts`.

## GET /api/health

Reports which backing services are configured. It returns presence only: never keys, URLs or key fragments. No connectivity checks are made, so it is fast and `database` is never `unreachable` from this endpoint.
```bash
curl http://localhost:8787/api/health
```
Response `200`:
```json
{
  "configured": false,
  "services": {
    "database": "not_configured",
    "llm": "not_configured",
    "vision": "not_configured",
    "notification": "not_configured",
    "email": "not_configured",
    "storage": "not_configured",
    "routing": "not_configured"
  },
  "version": "2.0.0",
  "time": "2025-01-01T00:00:00.000Z"
}
```
`configured` is the LLM state (kept for backward compatibility): `true` when both `LLM_API_KEY` and `LLM_MODEL` are set. The client calls this before each Girl AI message and uses the proxy only if `configured === true`. Each service is `configured` when its variables are set: `database` (`DATABASE_URL`), `llm` (as above), `vision` (`VISION_API_KEY`), `notification` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`), `email` (`RESEND_API_KEY`, `EMAIL_FROM`), `storage` (`BLOB_READ_WRITE_TOKEN`), `routing` (`ROUTING_BASE_URL`). Client helper: `src/services/healthService.ts` (`fetchHealth`, `useHealth`).
## POST /api/chat

Request:

```json
{
  "messages": [
    { "role": "user", "content": "I feel anxious before my exam." }
  ]
}
```

Rules (from `validation.ts`): `messages` must be an array of 1 to 50 items; each `role` is `"user"` or `"assistant"`; each `content` is a string of at most 2000 characters. The server prepends the Safety_Rules system prompt (no diagnosis, no medication or dosage advice, no confidentiality promise, never claim an alert was sent) and calls an OpenAI-compatible `POST {LLM_BASE_URL}/chat/completions` with a 30 s timeout.

Success `200`:

```json
{ "reply": "..." }
```

Errors:

| Status | Body | Cause |
|---|---|---|
| 400 | `{"error":"invalid_payload"}` | body is not an object |
| 400 | `{"error":"messages_must_be_array"}` | `messages` missing or not an array |
| 400 | `{"error":"messages_empty"}` | empty array |
| 400 | `{"error":"too_many_messages"}` | more than 50 |
| 400 | `{"error":"invalid_message"}` | an item is not an object |
| 400 | `{"error":"invalid_role"}` | role not `user`/`assistant` |
| 400 | `{"error":"invalid_content"}` | content not a string |
| 400 | `{"error":"content_too_long"}` | content over 2000 chars |
| 503 | `{"error":"ai_not_configured"}` | no API key or model |
| 502 | `{"error":"ai_unavailable"}` | provider error, bad response or timeout (generic, no details) |

Client behaviour (`src/services/girlAiService.ts`): messages flagged as danger, self-harm or abuse are answered by the local vetted reply and never sent to the proxy. Any proxy failure falls back to Local Demo Mode.

**Known gap:** the client calls the relative URLs `/api/health` and `/api/chat`. `VITE_API_BASE_URL` is not read anywhere in `src/`, and `vite.config.ts` defines no dev proxy. The proxy is therefore reachable from the app only on the same origin. **Not tested with a real LLM.**

## POST /api/sync

A minimal reference endpoint. It checks each record's shape and acknowledges it. It stores nothing.

Request (the client sends metadata only; see `src/services/syncService.ts`):

```json
{
  "records": [
    {
      "id": "q-1",
      "entityType": "contact",
      "entityId": "c-9",
      "operation": "create",
      "createdAt": "2025-01-01T10:00:00.000Z"
    }
  ]
}
```

Rules: `records` is an array of at most 500. For each record `id` and `entityId` are non-empty strings (max 200 chars), `entityType` is one of `contact | sos | journey | incident | safePlace | resource`, and `operation` is one of `create | update | delete`.

Response `200`:

```json
{ "results": [ { "id": "q-1", "status": "synced" } ] }
```

Invalid record entries get `{ "id": "<id or null>", "status": "error", "error": "invalid_record" }`. If `records` is missing, not an array or over 500: `400 {"error":"invalid_payload"}`.

The browser only sends to this endpoint if `VITE_SYNC_ENDPOINT` is set (for example `http://localhost:8787/api/sync`). Cross-origin calls also need your origin in `ALLOWED_ORIGINS`. Browser sync was **not tested**.

## Environment variables (server)

`PORT` (default 8787), `ALLOWED_ORIGINS`, `LLM_PROVIDER` (default `openai`; adapter is OpenAI-compatible), `LLM_MODEL`, `LLM_API_KEY`, `LLM_BASE_URL` (default `https://api.openai.com/v1`). See [.env.example](.env.example).

## Authentication (`/api/auth`)
Source: `api/_lib/auth/*.ts`, mounted by `server/index.ts`. On Vercel the whole Express app runs as one catch-all function (`api/[...path].ts`) to stay within the Hobby plan's 12-function limit. New routes are added to the Express app, not as new files in `api/`.

- **Database required.** When `DATABASE_URL` is unset every `/api/auth/*` route returns `503 {"error":"database_not_configured"}`. For local use without Postgres run `npm run server:pglite` (embedded PGlite in `./.data/pglite`).
- **CSRF.** All `POST` routes need an allowed `Origin` (`ALLOWED_ORIGINS` plus `SITE_URL`) and an `x-csrf-token` header equal to the `sg_csrf` cookie. Failure: `403 {"error":"csrf_failed"}`. Call `GET /api/auth/csrf` first to get the cookie and token.
- **Rate limits** (per client IP): login 5/min, signup 3/hour, logout 60/min. Exceeded: `429 {"error":"rate_limited"}` with `Retry-After`.
- **Cookies:** `sg_session` (HttpOnly, SameSite=Lax, Secure in production; 2 h idle timeout, 30 day maximum) and `sg_csrf` (readable by JS).
- **Validation:** invalid bodies return `400 {"error":"invalid_request","fields":{"email":"invalid_email"}}`.

### GET /api/auth/csrf
`200 {"csrfToken":"..."}` and sets the `sg_csrf` cookie.

### POST /api/auth/signup
Body: `{"email":"a@b.com","password":"at least 10 characters"}`. Returns `201 {"ok":true}` and sets session and CSRF cookies. If the email is already registered the response is identical but no cookies are set, so accounts cannot be enumerated. Passwords are stored as Argon2id hashes.

### POST /api/auth/login
Body: `{"email":"...","password":"..."}`. Success: `200 {"user":{"id","email","role","emailVerified"}}` plus cookies. Every failure (unknown email, wrong password, suspended account) is `401 {"error":"invalid_credentials"}`; an unknown email still costs one Argon2 verification. Successes and failures are written to the audit log (`audit_logs.result` holds the result word, and `audit_logs.metadata` holds allowlisted, non-personal fields such as `reason`).

### POST /api/auth/logout
Revokes the current session and clears both cookies. `200 {"ok":true}`. Safe to call without a session.

### GET /api/auth/me
`200 {"user":{...}}` for a valid session, otherwise `401 {"error":"unauthenticated"}`.
### Email, password reset and verification
Email goes through the Resend REST API when both `RESEND_API_KEY` and `EMAIL_FROM` are set. Otherwise nothing is sent: the status is **Implemented but awaiting configuration**. Links use `SITE_URL` (`/reset-password?token=...`, `/verify-email?token=...`). Tokens are random, stored only as SHA-256 hashes, and single use. Reset tokens expire after 60 minutes, verification tokens after 24 hours. For local development only (`NODE_ENV` not `production`), `EMAIL_DEV_LOG_LINKS=true` prints the link to the server console when no provider is configured.
#### POST /api/auth/request-reset
Body: `{"email":"..."}`. Always `200 {"ok":true,"message":"..."}` with the same body whether or not the account exists, and whether or not email is configured (no enumeration). Without a provider the attempt is audit-logged with reason `email_not_configured`. Rate limit: 3 per hour per client.
#### POST /api/auth/reset
Body: `{"token":"...","password":"at least 10 characters"}`. `200 {"ok":true}` updates the password and revokes all of the user's sessions. Unknown, expired or used token: `400 {"error":"invalid_token"}`.
#### POST /api/auth/request-verification
Requires a session. `200 {"ok":true,"emailSent":true}` when sent; `200 {"ok":true,"alreadyVerified":true}`; `503 {"error":"email_not_configured"}` without a provider; `502 {"error":"email_send_failed"}` if the provider rejects it. Rate limit: 3 per hour.
#### POST /api/auth/verify-email
Body: `{"token":"..."}`. `200 {"ok":true}` and sets `users.email_verified_at`. Invalid, expired or used token: `400 {"error":"invalid_token"}`.

## Account data (`/api/users`)

All routes need a session cookie and answer `503 {"error":"database_not_configured"}` when `DATABASE_URL` is not set. State-changing routes (`POST`, `PUT`) also need the CSRF header (`x-csrf-token`, from `GET /api/auth/csrf`) and an allowed `Origin`.

### GET /api/users/export

Rate limited (default preset). Returns `200` with a JSON file (`Content-Disposition: attachment`) holding every row the user owns: `account` (id, email, role, verification and creation dates), `trustedContacts`, `conversations`, `messages`, `aiMemory`, `cycleRecords`, `emergencyEvents`, `journeys`, `checkIns`, `notificationDeliveries`, `incidents`, `attachments` (metadata only), `consentRecords`, `supportTickets`, `subscriptions`, `usageCounters`.

- Encrypted fields (message text, AI memory, cycle symptoms/notes, incident description/notes) are decrypted when `ENCRYPTION_KEY` is configured (`"encryptedFields": "decrypted"`). Otherwise they are `null` and the file says `"encryptedFields": "excluded"` with an explanatory `note`.
- Password hashes, token hashes and session data are never included.
- Writes an audit entry `user.export`. `401` without a session, `429` when rate limited.

### POST /api/users/delete

Body: `{ "password": "<current password>" }`. Checks session, CSRF and the password (`403 {"error":"invalid_password"}` if wrong; the attempt is audited and nothing is deleted). On success it deletes the user row, and database cascades remove sessions, contacts, conversations and messages, AI memory, cycle records, emergency events, journeys and check-ins, incidents and attachment metadata, consent records, subscriptions and usage counters. Support tickets and earlier audit rows are detached from the user (`user_id`/`actor_id` set to null). The only record kept is an audit entry `user.delete` with a null actor, the opaque user id and the result; it contains no personal content. The session cookie is cleared. Response: `200 {"ok":true}`. Attachment files in blob storage are not removed by this route (no Private_Storage provider is wired yet).

### GET /api/users/consents

Returns `{ "consents": [{ "purpose", "state", "policyVersion", "updatedAt" }] }` with one entry for each purpose: `location_sharing`, `ai_memory`, `journey_sharing`, `analytics`, `image_analysis`. `state` is `granted`, `revoked` or `not_set`.

### PUT /api/users/consents

Body: `{ "purpose": "<purpose>", "state": "granted" | "revoked", "policyVersion": "<string, max 32>" }`. Appends a consent record (history is kept; the newest record wins) and writes an audit entry `consent.change` with the purpose and state. `400 invalid_request` with per-field codes on bad input. Response: `200 {"consent": {...}}`.
