# Implementation Plan: SHEGUARD

## Overview

Convert the SHEGUARD design into an incrementally buildable React + TypeScript + Vite PWA, plus an optional Node/Express Backend_Proxy. Work proceeds from scaffold → design system/layout → dashboard/navigation → contacts + SOS → location + SMS → Girl AI + proxy → PWA/offline → P2 modules → cross-cutting testing/fixes → README → final report. Every major step is followed by running the build or dev server and the relevant tests, per Requirement 26. No task here covers deployment, UAT, or manual-only activities.

## Tasks

- [x] 1. Scaffold the project
  - Initialize Vite + React + TypeScript app; add Tailwind CSS, Lucide icons, `react-router-dom`, `idb`, `fast-check`, `vitest`, `@testing-library/react`
  - Create the folder structure from the design (`pages/`, `components/`, `services/`, `store/`, `types/`, `i18n/`, `utils/`, `sw/`, `test/`) and a separate `server/` directory for the Backend_Proxy
  - Add `.env.example` (client) and `server/.env.example` listing every environment variable with a description
  - Configure `tsconfig.json` for strict mode, Vitest config, and npm scripts: `dev`, `build`, `test`, `preview`
  - Run `npm run build` and `npm test` to confirm a zero-error baseline build and an empty-but-working test runner
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

- [x] 2. Build the Local_Store layer
  - [x] 2.1 Implement IndexedDB wrapper and schema
    - Write `store/db.ts` (open/upgrade logic) and `store/schema.ts` (object stores: contacts, sosRecords, serviceEntries, journeys, safePlaces, incidentReports, pins, syncQueue) and `store/localStorage.ts` typed helpers
    - Define all TypeScript interfaces from the design in `types/`
    - _Requirements: 1.2, 22.3_
  - [ ]* 2.2 Write unit tests for the Local_Store layer
    - Test store creation/upgrade, basic CRUD round trip per object store
    - _Requirements: 1.2_

- [x] 3. Implement shared validation and formatting utilities
  - [x] 3.1 Implement `utils/validation.ts` and `utils/mapLink.ts`
    - Phone validator, name/non-empty validator, coordinate-bounds validator, generic text length limiter
    - `buildMapLink(lat, lng)`
    - _Requirements: 5.2, 8.2, 18.2, 22.6_
  - [ ]* 3.2 Write property test for phone/name validation
    - **Property 1: Phone/name validation matches the stated rule**
    - **Validates: Requirements 5.1, 5.2**
  - [ ]* 3.3 Write property test for map link generation
    - **Property 4: Map link always encodes the given coordinates**
    - **Validates: Requirements 8.2**

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Build i18n and the app shell
  - [x] 5.1 Implement i18n resources and service
    - Create `i18n/en.json`, `i18n/ur.json`, `i18n/ur-Roman.json` and `i18n/index.ts` / `services/i18nService.ts` with `t(key, lang)` and English fallback for missing keys
    - Persist language choice to LocalStorage; expose a hook to read/set the current language
    - _Requirements: 3.1, 3.2, 3.4_
  - [ ]* 5.2 Write unit tests for i18n fallback and persistence
    - Missing key falls back to English; language choice persists across reload
    - _Requirements: 3.2, 3.4_
  - [x] 5.3 Implement the design system primitives and layout shell
    - Tailwind theme (plum/purple/lavender/white palette, pink accents, rounded cards), `components/common/*` (EmptyState, LoadingState, ErrorState, OnlineIndicator, ComingSoonBadge, ConfirmDialog), `components/layout/*` (NavBar, Footer, AppShell, LanguageSwitch)
    - Wire `dir="rtl"` on `<html>` while Urdu is selected; keep Roman Urdu LTR
    - Render the nine required nav entries and a footer with About/Pricing/Settings/disclaimer links on every page
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.7, 3.3, 25.4_
  - [ ]* 5.4 Write component tests for layout and RTL switching
    - NavBar renders required entries; `<html dir>` flips when language changes to Urdu and back
    - _Requirements: 2.3, 3.3_
  - [x] 5.5 Set up routing and page stubs
    - Create all required pages (Landing, Dashboard, SOS, Girl AI Chat, Journey Planner, Emergency Services, Trusted Contacts, Offline Safety Center, Safe Places, Incident Documentation, Safety History, Profile/Settings, Pricing/Plans, About) wired into the router, each rendering at minimum a heading and layout
    - Mark any not-yet-implemented control with `ComingSoonBadge` and no simulated action
    - _Requirements: 2.4, 2.6, 2.8, 2.9_

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Implement Trusted Contacts (Contacts_Module)
  - [x] 7.1 Implement `services/contactsService.ts`
    - `createContact`, `updateContact`, `deleteContact`, `setPrimary` (exactly-one-primary transaction), `toggleShare`, `listContacts`
    - _Requirements: 5.1, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_
  - [ ]* 7.2 Write property test for primary-contact exclusivity
    - **Property 2: Exactly one primary contact after marking primary**
    - **Validates: Requirements 5.5**
  - [x] 7.3 Implement `TrustedContactsPage`, `ContactForm`, `ContactList`, `ContactCard`
    - Create/edit/delete (with confirmation)/primary toggle/share toggle wired to `contactsService`; field-specific validation messages; persisted list shown after reload
    - _Requirements: 5.2, 5.3, 5.4, 5.6, 5.8_
  - [ ]* 7.4 Write unit tests for contacts UI and validation messages
    - Empty name, invalid phone, delete confirmation flow, reload persistence
    - _Requirements: 5.2, 5.8_

