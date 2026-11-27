# Requirements Document

## Introduction

SHEGUARD v2 upgrades the existing SHEGUARD MVP (spec `.kiro/specs/sheguard/`) into a premium, secure, multi-user women-safety SaaS. The upgrade is incremental. All working MVP features are preserved and the codebase is not rebuilt from scratch.

**Verified MVP baseline (from the repository):**
- React 19, Vite 8, TypeScript, Tailwind 3, react-router, PWA through vite-plugin-pwa, Vitest (64 tests passing per `FINAL_REPORT.md`).
- Persistence is IndexedDB and LocalStorage only. No accounts exist and `src/App.tsx` has no authentication.
- Routes: `/`, `/dashboard`, `/sos`, `/girl-ai`, `/journey`, `/emergency-services`, `/resources-admin`, `/contacts`, `/safety-center`, `/safe-places`, `/incident-documentation`, `/history`, `/settings`, `/pricing`, `/about`.
- `server/` is a small Express app with `/api/health`, `/api/chat` (proxy to an OpenAI-compatible LLM using environment keys) and `/api/sync` (echo stub). It has no authentication, no database and no rate limiting.
- Git remote is `https://github.com/Khadija-189/SHEGUARD.git`. The production site is the static build at `https://sheguard-phi.vercel.app`, configured by `vercel.json`. The Express backend is not deployed. `FINAL_REPORT.md` states "not pushed / not deployed", so the live deployment postdates that report and the implementation MUST verify the current repository and deployment state before relying on either document.

**Honesty rules carried over from the MVP and kept in v2:**
- SHEGUARD never claims that an SMS, call or alert was delivered without provider confirmation.
- Test mode sends nothing.
- Pakistan emergency numbers stay marked unverified until verified.
- A web app cannot draw over other apps, and SHEGUARD never claims otherwise.
- The local demo of Girl AI is not a real AI and is labeled as such.

**Honesty statuses.** Every v2 capability carries exactly one of three statuses in the UI where relevant and in the final report: *Completed and tested*, *Implemented but awaiting configuration*, or *Not implemented or requires platform support*.

**Delivery phases.** The work is delivered in seven ordered phases, and the app remains working and deployable after each phase:
- Phase A: brand, design system, page redesign and SEO.
- Phase B: backend, database and authentication.
- Phase C: migration of contacts, SOS events, journeys, incidents, resources and consent to the server.
- Phase D: Girl AI v2 (voice, avatar, memory, cycle tracker, vision).
- Phase E: notifications, SMS and missed check-in.
- Phase F: admin, plans and analytics.
- Phase G: hardening, testing, deployment and the final report.

## Glossary

- **SHEGUARD_App**: The React/Vite/TypeScript PWA front end, including public and authenticated pages.
- **API_Layer**: The server-side HTTP API, implemented as Vercel-compatible serverless functions under `/api`, that also runs locally through a documented dev setup.
- **Database**: The hosted PostgreSQL database accessed only by the API_Layer.
- **Migration_Set**: The ordered, versioned SQL files that create and change the Database schema.
- **Local_Only_Mode**: The mode in which the SHEGUARD_App runs against IndexedDB and LocalStorage because the API_Layer or the Database is not configured or not reachable.
- **Account_Mode**: The mode in which the SHEGUARD_App runs with a signed-in user and the API_Layer persists data in the Database.
- **User**: A person with an account in Account_Mode.
- **Session**: A server-validated authenticated state of a User, carried by an httpOnly, Secure, SameSite cookie.
- **Admin_User**: A User with the `admin` role.
- **Role**: One of `user`, `admin` or `support`.
- **Auth_Module**: The API_Layer and front-end component group for sign-up, login, logout, password reset, email verification and Sessions.
- **Rate_Limiter**: The API_Layer component that limits request counts per client and per route.
- **Audit_Log**: An append-only Database table that records sensitive operations with actor, action, target, timestamp and result.
- **Consent_Record**: A Database record of a User's explicit, revocable consent for one purpose (location sharing, AI memory, journey sharing, analytics, image analysis).
- **Design_Tokens**: CSS custom properties for color, typography, spacing, radius, shadow and motion values.
- **Brand_Palette**: Deep burgundy, wine red, rose gold, soft blush, ivory, white and dark neutral colors defined as Design_Tokens.
- **Logo_File**: The user-approved SHEGUARD logo (female warrior profile with ponytail, sword and shield in burgundy and rose-gold), supplied by the user at `public/brand/sheguard-logo.png`.
- **Logo_Placeholder**: A temporary SVG at `public/brand/sheguard-logo-placeholder.svg`, visibly marked "PLACEHOLDER – awaiting approved logo", used only while the Logo_File is absent.
- **UI_Kit**: The set of reusable components (button, card, form field, modal, navigation, alert, badge, loading state, empty state, error state).
- **Public_Site**: The unauthenticated pages (home, features, how it works, Girl AI introduction, safety, privacy and security, about, contact, FAQ, pricing).
- **Girl_AI**: The empathetic female support companion, extended from the MVP.
- **Local_Demo_Mode**: The Girl_AI mode that returns prewritten guidance and is labeled "Local demo mode (not a real AI model)".
- **LLM_Provider**: The configured OpenAI-compatible language model service called only by the API_Layer.
- **Vision_Provider**: A configured LLM_Provider model that accepts images.
- **Safety_Rules**: The Girl_AI constraints from MVP Requirement 11: no diagnosis, no medication dosage, emergency resources first in immediate danger, and a supportive self-harm response.
- **AI_Memory**: Facts that Girl_AI stores about a User only after explicit consent, viewable, editable and deletable by the User.
- **Cycle_Tracker**: The feature that stores user-entered menstrual cycle dates and symptoms and shows history and estimates.
- **Avatar**: The animated female character shown in the Girl_AI voice-call interface.
- **SOS_Module**: The MVP emergency alert flow, extended with provider-based notification.
- **Test_Mode**: The SOS mode in which no message, call, share or provider request is made.
- **Notification_Provider**: A configurable SMS or notification service (for example Twilio) called only by the API_Layer.
- **Delivery_Status**: The status of a notification as reported by Notification_Provider callbacks (`queued`, `sent`, `delivered`, `failed`, `undelivered`) or `prepared` when the user sends through a native app.
- **Emergency_Event**: A Database record of one SOS activation, including mode, contacts, consent flags and Delivery_Status values.
- **Trusted_Contact**: A saved contact of a User, with verification state and notification preferences.
- **Contact_Verification**: A confirmation, by code or link, that a Trusted_Contact controls the phone number or email address.
- **Journey_Module**: The journey planner, check-in and missed-check-in workflow.
- **Check_In_Job**: A server-side scheduled check that evaluates whether a User confirmed a check-in or safe arrival by a deadline.
- **Routing_Provider**: A configured map or routing service (for example OpenStreetMap with OSRM).
- **Resource_Entry**: A directory record for a hospital, police station, ambulance service, women's support organization, counselling service or emergency center, with source and last-verified date.
- **Incident_Record**: A User's documented incident, with category, date and time, description, notes and optional attachments.
- **Private_Storage**: Access-controlled object storage in which attachments are readable only by the owning User.
- **Offline_Safety_Mode**: The offline-capable safety content and emergency information of the PWA.
- **Admin_Dashboard**: The role-restricted area for user management, resource management, feature flags, plans, usage, support tickets, analytics and system health.
- **Feature_Flag**: An Admin_Dashboard-controlled switch that enables or disables a feature.
- **Plan**: A subscription tier, one of Free, Premium or Organization.
- **Billing_Provider**: A payment service that is not configured in v2.
- **Support_Ticket**: A User-submitted request handled in the Admin_Dashboard.
- **SEO_Layer**: Page metadata, structured data, sitemap, robots file and prerendered HTML for Public_Site pages.
- **Production_Domain**: `https://sheguard-phi.vercel.app`.
- **Final_Report**: The completion report with the fourteen items listed in Requirement 25.
- **Native_Assessment**: A written document assessing native Android and iOS capabilities that a PWA cannot provide.

