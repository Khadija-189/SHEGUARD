# Final Report (draft)

## Bundle size

Source: `npm run build` (Vite 8), 2026-11-28.

| Chunk | Raw | Gzip |
|---|---|---|
| dist/index.html | 0.74 kB | 0.38 kB |
| dist/assets/index-B30fhDWm.css | 20.22 kB | 5.04 kB |
| dist/assets/exportFormat-0ROi_jeO.js | 91.37 kB | 26.37 kB |
| dist/assets/index-BDJLv-xf.js | 610.39 kB | 182.58 kB |

**Flag:** `index-BDJLv-xf.js` (610.39 kB raw, 182.58 kB gzip) exceeds 500 kB and triggers Vite's chunk-size warning. Route-level `import()` splitting would reduce it.

PWA precache: 22 entries, 1414.71 KiB.

### After route-level code splitting (Phase G)

Source: `npm run build`, 2026-11-28, after `React.lazy` splitting in `src/App.tsx`. SOS, Dashboard, Offline Safety Center, Landing, Not Found and the app shell stay in the main chunk; other pages load on demand.

| Chunk | Raw | Gzip |
|---|---|---|
| dist/index.html | 1.47 kB | 0.54 kB |
| dist/assets/index-C0QdVP1q.css | 20.22 kB | 5.04 kB |
| dist/assets/mapLink-C1Rjq8dw.js | 0.17 kB | 0.14 kB |
| dist/assets/conversationStore-CaO9d0dX.js | 0.30 kB | 0.21 kB |
| dist/assets/validation-DlRRiO3Q.js | 0.38 kB | 0.23 kB |
| dist/assets/supportService-1vMlWFL_.js | 0.44 kB | 0.25 kB |
| dist/assets/accountService-Cs_2CHVc.js | 0.52 kB | 0.26 kB |
| dist/assets/LanguageSwitch-Ci1dyiu3.js | 0.52 kB | 0.33 kB |
| dist/assets/MyPlanNotice-RK2HjqkN.js | 0.70 kB | 0.50 kB |
| dist/assets/AboutPage-J9E23pqe.js | 1.77 kB | 0.60 kB |
| dist/assets/EmergencyServicesPage-CUipRYVV.js | 1.81 kB | 0.89 kB |
| dist/assets/PricingPage-6rJeFkjr.js | 2.43 kB | 1.08 kB |
| dist/assets/SupportPage-DTVppXdp.js | 2.79 kB | 1.26 kB |
| dist/assets/authService-CuOWGmZK.js | 3.31 kB | 1.35 kB |
| dist/assets/AuthContext-BEvQPWPc.js | 4.21 kB | 1.64 kB |
| dist/assets/TrustedContactsPage-DCaOHOpt.js | 4.27 kB | 1.74 kB |
| dist/assets/SafePlacesPage-DzBXVmLi.js | 4.56 kB | 1.91 kB |
| dist/assets/SafetyHistoryPage-DbruD7i_.js | 4.66 kB | 1.87 kB |
| dist/assets/ResourceAdminPage-CklXV0pT.js | 6.70 kB | 2.51 kB |
| dist/assets/seo-CTlXqIyx.js | 7.43 kB | 3.03 kB |
| dist/assets/AuthPages-CACoWz_b.js | 7.63 kB | 2.40 kB |
| dist/assets/IncidentDocumentationPage-CO9oB3Ia.js | 8.44 kB | 3.06 kB |
| dist/assets/public-DJS9noVg.js | 9.50 kB | 3.16 kB |
| dist/assets/CyclePage-DkTHiCmL.js | 11.98 kB | 4.36 kB |
| dist/assets/JourneyPlannerPage-D30KSM5Y.js | 13.47 kB | 4.29 kB |
| dist/assets/AdminPage-BmWQnq7d.js | 13.72 kB | 4.30 kB |
| dist/assets/SettingsPage-D8mgmFWm.js | 26.87 kB | 8.71 kB |
| dist/assets/chunk-Z7SQORRT-BgQH6Oh4.js | 39.46 kB | 14.14 kB |
| dist/assets/GirlAiPage-BOt6NFJw.js | 72.28 kB | 25.10 kB |
| dist/assets/ui-Chjasmij.js | 82.93 kB | 26.60 kB |
| dist/assets/exportFormat-BX45etvk.js | 91.38 kB | 26.38 kB |
| dist/assets/index-_F5ZXOv9.js | 287.99 kB | 87.05 kB |

Main chunk: 610.39 kB raw / 182.58 kB gzip before, 287.99 kB raw / 87.05 kB gzip after. No chunk exceeds 500 kB, so Vite no longer prints the chunk-size warning.

PWA precache: 50 entries, 1426.14 KiB. Every lazy page chunk is listed in `dist/sw.js` (globPatterns `**/*.{js,...}`), so split routes still work offline after the first visit.

