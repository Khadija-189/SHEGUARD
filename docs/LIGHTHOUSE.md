# Lighthouse results

Date: 2026-11-28. Local `vite preview` of the production build, system Google Chrome headless. Local preview scores differ from production (no CDN, compression or HTTP/2, and local CPU throttling noise).

Command (per page and preset; desktop adds `--preset=desktop`):

```
npx vite preview --port 4174 --strictPort
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
npx -y lighthouse http://localhost:4174<path> [--preset=desktop] \
  --only-categories=performance,accessibility,best-practices,seo \
  --chrome-flags="--headless=new --no-sandbox" --output=json
```

| Page | Preset | Perf | A11y | Best practices | SEO |
|---|---|---|---|---|---|
| `/` | mobile | 72 | 100 | 100 | 100 |
| `/` | desktop | 93 | 100 | 100 | 100 |
| `/dashboard` | mobile | 68 | 96 | 100 | 58 |
| `/dashboard` | desktop | 72 | 96 | 100 | 58 |

## Top performance issues

- `/` mobile: Total Blocking Time 1,850 ms; forced reflow; network dependency tree.
- `/` desktop: Reduce unused JavaScript (about 60 ms); TBT 200 ms; max potential FID 260 ms.
- `/dashboard` mobile: TBT 2,980 ms; FCP 1.9 s; network dependency tree.
- `/dashboard` desktop: TBT 580 ms; CLS 0.101; Speed Index 1.4 s; unused JavaScript.

The common cause is the single 610 kB main chunk (see `docs/FINAL_REPORT_DRAFT.md`); route-level code splitting is the main lever.

## Accessibility and SEO

Accessibility is at or above 90 on every page, so no fixes were made. `/dashboard` SEO is 58 because of the failing audits `meta-description` and `is-crawlable`. `is-crawlable` indicates the page is served noindex, which is expected for a private, authenticated route, so it was left unchanged. `/dashboard` also has one `color-contrast` failure (a11y 96); not fixed since the score is above the threshold. No before/after re-run was needed.

## After route-level code splitting (Phase G)

Date: 2026-11-28. Same method as above (local `vite preview` on :4174, system Chrome headless, mobile preset), run sequentially against the build with `React.lazy` splitting (main chunk 287.99 kB raw / 87.05 kB gzip, was 610.39 / 182.58 kB). Mobile only.

| Page | Preset | Perf | A11y | Best practices | SEO | TBT | FCP | LCP | CLS |
|---|---|---|---|---|---|---|---|---|---|
| `/` | mobile | 74 (was 72) | 100 | 100 | 100 | 1,020 ms (was 1,850) | 1.1 s | 2.7 s | 0 |
| `/dashboard` | mobile | 82 (was 68) | 100 (was 96) | 100 | 58 | 720 ms (was 2,980) | 1.4 s | 1.4 s | 0.021 |

The `/dashboard` `color-contrast` failure is gone (audit score 1, a11y 100); the `--color-gold-600` darkening to `#8a4a3c` fixed it, so no further change was needed. `/dashboard` SEO stays at 58 because the private route is intentionally `noindex` and has no meta description. An earlier attempt where two Lighthouse runs overlapped produced lower scores (60 to 70 Perf) from CPU contention and was discarded.
