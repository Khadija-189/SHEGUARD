# Design Document

## Overview

SHEGUARD is a client-heavy, offline-first PWA built with React 18, Vite, TypeScript and Tailwind CSS. All user data (contacts, journeys, safe places, incident reports, PINs, preferences, SOS records) lives in the browser via IndexedDB (structured records) and LocalStorage (small preferences/flags). An optional, separately deployed Node/Express backend (`Backend_Proxy`) proxies Girl AI chat requests to an LLM provider so that provider credentials never ship to the browser. When the proxy is absent or unreachable, Girl AI falls back to a fully local, rule-based "Local Demo Mode".

The app never claims delivery of anything it cannot verify: SMS, calls and shares are only **prepared** and handed off to the OS (`sms:` links, `tel:` links, the Web Share API). A Service Worker + Web App Manifest make the shell and critical safety content available offline, and a `Sync_Queue` tracks records created offline until the (optional) backend sync endpoint confirms them.

Design priorities, directly from the requirements:
1. Never claim unconfirmed delivery (Req 6, 9, 10, 13, 19).
2. Keep LLM credentials server-side only (Req 11, 12).
3. Work offline for safety-critical content (Req 13, 14).
4. Make every untested/unfinished control an honest "Coming Soon" (Req 2, 23).
5. Keep all sensitive data device-local unless the user explicitly shares it (Req 5, 20, 22).

## Architecture

### High-level system view

```mermaid
flowchart TB
    subgraph Browser["Browser (SHEGUARD_App)"]
        UI[React UI: Pages & Components]
        SVC[Services: location, sms, sos, ai, pin, sync, i18n]
        STORE[Local_Store: IndexedDB + LocalStorage]
        SW[Service_Worker]
        UI --> SVC
        SVC --> STORE
        SW -.caches.-> UI
    end

    subgraph Native["OS / Browser Capabilities"]
        GEO[Geolocation API]
        SMSAPP[Native SMS app via sms: link]
        SHARE[Web Share API]
        DIAL[Dialer via tel: link]
    end

    subgraph Server["Backend_Proxy (optional, separate deploy)"]
        API[Express API: /api/chat, /api/health, /api/sync]
        RULES[Safety_Rules system prompt]
        LLM[(LLM Provider)]
        API --> RULES --> LLM
    end

    SVC --> GEO
    SVC --> SMSAPP
    SVC --> SHARE
    SVC --> DIAL
    SVC -. HTTPS, only if configured .-> API
```

### Folder structure

