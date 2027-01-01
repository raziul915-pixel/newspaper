#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Instant IndexNow Search Engine Ping (Tier-1 SEO)
Notifies Bing, DuckDuckGo, Yandex, and AI search crawlers whenever an 8-hour
edition is published to https://robirekha.pages.dev/.
"""

import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = "robirekha.pages.dev"
INDEXNOW_KEY = "robirekha7f4a9c2e8b1d5f3a6c0e9d2b"


def main():
    latest = json.loads((ROOT / "data" / "latest.json").read_text(encoding="utf-8"))
    urls = [f"https://{HOST}/"]
    for aid in (latest.get("articles") or {}).keys():
        urls.append(f"https://{HOST}/articles/{aid}.html")

    payload = {
        "host": HOST,
        "key": INDEXNOW_KEY,
        "keyLocation": f"https://{HOST}/{INDEXNOW_KEY}.txt",
        "urlList": urls,
    }

    req = urllib.request.Request(
        "https://api.indexnow.org/indexnow",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "User-Agent": "RobirekhaVerifiedBot/4.0 (+https://robirekha.pages.dev/)",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            print(f"IndexNow ping OK: HTTP {resp.status} ({len(urls)} URLs submitted)")
    except Exception as exc:
        print(f"[warn] IndexNow ping skipped (non-fatal): {exc}", file=sys.stderr)


if __name__ == "__main__":
    main()
