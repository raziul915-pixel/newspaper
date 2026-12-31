# রবিরেখা (Robirekha) — Data-Driven Bengali Broadsheet & Automated Daily PWA

A fast, offline-first, 4-page Bengali broadsheet web newspaper (**রবিরেখা** / [Live Site](https://raziul915-pixel.github.io/newspaper/)) built for **laptops, tablets, and smartphones**, backed by a **Tier 1 automated daily GitHub Actions news & SEO pipeline**.

## Architecture
- **Single Source of Truth (`data/latest.json`, `data/editions.json`, `data/archive/*.json`):** All 4 pages render dynamically from structured JSON with zero HTML/JS duplication, plus instant offline hydration via `articles.js`.
- **Tier 1 Automated Daily Backend (`.github/workflows/daily-edition.yml`):**
  - Runs automatically every morning at **6:00 AM Bangladesh Time** (`0 0 * * *` UTC) or manually via `workflow_dispatch`.
  - Executes `scripts/update_daily_news.py` (Python stdlib RSS fetcher for Bangladesh, World & CSE feeds) to archive yesterday's edition, update `data/latest.json`, and run `scripts/build_edition.py`.
  - Generates per-article WhatsApp/Facebook Open Graph share pages (`articles/*.html`) with `NewsArticle` JSON-LD structured data, `sitemap.xml`, and `robots.txt`.

## Key Frontend Features
- **Edition Archive (`📅 সংখ্যা`) & Live Calendar:** Switch seamlessly between today's edition and archived dates with automatic Gregorian, Revised Bangladesh Bengali, and Hijri date calculation.
- **Self-Hosted Offline Bengali Fonts (`fonts/`):** Trimmed `Noto Serif Bengali` & `Hind Siliguri` WOFF2 font subsets cached in `sw.js` (`robirekha-v6`) for 100% offline typography.
- **Most Read (`🔥 সর্বাধিক পঠিত`) & Story Reactions:** Live readership tracker and per-article reader reactions (`গুরুত্বপূর্ণ`, `উদ্বেগজনক`, `ভালো উদ্যোগ`) stored in `localStorage`.
- **Phone-First UX:** Hero-first ordering, clean 4-row `"ভেতরের পাতায় আজ"` mobile index list, independent fixed bottom 4-tab bar, swipe-down modal dismiss, strict keyboard focus trap, Light/Sepia/Dark themes, Bookmarks (`🔖`), Print/PDF export (`🖨 পিডিএফ`), tap-to-zoom Photo Lightbox (`⤢`), and mobile E-Paper view (`ই-পেপার`).