- [x] 8. Implement Dashboard
  - [x] 8.1 Implement `DashboardPage`
    - Welcome message, SOS shortcut, Girl AI shortcut, Trusted_Contact summary (with empty state), location permission status, Journey_Planner shortcut, safety tips, emergency service shortcuts, Online_Indicator, recent activity (with empty state), saved Safe_Places (with empty state)
    - _Requirements: 4.1, 4.2, 4.3_
  - [x] 8.2 Wire Online_Indicator to connectivity events
    - Subscribe to `online`/`offline` window events and update state immediately (within the 2s budget)
    - _Requirements: 4.4, 13.4_
  - [ ]* 8.3 Write unit tests for Dashboard empty states and Online_Indicator
    - No contacts → empty state with add-contact link; no activity/no safe places → empty states; online/offline toggling updates indicator text
    - _Requirements: 4.2, 4.3, 4.4, 13.4_

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement Location_Service
  - [x] 10.1 Implement `services/locationService.ts`
    - `requestLocation()` wrapping `navigator.geolocation` with a 15s timeout, returning the tagged union (`ok | denied | unavailable | timeout`); permission requested only after a user action
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.6, 22.1_
  - [ ]* 10.2 Write unit tests for Location_Service edge cases
    - No Geolocation API present → `unavailable`; denial → `denied` with retry option; timeout at 15s → `timeout`
    - _Requirements: 8.3, 8.4_

- [x] 11. Implement SOS_Module
  - [x] 11.1 Implement `services/sosService.ts` including `composeSosMessage`
    - State machine (`idle → confirming → counting → locating → ready → prepared`); countdown duration from Settings (3-30s, default 5s); Test_Mode short-circuit that opens no SMS/share/dial action and stores a test-flagged record; SOS record persisted with timestamp and status
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.9, 6.10, 6.13_
  - [ ]* 11.2 Write property test for SOS message composition
    - **Property 3: SOS message composition follows the exact template**
    - **Validates: Requirements 6.8**
  - [x] 11.3 Implement `SosPage`, `SosButton`, `SosCountdown`, `TestModeBanner`
    - Hold-1s-or-double-tap confirmation, visible countdown with Cancel, contact-selection step defaulting to share-selected contacts, prompt to add a contact / link to Emergency Services when none exist, persistent "prepared, not delivered" status text, persistent Test_Mode banner
    - _Requirements: 6.2, 6.3, 6.4, 6.9, 6.11, 6.12, 6.13, 6.14_
  - [ ]* 11.4 Write unit tests for the SOS UI flow
    - Cancel during countdown prepares nothing; no-contacts prompt appears; Test_Mode banner blocks all native actions
    - _Requirements: 6.4, 6.13, 6.14_
  - [x] 11.5 Implement `FloatingSosButton` in `AppShell`
    - Fixed bottom-right position on every in-app page; keyboard/Enter/Space operable; `aria-label="Open SOS"`; About/Settings text noting in-app-only scope
    - _Requirements: 7.1, 7.2, 7.3, 7.4_
  - [ ]* 11.6 Write unit tests for Floating_SOS_Button accessibility
    - Accessible name, tab order focus, activation via click/Enter/Space all open the SOS flow
    - _Requirements: 7.2, 7.3_

