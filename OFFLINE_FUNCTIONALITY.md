# Offline Functionality

*(Roman Urdu: Pehli dafa internet se app kholein. Uske baad app internet ke baghair khul jati hai aur contacts nazar aate hain.)*

## How it works

1. **Service worker** (Workbox via `vite-plugin-pwa`) precaches the app shell, JS, CSS, icons, JSON. A production build precached 13 entries (about 463 KiB) per the testing report.
2. **IndexedDB** stores contacts, SOS records, journeys, safe places, incident reports, service entries, PIN hashes and the sync queue. **LocalStorage** stores settings and language.
3. **Navigation** uses NetworkFirst with a 3 second timeout, then falls back to the cached shell.
4. **Online indicator** listens to the browser `online`/`offline` events.
5. **Sync queue**: writes are recorded as `pending`. If `VITE_SYNC_ENDPOINT` is set, `processQueue()` runs at app start and when the browser goes online. Without an endpoint, records stay "local only". Only metadata (id, entity type, entity id, operation, time) is sent, never contents.

## What works offline

| Item | Offline? | Evidence |
|---|---|---|
| App shell loads after one online visit | Yes | Browser-tested (reload offline, then with the preview server really stopped) |
| Trusted contacts visible | Yes | Browser-tested |
| Offline Safety Center instructions | Yes | Browser-tested |
| Online/Offline indicator switches and recovers | Yes | Browser-tested |
| SOS countdown and Test Mode | Yes (logic is local) | Browser-tested while online; not re-run offline |
| Girl AI local demo | Yes | Local code; browser-tested while online |
| Other pages (Journey, Safe Places, History, Settings, Incident) | Expected, **not tested offline** | |
| "Download resources for offline use" button | Implemented, **not tested** | |
| Sync after reconnect | Implemented, **not tested in a browser** | Only `syncService.test.ts` |

## What needs a connection

- First load and later app updates
- Real AI replies via the proxy (internet and API key)
- Map pages opened from map links
- **SMS needs cellular service**, not internet. Offline in the browser sense does not mean SMS works without signal.
- Sync to a server

## Limits

- No guaranteed delivery of anything. The app says so (no-guaranteed-delivery notice).
- Data is **not encrypted** at rest.
- The service worker is disabled in `npm run dev`.
- Clearing browser data removes all local data. Settings has "Clear all data".
- Service worker update flow is not tested.

## How to verify yourself

`npm run build` then `npm run preview`, load `/contacts`, add a contact, DevTools > Network > Offline, reload. The contact and the "Offline" indicator should show. Then open `/safety-center`.
