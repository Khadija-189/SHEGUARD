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
  "scheduler": "not_configured",
  "version": "2.0.0",
  "time": "2025-01-01T00:00:00.000Z"
}
```
`scheduler` is `configured` when `CRON_SECRET` is set (the Check_In_Job can be called), otherwise `not_configured`. `configured` is the LLM state (kept for backward compatibility): `true` when both `LLM_API_KEY` and `LLM_MODEL` are set. The client calls this before each Girl AI message and uses the proxy only if `configured === true`. Each service is `configured` when its variables are set: `database` (`DATABASE_URL`), `llm` (as above), `vision` (`VISION_API_KEY`), `notification` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`), `email` (`RESEND_API_KEY`, `EMAIL_FROM`), `storage` (`BLOB_READ_WRITE_TOKEN`), `routing` (`ROUTING_BASE_URL`). Client helper: `src/services/healthService.ts` (`fetchHealth`, `useHealth`).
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
| 429 | `{"error":"rate_limited","retryAfterSeconds":N}` + `Retry-After` | per-user limit (signed in: 20/min and 30/hour, keyed by user id) or per-IP limit (anonymous: `chat` preset, 20/min) |
| 429 | `{"error":"ai_rate_limited","retryAfterSeconds":N}` + `Retry-After` | the LLM provider returned 429 (after one retry); `Retry-After` is capped at 60 s |
| 503 | `{"error":"ai_not_configured"}` | no API key or model (null provider) |
| 502 | `{"error":"ai_unavailable"}` | provider error (including 401/403), bad response or network failure (generic, no details) |
| 504 | `{"error":"ai_timeout"}` | no provider answer within 30 s |
Provider handling (`api/_lib/providers/llm.ts`): one `AbortController` deadline of 30 s covers everything. A single retry happens only on provider 429 or 5xx, after a 500 ms backoff, and only if it fits inside the deadline. Provider bodies, headers and the API key are never returned or logged.

Client behaviour (`src/services/girlAiService.ts`): messages flagged as danger, self-harm or abuse are answered by the local vetted reply and never sent to the proxy. Any proxy failure falls back to Local Demo Mode. The mode label stays `Local demo mode (not a real AI model)` whenever the real AI was not used, and a separate note (`data-testid="mode-notice"`) says why: `AI not configured`, `AI temporarily unavailable, using local demo`, or `Rate limit reached, try again in N seconds` (N from `Retry-After`). Local replies are never presented as real AI.

**Known gap:** the client calls the relative URLs `/api/health` and `/api/chat`. `VITE_API_BASE_URL` is not read anywhere in `src/`, and `vite.config.ts` defines no dev proxy. The proxy is therefore reachable from the app only on the same origin. **Not tested with a real LLM.**

### Saving conversations from `/api/chat` (optional)

Add `"conversationId": "<uuid>"` or `"save": true` to the body to save the exchange to the signed-in user's account. The request is saved only when **all** hold: a valid session cookie, the user's `conversation_history` consent is `granted` (default off; set it with `PUT /api/users/consents`), and the CSRF header and rate limit (chat preset, 20 per minute) pass. `save: true` without `conversationId` creates a new conversation titled "New conversation". The last `user` message and the reply are stored, encrypted with AES-256-GCM (AAD `messages.content_enc:<userId>`); conversation titles are plain text, so do not put sensitive text in them.

Without these fields, or when anonymous, the endpoint behaves exactly as above and stores nothing. When saving was requested the response adds fields: `{ "reply", "saved": true, "conversationId" }` or `{ "reply", "saved": false, "reason": "not_signed_in" | "consent_not_granted" | "save_failed" }`. The reply is returned even if saving fails. Extra errors: `400 invalid_payload` (malformed `conversationId`/`save`), `403 csrf_failed`, `429 rate_limited`, `404 not_found` (conversation is not yours).

Server extension point: `chatContextProviders` in `api/_lib/conversations/chatPersistence.ts` is an empty list of functions `({ user, db }) => string | null`. For signed-in users, their results are sent to the LLM as system messages after the Safety_Rules (which stay first). Providers must check their own consent.

## Saved conversations (`/api/conversations`)