## Requirements

### Requirement 1: Preservation of Existing Features and Phased Delivery

**User Story:** As the product owner, I want the upgrade delivered in ordered phases without breaking current features, so that the app stays usable and deployable throughout.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL retain every MVP page and feature listed in the Introduction baseline throughout all phases.
2. THE SHEGUARD_App SHALL pass all 64 existing Vitest tests, or equivalent updated tests, at the end of each phase.
3. WHEN a phase completes, THE SHEGUARD_App SHALL produce a successful `npm run build` and a passing `npm test` before the phase is recorded as complete.
4. THE delivery plan SHALL execute phases in the order A, B, C, D, E, F, G.
5. WHEN a phase completes, THE delivery plan SHALL leave the app in a state that is deployable to Vercel as a preview.
6. IF a v2 capability is not implemented, THEN THE SHEGUARD_App SHALL show the capability as unavailable with its honesty status and perform no simulated action.
7. THE SHEGUARD_App SHALL assign one of the three honesty statuses to each v2 capability in the Final_Report and in an `docs/STATUS.md` file maintained during delivery.
8. THE SHEGUARD_App SHALL contain no fabricated integrations, no fabricated delivery results and no fabricated AI responses presented as real.

### Requirement 2: Brand Identity and Logo Usage

**User Story:** As the product owner, I want my approved logo and a burgundy and rose-gold identity used everywhere, so that SHEGUARD looks like a single premium brand.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL load the Logo_File from `public/brand/sheguard-logo.png` in the header, authentication pages, dashboard, navigation, loading screen and mobile UI.
2. WHILE the Logo_File is absent, THE SHEGUARD_App SHALL render the Logo_Placeholder with the visible text "PLACEHOLDER – awaiting approved logo" wherever the Logo_File is used.
3. THE SHEGUARD_App SHALL use the Logo_File unmodified and SHALL NOT redraw, recolor, crop or replace the Logo_File with another design.
4. WHEN the Logo_File is added at `public/brand/sheguard-logo.png`, THE SHEGUARD_App SHALL display the Logo_File in place of the Logo_Placeholder without source code changes.
5. THE SHEGUARD_App SHALL generate the favicon and the PWA icon set (192, 512, maskable 512 and Apple touch icon) from the Logo_File through the existing `scripts/generate-icons.mjs` or a successor script.
6. WHILE the Logo_File is absent, THE SHEGUARD_App SHALL keep the existing icons and list the favicon and PWA icons as *Implemented but awaiting configuration* in the Final_Report.
7. THE SHEGUARD_App SHALL define the Brand_Palette as Design_Tokens and replace the plum and purple theme on every page.
8. THE SHEGUARD_App SHALL set the `theme-color` meta tag and the manifest `theme_color` and `background_color` to Brand_Palette values.

### Requirement 3: Design System and Reusable UI_Kit

**User Story:** As a developer, I want a token-based design system with reusable components, so that every page looks and behaves consistently.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL define Design_Tokens for color, typography, spacing, radius, shadow, z-index and motion in one CSS file consumed by Tailwind configuration.
2. THE SHEGUARD_App SHALL provide UI_Kit components for button, card, form field, modal, navigation, alert, badge, loading state, empty state and error state.
3. THE SHEGUARD_App SHALL render every page through UI_Kit components rather than page-specific duplicates of those components.
4. THE SHEGUARD_App SHALL show a visible label, a visible focus indicator and a text-to-background contrast ratio of at least 4.5:1 on every form field and interactive control.
5. WHILE the operating system reports `prefers-reduced-motion: reduce`, THE SHEGUARD_App SHALL disable non-essential animation and replace Avatar movement with static state indicators.
6. THE SHEGUARD_App SHALL render without horizontal scrolling at viewport widths of 360 px, 768 px and 1280 px.
7. THE SHEGUARD_App SHALL be designed mobile first, with breakpoints that add layout rather than remove content.
8. THE SHEGUARD_App SHALL load fonts with `font-display: swap` and self-hosted or preconnected sources.

