# SHEGUARD Project Documentation

**Tagline:** Your Safety, Your Power.
**Type:** Offline-capable Progressive Web App (React + TypeScript + Vite) with an optional Node/Express proxy.
**Status:** Working prototype / MVP. Not a replacement for emergency services.

## 1. Purpose

Help women in Pakistan prepare for and respond to unsafe moments using only a browser: contact trusted people, find helplines, get supportive guidance, and keep working with weak or no internet. *(Roman Urdu: Browser mein chalne wali safety app jo offline bhi kaam karti hai.)*

## 2. Users and scenarios

| Scenario | What SHEGUARD offers |
|---|---|
| Feeling unsafe in public | SOS flow prepares an SMS with a map link; user presses send |
| Travelling alone | Journey Planner checklist and check-in reminders (while app is open) |
| Needs a helpline | Emergency Services directory (unverified numbers, copy or tap-to-call) |
| Poor internet | Installed PWA, Offline Safety Center, local data |
| Needs to talk | Girl AI (local demo by default) |
| Wants a record | Incident Documentation, Safety History |

## 3. Architecture

```
Browser (React SPA, PWA)
  ├─ pages/ + components/        UI (Tailwind)
  ├─ services/                   contacts, sos, location, sms, girlAi, journey, incident, pin, sync, ...
  ├─ store/                      IndexedDB (idb) + LocalStorage
  ├─ i18n/                       en, ur, ur-Roman JSON
  └─ Service Worker (Workbox)    precache + runtime caching
Optional: server/ (Express)  ──  /api/health, /api/chat, /api/sync
                                   └─ OpenAI-compatible LLM (server-side key)
```

Principles: local-first; no account; secrets only on the server; no feature claims delivery it cannot guarantee.

## 4. Key flows

**SOS.** Idle → confirm (hold 1s or double-tap) → countdown (3-30s, default 5s, cancel any time) → locate (15s timeout; denied/unavailable still continues without coordinates) → prepared message → user taps Prepare SMS / Share → the OS opens the SMS app → **user presses send**. The app states "prepared, not delivered". Message template: `EMERGENCY ALERT: I may need assistance. My current location is: <map link or "location unavailable">. Please contact me or seek appropriate help.`

**Test Mode.** A persistent banner "TEST MODE – nothing is sent". No SMS/share/call is opened; a test-flagged record is saved.

**Girl AI.** Detect language and safety flags. Danger/self-harm/abuse → local vetted reply with SOS and Emergency Services first. Otherwise, if `/api/health` says configured → proxy; else local demo replies by topic, labelled "Local demo mode (not a real AI model)".

**Offline / sync.** See [OFFLINE_FUNCTIONALITY.md](OFFLINE_FUNCTIONALITY.md).

## 5. Data and privacy

- Stored locally: contacts, SOS records, journeys, safe places, incident reports, service entries, PIN hashes (PBKDF2 with salt), sync queue, settings.
- Girl AI conversations are saved only if "Save conversations" is on (default off).
- Settings has "Clear all data" and per-type deletion.
- **Not encrypted at rest.** Anyone with access to the device/browser profile can read the data.
- The proxy does not log message content. Sync sends queue metadata only.
- No analytics, no ads, no accounts.

## 6. Modules

See [FEATURES.md](FEATURES.md) for status per feature and [TECH_STACK.md](TECH_STACK.md) for libraries. Routes: `/`, `/dashboard`, `/sos`, `/girl-ai`, `/journey`, `/emergency-services`, `/resources-admin`, `/contacts`, `/safety-center`, `/safe-places`, `/incident-documentation`, `/history`, `/settings`, `/pricing`, `/about`.

## 7. Testing summary

From [TESTING_REPORT.md](TESTING_REPORT.md): build passes; 14 test files / 64 tests pass; real Chrome (headless) offline checks, SOS test mode, countdown, cancel, denied location, SMS link format, Girl AI local demo (English and Roman Urdu) pass; a 390px header overflow was found and fixed and re-measured on 7 routes at 360px and 390px.
Not tested: real phone SMS, real LLM proxy, granted geolocation, sync in browser, Urdu-script chat, other browsers, 768/1280px, installability, accessibility audit, service worker updates.

## 8. Known limitations

1. Pakistan numbers (15, 1122, 115, 16, 1043 Punjab Women Helpline) are **unverified**.
2. Urdu and Roman Urdu translations are partial, not reviewed by a native speaker; missing text falls back to English.
3. SMS needs cellular service and the user presses send. No delivery confirmation.
4. No over-app overlay; the floating button works inside the app only.
5. No background tracking; reminders work only while the app is open.
6. Local storage is not encrypted. The Duress PIN is a prototype and does not lock the app.
7. Girl AI local demo is not a real AI. Keyword safety checks are simple and imperfect.
8. Premium and Organization plans are "Coming soon" labels. No payments.
9. `VITE_API_BASE_URL` is reserved but not used by client code; the proxy must be same-origin.
10. The sample sync server stores nothing.

## 9. Business model

Free (core safety, current MVP) / Premium (Girl AI companion, advanced journeys, personalization, extended history; coming soon) / University-Organization (institutional resources, configurable directory, admin dashboard; coming soon). No payment is processed and no subscription exists.

## 10. Future scope

See [FUTURE_SCOPE.md](FUTURE_SCOPE.md).

## 11. Related documents

[README.md](README.md) · [INSTALLATION_GUIDE.md](INSTALLATION_GUIDE.md) · [API_DOCUMENTATION.md](API_DOCUMENTATION.md) · [PRESENTATION.md](PRESENTATION.md) · [HACKATHON_PITCH.md](HACKATHON_PITCH.md) · [DEMO_GUIDE.md](DEMO_GUIDE.md) · [JUDGES_QA.md](JUDGES_QA.md)