```
sheguard/
├── .env.example
├── README.md
├── package.json                 # workspaces: client, server (or single app + /server)
├── vite.config.ts
├── tailwind.config.ts
├── tsconfig.json
├── public/
│   ├── manifest.webmanifest
│   └── icons/
├── src/
│   ├── main.tsx
│   ├── App.tsx                  # router + layout shell
│   ├── pages/
│   │   ├── LandingPage.tsx
│   │   ├── DashboardPage.tsx
│   │   ├── SosPage.tsx
│   │   ├── GirlAiPage.tsx
│   │   ├── JourneyPlannerPage.tsx
│   │   ├── EmergencyServicesPage.tsx
│   │   ├── TrustedContactsPage.tsx
│   │   ├── OfflineSafetyCenterPage.tsx
│   │   ├── SafePlacesPage.tsx
│   │   ├── IncidentDocumentationPage.tsx
│   │   ├── SafetyHistoryPage.tsx
│   │   ├── SettingsPage.tsx
│   │   ├── PricingPage.tsx
│   │   └── AboutPage.tsx
│   ├── components/
│   │   ├── layout/ (NavBar, Footer, AppShell, LanguageSwitch)
│   │   ├── sos/ (SosButton, FloatingSosButton, SosCountdown, TestModeBanner)
│   │   ├── contacts/ (ContactForm, ContactList, ContactCard)
│   │   ├── girlAi/ (ChatWindow, MessageBubble, TopicSuggestions, HelpMeDecideModal)
│   │   ├── common/ (EmptyState, LoadingState, ErrorState, OnlineIndicator, ComingSoonBadge, ConfirmDialog)
│   │   └── forms/ (TextField, PhoneField, Checkbox, TimeField)
│   ├── services/
│   │   ├── locationService.ts
│   │   ├── smsService.ts        # sms: link + Web Share composition
│   │   ├── sosService.ts        # countdown/state machine + message composition
│   │   ├── contactsService.ts
│   │   ├── girlAiService.ts     # routes to proxy or local demo mode
│   │   ├── localDemoReplies.ts
│   │   ├── pinService.ts        # PBKDF2 hashing via WebCrypto
│   │   ├── syncService.ts       # Sync_Queue processing
│   │   ├── journeyService.ts
│   │   ├── safePlacesService.ts
│   │   ├── incidentService.ts
│   │   ├── resourceAdminService.ts  # JSON export/import round-trip
│   │   └── i18nService.ts
│   ├── store/
│   │   ├── db.ts                # IndexedDB wrapper (idb)
│   │   ├── localStorage.ts      # typed get/set helpers
│   │   └── schema.ts            # object store names, versions, migrations
│   ├── types/
│   │   ├── contact.ts, sos.ts, journey.ts, safePlace.ts, incident.ts,
│   │   │   resource.ts, pin.ts, syncQueue.ts, chat.ts, settings.ts
│   ├── i18n/
│   │   ├── en.json, ur.json, ur-Roman.json
│   │   └── index.ts
│   ├── utils/
│   │   ├── validation.ts        # phone, coordinates, text length
│   │   ├── mapLink.ts
│   │   └── format.ts
│   ├── sw/
│   │   └── service-worker.ts    # injected by vite-plugin-pwa
│   └── test/ (vitest setup, test utils)
├── server/                      # Backend_Proxy (optional)
│   ├── index.ts                 # Express app
│   ├── routes/chat.ts, health.ts, sync.ts
│   ├── safetyRules.ts
│   ├── llmClient.ts             # provider adapter (OpenAI-compatible)
│   ├── validation.ts
│   └── .env.example
└── tests/ (if not colocated)
```

Rationale: pages are thin and compose components + services; all persistence and business logic (validation, composition, hashing) lives in `services/` and `utils/` as pure/near-pure functions so they are directly property-testable without a DOM.

## Components and Interfaces

### Routing & Layout
- `App.tsx` wires `react-router-dom`, wraps routes in `AppShell` (NavBar + Footer + FloatingSosButton + OnlineIndicator), and reads the active language from `i18nService` to set `dir="rtl"|"ltr"` on `<html>`.
- `NavBar` renders the nine required nav entries; items not yet implemented point to pages that render a `ComingSoonBadge` section rather than being hidden.

### Contacts_Module
- `ContactsPage` → `ContactForm` (create/edit) + `ContactList` → `ContactCard` (edit, delete, set primary, toggle share).
- `contactsService`: `createContact`, `updateContact`, `deleteContact`, `setPrimary`, `toggleShare`, `listContacts`. `setPrimary` enforces "exactly one primary" by clearing the flag on all other records inside one IndexedDB transaction.
- Validation (`utils/validation.ts#isValidPhone`): regex `/^\+?\d{7,15}$/` after stripping spaces/dashes.

### Location_Service
- `requestLocation(): Promise<LocationResult>` wraps `navigator.geolocation.getCurrentPosition` with a 15s timeout, returns a discriminated union: `{status:'ok', lat, lng, accuracy, mapLink}` | `{status:'denied'}` | `{status:'unavailable'}` | `{status:'timeout'}`.
- `buildMapLink(lat, lng)` returns `https://www.google.com/maps?q={lat},{lng}`.

### SOS_Module
- `SosPage` hosts `SosButton` → on confirm (hold 1s or double-tap) triggers `SosCountdown` (configurable 3–30s, default 5s, cancellable).
- `sosService.runSosFlow(options)`: a small state machine (`idle → confirming → counting → locating → ready → prepared`) that: requests location (non-blocking on denial/timeout), composes the `Prepared_Message` via `composeSosMessage(location)`, writes a Local_Store SOS record with `status: 'prepared' | 'test'`, and returns the prepared message + recipient list.
- `composeSosMessage(location: LocationResult | null): string` — pure function, the core property-test target for Req 6.8.
- `Test_Mode` toggle (Settings) short-circuits `runSosFlow` so no `smsService` call is ever invoked and the record is flagged `isTest: true`.
- `FloatingSosButton`: fixed-position button rendered once in `AppShell`, `aria-label="Open SOS"`, native `<button>` for keyboard/Enter/Space support.