### Requirement 4: Premium Redesign of All Pages and Navigation

**User Story:** As a user on any device, I want every page redesigned in the new brand with clear navigation, so that the product feels premium and is easy to use.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL redesign the Landing, Dashboard, SOS, Girl AI, Journey Planner, Emergency Services, Trusted Contacts, Offline Safety Center, Safe Places, Incident Documentation, Safety History, Settings, Pricing, About and Resource Admin pages with the Brand_Palette and the UI_Kit.
2. WHILE the viewport width is 1024 px or greater, THE SHEGUARD_App SHALL show a sidebar navigation on authenticated pages.
3. WHILE the viewport width is below 1024 px, THE SHEGUARD_App SHALL show a bottom or drawer mobile navigation on authenticated pages.
4. THE SHEGUARD_App SHALL keep every control on every redesigned page either functional or labeled with its honesty status.
5. THE SHEGUARD_App SHALL keep the Floating_SOS_Button, the online indicator and the footer on in-app pages.
6. THE SHEGUARD_App SHALL provide a visible loading state, empty state, success state and error state for every feature that loads or saves data.
7. THE SHEGUARD_App SHALL keep English, Urdu (right-to-left) and Roman Urdu interface text for all new and redesigned UI strings, falling back to English for a missing key.

### Requirement 5: Public Site

**User Story:** As a visitor, I want a clear public website, so that I can understand SHEGUARD and decide to sign up.

#### Acceptance Criteria

1. THE Public_Site SHALL provide a home page with a hero section, product introduction, features, how it works, Girl AI introduction, emergency features, privacy and security summary and footer.
2. THE Public_Site SHALL provide separate pages for features, how it works, safety, privacy and security, about, contact, FAQ and pricing.
3. THE Public_Site SHALL present each v2 feature with its honesty status where the feature depends on configuration or platform support.
4. THE Public_Site SHALL contain no claim of guaranteed rescue, guaranteed delivery, medical diagnosis or system-wide overlay on the web.
5. THE Public_Site SHALL provide sign-up and login calls to action on the home page and in the header.
6. WHEN a visitor submits the contact form, THE API_Layer SHALL validate the input and store a Support_Ticket.
7. IF the API_Layer is not configured, THEN THE Public_Site SHALL display the contact email address as the contact method and state that the contact form is awaiting configuration.

### Requirement 6: Authentication and Account Management

**User Story:** As a user, I want to create an account and sign in securely, so that my safety data is private to me.

#### Acceptance Criteria

1. WHEN a visitor submits a valid email address and a password of at least 10 characters, THE Auth_Module SHALL create a User and store only a salted hash of the password produced by Argon2id or bcrypt.
2. WHEN a User submits valid credentials, THE Auth_Module SHALL create a Session carried by an httpOnly, Secure, SameSite=Lax cookie and SHALL NOT place the Session token in LocalStorage or a response body.
3. IF a User submits invalid credentials, THEN THE Auth_Module SHALL return the same generic error message regardless of whether the email address exists.
4. WHEN a User selects logout, THE Auth_Module SHALL invalidate the Session on the server and clear the cookie.
5. WHEN a User requests a password reset, THE Auth_Module SHALL send a single-use reset token that expires within 60 minutes through the configured email provider.
6. WHEN a User submits a valid reset token and a new password, THE Auth_Module SHALL update the password hash and invalidate all existing Sessions of that User.
7. WHERE an email provider is configured, THE Auth_Module SHALL require email verification before the User can use notification features.
8. WHILE no email provider is configured, THE Auth_Module SHALL label email verification and password reset as *Implemented but awaiting configuration* and SHALL NOT claim that an email was sent.
9. THE Auth_Module SHALL store no plaintext password and no plaintext reset or verification token, storing only token hashes.
10. WHEN a User requests data export, THE API_Layer SHALL return a machine-readable file containing all data owned by the User.
11. WHEN a User confirms account deletion, THE API_Layer SHALL delete the User's data, attachments and Sessions, and SHALL retain only an Audit_Log entry that contains no personal content.
12. THE SHEGUARD_App SHALL provide a consent management page and a privacy settings page that read and write Consent_Records.

### Requirement 7: Authorization, Rate Limiting, Validation and Audit

**User Story:** As a user, I want the server to prevent anyone else from reading or changing my data, so that my safety information stays private.

#### Acceptance Criteria

1. WHEN a request reaches an authenticated API_Layer route, THE API_Layer SHALL verify the Session and derive the User identity only from the Session.
2. IF a request references a record not owned by the authenticated User, THEN THE API_Layer SHALL return a not-found response and SHALL NOT reveal that the record exists.
3. IF a request lacks a valid Session on an authenticated route, THEN THE API_Layer SHALL return HTTP 401.
4. IF a User without the required Role requests an admin route, THEN THE API_Layer SHALL return HTTP 403.
5. THE API_Layer SHALL validate the type, length and format of every request body, query parameter and path parameter with a schema before use.
6. THE Rate_Limiter SHALL limit login, sign-up, password reset, Girl_AI chat, notification and contact-form routes to configured per-client limits and return HTTP 429 with a `Retry-After` header when a limit is exceeded.
7. THE API_Layer SHALL use parameterized queries for all Database access.
8. THE API_Layer SHALL protect state-changing requests from cross-site request forgery through SameSite cookies together with an Origin check or a CSRF token.
9. THE API_Layer SHALL send security headers (Content-Security-Policy, X-Content-Type-Options, Referrer-Policy, Permissions-Policy and Strict-Transport-Security) for the Production_Domain.
10. WHEN a User signs up, logs in, fails login, resets a password, exports data, deletes an account, changes consent, changes a Role, triggers an Emergency_Event or reads an attachment, THE API_Layer SHALL write an Audit_Log entry.
11. THE API_Layer SHALL keep secrets, tokens, passwords and message bodies out of logs and Audit_Log entries.

