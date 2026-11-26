# Judges Q&A

Honest answers. Evidence is in [TESTING_REPORT.md](TESTING_REPORT.md) and [FEATURES.md](FEATURES.md).

**1. Does SHEGUARD send the SOS message automatically?**
No. It prepares an SMS and opens the phone's SMS app. The user presses send. Browsers cannot send SMS silently. The app says "prepared, not delivered" and never claims delivery.

**2. Does it work without internet?**
Yes, after one online visit. In real Chrome we reloaded offline, then stopped the preview server, and the shell, saved contact and safety instructions still loaded. Sending an SMS needs cellular signal, not internet.

**3. Is the Girl AI a real AI?**
By default no. It is a local demo with prewritten replies by topic, and the UI labels it "Local demo mode (not a real AI model)". An optional Express server can call an OpenAI-compatible LLM with safety rules. We have not tested that path with a real model.

**4. Are the emergency numbers correct?**
We use widely published numbers (15, 1122, 115, 16, and 1043 Punjab Women Helpline) but have not verified them with the organizations. All are marked "unverified" in the app, with a "confirm before relying" label. Resource Admin lets users edit them; editing resets them to unverified.

**5. How good are the Urdu and Roman Urdu translations?**
Partial, and not reviewed by a native speaker. Missing text falls back to English. The end-to-end language switch is not browser-tested.

**6. Can it run over other apps like a floating button?**
No. The floating SOS button appears only inside SHEGUARD. A true overlay needs a native Android app (future work).

**7. Does it track my location in the background?**
No. Location is requested only after a user action, once per SOS. There is no background tracking or live streaming.

**8. Is my data safe?**
Data stays in the browser (IndexedDB/LocalStorage) with no account and no analytics. But it is **not encrypted**, so someone with access to your unlocked device can read it. PINs are stored as salted PBKDF2 hashes. Settings can clear all data.

**9. What is the Duress PIN?**
A prototype. You can set a normal and a duress PIN and test what each would do. It does not lock the app and sends nothing.

**10. What was actually tested?**
Build passes; 14 test files / 64 tests pass; real-Chrome checks for offline, SOS test mode, countdown, cancel, denied location, SMS link format, Girl AI local demo (English, Roman Urdu), and 360/390px layout on 7 routes. Not tested: real-phone SMS, real LLM, granted geolocation, sync in browser, other browsers, 768/1280px, install, accessibility audit.

**11. Why did you use a web app and not a native app?**
Faster to build, works on any phone, no store approval, and offline via PWA. The trade-off is no SMS auto-send, no overlay, no background tasks. Native apps are the next step.

**12. How do you make money?**
Plan: Free core safety; Premium (Girl AI companion, advanced journeys, personalization) and University/Organization plans (admin dashboard, institutional resources). Today these are "coming soon" labels. No payments exist and no subscription is active. Safety basics are meant to stay free.

**13. What if a user in danger relies on the app and it fails?**
That is why the app says it is not a replacement for emergency services and shows disclaimers. Danger messages in Girl AI show SOS and Emergency Services first. Users should call local emergency numbers directly in real danger.

**14. How does Girl AI handle self-harm or abuse?**
Keyword checks flag these messages and return a vetted local reply that points to trusted people, professional help and emergency services. The keyword approach is simple and can miss or over-trigger. It is not a clinical tool. The server prompt forbids diagnosis, medication advice and confidentiality promises.

**15. Is the backend secure?**
It keeps the API key server-side, validates payloads, limits sizes, restricts CORS to `ALLOWED_ORIGINS`, and returns generic errors. It has **no authentication or rate limiting**, so it should not be exposed publicly as is. The `/api/sync` sample stores nothing.

**16. Can I point the app at my own server?**
Partly. `VITE_SYNC_ENDPOINT` works for sync. For chat, the client calls relative `/api/chat`, and `VITE_API_BASE_URL` is not used by the code yet, so the server must be same-origin. We list this as a known gap.

**17. How does the Safety Center stay offline?**
A Workbox service worker precaches the app shell; IndexedDB holds contacts and downloaded resources. Navigation is NetworkFirst with cache fallback.

**18. Does the Journey Planner notify a buddy?**
No. Buddy names are a local note only, labelled as a local prototype. Check-in reminders work while the app is open. Multi-user needs a backend.

**19. How is Fake Call different from a real call?**
It is an on-screen simulation. It does not place or receive any call.

**20. How did you handle accessibility?**
Labels, keyboard operation for the floating SOS button, focus styles and no horizontal scroll at 360 and 390px. We did not run a Lighthouse or assistive technology audit.

**21. What would you do with another month?**
Verify helplines, native-speaker translation review, test on real Android and iOS phones, add authentication and rate limiting to the proxy, fix the `VITE_API_BASE_URL` gap, then start a native app for overlay and background check-ins.