Source: `api/_lib/conversations/`. Session required (`401`), `503 database_not_configured` without a database, strict ownership (other users' ids answer `404 not_found`). Writes need CSRF and an allowed `Origin`.

- `GET /api/conversations`: `200 {"conversations":[{id,title,createdAt}]}`, newest first (max 200).
- `POST /api/conversations`: body `{"title"?: string 1-120}` (unknown fields rejected). `201 {"conversation"}`.
- `GET /api/conversations/:id`: `200 {"conversation"}`.
- `PATCH /api/conversations/:id`: rename, body `{"title": string 1-120}`. `200 {"conversation"}`.
- `DELETE /api/conversations/:id`: `204`; its messages are deleted too.
- `DELETE /api/conversations`: delete all of the caller's conversations. `200 {"deleted": n}`.
- `GET /api/conversations/:id/messages?limit=50&offset=0`: oldest first, `limit` 1-100. `200 {"messages":[{id,role,content,source,createdAt}],"total":n,"nextOffset":n|null}`. Bad paging values: `400 invalid_request`.

Audit entries: `conversation.create|rename|delete|delete_all` (no content). Account deletion and `/api/users/export` already cover conversations.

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
Source: `api/_lib/auth/*.ts`, mounted by `server/index.ts`. On Vercel the whole Express app runs as one function (`api/index.ts`, reached through the `/api/(.*)` rewrite in vercel.json) to stay within the Hobby plan's 12-function limit. New routes are added to the Express app, not as new files in `api/`.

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

Returns `{ "consents": [{ "purpose", "state", "policyVersion", "updatedAt" }] }` with one entry for each purpose: `location_sharing`, `ai_memory`, `journey_sharing`, `analytics`, `image_analysis`, `cycle_sharing_with_ai`, `conversation_history`. `state` is `granted`, `revoked` or `not_set`.

### PUT /api/users/consents

Body: `{ "purpose": "<purpose>", "state": "granted" | "revoked", "policyVersion": "<string, max 32>" }`. Appends a consent record (history is kept; the newest record wins) and writes an audit entry `consent.change` with the purpose and state. `400 invalid_request` with per-field codes on bad input. Response: `200 {"consent": {...}}`.
## AI memory (`/api/memory`)

Requires a session. Every route except the two DELETE routes also requires a current granted `ai_memory` consent (the newest consent record for that purpose is `granted`); otherwise `403 {"error":"consent_required"}`. Writes need CSRF and are rate limited; reads use the default rate limit. Another user's item id answers `404 {"error":"not_found"}`. Items are stored encrypted (AES-256-GCM, AAD `ai_memory.content_enc:<userId>`); without `ENCRYPTION_KEY` answers `503 encryption_not_configured`. Raw conversation text is never stored automatically: an item exists only after a proposal.

- `GET /api/memory`: `{ "items": [approved], "proposals": [pending] }`. Each entry: `id, category, text, sensitive, status ("approved"|"proposed"), approvedAt, createdAt`.
- `POST /api/memory/proposals`: body `{ "category": "preference"|"routine"|"people"|"interest"|"health"|"cycle"|"other", "text": "<1-300 chars>" }`. Stores a `proposed` item, which the AI does not use. `201 {"item"}`; `409 memory_full` at 200 items.
- `POST /api/memory/:id/approve`: makes the item usable by the AI. Sensitive categories (`health`, `cycle`) need body `{ "confirmSensitive": true }`, otherwise `400 sensitive_confirmation_required`. Nothing is ever auto-approved.
- `POST /api/memory/:id/reject`: deletes a pending proposal (`409 not_a_proposal` for an approved item).
- `PATCH /api/memory/:id`: body `{ "text" }`; edits the text, keeping category and approval state.
- `DELETE /api/memory/:id` and `DELETE /api/memory` (delete all, returns `{ "ok": true, "deleted": n }`): allowed without consent so a user who withdrew consent can still erase memory.

Server helpers: `getApprovedMemoryForPrompt(userId, db, { maxItems = 20, maxChars = 2000 })` returns approved texts only, and `[]` unless consent is currently granted. `onConsentRevoked(userId, db)` runs when `PUT /api/users/consents` revokes `ai_memory`: memory use stops at once, pending proposals are discarded, and the consent response includes `memory: { approvedRemaining, offerDelete }` so the client can offer deletion.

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
- `POST /api/sos/:id/notify`: hands the event's message to the SMS provider (Twilio, via `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`). Session, CSRF and the `sos` rate limit apply; only the owner's event (else `404`). `409 test_mode_never_sends` for `test` events, `409 event_cancelled`, `503 notification_not_configured` when Twilio is not configured (nothing is faked). It sends only to the event's selected contacts that are `verified`, not disabled, and have `notifySos` consent. `422 no_eligible_contacts {skipped}` when none qualify. Success: `200 {event, results:[{contactId, status}], skipped:[{contactId, reason}]}` with `status` `sent_to_provider` (the provider accepted it; delivery is NOT confirmed) or `failed`, and `reason` one of `unverified | no_consent | disabled | already_sent`. One `notification_deliveries` row per contact; a retry replaces a `failed` row and never re-sends to contacts already `sent_to_provider`. This route never writes `delivered`; that comes only from the provider webhook. The event's aggregate `deliveryStatus` becomes `sent_to_provider` if any contact was accepted, otherwise `failed`. The message body, phone numbers and token are never logged.
- `POST /api/notifications/webhooks/twilio`: Twilio delivery-status callback (`application/x-www-form-urlencoded`, no session or CSRF). The `X-Twilio-Signature` header (base64 HMAC-SHA1 of the configured public URL plus the sorted POST parameters, keyed with `TWILIO_AUTH_TOKEN`) is verified in constant time before any database access; a missing or invalid signature is `403 invalid_signature` with no change, and `503 webhook_not_configured` when `TWILIO_AUTH_TOKEN` or the public URL is unset. The URL is built from `TWILIO_WEBHOOK_URL` or `SITE_URL` + `/api/notifications/webhooks/twilio`, never from request headers. `MessageStatus` maps `queued|accepted|sending|sent` to `sent_to_provider`, `delivered` to `delivered`, `undelivered|failed` to `failed`; other statuses, unknown `MessageSid`s and placeholder ids (`failed:*`, `unknown:*`) are ignored with `200`. Only the matching `notification_deliveries` row changes. `delivered` and `failed` are final, so out-of-order or repeated callbacks do not change them. The event's aggregate `deliveryStatus` is recomputed: `delivered` if at least one contact is delivered, else `sent_to_provider` if any is still unconfirmed, else `failed`. When the webhook URL is configured, `POST /api/sos/:id/notify` passes it to Twilio as `StatusCallback`. Phone numbers and bodies are never logged.
- Event fields: `id, mode, status ("active"|"cancelled"), locationConsent, lat, lng, message, contactIds, deliveryStatus, createdAt, deliveries`. Delivery_Status values: `not_attempted, prepared, sent_to_provider, delivered, failed, unknown`.

## Journeys (`/api/journeys`)
Session required, CSRF on writes, `default` rate limit. Other users' journeys are `404`.
- `GET /api/journeys`, `GET /api/journeys/:id` (the detail view also lists `checkIns`).
- `POST /api/journeys`: `{startText, destinationText, eta, contactIds?, checkInIntervalMinutes? (5-240), status? ("planned"|"active", default "planned"), shareConsent? (default false), missedCheckinDeadline?}`. `contactIds` must be the user's own contacts. Contact information is shared only when `shareConsent` is true. Starting a journey with an interval schedules `pending` check-ins until the ETA (max 48). The Check_In_Job that marks them `missed` is a separate cron endpoint (see Check-in cron).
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

## Image analysis (`/api/vision`)

### POST /api/vision/analyze

Describes an image for Girl AI. Requires a session, CSRF token, and a **current granted `image_analysis` consent** (`PUT /api/users/consents`). Rate limit: 6 requests per minute per IP.

- Body: the **raw image bytes** (not JSON, not base64; a JSON content type is rejected with 415). Raw bytes were chosen over base64 JSON because they avoid the 33% size overhead, so the 4 MB limit (under Vercel's ~4.5 MB request cap) holds real images. The `Content-Type` header is ignored; the type is detected by magic bytes (JPEG, PNG, WebP).
- Optional header `X-Vision-Question`: URL-encoded question, at most 500 characters.
- Embedded metadata (EXIF/GPS, XMP, comments) is stripped before the bytes go to the provider.
- Response `200`: `{ "analysis": "..." }`.
- Errors: `401` no session, `403 csrf_failed`, `403 consent_required`, `400 invalid_request` (bad question) or `invalid_image` (unparseable image), `413 payload_too_large`, `415 unsupported_media_type`, `429 rate_limited`, `503 vision_not_configured` (no provider; no description is ever produced), `502 vision_failed` (provider error; nothing is invented).
- **No retention:** the image is held in memory for the request only. It is not written to the database, storage or logs. Saving an image to a conversation is a separate, explicit user action.
- Env: `VISION_API_KEY` (required, also drives the `vision` state in `/api/health`), `VISION_MODEL` (default `gpt-4o-mini`), `VISION_BASE_URL` (default `https://api.openai.com/v1`). No fallback to `LLM_*`.
- Client: `src/services/visionService.ts`, `src/components/girlAi/ImageAttach.tsx`.

## Cycle tracker (`/api/cycle`)

Source: `api/_lib/cycle/`, shared logic in `src/shared/cycle.ts`. Requires a session (`401`), `503 database_not_configured` without a database. Writes need CSRF and an allowed `Origin`. Every query is filtered by the session user id; another user's id (or a malformed id) is `404 not_found`. Records are listed newest first (max 600 per user; `409 record_limit_reached` beyond that).

- `GET /api/cycle`: `200 {"records":[{id, periodStart, periodEnd, symptoms[], flow, notes}], "suggestion": {suggest, reasons[], message?}}`.
- `POST /api/cycle`: body `{periodStart: "YYYY-MM-DD", periodEnd?: "YYYY-MM-DD"|null, symptoms?: string[], flow?: "spotting"|"light"|"medium"|"heavy"|"very_heavy"|null, notes?: string (max 1000)|null}`. Unknown fields are rejected. `201 {"record", "suggestion"}`.
- `GET /api/cycle/:id`, `PATCH /api/cycle/:id` (non-empty subset of the create fields; `null` clears `periodEnd`, `flow` and `notes`), `DELETE /api/cycle/:id` (`204`).
- `DELETE /api/cycle`: deletes every cycle record of the user. `200 {"ok":true,"deleted":n}`.
- `GET /api/cycle/estimate`: `200 {"estimate", "suggestion"}`. With fewer than 3 records `estimate` is `{"status":"insufficient_data","recordsNeeded":3,"recordCount":n,...}`. Otherwise `{"status":"ok","averageCycleLengthDays","variabilityDays","shortestCycleDays","longestCycleDays","lastPeriodStart","nextPeriod":{"estimated","earliest","latest"}}`. `estimated` is the last start plus the rounded mean interval between consecutive starts; `earliest`/`latest` is a range that always contains it. Every estimate carries `label: "Estimate only – not a medical diagnosis"` and `disclaimer: "This is an estimate, not a guarantee, and not medical advice."`. It never diagnoses.

**Date validation** (field-specific codes in `400 {"error":"invalid_request","fields":{...}}`): `periodStart`/`periodEnd` must be real calendar dates (`invalid_date`); neither may be more than one day after today in UTC (`date_in_future`); `periodEnd` must not be earlier than `periodStart` (`end_before_start`) and the period must be shorter than 31 days (`period_too_long`). The `cycle_records_dates_check` database constraint is the last line of defence.

**Documented symptom list**: `cramps, headache, fatigue, mood_changes, bloating, nausea, back_pain, breast_tenderness, spotting, severe_pain, very_heavy_bleeding, passing_large_clots, fainting, fever, bleeding_between_periods`. Anything else is `400 symptoms.<i>: invalid_value`.

**Professional-consultation suggestion**: looking at the 6 most recent records, `suggest` is true (with `message: "Consider speaking to a healthcare professional about this."`) when a record has `severe_pain`, `very_heavy_bleeding`, `passing_large_clots`, `fainting`, `fever` or `bleeding_between_periods` (`concerning_symptoms`) or flow `very_heavy` (`very_heavy_flow`); when starts are fewer than 21 days apart (`short_cycles`), more than 35 (`long_cycles`) or more than 90 (`long_gap`) days apart; or when a period lasts more than 10 days (`long_period`). The tracker never names a medication or a dose.

**Storage**: symptoms and flow are one AES-256-GCM encrypted JSON document in `symptoms_enc` (AAD `cycle_records.symptoms_enc:<userId>`); notes are in `notes_enc` (AAD `cycle_records.notes_enc:<userId>`). Dates are plain columns. Without `ENCRYPTION_KEY`, routes that touch these fields answer `503 encryption_not_configured`. Export (`/api/users/export`, `cycleRecords[]`, where `symptoms` is that JSON text), import and account deletion (cascade) already cover cycle records; the audit log records `cycle.create|update|delete|delete_all` without content.

**Sharing with Girl AI**: the consent purpose `cycle_sharing_with_ai` (via `PUT /api/users/consents`) is off until granted. Server helper `getCycleSummaryForPrompt(userId, db)` (`api/_lib/cycle/index.ts`) returns `null` unless the newest consent records for both `ai_memory` and `cycle_sharing_with_ai` are `granted` (Req 14.10). When granted it returns only `{lastPeriodStart, recordCount, averageCycleLengthDays, estimatedNextWindow:{earliest,latest}|null, label}`, read from the plain date columns; symptoms, flow and notes are never read or returned. It is not yet wired into `chatContextProviders`; that wiring is a follow-up for the chat task.

## Route estimate (`/api/routing`)

`POST /api/routing/route` with `{ "from": {"lat","lng"}, "to": {"lat","lng"}, "profile": "foot" | "car" }` (profile defaults to `foot`). No session is required. Nothing is stored and coordinates are never logged. Rate limit: 30 requests per minute per IP (429 with `Retry-After`).

Responses (HTTP 200): `{ "status": "ok", "distanceMeters", "durationSeconds" }`, or `{ "status": "not_configured" | "failed" | "no_route" }`. Invalid coordinates or profile return 400 `invalid_payload`. The result is a route estimate from the configured routing service, not a safety rating.

Configured with `ROUTING_BASE_URL` (OSRM-compatible, 10 s timeout). The public demo server `https://router.project-osrm.org` has usage limits and is not for production; self-host OSRM instead.

## Check-in cron (`GET /api/cron/check-ins`)
Not a user route. Vercel Cron (or any external scheduler) calls it with `Authorization: Bearer $CRON_SECRET`; Vercel adds that header itself when the `CRON_SECRET` environment variable is set.
- `503 {"error":"cron_not_configured"}` when `CRON_SECRET` is unset; `401 {"error":"unauthorized"}` for a missing or wrong token (constant-time compare); `503 database_not_configured` without a database.
- The sweep claims, in one statement with `FOR UPDATE SKIP LOCKED`, every `pending` check-in whose `dueAt` has passed on an `active` journey and marks it `missed`. A check-in is claimed once, so repeated or concurrent runs never process it twice.
- Per journey (one message per journey per run, attached to its earliest missed check-in) contacts are notified only if the journey has `shareConsent`, and the contact is selected for the journey, `verified`, not disabled and has `notifyCheckin`. Messages go through the same SMS provider as `/api/sos/:id/notify`. `notification_deliveries` rows are `sent_to_provider` (provider accepted it, not proof of delivery) or `failed`.
- If the SMS provider is not configured the check-ins are still marked `missed`, nothing is sent, no delivery rows are written, `check_ins.missed_notify_reason` is `notification_not_configured` and the run `reason` says the same.
- Every run writes a `cron_runs` row (`job`, `startedAt`, `finishedAt`, `outcome` ok/error, `missedCount`, `notifiedCount`, `failedCount`, `reason`). Response: `{outcome, missed, notified, failed, reason}`.
- `GET /api/cron/status` (session required, `database_not_configured` 503 without a DB, `401` signed out): `{"lastRunAt": "<ISO time>"|null, "outcome": "ok"|"error"|null}` for the most recent `check-ins` run. No counts or journey data. The Journey Planner page shows "Missed check-in alerts: last checked <relative time>" with the Hobby once-a-day note when `scheduler` and `notification` are both `configured`, and "Missed check-in alerts: awaiting configuration" otherwise. In-app reminders still only appear while the app is open.
- Schedule: `vercel.json` has a daily cron (`0 3 * * *`). Vercel's Hobby plan allows cron jobs to run only once per day ([Vercel cron usage and pricing](https://vercel.com/docs/cron-jobs/usage-and-pricing)), so on Hobby a missed check-in is only noticed once a day. Timely alerts need the Pro plan with a more frequent schedule, or an external scheduler that calls this endpoint with the secret.

## Admin API (`/api/admin`)

Source: `api/_lib/admin/`, mounted by `server/index.ts`. Every route checks the Role on the server: `401 {"error":"unauthenticated"}` without a session, `403 {"error":"forbidden"}` for other roles, `503 database_not_configured` without a database. Writes also need the CSRF header and an allowed `Origin`, are rate limited (default preset), and write an audit entry with allowlisted, non-personal metadata. Only the `admin` role is allowed, except the ticket routes (`admin` and `support`). There is no admin UI in this API; create the first admin from the CLI (below).

**Bootstrap:** `DATABASE_URL=... npm run admin:grant -- <email>` promotes an existing user to `admin`, revokes their sessions and audits `admin.grant_cli` (script: `scripts/admin-grant.ts`).

| Route | Purpose |
|---|---|
| `GET /users?q=<email prefix>&limit=1..100&offset=` | `{users:[{id,email,role,status,createdAt,emailVerified}],total,limit,offset}`. Never returns password hashes, tokens or health data. |
| `POST /users/:id/suspend` | Sets `status: suspended` and deletes all of the user's sessions. Audit `admin.user.suspend`. |
| `POST /users/:id/reactivate` | Clears the suspension. Audit `admin.user.reactivate`. |
| `PATCH /users/:id/role` `{role: admin\|support\|user}` | Changes the role (the user's sessions are revoked). Audit `admin.user.role_change`. |
| `GET /resources` | All directory entries plus `counts {total, verified, unverified}`. Create, update, delete and verify stay on `/api/resources`. |
| `GET /flags`, `PUT /flags/:key` `{enabled, description?}`, `DELETE /flags/:key` | Feature flag CRUD (`PUT` creates or updates; key `[a-z0-9_.-]`, max 64). Audit `admin.flag.create\|update\|delete`. |
| `GET /plans`, `PATCH /plans/:name` `{girlAiDailyLimit?, maxContacts?}` | Free, Premium and Organization definitions (created with default limits on first read). |
| `GET\|PUT /plans/assignments/:userId` `{plan}` | Per-user plan assignment (limits only). Audit `admin.plan.assign`. |
| `GET /analytics?days=1..90` | Aggregate counts only. |
| `GET /health` | The `/api/health` body plus `databaseReachability` (`reachable`/`unreachable`) and `lastCheckInRun` (`{at, outcome}` or `null`). |
| `GET /tickets?status=`, `PATCH /tickets/:id` `{status: open\|in_progress\|resolved\|closed}` | Support tickets for `admin` and `support`. Audit `admin.ticket.update`. |

**Errors on user changes:** `409 {"error":"cannot_modify_self"}` when an admin tries to demote or suspend themselves; `409 {"error":"last_admin"}` when the change would leave no active admin (the self-check normally triggers first, because only an active admin can call these routes).

**Billing:** no Billing_Provider exists. Plan and assignment responses always carry `billing: "not_configured"` (assignments also `paymentStatus: "none"`). Nothing is charged and no paid subscription is ever reported as active; Premium and Organization billing is "Planned – not implemented".

**Analytics:** `{windowDays, generatedAt, users:{total,emailVerified,suspended}, signupsPerDay:[{day,count}], activeSessions, behaviour:{basis:"analytics_consent_granted", consentedUsers, sosEventsByMode:{real,test}, journeysByStatus, journeysTotal}}`. Account counts cover all users. SOS and journey counts include only users whose latest `analytics` consent is `granted`. No per-user data, message contents, locations, cycle data or memory is returned.

## Support tickets and the public contact form

Source: `api/_lib/support/index.ts`, mounted by `server/index.ts`. Without a database every route answers `503 {"error":"database_not_configured"}`. Messages are stored as plain text in `support_tickets.body` (the table has no encrypted column); staff read them through `/api/admin/tickets`.

### Signed-in tickets: `/api/support-tickets`

| Route | Behaviour |
| --- | --- |
| `POST /api/support-tickets` `{subject, message}` | Session, CSRF and Origin required; strict rate limit (5 per hour per IP, preset `supportTicket`). `subject` 1-150 chars, `message` 1-2000 chars, unknown fields rejected. `201 {"ticket": {id, reference, subject, message, status, createdAt}}`. `400 invalid_request` with `fields` codes (never the input). |
| `GET /api/support-tickets` | The caller's own tickets, newest first (max 100), with `status` (`open`, `in_progress`, `resolved`, `closed`). `401` without a session. |
| `GET /api/support-tickets/:id` | One own ticket. `404 not_found` for another user's ticket, an anonymous ticket or a malformed id. |

### Public contact form: `POST /api/contact`

No session. Needs the CSRF token (`GET /api/auth/csrf`, header `x-csrf-token` plus cookie) and an allowed Origin (`403 csrf_failed` otherwise). Rate limited per IP (3 per hour, preset `contact`; `429 rate_limited` with `Retry-After`). Body `{email, message, website?}`: `email` must be a valid address, `message` 1-2000 chars, `website` is a honeypot that must stay empty. Creates a ticket with no user (subject "Contact form message"; the body begins with `Reply to: <email>`). Response `201 {"ok": true, "ticketReference": "SG-XXXXXXXX"}`; the input is never echoed. A filled honeypot gets the same success shape but nothing is stored. The web client shows "Contact form awaiting configuration" and keeps the mailto link when this endpoint answers 503, fails, or is unreachable. The mailto address (`CONTACT_EMAIL` in `src/pages/public/ContactPage.tsx`) is a placeholder and must be replaced before launch.