### SMS_Composer
- `smsService.buildSmsLink(numbers: string[], message: string): string` — pure function: `sms:{numbers.join(',')}?body={encodeURIComponent(message)}`. iOS uses `&body=`; the service feature-detects via UA only to choose separator, falling back to `?body=` (documented limitation).
- `smsService.openSms(link)` sets `window.location.href = link`. `smsService.shareMessage(message)` calls `navigator.share` when available.
- UI always shows the "no silent sending" notice and never renders a delivered/sent state.

### Services_Directory
- `resourceAdminService` backs both the public `EmergencyServicesPage` (read-only cards grouped by category, region filter) and the `Resource_Admin` screen (CRUD + JSON export/import).
- Seed data (`src/data/pakistanServices.ts`) ships with `verificationStatus: 'unverified'` for every entry and real, non-fabricated public emergency numbers (e.g., Police 15, Rescue 1122) with a note to confirm regionally.

### Girl_AI
- `GirlAiPage` → `ChatWindow` (message list, typing indicator) + `TopicSuggestions` + `HelpMeDecideModal` ("I Don't Know What To Do").
- `girlAiService.sendMessage(text, history)`:
  1. `detectLanguage(text)` → `'en' | 'ur' | 'ur-roman'` (Unicode-range check for Urdu script; romanized-Urdu keyword heuristic otherwise; default `en`).
  2. `checkSafetyTriggers(text)` → flags `danger` / `selfHarm` / `abuse` before any reply is generated, per Req 11.9–11.11.
  3. If `/api/health` reports credentials configured and reachable → POST `/api/chat`; else → `localDemoReplies.pickReply(topic, language)` and tag the message `source: 'local-demo'`.
  4. Danger flag short-circuits to show SOS + Emergency Services actions before the textual reply.
- Conversation history lives in React state; persisted to Local_Store only when `settings.saveConversations === true` (default `false`).

### Backend_Proxy
- `server/routes/chat.ts`: validates `{messages: {role, content}[]}` (role ∈ {user, assistant}, content length ≤ 2000, message count ≤ 50), prepends `safetyRules` system message, calls `llmClient.complete(messages)` with a 30s timeout, returns `{reply, language?}`. On provider error/timeout returns generic `502 {error:'ai_unavailable'}` with no internals logged.
- `server/routes/health.ts`: returns `{configured: boolean}` only.
- `server/routes/sync.ts` (optional, Req 13.7): accepts queued records, acknowledges by id; the MVP implementation may simply echo success for well-formed batches, documented as a minimal reference sync target.
- CORS origins read from `ALLOWED_ORIGINS` env var (comma-separated).
- No `console.log` of request bodies anywhere in `server/`.

### Service_Worker & PWA
- `vite-plugin-pwa` (`injectManifest` or `generateSW` strategy) precaches the app shell (`index.html`, JS/CSS bundles, icons) and runtime-caches i18n JSON and the seeded services-directory data with a `CacheFirst` strategy; navigation requests use `NetworkFirst` falling back to the cached shell.
- `manifest.webmanifest`: name "SHEGUARD", short_name, icons (192/512), `theme_color` (plum), `display: "standalone"`.
- `OnlineIndicator` subscribes to `window.addEventListener('online'/'offline')` and updates within the 2s budget (event-driven, effectively immediate).

### Sync_Queue
- Every write made while `navigator.onLine === false`, or while the sync endpoint is unconfigured, inserts a `SyncQueueRecord {id, entityType, entityId, operation, createdAt, status: 'pending'|'synced'|'error', lastError?}`.
- `syncService.processQueue()` runs on reconnect (`online` event) and on app start; for each pending record it calls the configured sync endpoint (if any) and updates `status`; if no endpoint is configured, records stay `local only` (a presentation state derived from "no `VITE_SYNC_ENDPOINT` configured", not a stored status).

