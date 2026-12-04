# Launch design review

Goal: move SHEGUARD from an MVP-looking app to a premium product, without overstating what it does.
Before screenshots: `docs/screenshots/before/`. Production after screenshots: `docs/screenshots/launch-*.png`.
Local screenshots come from `node scripts/preview-shots.mjs <outDir> <prefix> [light|dark] [baseUrl]`. Without a base URL, the script starts `vite preview` on `dist/` and also reports any element that overflows the viewport horizontally.

## Visual system
- Fonts are self-hosted with @fontsource: Fraunces 600/700 for display text and Inter variable for UI text, latin subset only. The three woff2 files total 84.6 kB and are precached.
- Palette: burgundy-to-wine hero gradients, rose-gold CTAs (`bg-rose-gradient` with dark ink), ivory/blush surfaces, layered `shadow-card`/`shadow-lift` shadows and larger card radii. Icons sit in tinted rounded `icon-tile` containers.
- New UI kit pieces: `Toggle` (a native checkbox styled as a switch), `PasswordInput` (with a show/hide control), original SVG illustrations (`illustrations.tsx`), and a CSS `PhoneMockup` that previews the dashboard.
- The real logo (`public/brand/*.webp`) appears in the public header, the app header and sidebar, the hero and the auth pages.
- Dark mode follows `prefers-color-scheme`. A System/Light/Dark choice in Settings is stored under `sheguard.theme`.
- Motion such as the floating phone and card hover is turned off under `prefers-reduced-motion`.

## Copy
- Developer status badges, the status legend and the `ComingSoonBadge`/`StatusBadge` components are removed. Public pages no longer say "MVP", "Planned – not implemented" or "Awaiting configuration".
- Pricing shows Free as available now. Premium and Organization each carry one "Coming soon" label, with "Join the waitlist" or "Contact us" leading to the contact form. No payments are taken and no subscription is claimed.
- Privacy wording: server-side sensitive fields are AES-GCM encrypted. On-device data stays on the device and is never described as encrypted.
- Safety statements kept: you review and send SOS yourself, the Test Mode banner, Girl AI is not a doctor or crisis service, the AI mode/provider disclosure, and the footer line "does not replace emergency services".

## Critique items found in screenshots, and fixes
| # | Issue | Fix |
|---|---|---|
| 1 | At 390px the public header was 550px wide (signed-in state: wordmark, language select, Open app, avatar and Log out), so the page scrolled sideways (e2e `responsive`/`a11y` 360px tests failed). | Below `sm` the header shows the logo only, plus a compact language select. The avatar and Log out button appear from `sm` up. |
| 2 | At 1440px the 8-item desktop nav collided with the wordmark and wrapped onto three lines. | The desktop nav appears from `xl` with `whitespace-nowrap`. About and Contact move to the scroller and the footer. The container widens to `max-w-7xl` and the "Language" label is screen-reader only. |
| 3 | Public pages opened scrolled past the hero top because of `#main.scrollIntoView()` on every route, including the first render. The logo was clipped under the sticky header. | Route changes now call `window.scrollTo(0, 0)`. |
| 4 | The Settings Test Mode switch could not be clicked: the visual track intercepted pointer events over an `sr-only` input (e2e SOS test timed out). | The native input now covers the switch invisibly (`absolute inset-0 opacity-0`), so click, keyboard and label all work. |
| 5 | The phone mockup had an empty lower half. | Added an "Active journey / next check-in" card. |
| 6 | The Organization "Coming soon" chip wrapped onto two lines. | Added `whitespace-nowrap shrink-0`. |
| 7 | The floating SOS button was gold/brown, which reads as a brand accent rather than an emergency control. | Changed it to emergency red with a white ring and a lift shadow. |
| 8 | In dark mode, "Open SOS" (light pill) and the rose-gold CTAs showed light text on a light surface, failing contrast. | Light surfaces keep dark ink in dark mode. |
| 9 | The Journey "awaiting configuration" wording read as developer copy. | Changed to "Missed check-in alerts are not switched on for this deployment yet" and updated the test. |

## Known remaining polish
- Dashboard desktop: in the three-column grid, the SOS card and the Location permission card have empty space under short content.
- The Girl AI page header is still long ("Girl AI — Your Personal Support Companion"), and the topic chips could be a horizontal scroller on mobile.
- Safety Center, Contacts, Journey, Emergency Services, History and Admin use the new tokens and UI kit, but they did not get a dedicated layout redesign.