### Requirement 8: Backend, Database and Local Development

**User Story:** As a developer, I want a documented serverless backend and Postgres schema, so that SHEGUARD can run on Vercel and locally.

#### Acceptance Criteria

1. THE API_Layer SHALL be implemented as Vercel-compatible serverless functions under `/api` using the hosted PostgreSQL service Neon or Supabase, with the choice and its justification recorded in the design document.
2. THE Database schema SHALL contain tables for users, profiles, sessions, trusted contacts, conversations, messages, AI memory, cycle records, emergency events, notification deliveries, journeys, check-ins, incidents, attachments, safety resources, notifications, consent records, audit logs, support tickets, plans, subscriptions, feature flags and usage counters.
3. THE Migration_Set SHALL create and evolve the schema through ordered, versioned migration files that can be applied to an empty Database.
4. THE Database schema SHALL define primary keys, foreign keys with ownership columns, uniqueness constraints and indexes on every foreign key and on every column used in an ownership or time-range query.
5. THE repository SHALL document backup and restore guidance for the Database.
6. THE repository SHALL document a local development setup that runs the SHEGUARD_App and the API_Layer against a local or hosted PostgreSQL instance with one documented command sequence.
7. WHILE no Database credentials are configured, THE API_Layer SHALL report each Database-dependent route as `not_configured` and THE SHEGUARD_App SHALL show those capabilities as *Implemented but awaiting configuration*.
8. WHILE the SHEGUARD_App runs in Local_Only_Mode, THE SHEGUARD_App SHALL keep the existing IndexedDB behavior and display a persistent label "Local-only mode – data stays on this device".
9. THE SHEGUARD_App SHALL NOT use LocalStorage as the only store for multi-user sensitive data in Account_Mode.
10. WHEN a User signs in for the first time while IndexedDB data exists, THE SHEGUARD_App SHALL offer an explicit import of that data to the account and SHALL import only after the User confirms.
11. THE API_Layer SHALL keep the existing `/api/health`, `/api/chat` and `/api/sync` contracts working or provide documented replacements.
12. THE `/api/health` route SHALL report the configuration state of the Database, LLM_Provider, Vision_Provider, Notification_Provider, email provider, Private_Storage and Routing_Provider without exposing secret values.

### Requirement 9: Data Migration of Features to the Server

**User Story:** As a signed-in user, I want my contacts, SOS history, journeys, incidents and consents stored on the server, so that my data is available across devices.

#### Acceptance Criteria

1. WHILE a User is signed in and the Database is configured, THE SHEGUARD_App SHALL persist Trusted_Contacts, Emergency_Events, journeys, Incident_Records, Safe_Places and Consent_Records through the API_Layer.
2. WHILE a User is signed in, THE SHEGUARD_App SHALL keep an offline write queue in IndexedDB for records created without connectivity.
3. WHEN connectivity returns, THE SHEGUARD_App SHALL send queued records to the API_Layer and mark each record "pending" until the API_Layer confirms storage.
4. IF the API_Layer rejects a queued record, THEN THE SHEGUARD_App SHALL keep the record, show the error and allow retry or deletion by the User.
5. THE SHEGUARD_App SHALL keep SOS preparation, Test_Mode, the Offline_Safety_Mode and the Emergency Services directory usable without a Session.
6. THE API_Layer SHALL store Resource_Entry data in the Database with the existing seed data marked unverified.
7. FOR ALL records created in Account_Mode, exporting the data and re-importing the export into an empty account SHALL produce equivalent records (round-trip property).

### Requirement 10: Girl AI Chat, Providers and Safety Rules

**User Story:** As a user, I want a supportive companion that answers through a real AI when available and honestly otherwise, so that I can trust what I am talking to.

#### Acceptance Criteria

1. WHEN a User sends a message in Account_Mode, THE API_Layer SHALL call the LLM_Provider with credentials from server-side environment variables and return the reply.
2. THE API_Layer SHALL prepend the Safety_Rules system prompt to every LLM_Provider request.
3. IF the message indicates immediate danger, THEN THE Girl_AI SHALL present emergency resources and the SOS link before any other content.
4. IF the message indicates self-harm, THEN THE Girl_AI SHALL give a supportive response with crisis resources and encourage contact with a trusted person.
5. THE Girl_AI SHALL decline to give medical diagnosis or medication dosage and SHALL suggest a qualified professional.
6. IF the LLM_Provider returns an error or times out after the configured timeout, THEN THE Girl_AI SHALL show an error message and offer Local_Demo_Mode as a labeled fallback.
7. WHILE no LLM_Provider key is configured, THE Girl_AI SHALL display "Not configured – local demo mode" and SHALL label every reply as Local_Demo_Mode.
8. THE Girl_AI SHALL label whether each reply came from the LLM_Provider or from Local_Demo_Mode.
9. THE Girl_AI SHALL accept and answer in English, Urdu and Roman Urdu.
10. THE Girl_AI SHALL store conversation history per User in the Database in Account_Mode and let the User view, rename and delete each conversation.
11. THE Rate_Limiter SHALL enforce a per-User Girl_AI message limit and the API_Layer SHALL return a clear message when the limit is reached.
12. THE Girl_AI SHALL state in the interface that Girl_AI is an AI companion and not a doctor, counsellor, police or emergency service.

### Requirement 11: Girl AI Voice and Voice-Call Interface

**User Story:** As a user, I want to talk to Girl AI by voice, so that I can use her hands-free.

#### Acceptance Criteria

