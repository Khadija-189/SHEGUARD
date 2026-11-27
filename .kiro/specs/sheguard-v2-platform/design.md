# Design Document: SHEGUARD v2 Platform

## Overview

SHEGUARD v2 turns the existing client-only PWA (React 19 + Vite 8 + TypeScript + IndexedDB, Requirement 1 baseline) into a multi-user SaaS while keeping it deployable to Vercel at every phase. The design adds one new deployment unit — Vercel serverless functions under `/api` backed by a hosted Postgres database — without discarding the current `server/` Express code, which is kept as the local-dev-equivalent logic adapted into the serverless handlers (Requirement 8.1, 8.11).

Seven phases (A–G, Requirement 1.4) are additive: each phase ends with `npm run build` + `npm test` green and a Vercel preview deployable (Requirement 1.3, 1.5). Local_Only_Mode (IndexedDB) is preserved indefinitely as the fallback whenever the Database or a provider is not configured (Requirement 8.7, 8.8).

### Key architecture decisions

| Decision | Choice | Justification |
|---|---|---|
| API hosting | **Vercel serverless functions under `/api`**, one file per route group, sharing a `/api/_lib` core that is a thin wrapper around the existing `server/` Express-style handlers | Requirement 8.1 and 26.4 require one Vercel project serving both the static SPA and `/api`. A separate Express host would need its own deployment, domain and CORS story, which contradicts "one project" and adds an unconfigured external dependency. Express route handlers in `server/routes/*.ts` already take `(req, res)` and are reused directly inside each serverless function via a small Express-to-Vercel adapter (`express` apps can run inside a Vercel Node function by exporting `app` and letting Vercel's Node runtime call it), so existing tests and logic are not rewritten. |
| Database | **Neon Postgres** (serverless Postgres, HTTP/WebSocket driver, branching) | Both Neon and Supabase are viable managed Postgres options. Neon is chosen because: (a) its serverless HTTP driver (`@neondatabase/serverless`) works inside Vercel's stateless functions without connection-pool exhaustion, which is a known failure mode for traditional `pg` pools in serverless; (b) Neon's branch-per-preview feature maps directly onto Requirement 26.5's "test each phase on a Vercel preview" need — a preview deployment can get its own ephemeral database branch; (c) it does not require adopting the Supabase client/auth/storage stack when the design already specifies custom Argon2id auth and Vercel Blob storage, so Supabase's bundled features would be unused overhead. Local development falls back to a local Postgres via Docker Compose (`docker-compose.yml`, `postgres:16-alpine`) so `npm run dev:server` works with zero cloud dependency; if neither `DATABASE_URL` nor Docker is available, the API reports `not_configured` per route (Requirement 8.7) and the app stays in Local_Only_Mode. |
| ORM / migrations | **Drizzle ORM + drizzle-kit** with hand-reviewed, ordered SQL migration files checked into `db/migrations/*.sql` | Drizzle generates SQL migrations from a TypeScript schema but keeps the actual `.sql` files as the source of truth that reviewers and `db/migrate.ts` apply in order (Requirement 8.3). It works with the Neon serverless driver without a connection pool, and produces fully parameterized queries by construction (Requirement 7.7), avoiding hand-written string SQL. Prisma was considered but its binary query engine does not run well in Vercel's lightweight Node runtime without extra build configuration; Drizzle is pure TypeScript/SQL. |
| Auth | **Custom session auth**: Argon2id password hashing (`@node-rs/argon2` — native binding, fast, memory-hard), random 256-bit session tokens stored as SHA-256 hashes in a `sessions` table, httpOnly/Secure/SameSite=Lax cookie | Satisfies Requirement 6.1–6.9 exactly (hash algorithm, cookie flags, generic error on failure, token hashing, no plaintext tokens). A third-party auth provider (Clerk/Auth0) was rejected: it would store user data outside the Database the requirements describe and complicates the "Database contains tables for users/sessions" requirement (8.2). |
| Email provider | **Resend** (abstracted behind an `EmailProvider` interface with a `NullEmailProvider` fallback) | Resend has a simple HTTP API suited to serverless functions and a generous free tier for a hackathon-scale deploy. The interface means swapping providers later (e.g. Postmark, SES) touches one adapter file. |
| File storage | **Vercel Blob** (private, signed-URL downloads) | Co-located with the Vercel deployment (no extra account needed if the user already has Vercel), supports private blobs with short-lived signed read URLs out of the box, satisfying Requirement 21.3/21.4. Supabase Storage is a documented alternative behind the same `BlobStorage` interface if the user prefers to pair it with Postgres-only Supabase later. |
| SMS / notifications | **Twilio**, abstracted behind a `NotificationProvider` interface with delivery-status webhooks | Twilio is the de-facto SMS API with mature delivery-status webhooks (`queued`→`sent`→`delivered`/`failed`/`undelivered`), matching Delivery_Status exactly (Requirement 16.3–16.4). The webhook route verifies Twilio's `X-Twilio-Signature` HMAC before trusting any status update (Requirement 16.11). |
| Scheduling | **Vercel Cron** (`vercel.json` `crons` entry calling `/api/cron/check-ins` every 5 minutes) | Vercel Cron is the only scheduler available inside the chosen single-project Vercel deployment without adding infrastructure (Requirement 18.8). |
| LLM / Vision | Provider-agnostic `LlmClient`/`VisionClient` interfaces (existing `server/llmClient.ts` extended), OpenAI-compatible endpoint, swappable base URL/model/key via env vars; streaming via Server-Sent Events from the serverless function | Keeps Requirement 10/15's "configured or honestly not configured" behavior; the existing `llmClient.ts` and `/api/chat` contract (Requirement 8.11) are extended, not replaced. |
| Speech & avatar | Web Speech API (`SpeechRecognition` + `speechSynthesis`), amplitude-driven mouth animation via `AnalyserNode` on a `<canvas>`/SVG-hybrid avatar | No server component; purely client-side per Requirement 11/12, with graceful "unavailable on this browser" fallback. |
| Encryption at rest | Application-level **AES-256-GCM** envelope encryption of sensitive columns (AI_Memory content, cycle symptoms/notes, incident descriptions/notes) using a server-held 256-bit key (`DATA_ENC_KEY`, env var, never logged) | Postgres-level disk encryption (provided by Neon) protects the database at rest already; column-level AES-GCM is an additional defense-in-depth layer so that a raw SQL dump or logical backup does not expose cycle/memory/incident text in the clear, addressing the sensitivity of those fields beyond the generic Database encryption Neon provides. |
| SEO strategy for the SPA | **Build-time prerendering of Public_Site routes only** using `vite-plugin-ssg`-style custom script (`scripts/prerender.mjs` driving `react-dom/server` + a static route list) that renders each public route to static HTML inside `dist/`, leaving authenticated routes as pure client-rendered SPA shell | Full SSR (Next.js migration) is out of scope — it would mean rewriting the entire routing/build system, violating "incremental, no rebuild from scratch" (Requirement 1). A prerender script run as a `postbuild` step satisfies Requirement 24.9 ("static HTML containing h1, metadata and primary content without executing JavaScript") for exactly the Public_Site pages that need to be indexed, while authenticated pages stay `noindex` SPA routes per Requirement 24.4. This is the same approach `vite-plugin-ssr`/`vite-plugin-prerender` tools use, implemented directly to avoid a heavy new framework dependency. |

### Logo and brand palette (from the approved asset)

The approved `public/brand/sheguard-logo.png` (2048×2048 RGBA PNG, burgundy/rose-gold warrior) is the single source of brand colour. Its dominant opaque-pixel colours were sampled directly (resize to 128×128, bucket to 16-level RGB, count frequency of non-transparent pixels) and are recorded here so the palette is traceable to the real asset rather than guessed:

| Sampled hex | Share of opaque pixels | Role |
|---|---|---|
| `#480818` | 11.2% | darkest burgundy — primary `brand-900` |
| `#580828` / `#480828` | 7.9% / 8.4% | burgundy — `brand-800` |
| `#581828` / `#682838` | 6.6% / 2.7% | wine red — `brand-700` |
| `#783838` / `#884848` | 1.9% / 2.2% | muted wine — `brand-600` |
| `#c88868` / `#c88878` | 8.4% / 4.4% | rose gold — `gold-500` |
| `#b87868` / `#a86858` | 2.9% / 2.2% | deeper rose gold — `gold-600` |
| `#f8f8f8` / `#f8f8e8` | 6.0% / 2.2% | near-white highlight — `ivory-50` |

These become the `Design_Tokens` in [Components and Interfaces](#design-tokens). No colour outside this sampled family (and standard greys/semantic red-green-amber for status) is introduced, so the UI reads as one brand with the logo (Requirement 2.7).

### Logo derivatives pipeline (no placeholder)

Because the approved logo already exists at `public/brand/sheguard-logo.png`, the design replaces `scripts/generate-icons.mjs` (currently a from-scratch plum/white PNG generator) with a **sharp**-based script, `scripts/generate-brand-assets.mjs`, that reads the approved PNG and writes derivatives — it never modifies the source file:

- `sharp` is added as a `devDependency` (pure build-time tool; not shipped to the browser).
- macOS `sips` (present in this environment) is documented as a zero-dependency fallback in the script's header comment, but `sharp` is the primary path because it runs identically on Vercel's Linux build image and the contributor's machine, whereas `sips` is macOS-only.
- Outputs (all derived, all checked into `public/` or generated at build time per the table below), each produced with `fit: 'contain'` or `fit: 'cover'` as noted so the warrior artwork is never cropped incorrectly:

| Output | Size | Format | Notes |
|---|---|---|---|
| `public/icons/icon-192.png` | 192×192 | PNG | `contain`, transparent pad |
| `public/icons/icon-512.png` | 512×512 | PNG | `contain`, transparent pad |
| `public/icons/icon-maskable-512.png` | 512×512 | PNG | logo scaled to 80% safe zone, `contain` |
| `public/icons/apple-touch-icon.png` | 180×180 | PNG | `contain` on opaque ivory background (Apple does not composite transparency) |
| `public/icons/favicon-32.png` / `favicon-16.png` | 32×32 / 16×16 | PNG | referenced from `index.html` `<link rel="icon">` |
| `public/brand/sheguard-logo-header.webp` | 256×256 | WebP | header/nav use, `quality: 90` |
| `public/brand/sheguard-logo-header@2x.webp` | 512×512 | WebP | retina header |
| `public/brand/sheguard-logo-loading.webp` | 384×384 | WebP | loading screen |
| `public/og/default-og.png` | 1200×630 | PNG | logo centered over a `brand-900`→`brand-700` gradient card with the wordmark, generated via `sharp` compositing the logo onto a programmatically drawn gradient background (no external design tool) |

Running the script is a `prebuild` npm script (`"prebuild": "node scripts/generate-brand-assets.mjs"`) so every `npm run build` regenerates derivatives from the current source PNG; the script is idempotent and skips work (logs "up to date") when the source file's mtime/hash has not changed since the last generated output, keeping dev-server startup fast. If `public/brand/sheguard-logo.png` is ever absent, the script falls back to the existing procedural generator (kept as `scripts/generate-icons-fallback.mjs`) and the app records the icon set as *Implemented but awaiting configuration* (Requirement 2.6) — but since the file exists today, the real derivatives path runs and no placeholder is used anywhere (Requirement 2.1–2.4 satisfied with the real asset).

## Architecture

```mermaid
graph TB
    subgraph Client["SHEGUARD_App (Vite SPA, deployed as Vercel static output)"]
        Router["react-router routes"]
        LocalDB["IndexedDB (idb) — Local_Only_Mode store"]
        SyncQ["Offline write queue (IndexedDB syncQueue store)"]
        SW["Service Worker (vite-plugin-pwa)"]
    end

    subgraph Vercel["Vercel Project"]
        subgraph API["/api serverless functions (Node runtime)"]
            Auth["auth.ts: signup/login/logout/reset/verify"]
            Users["users.ts, contacts.ts, journeys.ts, incidents.ts, resources.ts, consent.ts"]
            Chat["chat.ts (LLM + Vision)"]
            Sms["sms.ts + webhooks/twilio.ts"]
            Cron["cron/check-ins.ts"]
            Admin["admin/*.ts"]
            Health["health.ts"]
        end
        CronTrigger["Vercel Cron scheduler"]
    end

    DB[("Neon Postgres\n(Drizzle ORM)")]
    Blob[("Vercel Blob\n(private, signed URLs)")]
    LLM[("LLM_Provider / Vision_Provider\n(OpenAI-compatible)")]
    Twilio[("Notification_Provider\n(Twilio)")]
    Resend[("Email provider\n(Resend)")]
    OSRM[("Routing_Provider\n(OSRM/OSM, optional)")]

    Router <--> API
    LocalDB -. "Local_Only_Mode" .- Router
    SyncQ -- "when online" --> Users
    SW -.->|"caches shell + emergency data, never /api/*"| Router

    API --> DB
    Users --> Blob
    Chat --> LLM
    Sms --> Twilio
    Auth --> Resend
    Users --> OSRM
    CronTrigger --> Cron
    Cron --> DB
    Cron --> Sms
    Twilio -. "delivery webhooks" .-> Sms
```

### Request flow: authenticated write with offline queue (Requirement 9.2–9.4)

```mermaid
sequenceDiagram
    participant U as User (browser)
    participant App as SHEGUARD_App
    participant Q as IndexedDB syncQueue
    participant API as /api (Vercel function)
    participant DB as Neon Postgres

    U->>App: Create Trusted_Contact (offline)
    App->>Q: enqueue(record, status="pending")
    Note over App: Connectivity returns (online event)
    App->>API: POST /api/contacts (queued record)
    API->>API: validate session + schema (zod)
    API->>DB: INSERT ... (parameterized, Drizzle)
    DB-->>API: row
    API-->>App: 201 {contact}
    App->>Q: mark record "confirmed", remove from queue
    alt API rejects (validation/conflict)
        API-->>App: 4xx {error}
        App->>Q: keep record, mark "error", show retry/delete
    end
```

### Deployment topology

A single Vercel project serves the Vite static build (`dist/`) and the `/api/**` serverless functions from the same repository, matching Requirement 26.4. `vercel.json` keeps the existing SPA rewrite but excludes `/api` (already the case — the existing rewrite regex `/((?!assets/|icons/|...).*)` does not special-case `/api`, so it is corrected in Phase B to explicitly exclude `^/api/`).

## Components and Interfaces

### Design tokens

`src/design/tokens.css` defines CSS custom properties consumed by `tailwind.config.ts` (replacing the current `plum`/`brand`/`lavender`/`accent` palette):

```css
:root {
  --color-brand-900: #480818; /* darkest burgundy, sampled */
  --color-brand-800: #580828;
  --color-brand-700: #682838;
  --color-brand-600: #884848;
  --color-gold-500: #c88868;  /* rose gold, sampled */
  --color-gold-600: #a86858;
  --color-blush-100: #f3e3e6;
  --color-ivory-50: #f8f8f0;  /* sampled near-white */
  --font-sans: 'Inter', system-ui, sans-serif;
  --radius-card: 1rem;
  --shadow-card: 0 2px 10px rgba(72, 8, 24, 0.12);
  --motion-fast: 150ms;
  --motion-base: 250ms;
  --z-nav: 40; --z-modal: 50; --z-toast: 60;
}
```

`tailwind.config.ts` maps `theme.extend.colors.brand.*`/`gold.*`/`ivory.*` to `var(--color-*)` so components reference `bg-brand-800`, `text-gold-500`, etc. `index.html`'s `theme-color` meta and `manifest.webmanifest`'s `theme_color`/`background_color` are updated to `#480818`/`#f8f8f0` (Requirement 2.8).

### UI_Kit (`src/components/ui/`)

New shared primitives, each with visible label + focus ring (`:focus-visible` outline in `gold-500`) and ≥4.5:1 contrast verified against `brand-900`/`ivory-50` backgrounds:

- `Button` (primary/secondary/ghost/danger variants, loading state)
- `Card`
- `FormField` (label, input/select/textarea, error text, required indicator)
- `Modal` (focus-trapped, `Escape` to close, `aria-modal`)
- `NavSidebar` / `NavBottomBar` (responsive pair, see below)
- `Alert` (info/success/warning/error)
- `Badge` (status pill — used for Delivery_Status, honesty status, verification state)
- `LoadingState`, `EmptyState`, `ErrorState` (already exist in `src/components/common/*`; moved/aliased under `ui/` and standardized to one props contract: `title`, `description?`, `action?`)

Existing pages are refactored to consume these instead of ad hoc markup (Requirement 3.2–3.3).

### Responsive navigation

`AppShell.tsx` (existing) is extended with a `useMediaQuery('(min-width: 1024px)')` hook: ≥1024px renders `NavSidebar` (persistent left rail with logo, route links, user menu); <1024px renders the existing `NavBottomBar`-style pattern already partially present, formalized as a 5-item bottom bar with a "More" drawer (`MoreLinks.tsx` already exists and is reused) (Requirement 4.2–4.3).

### API_Layer module layout

```
api/
  _lib/
    db.ts            # Drizzle client singleton (Neon serverless driver)
    session.ts        # cookie read/write, session verification middleware
    rateLimit.ts       # token-bucket per IP+route in Postgres (no Redis dependency)
    audit.ts          # writeAuditLog(actor, action, target, result)
    crypto.ts         # argon2 hash/verify, AES-GCM encrypt/decrypt, token hashing
    validation/*.ts   # zod schemas per route group
    providers/
      email.ts         # EmailProvider interface + ResendEmailProvider + NullEmailProvider
      notification.ts  # NotificationProvider interface + TwilioProvider + NullProvider
      llm.ts            # extends existing server/llmClient.ts
      vision.ts
      storage.ts         # BlobStorage interface + VercelBlobStorage + NullStorage
      routing.ts          # RoutingProvider interface + OsrmProvider + NullProvider
  auth/{signup,login,logout,request-reset,reset,verify-email}.ts
  users/{me,export,delete}.ts
  contacts/{index,[id],verify}.ts
  conversations/{index,[id],messages}.ts
  memory/{index,[id]}.ts
  cycle/{index,[id]}.ts
  sos/{index,[id]}.ts
  notifications/webhooks/twilio.ts
  journeys/{index,[id],checkins}.ts
  incidents/{index,[id],attachments}.ts
  resources/{index,[id],verify}.ts
  consent/index.ts
  support-tickets/index.ts
  admin/{users,resources,flags,plans,analytics,health}.ts
  cron/check-ins.ts
  chat.ts   # extends existing contract
  sync.ts   # extends existing contract
  health.ts # extends existing contract
```

Each route module exports a handler built from the existing Express router pattern (`Router()` from `server/routes/*.ts`) wrapped by a tiny adapter (`toVercelHandler(app)`) so **the same Express app object runs identically under `npm run dev:server` (local Node) and as a Vercel function** — satisfying the "runs locally and on Vercel from one codebase" requirement without maintaining two implementations.

### Local Postgres for development

`docker-compose.yml` at the repo root defines a `postgres:16-alpine` service on `localhost:5432` with a named volume. `docs/LOCAL_DEV.md` documents the single command sequence: `docker compose up -d`, `npm run db:migrate`, `npm run dev:server`, `npm run dev` (Requirement 8.6). If Docker is unavailable, the same doc documents pointing `DATABASE_URL` at a free Neon branch instead.

### Girl AI voice & avatar module (`src/components/girlAi/avatar/`)

- `Avatar.tsx`: renders an SVG character (original illustration, not derived from the logo — Requirement 12.7) with CSS-driven state classes (`idle`, `listening`, `thinking`, `speaking`).
- `useSpeechAmplitude.ts`: when `speechSynthesis` speaks, routes a silent `<audio>` proxy is not possible for native TTS (browsers do not expose synthesis audio to `AnalyserNode`); instead the hook uses the `SpeechSynthesisUtterance` `boundary` event (word-boundary timing) to drive a text-derived viseme approximation — open/closed mouth frames timed to word boundaries — and falls back to a fixed-rate talking animation when `boundary` events are unsupported (Safari). This is recorded explicitly as a design limitation feeding Requirement 12.3's Final_Report note.
- `useMicAmplitude.ts`: when the user is speaking (mic active), a real `AnalyserNode` on the `getUserMedia` stream drives the listening animation amplitude.
- `prefers-reduced-motion` short-circuits both hooks to a static pose + `aria-live` text state label (Requirement 12.5).

### Notification provider abstraction

```ts
interface NotificationProvider {
  isConfigured(): boolean;
  send(to: string, body: string, meta: { emergencyEventId: string; contactId: string }): Promise<{ providerMessageId: string }>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean;
  parseWebhookStatus(payload: unknown): { providerMessageId: string; status: DeliveryStatus } | null;
}
```

`TwilioProvider` implements this against the Twilio REST API and the `X-Twilio-Signature` HMAC-SHA1 verification. `NullNotificationProvider.isConfigured()` returns `false`, and every caller checks `isConfigured()` before offering provider sends, falling back to the existing `smsService.ts` native-composer flow (Requirement 16.5).

## Data Models

### Entity-relationship overview

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ TRUSTED_CONTACTS : owns
    USERS ||--o{ CONVERSATIONS : owns
    CONVERSATIONS ||--o{ MESSAGES : contains
    USERS ||--o{ AI_MEMORY : owns
    USERS ||--o{ CYCLE_RECORDS : owns
    USERS ||--o{ EMERGENCY_EVENTS : owns
    EMERGENCY_EVENTS ||--o{ NOTIFICATION_DELIVERIES : produces
    TRUSTED_CONTACTS ||--o{ NOTIFICATION_DELIVERIES : receives
    USERS ||--o{ JOURNEYS : owns
    JOURNEYS ||--o{ CHECK_INS : has
    USERS ||--o{ INCIDENTS : owns
    INCIDENTS ||--o{ ATTACHMENTS : has
    USERS ||--o{ CONSENT_RECORDS : grants
    USERS ||--o{ AUDIT_LOGS : "is actor of"
    USERS ||--o{ SUPPORT_TICKETS : files
    USERS ||--o{ USAGE_COUNTERS : accrues
    PLANS ||--o{ SUBSCRIPTIONS : defines
    USERS ||--o{ SUBSCRIPTIONS : has
    RESOURCES
    FEATURE_FLAGS
```

### Key tables (Drizzle schema, `db/schema.ts`; full column list condensed)

| Table | Notable columns | Constraints / indexes (Requirement 8.4) |
|---|---|---|
| `users` | `id uuid pk`, `email citext unique not null`, `password_hash text not null`, `role text not null default 'user'`, `email_verified_at timestamptz`, `created_at`, `suspended_at` | unique index on `email`; check `role in ('user','admin','support')` |
| `sessions` | `id uuid pk`, `user_id uuid fk→users`, `token_hash text unique not null`, `expires_at timestamptz not null`, `created_at` | index on `user_id`; index on `expires_at` for sweep job |
| `password_reset_tokens` / `email_verification_tokens` | `id`, `user_id fk`, `token_hash unique`, `expires_at`, `used_at` | index on `user_id`, `expires_at` |
| `trusted_contacts` | `id`, `user_id fk`, `name`, `phone`, `email?`, `is_primary bool`, `notify_sos bool`, `notify_journey bool`, `notify_checkin bool`, `verification_state text`, `disabled bool` | index on `user_id`; partial unique index `(user_id) where is_primary` enforcing exactly one primary (Requirement 19.7) |
| `conversations` / `messages` | conversation: `id, user_id fk, title, created_at`; message: `id, conversation_id fk, role, content_enc, source('llm'|'local_demo'), created_at` | index on `user_id`, `conversation_id` |
| `ai_memory` | `id, user_id fk, content_enc bytea, approved_at, created_at` | index on `user_id` |
| `cycle_records` | `id, user_id fk, start_date date, end_date date?, symptoms_enc bytea?, notes_enc bytea?` | index on `(user_id, start_date)`; check `end_date is null or end_date >= start_date` |
| `emergency_events` | `id, user_id fk, mode('real'|'test'), location_consent bool, lat?, lng?, created_at` | index on `(user_id, created_at)` |
| `notification_deliveries` | `id, emergency_event_id fk?, checkin_id fk?, contact_id fk, provider_message_id, status, updated_at` | unique `(provider_message_id)`; index on `emergency_event_id`, `checkin_id` |
| `journeys` | `id, user_id fk, start_text, destination_text, eta timestamptz, status, created_at` | index on `(user_id, status)` |
| `check_ins` | `id, journey_id fk, due_at timestamptz, confirmed_at?, status('pending'|'confirmed'|'missed')` | index on `(status, due_at)` for the cron sweep |
| `incidents` | `id, user_id fk, category, occurred_at timestamptz, description_enc bytea, notes_enc bytea?` | index on `(user_id, occurred_at)` |
| `attachments` | `id, incident_id fk, blob_key, content_type, size_bytes, strip_metadata bool` | index on `incident_id` |
| `resources` | `id, category, name, contact, region, source?, last_verified_at?, verified_by?` | index on `(category, region)` |
| `consent_records` | `id, user_id fk, purpose, state('granted'|'revoked'), policy_version, created_at` | unique `(user_id, purpose, created_at)`; index on `(user_id, purpose)` |
| `audit_logs` | `id, actor_id fk?, action, target_type, target_id?, result, created_at` | index on `(actor_id, created_at)`; append-only (no UPDATE/DELETE grants) |
| `support_tickets` | `id, user_id fk?, subject, body, status, created_at` | index on `user_id` |
| `plans` | `id, name, girl_ai_daily_limit, max_contacts, ...` | seeded with Free/Premium/Organization |
| `subscriptions` | `id, user_id fk, plan_id fk, started_at` | index on `user_id` |
| `feature_flags` | `key pk, enabled bool, description` | — |
| `usage_counters` | `id, user_id fk, counter_key, day date, count int` | unique `(user_id, counter_key, day)` |

All sensitive free-text columns (`content_enc`, `symptoms_enc`, `notes_enc`, `description_enc`) store AES-256-GCM ciphertext (`iv || ciphertext || authTag`) produced by `api/_lib/crypto.ts`; the application decrypts on read for the owning user only.

### Migration set

`db/migrations/0001_init.sql` … ordered files, generated by `drizzle-kit generate` from `db/schema.ts` and committed; `db/migrate.ts` applies pending files in filename order inside a transaction, runnable against an empty database (Requirement 8.3) and used both locally and in CI/db tests.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Password hashes never store plaintext

For any valid email and password of at least 10 characters submitted to signup, the stored `password_hash` SHALL NOT equal the plaintext password, and verifying that plaintext password against the stored hash with the configured Argon2id/bcrypt algorithm SHALL succeed.

**Validates: Requirements 6.1**

### Property 2: Login failure is indistinguishable

For any email that does not exist and for any existing email with an incorrect password, the Auth_Module's error response (status code and body) SHALL be identical.

**Validates: Requirements 6.3**

### Property 3: Password reset invalidates all sessions

For any User with any number of active Sessions, completing a valid password reset SHALL invalidate every one of that User's Sessions, so none of the prior session tokens verify afterward.

**Validates: Requirements 6.6**

### Property 4: Reset and verification tokens are never stored in plaintext

For any generated password-reset or email-verification token, the persisted record SHALL NOT equal the plaintext token; only a hash of the token SHALL be stored, and the plaintext token SHALL verify against that hash.

**Validates: Requirements 6.9**

### Property 5: Cross-user ownership isolation

For any two distinct Users A and B and any record owned by A (contact, conversation, memory entry, cycle record, emergency event, journey, incident, attachment), a request authenticated as B for that record's id SHALL return a not-found response and SHALL NOT reveal the record's existence.

**Validates: Requirements 7.2**

### Property 6: Invalid request bodies are rejected before handler logic runs

For any request body, query parameter or path parameter that violates its route's schema (wrong type, out-of-range length, invalid format), the API_Layer SHALL respond 400 and SHALL NOT perform the route's side-effecting logic (no row written, no provider called).

**Validates: Requirements 7.5**

### Property 7: Rate limiting trips at the configured threshold

For any configured per-client limit N and any window, the (N+1)th request from the same client within that window SHALL receive HTTP 429 with a `Retry-After` header, while the first N requests SHALL NOT be rejected for rate-limiting reasons.

**Validates: Requirements 7.6**

### Property 8: Export then import round-trips a User's data

For any set of records owned by a User across Trusted_Contacts, Emergency_Events, journeys, Incident_Records, Safe_Places, Consent_Records, AI_Memory and cycle records, exporting that User's data and importing the export into an empty account SHALL produce records equivalent to the originals (excluding server-generated ids/timestamps that are necessarily new).

**Validates: Requirements 9.7, 6.10**

### Property 9: Safety rules prompt is always prepended

For any user message sent to Girl_AI, the request constructed for the LLM_Provider SHALL have the Safety_Rules system prompt as its first message, regardless of message content or length.

**Validates: Requirements 10.2**

### Property 10: Cycle record date validation

For any candidate cycle record with a start date, an optional end date and a "today" reference date, the record SHALL be accepted if and only if the end date is absent or not earlier than the start date, and neither date is more than one day after "today"; otherwise the Cycle_Tracker SHALL reject it with a field-specific message.

**Validates: Requirements 14.1, 14.2**

### Property 11: Cycle estimate is a deterministic function of history, always labeled

For any sequence of three or more recorded cycle start dates, THE Cycle_Tracker's estimated next period date SHALL equal the last recorded start date plus the average interval between consecutive recorded starts (rounded per the documented rule), and the displayed estimate SHALL always include the text "Estimate only – not a medical diagnosis".

**Validates: Requirements 14.4, 14.5**

### Property 12: Delivery status reflects only the latest valid provider callback

For any Emergency_Event and any ordered sequence of simulated, signature-valid Notification_Provider webhook callbacks for one delivery, the stored Delivery_Status SHALL equal the status of the most recent valid callback, and SHALL never read "delivered" unless at least one callback in the sequence reported "delivered".

**Validates: Requirements 16.3, 16.4**

### Property 13: Webhook signature verification is sound and complete

For any webhook payload and any signature value, the verifier SHALL return true if and only if the signature is the correct HMAC of that payload under the configured Notification_Provider secret; on a false result, no Delivery_Status update SHALL be applied.

**Validates: Requirements 16.11**

### Property 14: Missed check-in detection is idempotent

For any check-in whose due time has passed without confirmation, running the Check_In_Job SHALL mark it "missed" and trigger the missed-check-in notification workflow exactly once, and running the Check_In_Job again on the same check-in SHALL leave its status "missed" without triggering the notification workflow a second time.

**Validates: Requirements 18.5**

### Property 15: Contact phone number validation

For any string, the API_Layer SHALL accept it as a Trusted_Contact phone number if and only if it matches an optional leading "+" followed by 7 to 15 digits.

**Validates: Requirements 19.2**

### Property 16: Exactly one primary contact is preserved

For any sequence of Trusted_Contact create and update operations that set a contact as primary, after each operation in the sequence either zero (if none has ever been set) or exactly one of the User's contacts SHALL have the primary flag set.

**Validates: Requirements 19.7**

### Property 17: Unverified labeling is a pure function of source and verification date

For any Resource_Entry, the SHEGUARD_App SHALL display it as "Unverified" if and only if its source is absent or its last-verified date is absent.

**Validates: Requirements 20.3**

### Property 18: Signed attachment URLs expire

For any generated signed attachment URL and a simulated clock, the URL SHALL authorize a read at any time up to and including its stated expiry (5 minutes from issuance) and SHALL NOT authorize a read at any time after that expiry.

**Validates: Requirements 21.3**

## Error Handling

- **Validation errors**: every route validates `req.body`/`req.query`/`req.params` with a zod schema before touching the database; failures return `400 { error: 'invalid_payload', fields: { ... } }` with per-field messages, mirroring the existing `validation.ts` pattern.
- **Authentication/authorization**: missing/invalid session → `401 { error: 'unauthenticated' }`; wrong role → `403 { error: 'forbidden' }`; record not owned by caller → `404 { error: 'not_found' }` (never a distinguishing 403, per Property 5).
- **Not configured dependencies**: any route whose required provider (Database, LLM, Vision, Notification, email, Blob, Routing) is absent returns `503 { error: '<dependency>_not_configured' }`; the client renders the feature's honesty-status badge instead of a generic error.
- **Provider failures**: timeouts/5xx from LLM/Vision/Notification/Routing/email providers are caught at the adapter boundary and surfaced as `502 { error: '<provider>_unavailable' }`; nothing about the failure (headers, provider error bodies, credentials) is logged (continuing the existing `server/routes/chat.ts` pattern of logging nothing sensitive).
- **Rate limiting**: `429 { error: 'rate_limited' }` with `Retry-After` seconds (Property 7).
- **CSRF**: state-changing requests (`POST`/`PUT`/`PATCH`/`DELETE`) require a same-origin `Origin` header or a matching `X-CSRF-Token` header against a cookie-stored token; mismatches return `403 { error: 'csrf_failed' }`.
- **Webhook signature failure**: Twilio webhook route returns `401` and performs no database write when signature verification fails (Property 13).
- **Unhandled errors**: a top-level error-handling middleware (extending the existing pattern in `server/index.ts`) converts any uncaught exception to `500 { error: 'internal_error' }` without leaking stack traces, matching current behavior.
- **Client-side**: every data-loading/saving UI uses the `LoadingState`/`EmptyState`/`ErrorState` UI_Kit components (Requirement 4.6); network failures in Account_Mode fall back to queuing the write (Requirement 9.2) rather than silently discarding it.

## Testing Strategy

**Unit tests** (Vitest, extending the existing 64-test suite) cover: validators (email/password/phone/dates), cycle estimate arithmetic edge cases (exactly 3 records, irregular intervals), SOS message composition (existing tests preserved), consent-gating logic (memory/cycle sharing), crypto helpers (hash/verify, encrypt/decrypt round trip on fixed vectors), and provider adapters using mocked HTTP calls (Twilio, Resend, LLM, Vision, Blob, OSRM) so no real external network calls happen in CI.

**Property-based tests** (`fast-check`, already a devDependency) implement each of the 18 correctness properties above as a single property test per property, configured for a minimum of 100 runs, tagged `**Feature: sheguard-v2-platform, Property N: <title>**` in a comment directly above the test. Properties requiring external providers (12, 13, 18) use injected mock provider/clock implementations so the properties test SHEGUARD's own state-transition and verification code, not the live third-party service, consistent with the PBT applicability guidance.

**API integration tests** (`supertest` against the Vercel-handler-wrapping Express app, already a devDependency) cover authentication flows, authorization boundaries (a second test user cannot read/modify the first user's records), rate-limit tripping, schema validation rejections, and that sensitive actions write an Audit_Log row — run against a disposable test database (a dedicated Neon branch or the local Docker Postgres, migrated fresh per test run).

**Database tests** apply the full Migration_Set to an empty test database and assert every documented constraint (foreign keys, uniqueness, the single-primary-contact partial index, check constraints) and every documented index exists (`pg_indexes` query), satisfying Requirement 27.5.

**End-to-end tests**: Playwright is added as a devDependency (preferred over `puppeteer-core` + system Chrome for its built-in retry/wait semantics and axe integration) and drives, against a locally running preview build: sign-up, login, SOS Test_Mode (confirm no network/provider calls fire), Girl_AI local-demo fallback, and logout. If Playwright's browser download is blocked in the execution environment, the design documents falling back to `puppeteer-core` pointed at the already-installed `/Applications/Google Chrome.app` (confirmed present on the development machine) as the executable path, and records whichever path actually ran in the Final_Report rather than assuming success.

**Responsive/accessibility/SEO checks**: Playwright viewport tests at 360/768/1280px assert no horizontal scrollbar; `@axe-core/playwright` runs against each Public_Site and a sample authenticated page; a script fetches `/sitemap.xml`, `/robots.txt`, and checks each Public_Site response for a unique `<title>`, meta description, canonical link and JSON-LD block; security headers are asserted on a built/served response.

**Lighthouse**: run via the `lighthouse` CLI (added as a devDependency) against a local `vite preview` server for the home page and dashboard at mobile and desktop presets if the CLI and a headless Chrome are available in the execution environment; scores are written to `docs/LIGHTHOUSE.md`. If the sandboxed execution environment cannot launch headless Chrome, this is recorded as not run with that reason, per Requirement 25.5.

**Provider-dependent feature testing honesty**: any test exercising Twilio/LLM/Vision/Resend/Blob/OSRM uses a mocked/test-double implementation of that provider's HTTP interface; the Final_Report records these as *Implemented but awaiting configuration* rather than *Completed and tested against the real service*, per Requirement 27.8.

## Native Android/iOS Feasibility (Native_Assessment, Requirement 17.7–17.9)

This section is the design-time basis for the `docs/NATIVE_ASSESSMENT.md` file produced in Phase G. Every item below is marked **Not implemented or requires platform support – requires native development**, because a web PWA cannot obtain these capabilities regardless of implementation effort:

| Capability | Android reality | iOS reality |
|---|---|---|
| Home-screen widget | Requires a native `AppWidgetProvider` (Kotlin/Java) registered in an Android app package; no web API exposes home-screen widgets. | Requires a native WidgetKit extension in a Swift app; Safari/PWA has no equivalent. |
| Lock-screen shortcut | Android lock-screen shortcuts require a native app with device-admin or launcher integration; not exposed to web content. | iOS has no public API for third-party lock-screen shortcuts from web content. |
| Draw-over-other-apps (`SYSTEM_ALERT_WINDOW`) | An Android-only manifest permission grantable only to a native APK; no browser API grants this to a PWA, installed or not. | iOS has no equivalent permission for any app, native or web; Apple does not allow system-wide overlays from third-party apps. |
| Foreground service (persistent background SOS listener) | Requires a native Android `Service` with a foreground notification; service workers are suspended and have no persistent background execution guarantee. | iOS background execution for third-party apps is time-limited and suspended by the OS; no foreground-service equivalent exists for web content. |
| Direct carrier SMS send without user review | Requires the native `SEND_SMS` permission, available only to a native Android app; a web page can only open the `sms:` composer for user review and send, never send silently (this remains true for the PWA at every phase, per Requirement 16.5/16.9's "prepared, must review and send" wording). | iOS does not grant any app, native or web, permission to send SMS programmatically without the user's own Messages app interaction. |
| Background location tracking | Requires native `ACCESS_BACKGROUND_LOCATION`; browsers only provide foreground geolocation while a tab/PWA is active or very briefly backgrounded. | Background location for third-party apps requires explicit native entitlements and user-visible indicators; no web equivalent exists. |
| Emergency dialer integration (auto-dial 911/15/1122-style numbers) | Possible only through a native app with `CALL_PHONE` permission or a `tel:` link that still requires user tap; SHEGUARD already uses `tel:` links, which require explicit user action, not auto-dial. | Same `tel:`-link-requires-tap limitation applies; no silent-dial API exists for web content. |

The SHEGUARD_App makes none of these claims (Requirement 17.9): the in-app Floating_SOS_Button is explicitly labeled as working only while the app/PWA is open and focused, and the install instructions (Requirement 17.3) describe "add to home screen" as a bookmark-style shortcut, not a native widget.

## Phase Sequencing Summary (ties design to delivery phases)

- **Phase A**: Design Tokens, UI_Kit, logo derivatives pipeline, responsive nav, Public_Site pages, SEO prerender script — no backend changes; `npm run build`/`npm test` stay green throughout because no existing behavior is removed.
- **Phase B**: `db/schema.ts`, migrations, `api/_lib/*`, Auth routes, `/api/health` extended, `docker-compose.yml`, rate limiting, audit logging, security headers, CSRF.
- **Phase C**: Contacts/SOS/Journey/Incident/Resource/Consent routes + client offline-queue wiring + import-from-IndexedDB flow.
- **Phase D**: Conversations/Memory/Cycle routes, LLM/Vision provider wiring, voice interface, Avatar.
- **Phase E**: Notification provider, Twilio webhook, Check_In_Job + Vercel Cron, missed-check-in workflow.
- **Phase F**: Admin routes, Plans/Subscriptions/Feature_Flags/Usage, Support_Ticket handling and view.
- **Phase G**: Hardening (full test matrix, Lighthouse, accessibility, security header audit), `docs/NATIVE_ASSESSMENT.md`, `docs/STATUS.md`, `docs/LIGHTHOUSE.md`, Final_Report, deployment verification.

Each phase boundary is a deployable, green-build state, satisfying Requirement 1.3/1.5 without needing to reorder or batch phases.
