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

Rate limited (default preset). Returns `200` with a JSON file (`Content-Disposition: attachment`) in the versioned `sheguard-export` format (see [docs/EXPORT_FORMAT.md](docs/EXPORT_FORMAT.md): top-level `format`, `formatVersion`, `source: "server"`, `exportedAt`) holding every row the user owns: `account` (id, email, role, verification and creation dates), `trustedContacts`, `conversations`, `messages`, `aiMemory`, `cycleRecords`, `emergencyEvents`, `journeys`, `journeyContacts`, `checkIns`, `notificationDeliveries`, `incidents`, `attachments` (metadata only), `consentRecords`, `supportTickets`, `subscriptions`, `usageCounters`.

- Encrypted fields (message text, AI memory, cycle symptoms/notes, incident description/notes, SOS message) are decrypted when `ENCRYPTION_KEY` is configured (`"encryptedFields": "decrypted"`). Otherwise they are `null` and the file says `"encryptedFields": "excluded"` with an explanatory `note`.
- Password hashes, token hashes and session data are never included.
- Writes an audit entry `user.export`. `401` without a session, `429` when rate limited.

### POST /api/users/import

Restores a `sheguard-export` file (`source: "server"`, version 1) into the signed-in user's account. Needs session, CSRF and an allowed `Origin`; rate limited (10 per hour per client). The request body is the export file itself, up to 2 MB (`413 {"error":"payload_too_large"}` beyond that; the global JSON limit for other routes stays 256 KB).

- The file is validated with the same zod schema the client uses. A foreign file, an unknown `formatVersion`, a malformed entry, duplicate ids, a dangling reference or more than one primary contact gives `400 {"error":"invalid_export_file","reason":"not_sheguard_export" | "unsupported_version" | "invalid","fields":{...}}` and changes nothing. A `source: "local"` (device) file gives `400 {"error":"unsupported_source"}`.
- Only into an empty account: if the user already has any contact, SOS event, journey, incident, cycle record, AI memory item, conversation or consent record, the answer is `409 {"error":"account_not_empty","sections":[...]}` and nothing changes. The check and all inserts run in one transaction with the user row locked, so it is all or nothing and two concurrent imports cannot both succeed.
- Ids and owner fields in the file are never used. Every row gets a new id and the caller's user id; references between rows are re-pointed.
- Sensitive text is encrypted again with `ENCRYPTION_KEY` (`503 {"error":"encryption_not_configured"}` if the key is missing; nothing is imported).
- Safety normalisation: contacts are imported `unverified`; provider delivery results are not imported (events become `not_attempted`, or `prepared` if the file said so for a real event); planned or active journeys are imported as `cancelled` with no missed-check-in deadline and their pending check-ins are dropped, so an import cannot trigger a live alert; consent records are never restored as granted: they are stored as `revoked` (purpose, policy version and date kept), so the user must grant each consent again; account, subscriptions, support tickets, usage counters, notification deliveries and attachments are not imported. Attachment files are not part of exports.
- Records whose text was excluded from the file (`encryptedFields: "excluded"`) are skipped and counted.

Response `201`: `{ "ok": true, "imported": { "trustedContacts": n, ... }, "skipped": { "<section>": n }, "adjusted": ["contacts_unverified", "live_journeys_cancelled", "delivery_status_reset", "event_contact_refs_dropped", "rows_without_text_skipped"] }`. Audit entry `user.import` (result and total count only). `401` without a session, `429` when rate limited.

### POST /api/users/delete

Body: `{ "password": "<current password>" }`. Checks session, CSRF and the password (`403 {"error":"invalid_password"}` if wrong; the attempt is audited and nothing is deleted). On success it deletes the user row, and database cascades remove sessions, contacts, conversations and messages, AI memory, cycle records, emergency events, journeys and check-ins, incidents and attachment metadata, consent records, subscriptions and usage counters. Support tickets and earlier audit rows are detached from the user (`user_id`/`actor_id` set to null). The only record kept is an audit entry `user.delete` with a null actor, the opaque user id and the result; it contains no personal content. The session cookie is cleared. Response: `200 {"ok":true}`. Attachment files in blob storage are deleted before the rows (best effort).

### GET /api/users/consents