- [x] 12. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Implement SMS_Composer and wire it into SOS
  - [x] 13.1 Implement `services/smsService.ts`
    - `buildSmsLink(numbers, message)`, `openSms(link)`, `shareMessage(message)` (Web Share API, feature-detected), "no silent sending" notice content, no-contact-selected message
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
  - [ ]* 13.2 Write property test for SMS link construction
    - **Property 5: SMS link contains every recipient and the encoded message**
    - **Validates: Requirements 9.1**
  - [x] 13.3 Wire SMS_Composer into the SOS prepared-message screen and the Dashboard "Share live location" action
    - Buttons for Prepare SMS / Share, with the no-delivery-claim notice always visible after opening either
    - _Requirements: 8.5, 9.2, 9.3, 9.5_
  - [ ]* 13.4 Write unit test for the no-contact-selected message
    - Attempting to prepare SMS with zero selected contacts shows the selection prompt
    - _Requirements: 9.6_

- [x] 14. Implement Services_Directory
  - [x] 14.1 Create seed data and `services/resourceAdminService.ts` read path
    - `src/data/pakistanServices.ts` seed (real public numbers, all `verificationStatus: 'unverified'`, no fabricated entries); `listServiceEntries(region)`, category grouping
    - _Requirements: 10.1, 10.2, 10.6, 10.8_
  - [x] 14.2 Implement `EmergencyServicesPage` rendering rules
    - `tel:` link for verified entries; "Unverified – confirm before relying on this number" label + copyable text for unverified entries; map/website link where present; region filter; no-delivery-proof notice
    - _Requirements: 10.2, 10.3, 10.4, 10.5, 10.6, 10.9_
  - [ ]* 14.3 Write property test for service-entry rendering by verification status
    - **Property 18: Service entry rendering follows verification status**
    - **Validates: Requirements 10.3, 10.4**
  - [x] 14.4 Implement edit flow that resets Verification_Status to "unverified"
    - Editing a Service_Entry persists the change and sets status back to unverified until explicitly re-verified with a last-verified date
    - _Requirements: 10.7_
  - [ ]* 14.5 Write unit test for the edit-resets-verification rule
    - Editing a verified entry results in `verificationStatus: 'unverified'`
    - _Requirements: 10.7_

- [x] 15. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 16. Implement the Backend_Proxy (server/)
  - [x] 16.1 Implement `server/safetyRules.ts`, `server/llmClient.ts`, `server/validation.ts`
    - Safety_Rules system prompt text (no diagnosis/medication/dosage, no confidentiality promise); provider-adapter `complete(messages)` with a 30s timeout; payload validator (message count, length, role values)
    - _Requirements: 11.8, 12.1, 12.2, 12.4_
  - [ ]* 16.2 Write property test for chat payload validation and prompt prepending
    - **Property 8: Chat payload validation and safety-prompt prepending**
    - **Validates: Requirements 12.2, 12.3**
  - [x] 16.3 Implement `server/routes/chat.ts`, `server/routes/health.ts`, `server/index.ts`
    - 400 on invalid payload; generic error (no internals) on provider error/timeout; `/api/health` reporting only whether credentials are configured; CORS restricted to `ALLOWED_ORIGINS`; no logging of message content, PIN data or location data
    - _Requirements: 12.3, 12.4, 12.5, 12.6, 12.7_
  - [ ]* 16.4 Write integration tests for the Backend_Proxy routes
    - `supertest`: valid payload → 200 with reply; invalid payload → 400; simulated provider timeout → generic error; health endpoint shape; disallowed origin rejected
    - _Requirements: 12.3, 12.4, 12.5, 12.7_
  - [x] 16.5 Implement `server/routes/sync.ts` minimal reference sync endpoint
    - Accepts a batch of queued records and acknowledges each by id
    - _Requirements: 13.7_
  - [ ]* 16.6 Write integration test for the sync endpoint
    - Well-formed batch is acknowledged with per-record status
    - _Requirements: 13.7_
  - [x] 16.7 Run the server standalone and confirm `npm run build`/`npm test` still pass for the client
    - Start the server with example env vars and confirm `/api/health` responds
    - _Requirements: 1.3, 1.4, 12.1_

