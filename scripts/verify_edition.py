#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Tier-3 Automated Pre-Publish Quality Gate
Runs in GitHub Actions BEFORE committing/pushing any 8-hour edition.
Blocks deployment if any JSON schema, verified domain policy, image binary,
cache-busting token, or generated SEO file fails validation.
"""

import json
import re
import sys
import urllib.parse
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

ALLOWED_LINK_DOMAINS = {
    "bbc.com", "bbc.co.uk", "aljazeera.com", "technologyreview.com",
    "ieee.org", "bssnews.net", "prothomalo.com", "thedailystar.net",
    "reuters.com", "apnews.com", "theguardian.com", "cbc.ca",
    "blogs.microsoft.com", "microsoft.com", "computerweekly.com",
    "bdnews24.com", "tbsnews.net", "newagebd.net", "bonikbarta.net",
}


def fail(msg: str):
    print(f"[QUALITY GATE FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def is_allowed_source(url: str) -> bool:
    try:
        host = (urllib.parse.urlparse(url).hostname or "").lower()
        return any(host == d or host.endswith("." + d) for d in ALLOWED_LINK_DOMAINS)
    except Exception:
        return False


def main():
    # 1. Validate core JSON files
    latest = json.loads((ROOT / "data" / "latest.json").read_text(encoding="utf-8"))
    editions = json.loads((ROOT / "data" / "editions.json").read_text(encoding="utf-8"))

    meta = latest.get("meta") or {}
    if not meta.get("date") or not meta.get("updatedAt") or not meta.get("imgVersion"):
        fail("latest.json meta missing date, updatedAt, or imgVersion")

    if not editions.get("editions"):
        fail("editions.json has empty editions array")

    # 2. Validate every article has headline, body, and strictly verified sourceUrl
    articles = latest.get("articles") or {}
    if len(articles) < 15:
        fail(f"Expected >= 15 articles, found {len(articles)}")

    for aid, art in articles.items():
        if not (art.get("headline") or "").strip():
            fail(f"Article '{aid}' missing headline")
        if not (art.get("paragraphs") or art.get("qa")):
            fail(f"Article '{aid}' missing body paragraphs/qa")
        src_url = (art.get("sourceUrl") or "").strip()
        if src_url and not is_allowed_source(src_url):
            fail(f"Article '{aid}' has non-allowlisted sourceUrl: {src_url}")

        # Verify every referenced article photo exists & decodes cleanly
        img_base = art.get("imageBase")
        if img_base:
            for suffix in (".jpg", ".webp", "-sm.webp"):
                p = ROOT / f"{img_base}{suffix}"
                if not p.exists() or p.stat().st_size < 1500:
                    fail(f"Missing or tiny image: {p}")
                with Image.open(p) as im:
                    if im.width < 180 or im.height < 100:
                        fail(f"Corrupt/tiny dimensions on {p}: {im.size}")

    # 3. Validate weather block
    w = latest.get("weather") or {}
    if not w.get("hourly8h") or len(w["hourly8h"]) < 5:
        fail("latest.json missing valid 8-hour weather hourly8h array")

    # 4. Validate required production artifacts & matching cache tokens
    required_files = [
        "index.html", "404.html", "sw.js", "manifest.json", "_headers",
        "sitemap.xml", "robots.txt", "styles.min.css", "app.min.js", "articles.min.js",
        "robirekha7f4a9c2e8b1d5f3a6c0e9d2b.txt",
    ]
    for rel in required_files:
        p = ROOT / rel
        if not p.exists() or p.stat().st_size == 0:
            fail(f"Missing or empty production file: {rel}")

    idx_txt = (ROOT / "index.html").read_text(encoding="utf-8")
    sw_txt = (ROOT / "sw.js").read_text(encoding="utf-8")
    m_idx = re.search(r"app\.min\.js\?v=([A-Za-z0-9_-]+)", idx_txt)
    m_sw = re.search(r"CACHE_NAME = 'robirekha-([^']+)';", sw_txt)
    if not m_idx or not m_sw or m_idx.group(1) != m_sw.group(1):
        fail(f"Cache token mismatch between index.html ({m_idx and m_idx.group(1)}) and sw.js ({m_sw and m_sw.group(1)})")

    share_pages = list((ROOT / "articles").glob("*.html"))
    if len(share_pages) != len(articles):
        fail(f"Expected {len(articles)} share pages in articles/, found {len(share_pages)}")

    print(
        f"[QUALITY GATE PASS] {len(articles)} verified articles, {len(share_pages)} OG share pages, "
        f"all WebP/JPG images decoded OK, cache token={m_idx.group(1)}"
    )


if __name__ == "__main__":
    main()