Returns `{ "consents": [{ "purpose", "state", "policyVersion", "updatedAt" }] }` with one entry for each purpose: `location_sharing`, `ai_memory`, `journey_sharing`, `analytics`, `image_analysis`. `state` is `granted`, `revoked` or `not_set`.

### PUT /api/users/consents

Body: `{ "purpose": "<purpose>", "state": "granted" | "revoked", "policyVersion": "<string, max 32>" }`. Appends a consent record (history is kept; the newest record wins) and writes an audit entry `consent.change` with the purpose and state. `400 invalid_request` with per-field codes on bad input. Response: `200 {"consent": {...}}`.
## Resource directory (`/api/resources`)
Source: `api/_lib/resources/`. Needs `DATABASE_URL` (`503 database_not_configured` otherwise). Entry shape: `{ id, category, name, contact, region, source, lastVerifiedAt, verifiedBy, verificationStatus }`. `verificationStatus` is `verified` only when both `source` and `lastVerifiedAt` are set; otherwise `unverified`. Unverified entries are returned, flagged, never hidden. No entries are invented: the table starts empty until `npm run db:seed` loads the client seed (`src/data/pakistanServices.ts`) or an admin adds entries.
### GET /api/resources
Public, no session. Optional query `category`, `region`, `country` (the table has a single location column, so `country` filters the same field as `region`). Unknown query keys: `400 invalid_request`. Response: `200 {"resources": [...]}` ordered by category then name.
### GET /api/resources/:id
Public. `200 {"resource": {...}}` or `404 not_found`.
### POST /api/resources
Admin only. Body: `{ category, name, contact, region, source? }` (unknown fields, including `lastVerifiedAt` and `verifiedBy`, are rejected). Response `201 {"resource"}`, always unverified. Audit entry `resource.create`.
### PATCH /api/resources/:id
Admin only. Any subset of the create fields (at least one). Every edit resets the entry to unverified (clears `lastVerifiedAt` and `verifiedBy`). Audit entry `resource.update`.
### DELETE /api/resources/:id
Admin only. `200 {"ok":true}`, `404 not_found`. Audit entry `resource.delete`.
### POST /api/resources/:id/verify
Admin only. Body: `{ "source": "<string, 1-200>" }` (required). Sets `source`, `lastVerifiedAt` to now and `verifiedBy` to the admin's user id, and writes audit entry `resource.verify`. Response `200 {"resource"}`.
All write routes check CSRF, then the default rate limit, then the session role: `403 csrf_failed`, `429 rate_limited`, `401 unauthenticated`, `403 forbidden`; invalid bodies give `400 invalid_request` with per-field codes.
### Seeding
`npm run db:seed` (needs `DATABASE_URL`, run `npm run db:migrate` first) inserts the entries from `src/data/pakistanServices.ts`. It skips entries that already exist (same category, name, region and number) and never sets a source, date or verifier.

## Trusted contacts (`/api/contacts`)

Source: `api/_lib/contacts/*.ts`, mounted by `server/index.ts`. Requirement 19. Every route needs a session cookie and is rate limited (default preset). `503 {"error":"database_not_configured"}` without `DATABASE_URL`. `POST`, `PATCH` and `DELETE` also need the CSRF header and an allowed `Origin` (`403 csrf_failed`). Every query is filtered by the session user id. A contact that does not exist or belongs to someone else is `404 {"error":"not_found"}` (never 403); a malformed id is also 404. Phone numbers are stored as plain text, because `trusted_contacts.phone` has no encrypted column in `db/schema.ts`.

Contact object: `{ id, name, phone, email, isPrimary, notifySos, notifyJourney, notifyCheckin, verificationState ("unverified" | "verified"), disabled, createdAt }`. `notifySos`, `notifyJourney` and `notifyCheckin` are the per-contact sharing preferences (default true).

- `GET /api/contacts`: `200 {"contacts":[...]}`, oldest first.
- `POST /api/contacts`: body `{name, phone, email?, isPrimary?, notifySos?, notifyJourney?, notifyCheckin?}`. Phone: optional `+` and 7 to 15 digits (spaces and dashes are stripped). `201 {"contact"}`. The first contact is always primary. `isPrimary: true` demotes the old primary. `400 invalid_request` with per-field codes (`name: "required"`, `phone: "invalid_phone"`, unknown fields rejected). `409 contact_limit_reached` at 25 contacts.
- `GET /api/contacts/:id`: `200 {"contact"}`.
- `PATCH /api/contacts/:id`: any subset of the create fields plus `disabled`; at least one field. Changing the phone or email resets a `verified` contact to `unverified` and discards pending codes. `isPrimary: false` on the current primary is `409 primary_required` (promote another contact instead).
- `DELETE /api/contacts/:id`: `200 {"ok":true}`. Deleting the primary promotes the oldest remaining contact.
- `POST /api/contacts/:id/primary`: makes the contact the only primary, in one transaction. The partial unique index `trusted_contacts_one_primary_idx` enforces one primary per user at the database level.