- [x] 17. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 18. Implement Girl_AI
  - [x] 18.1 Implement `services/girlAiService.ts` language detection and safety triggers
    - `detectLanguage(text)`; `checkSafetyTriggers(text)` for danger/self-harm/abuse flags
    - _Requirements: 11.4, 11.9, 11.10, 11.11_
  - [ ]* 18.2 Write property test for language detection
    - **Property 6: Language detection always returns a valid tag**
    - **Validates: Requirements 11.4**
  - [x] 18.3 Implement `services/localDemoReplies.ts` and the proxy/local-demo routing in `girlAiService.sendMessage`
    - Topic-based prewritten replies covering menstrual health, PCOS/PCOD, pregnancy/reproductive health, mental wellbeing, relationships/family, harassment/bullying/cyberbullying/blackmail, domestic violence, general guidance; health-check-based routing to the proxy or Local_Demo_Mode with the "Local demo mode (not a real AI model)" label
    - _Requirements: 11.3, 11.5, 11.6, 11.7_
  - [ ]* 18.4 Write property test for local-demo reply availability
    - **Property 7: Local demo mode always produces a labeled reply**
    - **Validates: Requirements 11.6**
  - [x] 18.5 Implement `GirlAiPage`, `ChatWindow`, `TopicSuggestions`, `HelpMeDecideModal`
    - Title/tagline, suggested topics, text input, session history, "Clear chat" action, typing indicator, danger/self-harm/abuse response ordering (SOS + Emergency Services shown first on danger), "I Don't Know What To Do" button with the six listed choices routing "immediate physical danger" to SOS/Emergency Services first
    - _Requirements: 11.1, 11.2, 11.9, 11.10, 11.11, 11.13, 11.14_
  - [ ]* 18.6 Write unit tests for Girl_AI conversation behavior
    - Danger message shows SOS/Emergency options before other content; "Clear chat" empties history; default `saveConversations === false` means nothing persists until enabled
    - _Requirements: 11.9, 11.12, 11.13, 11.14_
  - [x] 18.7 Implement conversation persistence gated by Settings
    - Persist to Local_Store only when `settings.saveConversations === true`
    - _Requirements: 11.12_

- [x] 19. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 20. Implement PWA shell, manifest and Service_Worker
  - [x] 20.1 Add `vite-plugin-pwa`, `public/manifest.webmanifest` and icon set
    - Name, icons, theme color (plum), `display: "standalone"`
    - _Requirements: 13.1_
  - [x] 20.2 Configure the Service_Worker caching strategy
    - Precache app shell/static assets; `NetworkFirst` for navigation with shell fallback; `CacheFirst` for i18n JSON and seeded services-directory data
    - _Requirements: 13.2, 13.3_
  - [ ]* 20.3 Write a build-time check for manifest and service worker presence
    - After `npm run build`, confirm the manifest and service worker files are emitted
    - _Requirements: 13.1, 13.2_
  - [x] 20.4 Implement `services/syncService.ts` and the Sync_Queue write path
    - Every offline (or no-endpoint-configured) write inserts a `pending` Sync_Queue record; `processQueue()` runs on the `online` event and app start; "local only" presentation when no sync endpoint is configured; per-record sync status/error display; pending records retained until synced or user-deleted
    - _Requirements: 13.5, 13.6, 13.7, 13.8, 13.9_
  - [ ]* 20.5 Write property test for Sync_Queue state transitions
    - **Property 17: Sync_Queue records are pending until explicitly synced or deleted**
    - **Validates: Requirements 13.5, 13.6, 13.9**
  - [x] 20.6 Add the no-guaranteed-delivery notice content (Req 13.10) to Settings/About/Offline Safety Center
    - _Requirements: 13.10_

- [x] 21. Implement Offline_Safety_Center
  - [x] 21.1 Implement `OfflineSafetyCenterPage` and "Download resources for offline use"
    - Emergency instructions, safety checklist, Trusted_Contacts list, downloaded resources, safety tips, all readable from Local_Store/cache while offline; download action stores Services_Directory + safety info with a download date
    - _Requirements: 14.1, 14.2, 14.3, 14.4_
  - [ ]* 21.2 Write integration test for offline rendering
    - With Local_Store pre-populated and network mocked offline, confirm all required sections render
    - _Requirements: 14.2_

- [x] 22. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 23. Implement P2: Safe Places
  - [x] 23.1 Implement `services/safePlacesService.ts` and `SafePlacesPage`
    - Create/edit/delete with validation; Map_Link when coordinates present, otherwise an address-based map search link
    - _Requirements: 18.1, 18.3, 18.4_
  - [ ]* 23.2 Write property test for Safe Place validation
    - **Property 13: Safe Place validation matches the stated rule**
    - **Validates: Requirements 18.2**