### PIN_Module (P2)
- `pinService.setPins(normalPin, duressPin)`: validates 4–8 digits and inequality, derives a random 16-byte salt per PIN via `crypto.getRandomValues`, hashes with `crypto.subtle.deriveBits` (PBKDF2-SHA256, ≥100,000 iterations), stores `{salt, hash}` pairs only.
- `pinService.verify(pin)` recomputes the hash with the stored salt and does a constant-time-ish comparison; returns `'normal' | 'duress' | 'invalid'`. Never logs the input PIN.

### i18n
- `i18nService.t(key, lang)` looks up `en.json`/`ur.json`/`ur-Roman.json`; missing key falls back to the English value (Req 3.4). Language preference persisted in LocalStorage. `ur` sets `dir="rtl"`; `ur-Roman` stays LTR (Latin script).

## Data Models

All records stored in IndexedDB unless noted as LocalStorage (small flags/preferences).

```typescript
interface TrustedContact {
  id: string;
  name: string;
  phone: string;          // normalized, 7-15 digits, optional leading +
  isPrimary: boolean;
  shareSelected: boolean;
  createdAt: string;      // ISO
  updatedAt: string;
}

interface SosRecord {
  id: string;
  createdAt: string;
  status: 'prepared' | 'test';
  location: { lat: number; lng: number; accuracy: number; mapLink: string } | null;
  recipientContactIds: string[];
  message: string;
}

interface ServiceEntry {
  id: string;
  category: 'police' | 'ambulance' | 'fire' | 'rescue' | 'hospital' | 'womenSupport';
  name: string;
  number: string;
  description: string;
  region: string;
  verificationStatus: 'verified' | 'unverified';
  lastVerifiedAt: string | null;
  mapLink?: string;
  website?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language: 'en' | 'ur' | 'ur-roman';
  source: 'proxy' | 'local-demo';
  createdAt: string;
}

interface Journey {
  id: string;
  start: string;
  destination: string;
  date: string;           // ISO date
  departureTime: string;  // HH:mm
  arrivalTime: string;    // HH:mm
  emergencyContactId: string;
  notes: string;
  buddyName?: string;
  status: 'active' | 'ended';
  checkIns: { timestamp: string }[];
}

interface SafePlace {
  id: string;
  name: string;
  address: string;
  lat?: number;           // -90..90
  lng?: number;           // -180..180
}

interface IncidentReport {
  id: string;
  title: string;
  description: string;
  occurredAt: string;
  location: string;
  notes: string;
  state: 'draft' | 'final';
  createdAt: string;
  updatedAt: string;
}

interface PinRecord {
  kind: 'normal' | 'duress';
  salt: string;   // base64
  hash: string;   // base64
}

interface SyncQueueRecord {
  id: string;
  entityType: 'contact' | 'sos' | 'journey' | 'incident' | 'safePlace' | 'resource';
  entityId: string;
  operation: 'create' | 'update' | 'delete';
  createdAt: string;
  status: 'pending' | 'synced' | 'error';
  lastError?: string;
}

// LocalStorage-only
interface Settings {
  language: 'en' | 'ur' | 'ur-roman';
  sosCountdownSeconds: number;      // 3-30, default 5
  testModeEnabled: boolean;
  checkInIntervalMinutes: number;
  saveConversations: boolean;       // default false
}
```

**IndexedDB schema** (`store/schema.ts`): one object store per entity above (`contacts`, `sosRecords`, `serviceEntries`, `journeys`, `safePlaces`, `incidentReports`, `pins`, `syncQueue`), each keyed by `id` with secondary indexes where needed (`contacts.isPrimary`, `syncQueue.status`). Schema version bumps go through an `onupgradeneeded` migration function in `db.ts`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The acceptance-criteria prework below drives the properties.

### Property 1: Phone/name validation matches the stated rule

For any name string and any phone string, the contact validator SHALL accept the submission if and only if the name is non-empty and the phone matches 7–15 digits with an optional leading `+`.

**Validates: Requirements 5.1, 5.2**

### Property 2: Exactly one primary contact after marking primary

For any non-empty list of contacts and any contact chosen from that list, after marking the chosen contact primary, exactly one contact in the resulting list has `isPrimary === true`, and it is the chosen contact.

**Validates: Requirements 5.5**

### Property 3: SOS message composition follows the exact template

