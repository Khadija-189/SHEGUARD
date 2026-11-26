# API Documentation

The optional Backend_Proxy lives in `server/` (Express). Start it with `npm run server` (default port `8787`). All routes are under `/api`. Bodies are JSON (limit 256 kb). Source: `server/index.ts`, `server/routes/*.ts`, `server/validation.ts`.

Nothing here is required for the app to work. Without it the app uses Local Demo Mode and a "local only" sync queue.

## Cross-cutting behaviour

- **CORS / origin check:** a browser request whose `Origin` header is not in `ALLOWED_ORIGINS` gets `403 {"error":"origin_not_allowed"}`. Requests without an `Origin` header (curl) pass.
- **Malformed JSON:** `400 {"error":"invalid_payload"}`. Body over 256 kb: `413 {"error":"invalid_payload"}`. Any other error: `500 {"error":"internal_error"}`.
- **Logging:** the server does not log message content, provider bodies or credentials.
- **No auth.** Anyone allowed by CORS can call it. Do not expose it publicly without rate limiting and authentication (not implemented).

## GET /api/health

Reports only whether the LLM is configured (both `LLM_API_KEY` and `LLM_MODEL` set). It never returns the key.

```bash
curl http://localhost:8787/api/health
```

Response `200`:

```json
{ "configured": false }
```

`true` when configured. The client calls this before each Girl AI message and uses the proxy only if `configured === true`.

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