### Contact verification

Verification state becomes `verified` only after the contact's code is confirmed. Nothing else sets it.

- `POST /api/contacts/:id/verify/request`: body `{"channel":"sms"|"email"}` (default `sms`; `email` needs the contact to have an email, else `400`). Sends a 6-digit code. `200 {"ok":true,"channel","expiresAt"}` (the code is never returned). `503 {"error":"verification_not_configured"}` when the channel has no provider: SMS needs `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM_NUMBER`; email needs `RESEND_API_KEY` and `EMAIL_FROM`. `502 verification_send_failed` if the provider rejects it (the code is discarded). `429 too_soon` if a code was sent in the last 30 seconds. An already verified contact gets `200 {"ok":true,"alreadyVerified":true}`.
- `POST /api/contacts/:id/verify/confirm`: body `{"code":"123456"}`. `200 {"contact"}` with `verificationState: "verified"`. `400 invalid_code` (with `attemptsRemaining`), `400 code_expired`, `429 too_many_attempts` after 5 wrong attempts (a new code must be requested). Codes expire after 10 minutes, are single use, and are stored only as a salted SHA-256 hash in `contact_verification_codes` (one row per contact; migration `0002_contact_verification_codes`).

Status: **Implemented but awaiting configuration** (SMS/email providers). Tested only with a fake sender; no real Twilio or Resend delivery was run.

### Consent

`/api/consent` is not a separate route. Consent is managed by `GET`/`PUT /api/users/consents` (see Account data above).

## SOS events (`/api/sos`)
Session required. Writes need the CSRF header and use the `sos` rate limit (10/min per IP); reads use `default`. Another user's event is `404 not_found`. Migration `0003_sos_journeys_fields` adds the columns used here.
- `GET /api/sos`: `200 {"events":[...]}`, newest first (max 100).
- `POST /api/sos`: body `{mode: "real"|"test", locationConsent: boolean, lat?, lng?, message?, contactIds?, deliveryStatus?}`. `201 {"event"}`. Coordinates are accepted and stored only when `locationConsent` is true (otherwise `400`, `lat: "location_consent_required"`; both or neither of `lat`/`lng`). `message` is encrypted at rest. `contactIds` must be the user's own contacts (`400 contactIds: "unknown_contact"`). `deliveryStatus` may only be `not_attempted` (default) or `prepared` (the user composed the message in a native app, `real` mode only). Any other value, including `delivered`, `sent` and `sent_to_provider`, is `400`. This route never contacts anyone.
- `GET /api/sos/:id`: `200 {"event"}` including `deliveries: [{contactId, status, updatedAt}]`. Delivery rows are written only by the provider integration; a `test` event never has any (a database check also forbids any `deliveryStatus` other than `not_attempted` on `test` events).
- `PATCH /api/sos/:id`: body is a non-empty subset of `{status: "cancelled", deliveryStatus: "prepared"}`. Provider states (`sent_to_provider`, `delivered`, `failed`, `unknown`) can never be set by a client; they come from provider callbacks. A provider-reported state is never overwritten (`400 deliveryStatus: "not_allowed"`).
- Event fields: `id, mode, status ("active"|"cancelled"), locationConsent, lat, lng, message, contactIds, deliveryStatus, createdAt, deliveries`. Delivery_Status values: `not_attempted, prepared, sent_to_provider, delivered, failed, unknown`.