For any location value (a valid `{lat, lng}` pair or `null`/unavailable), `composeSosMessage` SHALL return `"EMERGENCY ALERT: I may need assistance. My current location is: [location]. Please contact me or seek appropriate help."` with `[location]` replaced by the coordinates plus Map_Link when a location is present, or by the literal text `"location unavailable"` when it is not.

**Validates: Requirements 6.8**

### Property 4: Map link always encodes the given coordinates

For any latitude in [-90, 90] and longitude in [-180, 180], `buildMapLink(lat, lng)` SHALL return a well-formed URL that contains both the latitude and the longitude values.

**Validates: Requirements 8.2**

### Property 5: SMS link contains every recipient and the encoded message

For any non-empty list of phone numbers and any message string, `buildSmsLink` SHALL return a string starting with `"sms:"` that contains every supplied number and the URL-encoded form of the message.

**Validates: Requirements 9.1**

### Property 6: Language detection always returns a valid tag

For any input string, `detectLanguage` SHALL return one of `'en'`, `'ur'`, `'ur-roman'` without throwing, and for any string composed entirely of Urdu-script Unicode characters SHALL return `'ur'`.

**Validates: Requirements 11.4**

### Property 7: Local demo mode always produces a labeled reply

For any topic and any user message, when the Backend_Proxy is unavailable, `pickReply` SHALL return a non-empty reply string tagged `source: 'local-demo'`.

**Validates: Requirements 11.6**

### Property 8: Chat payload validation and safety-prompt prepending

For any generated chat payload (arbitrary message count, per-message length, and role values), the Backend_Proxy validator SHALL accept the payload if and only if the message count is within the configured maximum, every message's content length is within the configured maximum, and every role is `'user'` or `'assistant'`; for any accepted payload, the Safety_Rules system message SHALL appear exactly once, as the first message, in the payload sent to the LLM client.

**Validates: Requirements 12.2, 12.3**

### Property 9: PIN setup accepts only differing 4–8 digit pairs

For any two digit strings, the PIN setup validator SHALL accept them if and only if both are 4 to 8 digits long and the two strings differ.

**Validates: Requirements 17.1**

### Property 10: PIN hashing round-trips through verification and never stores plaintext

For any valid PIN, hashing the PIN and then verifying the same PIN against the stored `{salt, hash}` SHALL succeed, and the serialized stored record SHALL NOT contain the raw PIN digits as a substring.

**Validates: Requirements 17.2**

### Property 11: Normal and duress PINs route to the correct unlock outcome

For any pair of distinct, valid normal and duress PINs, verifying the normal PIN SHALL return `'normal'`, verifying the duress PIN SHALL return `'duress'`, and verifying any digit string equal to neither SHALL return `'invalid'`.

**Validates: Requirements 17.3, 17.4**

### Property 12: Journey validation matches the stated rule

For any combination of start, destination, date, departure time and arrival time (including empty strings and arbitrary time pairs), the Journey validator SHALL accept the submission if and only if start and destination are both non-empty and the arrival time is not earlier than the departure time on the same date.

**Validates: Requirements 15.1, 15.2**

### Property 13: Safe Place validation matches the stated rule

For any name string and any optional latitude/longitude pair, the Safe_Place validator SHALL accept the submission if and only if the name is non-empty and, when supplied, the latitude is within [-90, 90] and the longitude is within [-180, 180].

**Validates: Requirements 18.2**

### Property 14: Incident Report validation matches the stated rule

For any title, description and save-mode (`draft` or `final`), the Incident_Report validator SHALL accept a final save if and only if both title and description are non-empty, and SHALL accept a draft save if and only if the title is non-empty.

**Validates: Requirements 20.2**

### Property 15: Resource_Entry export/import round trip

For any valid list of Resource_Entries, exporting the list to JSON, importing that JSON, and exporting again SHALL produce a list equivalent to the original export.

**Validates: Requirements 24.7**

### Property 16: Malformed import is rejected without mutating existing entries

For any JSON payload that does not conform to the Resource_Entry schema (wrong types, missing required fields, or structurally invalid JSON), importing it SHALL be rejected with a descriptive error, and the stored entry list SHALL be unchanged after the attempt.

**Validates: Requirements 24.8**

### Property 17: Sync_Queue records are pending until explicitly synced or deleted