1. WHERE the browser supports the Web Speech API recognition interface, THE Girl_AI SHALL provide voice input that converts speech to text in the selected language.
2. WHERE the browser supports speech synthesis, THE Girl_AI SHALL provide spoken replies with a female voice when the device offers one.
3. IF the browser does not support voice input or speech synthesis, THEN THE Girl_AI SHALL show that the feature is unavailable on this browser and keep text chat working.
4. IF microphone permission is denied, THEN THE Girl_AI SHALL show a message explaining how to grant permission and keep text chat working.
5. THE Girl_AI SHALL provide a voice-call-style screen with mute, end call, speaker toggle and a visible listening, thinking or speaking state.
6. THE Girl_AI SHALL state in the voice-call screen that voice input may be processed by the browser vendor's speech service.
7. THE Girl_AI SHALL NOT present the voice-call screen as a phone call to a human or an emergency service.
8. WHEN the User ends the call, THE Girl_AI SHALL stop speech recognition and speech synthesis and release the microphone within 1 second.

### Requirement 12: Animated Avatar

**User Story:** As a user, I want an animated female avatar that reacts when she listens and speaks, so that the voice experience feels alive and honest.

#### Acceptance Criteria

1. THE Avatar SHALL render with real animation driven by state (idle, listening, thinking, speaking) using SVG, canvas or an equivalent rendering technique and SHALL NOT be a static image presented as animated.
2. WHILE the Girl_AI is speaking, THE Avatar SHALL animate the mouth from available speech signals, using audio amplitude analysis or text-derived visemes where the browser exposes them.
3. IF the browser exposes no audio amplitude or boundary events for speech synthesis, THEN THE Avatar SHALL use a state-based speaking animation and the Final_Report SHALL record true lip-sync as unsupported on that browser.
4. WHILE the User is speaking, THE Avatar SHALL show a listening animation.
5. WHILE `prefers-reduced-motion: reduce` is active, THE Avatar SHALL show a static pose with a text state label.
6. THE Avatar SHALL keep a frame rate suitable for mid-range mobile devices and SHALL pause animation while the page is hidden.
7. THE Avatar SHALL be an original illustration and SHALL NOT imitate the Logo_File or depict a real person.

### Requirement 13: Consent-Based AI Memory

**User Story:** As a user, I want control over what Girl AI remembers about me, so that long-term memory never happens without my permission.

#### Acceptance Criteria

1. WHILE no Consent_Record for AI memory exists with state "granted", THE Girl_AI SHALL write no AI_Memory entry.
2. WHEN the User grants AI memory consent, THE API_Layer SHALL store a Consent_Record with timestamp and policy version and write an Audit_Log entry.
3. WHEN Girl_AI proposes a memory entry, THE SHEGUARD_App SHALL show the entry to the User and save it only after the User approves the entry.
4. THE SHEGUARD_App SHALL provide a memory page where the User views, edits and deletes each AI_Memory entry.
5. WHEN the User withdraws consent, THE API_Layer SHALL stop reading AI_Memory for prompts immediately and offer deletion of all AI_Memory entries.
6. WHEN the User deletes all AI_Memory, THE API_Layer SHALL remove every AI_Memory entry of that User from the Database.
7. THE API_Layer SHALL include AI_Memory in an LLM_Provider request only for the owning User and only while consent is granted.
8. THE API_Layer SHALL store AI_Memory on the server per User and SHALL NOT use LocalStorage as the store in Account_Mode.

### Requirement 14: Menstrual Cycle Tracker

**User Story:** As a user, I want to record my cycle and see approximate estimates, so that I can understand my own patterns without receiving medical advice.

#### Acceptance Criteria

1. WHEN the User submits a period start date, an optional end date, optional symptoms and optional notes, THE Cycle_Tracker SHALL store a cycle record for that User.
2. IF the end date is earlier than the start date or a date lies more than one day in the future, THEN THE Cycle_Tracker SHALL reject the record with a field-specific message.
3. THE Cycle_Tracker SHALL display the cycle history with edit and delete actions per record.
4. WHEN at least 3 cycle records exist, THE Cycle_Tracker SHALL display an estimated next period date and an estimated range computed from the User's own recorded cycle lengths.
5. THE Cycle_Tracker SHALL label every prediction "Estimate only – not a medical diagnosis" and SHALL NOT present a prediction as certain.
6. THE Cycle_Tracker SHALL provide no diagnosis, no medication suggestion and no dosage.
7. IF recorded symptoms include severe pain, very heavy bleeding or other concerning signs defined in a documented symptom list, THEN THE Cycle_Tracker SHALL suggest consulting a qualified health professional.
8. THE Cycle_Tracker SHALL store cycle records only for the owning User and SHALL provide delete-all and include the records in data export.
9. WHILE Local_Only_Mode is active, THE Cycle_Tracker SHALL store records in IndexedDB and label them as device-only.
10. THE Girl_AI SHALL read cycle records only when the User has granted AI memory consent and has enabled sharing of cycle data with Girl_AI.

### Requirement 15: Image Upload and Understanding

**User Story:** As a user, I want to share an image with Girl AI, so that I can get help understanding it when the capability is configured.

#### Acceptance Criteria

1. WHERE a Vision_Provider is configured, THE Girl_AI SHALL accept image uploads of JPEG, PNG or WebP up to 5 MB and send the image to the Vision_Provider through the API_Layer.
2. WHILE no Vision_Provider is configured, THE Girl_AI SHALL show image analysis as "Not configured" and SHALL NOT produce any description of the image.
3. WHEN the User attaches an image, THE SHEGUARD_App SHALL ask for image-analysis consent and state that the image is sent to the Vision_Provider.
4. IF the file type or size is invalid, THEN THE SHEGUARD_App SHALL reject the file with a message naming the allowed types and size.
5. THE API_Layer SHALL validate image type by content signature and size on the server.
6. THE API_Layer SHALL NOT retain an analyzed image unless the User chooses to save the image to the conversation.
7. IF the Vision_Provider fails, THEN THE Girl_AI SHALL show an error and SHALL NOT invent an image description.