## Journeys (`/api/journeys`)
Session required, CSRF on writes, `default` rate limit. Other users' journeys are `404`.
- `GET /api/journeys`, `GET /api/journeys/:id` (the detail view also lists `checkIns`).
- `POST /api/journeys`: `{startText, destinationText, eta, contactIds?, checkInIntervalMinutes? (5-240), status? ("planned"|"active", default "planned"), shareConsent? (default false), missedCheckinDeadline?}`. `contactIds` must be the user's own contacts. Contact information is shared only when `shareConsent` is true. Starting a journey with an interval schedules `pending` check-ins until the ETA (max 48). The server-side Check_In_Job that marks them `missed` is not part of this route.
- `PATCH /api/journeys/:id`: subset of `{status, eta, contactIds, shareConsent, missedCheckinDeadline}`. Transitions: `planned` to `active`/`cancelled`, `active` to `completed`/`cancelled`; anything else is `409 invalid_transition`. Closed journeys cannot be edited (`409 journey_closed`). Completing or cancelling deletes pending check-ins.
- `POST /api/journeys/:id/arrive`: safe-arrival confirmation. Active journeys only; sets `completed` and `arrivedAt`.
- `DELETE /api/journeys/:id`: `204`.
- `GET /api/journeys/:id/checkins`; `POST /api/journeys/:id/checkins` with optional `{checkinId}` confirms that check-in, or the earliest pending one, or records an ad-hoc confirmed check-in. `409 journey_not_active` / `already_confirmed`.

## Incidents (`/api/incidents`)
Session required, CSRF on writes, `default` rate limit. Other users' incidents are `404`.
- `GET /api/incidents` (newest `occurredAt` first), `GET /api/incidents/:id`.
- `POST /api/incidents`: `{category: harassment|stalking|assault|online_abuse|theft|other, occurredAt, description, notes?}`. `description` and `notes` are encrypted at rest (AES-256-GCM, bound to the user id). `201 {"incident"}`.
- `PATCH /api/incidents/:id`: any non-empty subset of the create fields; an empty `notes` clears them.
- `DELETE /api/incidents/:id`: `204`. Stored attachment files are deleted first; if storage fails the incident is kept (`502 storage_failed`) so the delete can be retried.

### Incident attachments (`/api/incidents/:id/attachments`)
Session required, CSRF on writes, `default` rate limit, own incidents only (anything else is `404`). Without a storage driver every route that touches files answers `503 {"error":"storage_not_configured"}`; nothing is pretended to be stored.
- `POST /api/incidents/:id/attachments`: body is the **raw image bytes** (no multipart; the `Content-Type` header is ignored). Only JPEG, PNG and WebP, detected by magic bytes (`415 unsupported_media_type` otherwise). Max 5 MB (`413 payload_too_large`; note Vercel serverless functions cap request bodies at about 4.5 MB, so large photos should be resized client-side) and max 10 attachments per incident (`409 attachment_limit_reached`). Malformed images are `400 invalid_image`. Response `201 {"attachment": {id, incidentId, contentType, sizeBytes, metadataStripped}, "metadataWarning"?}`. File names are never taken from the client; blobs are stored under random keys that are never returned.
- `GET /api/incidents/:id/attachments`: list of attachment metadata.
- `GET /api/incidents/:id/attachments/:attId`: session required, streams the file (`Content-Disposition: attachment`, `nosniff`, `no-store`).
- `GET /api/incidents/:id/attachments/:attId/url`: session required; returns `{url, expiresAt, expiresInSeconds: 300}`. The URL is `.../file?token=<exp>.<hmac>`, an HMAC-SHA256 token bound to the attachment id, the owner id and the expiry. `GET .../file?token=` needs no cookie and answers `403 invalid_or_expired_token` for tampered, expired or unknown tokens. The signing key is `ATTACHMENT_SIGNING_KEY`, falling back to `SESSION_SECRET` (`503 signing_not_configured` if neither is set). This is our own check, so it works with any storage driver.
- `DELETE /api/incidents/:id/attachments/:attId`: `204`; deletes the blob, then the row.
- **Metadata**: EXIF (including GPS), XMP, IPTC, comments and PNG text/time chunks are removed losslessly before storing (`imageMeta.ts`), and `metadataWarning` says what was found. `sharp` is not used: it is a large native dependency that is heavy for serverless and would re-encode the image.
- **Storage drivers** (`STORAGE_DRIVER`, `BLOB_READ_WRITE_TOKEN`): Vercel Blob REST API with the read-write token (private access, fetched server-side only); `STORAGE_DRIVER=local` stores under `.data/uploads` for development and tests only and is ignored when `NODE_ENV=production`. Deleting an incident or the account deletes the files too (account deletion is best effort and audits the failure count in `metadata.count`).