- [x] 24. Implement P2: Journey Planner
  - [x] 24.1 Implement `services/journeyService.ts`
    - Create/validate Journey, generate checklist, check-in recording, "End journey" status change, check-in reminder interval from Settings, optional AI-suggestion call when Backend_Proxy is available
    - _Requirements: 15.1, 15.3, 15.4, 15.5, 15.6, 15.7, 15.9_
  - [ ]* 24.2 Write property test for Journey validation
    - **Property 12: Journey validation matches the stated rule**
    - **Validates: Requirements 15.1, 15.2**
  - [x] 24.3 Implement `JourneyPlannerPage`
    - Form with field-specific errors, checklist display, check-in reminder UI, "Mark safe"/"End journey" actions, no safety/crime-rate claims, buddy-name local note labeled "Local prototype – multi-user needs a backend", no simulated buddy notification
    - _Requirements: 15.2, 15.3, 15.4, 15.5, 15.6, 15.8, 15.9, 19.1, 19.2, 19.3_
  - [ ]* 24.4 Write unit tests for Journey Planner UI
    - Invalid field combinations show correct messages; "End journey" stops reminders
    - _Requirements: 15.2, 15.6_

- [x] 25. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 26. Implement P2: Incident Documentation
  - [x] 26.1 Implement `services/incidentService.ts`
    - Draft/final save validation, update/delete, Export/Print text generation, optional AI structuring call that adds no unsupplied facts, explicit-consent gate before any upload
    - _Requirements: 20.1, 20.3, 20.4, 20.5, 20.6_
  - [ ]* 26.2 Write property test for Incident Report validation
    - **Property 14: Incident Report validation matches the stated rule**
    - **Validates: Requirements 20.2**
  - [x] 26.3 Implement `IncidentDocumentationPage`
    - Form with draft/final save, edit/delete with confirmation, Export/Print action
    - _Requirements: 20.2, 20.3, 20.4_
  - [ ]* 26.4 Write unit test for the export/print output
    - Export produces a text/printable view containing all saved fields
    - _Requirements: 20.4_

- [x] 27. Implement P2: Fake Call
  - [x] 27.1 Implement `components/fakeCall/*` and wiring into a settings/shortcut entry point
    - Caller name + duration setup (labeled as a simulation), full-screen incoming-call UI with Answer/End, call timer for the configured duration, auto-close on End or elapsed duration
    - _Requirements: 16.1, 16.2, 16.3, 16.4_
  - [ ]* 27.2 Write unit tests for the Fake_Call_Module
    - Answer starts a timer that ends the call after the configured duration; End closes immediately
    - _Requirements: 16.2, 16.3_

- [x] 28. Implement P2: Duress PIN
  - [x] 28.1 Implement `services/pinService.ts`
    - `setPins` (digit-length + inequality validation), WebCrypto PBKDF2 hashing with per-PIN random salt, `verify(pin)` returning `'normal' | 'duress' | 'invalid'`, no plaintext storage, no console/log output of PIN values
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.7_
  - [ ]* 28.2 Write property test for PIN setup validation
    - **Property 9: PIN setup accepts only differing 4–8 digit pairs**
    - **Validates: Requirements 17.1**
  - [ ]* 28.3 Write property test for PIN hashing round trip
    - **Property 10: PIN hashing round-trips through verification and never stores plaintext**
    - **Validates: Requirements 17.2**
  - [ ]* 28.4 Write property test for normal/duress PIN routing
    - **Property 11: Normal and duress PINs route to the correct unlock outcome**
    - **Validates: Requirements 17.3, 17.4**
  - [x] 28.5 Implement the PIN unlock flow UI and the safe test flow
    - Normal PIN → normal unlock; duress PIN → discreet workflow (normal-looking view + locally recorded SOS test-style record) with no claim of delivered secret alert; a "see what each PIN does" test flow that sends nothing
    - _Requirements: 17.4, 17.5, 17.6_

- [x] 29. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 30. Implement Safety_History
  - [x] 30.1 Implement `SafetyHistoryPage` aggregation
    - List Journeys, check-ins, SOS test records, SOS activations, Incident_Reports and activity in reverse chronological order; label each "local only"/"pending sync"/"synced"; delete action removes from Local_Store and Sync_Queue; empty state when no records
    - _Requirements: 21.1, 21.2, 21.3, 21.4_
  - [ ]* 30.2 Write unit test for history ordering and labeling
    - Mixed record types render in reverse-chronological order with the correct sync-state label
    - _Requirements: 21.1, 21.2_