### Requirement 16: SOS with Provider-Based Trusted-Contact Alerts

**User Story:** As a user in danger, I want my trusted contacts alerted with honest status, so that I know what has and has not been delivered.

#### Acceptance Criteria

1. THE SOS_Module SHALL keep the MVP flow of confirmation, countdown, cancel, location handling and prepared message.
2. WHERE a Notification_Provider is configured and the User has verified Trusted_Contacts with notification consent, THE SOS_Module SHALL offer to send the alert through the API_Layer.
3. WHEN the API_Layer sends an alert, THE API_Layer SHALL record one notification delivery per Trusted_Contact with Delivery_Status taken only from Notification_Provider callbacks.
4. THE SOS_Module SHALL display the actual Delivery_Status of each Trusted_Contact and SHALL display "delivered" only after a provider callback reports delivery.
5. WHILE no Notification_Provider is configured, THE SOS_Module SHALL label provider alerts "Implemented but awaiting configuration" and offer the native SMS composer or share sheet with the wording "prepared – you must review and send".
6. WHILE Test_Mode is enabled, THE SOS_Module SHALL make no provider request, open no SMS or share action, contact no one and store a record flagged as a test.
7. THE SOS_Module SHALL include location in a message only when the User has consented to share location for that Emergency_Event.
8. THE SOS_Module SHALL store each Emergency_Event per User, with timestamp, mode, selected contacts, location-consent flag and Delivery_Status values, and display the history.
9. IF a provider request fails, THEN THE SOS_Module SHALL show the failure per contact and offer the native SMS fallback.
10. THE SOS_Module SHALL contain no statement that rescue, response or help is guaranteed.
11. THE Notification_Provider webhook route SHALL verify the provider signature before updating any Delivery_Status.

### Requirement 17: Home Screen, Lock Screen and Install Access

**User Story:** As a user, I want quick access to SOS from my device, so that I can reach the SOS flow fast, with honest limits.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL be installable as a PWA with a manifest, icons and a service worker.
2. WHERE the browser fires `beforeinstallprompt`, THE SHEGUARD_App SHALL show an install button that triggers the prompt.
3. THE SHEGUARD_App SHALL show written install instructions for Android Chrome and iOS Safari, including adding the app to the home screen.
4. THE manifest SHALL define shortcuts for `/sos` and at least the Offline Safety Center.
5. THE Service_Worker SHALL cache emergency information so the SOS page and Offline_Safety_Mode load without network.
6. THE SHEGUARD_App SHALL keep the in-app Floating_SOS_Button and state that the button works only inside the app.
7. THE repository SHALL contain a Native_Assessment document covering Android home-screen widget, lock-screen shortcuts, `SYSTEM_ALERT_WINDOW` overlay permission, foreground service, emergency integrations, and iOS equivalents and limits.
8. THE Native_Assessment SHALL mark each native capability "Not implemented or requires platform support – requires native development".
9. THE SHEGUARD_App SHALL make no claim that a web app can draw over other apps, appear on the lock screen or run background location.

### Requirement 18: Journey Planner and Missed Check-In Workflow

**User Story:** As a user traveling, I want check-ins and a safe-arrival confirmation, so that my trusted contacts are informed honestly if I miss one.

#### Acceptance Criteria

1. WHEN the User submits a start, a destination, an ETA and selected Trusted_Contacts, THE Journey_Module SHALL store a journey.
2. WHEN the User starts a journey, THE Journey_Module SHALL schedule check-in reminders at the intervals the User selected.
3. THE Journey_Module SHALL share journey information with a Trusted_Contact only when the User has granted journey-sharing consent for that contact.
4. WHEN the User confirms safe arrival, THE Journey_Module SHALL mark the journey completed and cancel pending check-ins.
5. WHEN a check-in deadline passes without confirmation, THE Check_In_Job SHALL mark the check-in "missed" and trigger the missed-check-in notification workflow.
6. WHERE a Notification_Provider is configured, THE Check_In_Job SHALL notify consenting Trusted_Contacts of a missed check-in and record the Delivery_Status from provider callbacks.
7. WHILE no Notification_Provider or scheduler is configured, THE Journey_Module SHALL label missed-check-in alerts "Implemented but awaiting configuration" and show that no alert will be sent.
8. THE Journey_Module SHALL document that a server-side scheduler (Vercel Cron or equivalent) runs the Check_In_Job and SHALL show the last Check_In_Job run time to the User.
9. WHERE a Routing_Provider is configured, THE Journey_Module SHALL display a route and distance estimate from that provider.
10. WHILE no Routing_Provider is configured, THE Journey_Module SHALL label routing "Not configured" and compute no route.
11. THE Journey_Module SHALL NOT display safety ratings, crime scores or "safe route" claims that are not sourced from a named, configured data source.

### Requirement 19: Trusted Contacts and Safety Network

**User Story:** As a user, I want my trusted contacts stored securely and verified, so that alerts reach the right people with their agreement.

#### Acceptance Criteria

1. THE API_Layer SHALL store Trusted_Contacts per User with name, phone, optional email, primary flag, selection flag, notification preferences and verification state.
2. IF a name is empty or a phone number does not match 7 to 15 digits with an optional leading "+", THEN THE API_Layer SHALL reject the contact with a field-specific message.
3. WHERE a Notification_Provider or email provider is configured, THE API_Layer SHALL send a Contact_Verification code or link to the Trusted_Contact and mark the contact "verified" only after the contact confirms.
4. WHILE no provider is configured, THE SHEGUARD_App SHALL label Contact_Verification "Implemented but awaiting configuration" and show contacts as "unverified".
5. WHEN a Trusted_Contact replies STOP or declines, THE API_Layer SHALL mark notifications to that contact as disabled.
6. THE SHEGUARD_App SHALL let the User set, per contact, whether the contact receives SOS alerts, journey sharing and check-in notifications.
7. THE API_Layer SHALL ensure exactly one primary Trusted_Contact per User.
8. THE API_Layer SHALL return only the authenticated User's Trusted_Contacts.

