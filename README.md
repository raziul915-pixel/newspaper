# রবিরেখা (Robirekha) — Interactive 4-Page Bengali Broadsheet & Mobile PWA

A fast, offline-ready, 4-page Bengali broadsheet web newspaper (**রবিরেখা** / [Live Site](https://raziul915-pixel.github.io/newspaper/)) crafted for **laptops, tablets, and smartphones**, featuring verified Wikimedia Commons documentary photography and authentic Bangladeshi broadsheet typography.

## Pages & Sections
1. **প্রথম পাতা (রাজনীতি)** — Centered **রবিরেখা** masthead with rising red sun emblem, 4-panel skybox promo strip (horizontal swipe carousel on phones), political lead coverage, hard-news column, and boxed CSE leader special interview.
2. **জাতীয় স্বার্থ** — Bangladesh 2034 trillion-dollar economic roadmap, domestic gas exploration (BAPEX), Dhaka waste-to-energy & grid modernization, and national briefs.
3. **আন্তর্জাতিক** — Global headlines, international diplomatic analysis, South Asia & Middle East updates.
4. **সিএসই ও প্রযুক্তি** — Agentic AI, High-NA EUV & quantum computing breakthroughs, Bangladesh software/CSE career shifts, cybersecurity & hardware market trends, and Page 1 interview continuation.

## Key Phone & Laptop Capabilities
- **Hero-First Mobile Layout & Bottom Thumb Bar:** On phones (`<= 640px`), all 4 page tabs fit in a fixed bottom thumb bar with zero clipping, the compact top bar auto-hides while scrolling down, the skybox becomes a compact horizontal swipe carousel, and the Page 1 Hero Story renders first.
- **3 Reading Themes (`সাদা / কাগজ / রাত`):** Light, Warm Sepia Newsprint, and Dark Night modes saved in `localStorage`.
- **Dual Phone View (`মোবাইল ভিউ | ই-পেপার`):** Toggle between clean Mobile Reader mode and pinch/scroll full Print E-Paper broadsheet mode on smartphones.
- **Native-Feel Reader Modal:** Live reading progress bar, 5-level adjustable Bengali text size (`অ-`/`অ`/`অ+`), 1-tap native Share (`navigator.share` + clipboard fallback), Bookmarks (`🔖 সংরক্ষিত সংবাদ`), Web Speech Audio Read-Aloud (`🔊 শুনুন`), tap-to-zoom Photo Lightbox (`⤢`), and horizontal swipe between stories.
- **Live Bengali Search (`🔍` or `/`):** Instant search across headlines, decks, highlights, and full text of all 4 pages.
- **Offline Installable Mobile PWA + Ultra-Fast Images:** `manifest.json`, custom icons, Service Worker (`sw.js`) for offline reading, WebP + `480w` responsive mobile images (`342 KB` total across all 10 mobile photos), trimmed Google Font weights, and Open Graph social preview meta tags.
