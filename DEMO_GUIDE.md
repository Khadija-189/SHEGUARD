# Live Demo Guide

Total time about 5 minutes. Use a **production build** so the service worker is active.

## Before the demo

```bash
npm install
npm run build
npm run preview        # http://localhost:4173
```

1. Open http://localhost:4173 in Chrome (use device mode at 390x844 or a phone on the same network).
2. Load the app online once, then reload once so the service worker controls the page.
3. In Settings, **turn Test Mode ON** (so nothing opens an SMS app on stage). Keep the countdown at 5 seconds.
4. Keep the optional server **off**. Girl AI will show Local Demo Mode, which is what we describe honestly.
5. Have `docs/screenshots/` ready as a backup in case the live demo fails.

## Steps

| # | Do | Say / expect |
|---|---|---|
| 1 | Open the Landing page | "Your Safety, Your Power." Show the footer disclaimer: not a replacement for emergency services. |
| 2 | Go to **Trusted Contacts**, add "Test Sister" with `+923001234567` | Contact appears. Mark it primary and share-on. "Stored on this device only." |
| 3 | Go to **SOS** | Banner "TEST MODE – nothing is sent". |
| 4 | Double-tap (or hold 1s) the SOS button | Countdown 5, 4, 3... |
| 5 | Press **Cancel** in one run | "Cancelled. No message was prepared." |
| 6 | Run again and let it finish | "Test record saved on this device. No SMS, share or call was opened." Prepare SMS is disabled. Explain: with Test Mode off, this opens the SMS app, and the user presses send; we never claim delivery. |
| 7 | **Offline step:** DevTools > Network > Offline (or airplane mode), then reload `/contacts` | Indicator shows "Offline". "Test Sister" still listed. |
| 8 | Open **Offline Safety Center** (`/safety-center`) while offline | Emergency instructions and "You are offline..." notice render. |
| 9 | Go back online | Indicator returns to "Online" without reload. |
| 10 | Open **Emergency Services** | Numbers marked "Unverified – confirm before relying on this number", including 1043 Punjab Women Helpline. |
| 11 | Open **Girl AI**, type "I have period cramps" | Reply labelled "Local demo mode (not a real AI model)". Optionally try Roman Urdu: "mujhe bahut pareshan hoon". |
| 12 | Type "someone is following me" | Danger response: SOS and Emergency Services appear first. |
| 13 | Show **Pricing** | Premium and Organization are "Coming soon". No payment. |
| 14 | Close with **About** or Limitations slide | State the limitations honestly. |

## Do not do on stage

- Do not turn Test Mode off with a real number saved unless you intend to open the SMS app.
- Do not claim the real AI, sync, or real-phone SMS were tested; they were not (see TESTING_REPORT.md).
- Do not claim the helpline numbers are verified.

## If something fails

- Blank page offline: you skipped the online load + reload. Go online, reload twice, retry.
- No service worker: you are on `npm run dev`. Use `npm run preview`.
- Girl AI input will not type right after an `sms:`/`tel:` link in headless Chrome (a known test artifact in the report). Reload the page.
- Fall back to the screenshots in `docs/screenshots/`.