- [x] 31. Implement Resource_Admin
  - [x] 31.1 Implement CRUD, verification fields and JSON export/import in `resourceAdminService`
    - Add/edit/delete Resource_Entry with category required; new/edited entries set to "unverified" until explicitly verified with a last-verified date; reject entries missing name/category; export/import as JSON
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.6_
  - [ ]* 31.2 Write property test for export/import round trip
    - **Property 15: Resource_Entry export/import round trip**
    - **Validates: Requirements 24.7**
  - [ ]* 31.3 Write property test for malformed-import rejection
    - **Property 16: Malformed import is rejected without mutating existing entries**
    - **Validates: Requirements 24.8**
  - [x] 31.4 Implement the Resource_Admin screen
    - Form + list UI wired to the service, with import/export buttons and descriptive error display on malformed import
    - _Requirements: 24.1, 24.3, 24.4, 24.8_

- [x] 32. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 33. Implement Pricing, About, Privacy/Settings and remaining cross-cutting content
  - [x] 33.1 Implement `PricingPage`
    - Free/Premium/University-Organization plan cards, "Coming Soon" labels on unreleased capabilities, no payment processing or active-subscription display
    - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.5_
  - [x] 33.2 Implement `AboutPage` and Landing tagline
    - "Your Safety, Your Power." tagline on Landing; About lists implemented/prototype-only/planned-native features and the non-replacement disclaimer
    - _Requirements: 25.1, 25.2, 25.3_
  - [x] 33.3 Implement `SettingsPage` privacy and data controls
    - SOS countdown duration (3-30s), Test_Mode toggle, check-in interval, "Save conversations" toggle (default off), language switch, "Clear all data" with confirmation deleting all IndexedDB/LocalStorage data, per-record-type delete entry points, unencrypted-storage notice, Floating_SOS_Button in-app-only notice
    - _Requirements: 3.2, 6.3, 7.4, 11.12, 13.10, 15.4, 22.4, 22.5, 22.8_
  - [ ]* 33.4 Write unit test for "Clear all data"
    - Confirming clears all object stores and LocalStorage keys
    - _Requirements: 22.4_
  - [x] 33.5 Apply input length limits and remove any sensitive console/log output across services
    - Audit all service functions for length-limited input handling and absence of `console.log` of messages/PINs/coordinates/contacts
    - _Requirements: 22.6, 22.7_

- [x] 34. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 35. Cross-cutting accessibility, responsive layout and full regression pass
  - [x] 35.1 Accessibility and responsive-layout fixes
    - Keyboard navigation and visible focus indicators across all interactive controls; icon text alternatives; form labels; verify no horizontal scrolling at 360px/768px/1280px; contrast check for the palette
    - _Requirements: 2.2, 2.7_
  - [x] 35.2 Run the full automated test suite and the offline verification procedure
    - Run `npm run build`, `npm test`, start `vite preview`, load online, switch to offline, confirm offline load/contacts/instructions, Online_Indicator, pending-record retention and recovery when back online; fix any failures found
    - _Requirements: 26.1, 26.3, 26.4, 26.5_
  - [x] 35.3 Fix any defects surfaced by the regression pass
    - Address failing tests or broken flows found in 35.2 and re-run the full suite until green
    - _Requirements: 26.5_

- [x] 36. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 37. Write the README
  - Overview, features, stack, install steps, run steps (client and server), AI/Backend_Proxy configuration with env var names and start command, offline explanation, browser limitations, testing instructions, known limitations, future plan, full environment variable list, P3 items documented as future work only (Android overlay, native apps, background tracking, multi-user Journey Buddy network, satellite SOS, university admin dashboard, advanced AI personalization, institutional integrations)
  - _Requirements: 1.5, 11.15, 27.1, 27.2_

- [x] 38. Produce the final implementation report
  - Write a report file listing implemented features, tested features (with which test covers each), features requiring API keys, features requiring internet, features requiring cellular service, prototype-only features, and planned native (P3) features, based on the actual state of the codebase and test suite after task 36
  - _Requirements: 27.3_

## Notes