### Requirement 20: Resource Finder and Verification Workflow

**User Story:** As a user, I want a resource directory that shows where each entry came from, so that I can trust what I rely on in an emergency.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL provide a Resource_Entry directory for hospitals, police, ambulance, women's support organizations, counselling services and emergency centers.
2. THE Resource_Entry SHALL store name, category, contact details, region, source, last-verified date and verification status.
3. IF a Resource_Entry has no source or no last-verified date, THEN THE SHEGUARD_App SHALL mark the entry "Unverified" in the list and detail views.
4. THE SHEGUARD_App SHALL show the source and last-verified date on each verified Resource_Entry.
5. WHEN an Admin_User or a User with the `support` Role verifies a Resource_Entry, THE API_Layer SHALL record verifier, source and date and write an Audit_Log entry.
6. THE API_Layer SHALL allow resource create, update and delete only for Admin_Users.
7. THE SHEGUARD_App SHALL contain no invented Resource_Entry data and SHALL keep Pakistan emergency numbers marked unverified until an Admin_User verifies each number with a source.
8. THE SHEGUARD_App SHALL support search and filter by category and region.
9. WHILE offline, THE SHEGUARD_App SHALL show the cached directory with its last-synced date.

### Requirement 21: Incident Documentation and Private Attachments

**User Story:** As a user, I want to document an incident privately and export my own record, so that I can keep evidence I control.

#### Acceptance Criteria

1. WHEN the User submits a category, date and time, description and optional notes, THE API_Layer SHALL store an Incident_Record owned by that User.
2. WHERE Private_Storage is configured, THE SHEGUARD_App SHALL accept image attachments of JPEG, PNG or WebP up to 5 MB per file and at most 10 files per Incident_Record.
3. THE API_Layer SHALL serve an attachment only to the owning User through an authenticated route or a short-lived signed URL that expires within 5 minutes.
4. THE Private_Storage SHALL NOT expose attachments through public URLs.
5. WHILE no Private_Storage is configured, THE SHEGUARD_App SHALL label attachments "Implemented but awaiting configuration" and keep text records usable.
6. WHEN the User requests an export, THE SHEGUARD_App SHALL produce a personal record file containing the Incident_Records and attachment references of that User.
7. THE SHEGUARD_App SHALL NOT alter the User's account, contacts or other data as a result of an Incident_Record.
8. WHEN the User deletes an Incident_Record, THE API_Layer SHALL delete its attachments from Private_Storage.
9. THE SHEGUARD_App SHALL strip or warn about embedded location metadata in uploaded images before storing them, or state that metadata is retained.

### Requirement 22: Offline Safety Mode

**User Story:** As a user without connectivity, I want core safety features to keep working and to know what needs internet, so that I am never misled.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL keep the MVP Offline Safety Center, SOS preparation, Test_Mode, Emergency Services directory and offline checklist available without network.
2. THE Offline_Safety_Mode SHALL display, for each feature, a label "Works offline" or "Needs internet".
3. THE Offline_Safety_Mode SHALL include cached emergency numbers, first-response instructions and the User's cached Trusted_Contacts.
4. WHEN the browser reports loss of connectivity, THE SHEGUARD_App SHALL show an offline banner within 2 seconds.
5. THE SHEGUARD_App SHALL list Girl_AI LLM replies, provider alerts, Delivery_Status updates, routing and image analysis as "Needs internet".
6. THE Service_Worker SHALL never cache `/api/*` responses that contain User data.

### Requirement 23: Admin Dashboard, SaaS Plans and Usage

**User Story:** As an administrator, I want to manage users, resources, flags and plans, so that I can operate SHEGUARD as a service without false billing claims.

#### Acceptance Criteria

1. THE Admin_Dashboard SHALL be available only to Users with the `admin` Role, enforced by the API_Layer.
2. THE Admin_Dashboard SHALL provide user management (list, suspend, reactivate, change Role), resource management, Feature_Flags, Plans, usage tracking, Support_Ticket handling, basic analytics and system health.
3. WHEN an Admin_User changes a Role, suspends a User or changes a Feature_Flag, THE API_Layer SHALL write an Audit_Log entry.
4. THE Admin_Dashboard SHALL show usage counters and analytics as aggregate counts and SHALL NOT display message contents, location data, cycle data or AI_Memory of any User.
5. THE API_Layer SHALL define the Plans Free, Premium and Organization with feature limits stored in the Database.
6. THE SHEGUARD_App SHALL enforce Plan limits on the server for limited features such as Girl_AI messages per day.
7. WHILE no Billing_Provider is configured, THE SHEGUARD_App SHALL label Premium and Organization billing "Planned – not implemented" and SHALL NOT collect payment or display a fake checkout.
8. THE Admin_Dashboard system health view SHALL show the configuration state returned by `/api/health` and the last Check_In_Job run time.
9. THE SHEGUARD_App SHALL provide a Support_Ticket form for signed-in Users and a ticket status view.
10. THE SHEGUARD_App SHALL collect analytics only for Users who granted analytics consent, and SHALL NOT use third-party advertising trackers.

### Requirement 24: SEO and Public Page Discoverability

**User Story:** As the product owner, I want public pages ready for search engines, so that SHEGUARD can be discovered, without any promise of ranking.

#### Acceptance Criteria