For any sequence of create/update/delete operations performed while offline, every resulting Sync_Queue record SHALL have status `'pending'` immediately after creation, and SHALL transition to `'synced'` only as the result of an explicit successful sync call, or be removed only as the result of an explicit user delete — never appearing as `'synced'` or being removed through any other code path.

**Validates: Requirements 13.5, 13.6, 13.9**

### Property 18: Service entry rendering follows verification status

For any ServiceEntry, the directory rendering decision SHALL render the number as a `tel:` link if and only if `verificationStatus === 'verified'`, and SHALL render the "Unverified – confirm before relying on this number" label with copyable (non-`tel:`) text if and only if `verificationStatus === 'unverified'`.

**Validates: Requirements 10.3, 10.4**

## Error Handling

- **Validation errors** (contacts, journeys, safe places, incidents, PINs, resource entries): every form-level service function returns a typed `Result<T, FieldErrors>` rather than throwing; UI components render the field-specific message directly from `FieldErrors`. No form submission silently fails.
- **Geolocation errors**: `locationService.requestLocation` never rejects; it resolves to a tagged union (`ok | denied | unavailable | timeout`) so callers (SOS flow especially) always have a defined next step and can continue the flow per Req 6.6.
- **Girl_AI / Backend_Proxy errors**: any network failure, non-2xx response, or timeout from `/api/chat` is caught in `girlAiService` and treated identically to "proxy unavailable" — it falls back to Local_Demo_Mode rather than surfacing a raw error to the user. The backend itself never leaks provider error bodies, stack traces or credentials; `server/routes/chat.ts` catches provider exceptions and returns a fixed `502 {error:'ai_unavailable'}`.
- **Import errors** (Resource_Admin): JSON parse failures and schema-validation failures both produce a descriptive error string and leave the existing in-memory/stored list untouched (Property 16); the operation is effectively transactional — the new list only replaces the old one after full validation succeeds.
- **Sync errors**: a failed sync attempt sets `status: 'error'` with `lastError` on the Sync_Queue record and leaves it in the queue for retry; it is never silently dropped or marked synced.
- **IndexedDB errors** (quota exceeded, blocked upgrade, transaction abort): surfaced through the same `Result` pattern as validation errors, with a generic "couldn't save, try again" message plus the underlying error logged only in development builds (never including record content, per Req 22.7).
- **Service Worker / offline failures**: if a navigation request fails and no cached shell exists (first-ever offline load before install), the browser's default offline page is shown; this is a documented limitation in the README rather than something the app can prevent.

## Testing Strategy

**Dual approach.** Property-based tests cover the pure logic modules listed above (validators, composers, PIN hashing, i18n detection, sync-queue state machine, JSON round-trip) because their behavior varies meaningfully with input and the input space is large. Example-based unit and integration tests cover concrete UI states, rendering, routing, Service Worker caching behavior and backend route wiring, where PBT would add little (Req 26 explicitly lists this split).

- **Property-based tests**: Vitest + `fast-check`. Each property in this document maps to exactly one `fc.assert(fc.property(...))` test, configured for a minimum of 100 runs (`{ numRuns: 100 }`), tagged in a comment as `Feature: sheguard, Property N: <title>`.
- **Unit tests** (Vitest): concrete examples and edge cases for each validator (empty string, boundary digit counts, exact boundary coordinates), SMS "no contact selected" message (Req 9.6), Online_Indicator online/offline transitions (Req 13.4), default `saveConversations === false` (Req 11.12), `/api/health` response shape, service-worker manifest presence.
- **Component tests** (Vitest + React Testing Library): Dashboard empty states, SOS countdown/cancel/Test_Mode banner, NavBar RTL switch on Urdu, ComingSoonBadge rendering, keyboard operability of `FloatingSosButton`.
- **Integration tests**: `server/` routes via `supertest` (valid/invalid payload → 200/400, health endpoint shape, CORS origin restriction); `vite preview` based manual/automated offline check per Req 26.4 (load online, go offline, confirm cached shell + Local_Store access + Online_Indicator + pending-record retention).
- **Coverage mapping**: every acceptance criterion in Requirements 5, 6, 8, 9, 10, 11, 12, 13, 15, 17, 18, 20, 24 is covered by either a property test (this document's Correctness Properties) or a named unit/integration test; the task list in `tasks.md` places each test next to the implementation it covers.