- Tasks marked with `*` are optional (test sub-tasks) and can be skipped for a faster MVP pass, though skipping them reduces confidence in the correctness properties above.
- Every property test references the exact property number and title from `design.md`'s Correctness Properties section.
- Checkpoints after each major area (contacts/SOS, location/SMS, backend/Girl AI, PWA/offline, each P2 module, cross-cutting fixes) give natural points to validate progress with the user before continuing.
- Task 35 and 38 directly satisfy Requirement 26 (verification/testing) and Requirement 27 (documentation/final report).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1"] },
    { "id": 3, "tasks": ["3.2", "3.3"] },
    { "id": 4, "tasks": ["4"] },
    { "id": 5, "tasks": ["5.1"] },
    { "id": 6, "tasks": ["5.2", "5.3"] },
    { "id": 7, "tasks": ["5.4", "5.5"] },
    { "id": 8, "tasks": ["6"] },
    { "id": 9, "tasks": ["7.1"] },
    { "id": 10, "tasks": ["7.2", "7.3"] },
    { "id": 11, "tasks": ["7.4", "8.1"] },
    { "id": 12, "tasks": ["8.2"] },
    { "id": 13, "tasks": ["8.3"] },
    { "id": 14, "tasks": ["9"] },
    { "id": 15, "tasks": ["10.1"] },
    { "id": 16, "tasks": ["10.2", "11.1"] },
    { "id": 17, "tasks": ["11.2", "11.3"] },
    { "id": 18, "tasks": ["11.4", "11.5"] },
    { "id": 19, "tasks": ["11.6"] },
    { "id": 20, "tasks": ["12"] },
    { "id": 21, "tasks": ["13.1"] },
    { "id": 22, "tasks": ["13.2", "13.3"] },
    { "id": 23, "tasks": ["13.4", "14.1"] },
    { "id": 24, "tasks": ["14.2"] },
    { "id": 25, "tasks": ["14.3", "14.4"] },
    { "id": 26, "tasks": ["14.5"] },
    { "id": 27, "tasks": ["15"] },
    { "id": 28, "tasks": ["16.1"] },
    { "id": 29, "tasks": ["16.2", "16.3"] },
    { "id": 30, "tasks": ["16.4", "16.5"] },
    { "id": 31, "tasks": ["16.6", "16.7"] },
    { "id": 32, "tasks": ["17"] },
    { "id": 33, "tasks": ["18.1"] },
    { "id": 34, "tasks": ["18.2", "18.3"] },
    { "id": 35, "tasks": ["18.4", "18.5"] },
    { "id": 36, "tasks": ["18.6", "18.7"] },
    { "id": 37, "tasks": ["19"] },
    { "id": 38, "tasks": ["20.1"] },
    { "id": 39, "tasks": ["20.2"] },
    { "id": 40, "tasks": ["20.3", "20.4"] },
    { "id": 41, "tasks": ["20.5", "20.6"] },
    { "id": 42, "tasks": ["21.1"] },
    { "id": 43, "tasks": ["21.2"] },
    { "id": 44, "tasks": ["22"] },
    { "id": 45, "tasks": ["23.1", "24.1"] },
    { "id": 46, "tasks": ["23.2", "24.2"] },
    { "id": 47, "tasks": ["24.3"] },
    { "id": 48, "tasks": ["24.4"] },
    { "id": 49, "tasks": ["25"] },
    { "id": 50, "tasks": ["26.1", "27.1", "28.1"] },
    { "id": 51, "tasks": ["26.2", "27.2", "28.2", "28.3", "28.4"] },
    { "id": 52, "tasks": ["26.3"] },
    { "id": 53, "tasks": ["26.4", "28.5"] },
    { "id": 54, "tasks": ["29"] },
    { "id": 55, "tasks": ["30.1", "31.1"] },
    { "id": 56, "tasks": ["30.2", "31.2", "31.3"] },
    { "id": 57, "tasks": ["31.4"] },
    { "id": 58, "tasks": ["32"] },
    { "id": 59, "tasks": ["33.1", "33.2", "33.3"] },
    { "id": 60, "tasks": ["33.4", "33.5"] },
    { "id": 61, "tasks": ["34"] },
    { "id": 62, "tasks": ["35.1"] },
    { "id": 63, "tasks": ["35.2"] },
    { "id": 64, "tasks": ["35.3"] },
    { "id": 65, "tasks": ["36"] },
    { "id": 66, "tasks": ["37"] },
    { "id": 67, "tasks": ["38"] }
  ]
}
```
