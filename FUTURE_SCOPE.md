# Future Scope

Everything below is **planned, not built**.

## Near term (still a web app)

- Verify Pakistan helpline numbers with the organizations (including 1043 Punjab Women Helpline) and add last-verified dates.
- Native-speaker review of Urdu and Roman Urdu text; fill missing keys.
- Make the client honour `VITE_API_BASE_URL` (or add a dev proxy) so the Backend_Proxy works across origins.
- Rate limiting and authentication on the proxy.
- Optional encryption of local data with a user passphrase; make the PIN a real app lock.
- More testing: real-phone SMS handoff, geolocation success, Safari/Firefox, 768px and 1280px layouts, accessibility audit, sync in a browser, property tests listed in the spec.
- Add `vercel.json` / `_redirects` to the repo.

## Medium term

- Native Android and iOS apps (for reliable SMS sending with permission, background tasks).
- Android overlay SOS button over other apps (not possible in a browser).
- Background check-ins and optional live location sharing with consent.
- Multi-user Journey Buddy network (needs accounts and a backend).
- Real AI personalization with strict safety rules and human-reviewed content.

## Long term

- University / organization admin dashboard and configurable resource directories.
- Institutional integrations (campus security, NGOs, helplines) by agreement.
- Satellite SOS where hardware allows.

## Business model (no payments live)

| Plan | Idea | Status |
|---|---|---|
| Free | Core safety: SOS, contacts, offline center, services directory, basic info | Current MVP, all free to try |
| Premium | Girl AI companion, advanced Journey Planner, personalization, extended history, advanced tools | "Coming soon" labels only |
| University / Organization | Institutional resources, configurable directory, admin dashboard, journey coordination | "Coming soon" labels only |

The Pricing page takes no payment, collects no payment details and shows no active subscription. Safety basics are intended to stay free.