1. THE SEO_Layer SHALL provide a unique title, a unique meta description and a canonical URL on the Production_Domain for each Public_Site page.
2. THE SEO_Layer SHALL provide Open Graph and Twitter Card metadata and a social image of 1200 × 630 px for each Public_Site page.
3. THE SEO_Layer SHALL serve `/sitemap.xml` listing every indexable Public_Site URL and `/robots.txt` that references the sitemap.
4. THE SEO_Layer SHALL set `noindex` on authenticated, admin and auth pages and exclude them from the sitemap.
5. THE SHEGUARD_App SHALL use semantic HTML landmarks, one `h1` per page, a logical heading hierarchy and descriptive alt text for each non-decorative image.
6. THE SEO_Layer SHALL include JSON-LD structured data (Organization, WebSite and FAQPage where a FAQ is shown) that matches visible page content.
7. THE SHEGUARD_App SHALL use clean URLs without hash fragments and link Public_Site pages to each other.
8. THE design document SHALL evaluate prerendering or static generation of Public_Site pages against the client-rendered SPA and record the decision with its justification.
9. WHERE prerendering is adopted, THE build SHALL output static HTML for each Public_Site page that contains the page's `h1`, metadata and primary content without executing JavaScript.
10. THE repository SHALL document Google Search Console readiness (property verification steps, sitemap submission) as steps for the owner.
11. THE SHEGUARD_App SHALL make no claim that pages are indexed or ranked.

### Requirement 25: Performance, Accessibility and Final Report

**User Story:** As the product owner, I want measured performance and accessibility and an honest completion report, so that I know exactly what is done.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL split code by route and lazy-load authenticated pages and the Avatar.
2. THE SHEGUARD_App SHALL serve images in optimized formats with explicit width and height and lazy loading for below-the-fold images.
3. THE SHEGUARD_App SHALL set long-lived immutable caching for hashed assets and no-cache for `index.html` and the service worker.
4. WHEN Lighthouse can be run locally, THE delivery process SHALL run Lighthouse on the home page and the dashboard at mobile and desktop and record the Performance, Accessibility, Best Practices and SEO scores in `docs/LIGHTHOUSE.md`.
5. IF Lighthouse cannot be run, THEN THE delivery process SHALL state that it was not run and the reason.
6. THE SHEGUARD_App SHALL record the production bundle size per chunk after each build in the Final_Report.
7. THE SHEGUARD_App SHALL support full keyboard operation, visible focus, correct ARIA names and roles, and screen-reader-compatible status announcements for the SOS countdown, Delivery_Status changes and Girl_AI replies.
8. THE Final_Report SHALL contain these fourteen items: architecture, pages redesigned, CSS and UI improvements, features implemented, features needing credentials, database changes, security improvements, SEO improvements, tests and results, build status, Vercel status, limitations, environment variables, and native-only features.
9. THE Final_Report SHALL assign one of the three honesty statuses to each feature listed.
10. THE Final_Report SHALL state as a result only commands and checks that were actually run, with their outputs.

### Requirement 26: GitHub, Vercel Deployment and Secrets

**User Story:** As the product owner, I want clean commits and safe deployment on my existing repository and Vercel project, so that production is never broken or leaked.

#### Acceptance Criteria

1. THE delivery process SHALL work in the existing repository `Khadija-189/SHEGUARD` and use meaningful commit messages, one logical change per commit.
2. THE repository SHALL contain no secrets, API keys, database URLs or tokens, and `.gitignore` SHALL exclude `.env` files.
3. THE repository SHALL contain `.env.example` files documenting every environment variable with its purpose and its honesty status when unset.
4. THE repository SHALL provide a Vercel-compatible layout in which the static front end and the `/api` serverless functions deploy from one project, with `vercel.json` updated and the SPA rewrite excluding `/api`.
5. THE delivery process SHALL test each phase on a Vercel preview deployment before promotion to production, when the User has authorized Vercel and GitHub access.
6. IF Vercel or GitHub authentication is unavailable, THEN THE delivery process SHALL record deployment as *Not implemented or requires platform support – requires user login* and give the owner the exact steps.
7. THE delivery process SHALL verify live URLs (home page, `/api/health`, `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`) with HTTP requests before reporting deployment success.
8. THE delivery process SHALL NOT overwrite production with a build that failed `npm run build`, `npm test` or type checking.
9. THE delivery process SHALL document the environment variables that the owner must set in the Vercel dashboard.
10. IF a live URL check fails, THEN THE delivery process SHALL report the failure and SHALL NOT report deployment as successful.

### Requirement 27: Testing and Verification

**User Story:** As the product owner, I want broad automated and manual verification, so that only verified claims appear in reports.

#### Acceptance Criteria

1. THE delivery process SHALL run dependency installation, `npm run build`, TypeScript type checking for the front end and `server/` or `api/`, linting, and `npm test`.
2. THE delivery process SHALL add a linter configuration and `npm run lint` script where none exists.
3. THE test suite SHALL include unit tests for validators, cycle estimates, SOS message composition and consent logic, and property-based tests for validation and for export and import round-trips.
4. THE test suite SHALL include API integration tests for authentication, authorization (a User cannot read or change another User's records), rate limiting, input validation and Audit_Log writes, run against a test Database.
5. THE test suite SHALL include Database tests that apply the Migration_Set to an empty Database and verify constraints and indexes.
6. WHERE a browser automation tool is available, THE delivery process SHALL run end-to-end tests of sign-up, login, SOS Test_Mode, Girl_AI local fallback and logout.
7. THE delivery process SHALL check responsive layout at 360 px, 768 px and 1280 px, offline reload, SEO metadata and sitemap, accessibility, and security headers.
8. THE delivery process SHALL test provider-dependent features (Notification_Provider, LLM_Provider, Vision_Provider, Routing_Provider, email provider, Private_Storage) with test doubles and SHALL record them as *Implemented but awaiting configuration* rather than *Completed and tested* against the real service.
9. THE delivery process SHALL record each check as passed, failed or not run, with the reason for any check not run.
10. THE Final_Report SHALL claim as passed only the checks recorded as passed.
