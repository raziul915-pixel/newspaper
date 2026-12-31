#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Tier 1 Automated Daily Edition Updater
Runs on GitHub Actions every morning at 6:00 AM Bangladesh Time (UTC+6).
Fetches fresh RSS headlines across Politics, National, International, and CSE/Tech,
archives the previous edition into data/archive/YYYY-MM-DD.json, updates data/latest.json
and data/editions.json, then runs scripts/build_edition.py.
"""

import argparse
import datetime
import json
import re
import subprocess
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ARCHIVE_DIR = DATA_DIR / "archive"

# Open public RSS feeds (zero API keys required)
RSS_SOURCES = {
    "national": [
        "https://feeds.bbci.co.uk/bengali/rss.xml",
    ],
    "international": [
        "https://feeds.bbci.co.uk/news/world/rss.xml",
    ],
    "cse": [
        "https://hnrss.org/frontpage?count=8",
        "https://www.technologyreview.com/feed/",
    ],
}

BN_MONTHS = [
    "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
    "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
]
BN_DAYS = ["সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার", "রবিবার"]
BN_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def to_bn(val) -> str:
    return str(val).translate(BN_DIGITS)


def strip_html(text: str) -> str:
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def fetch_rss_items(urls, limit=4):
    items = []
    headers = {"User-Agent": "RobirekhaDailyBot/1.0 (+https://raziul915-pixel.github.io/newspaper/)"}
    for url in urls:
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=12) as resp:
                xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)
            for item in root.findall(".//item"):
                title = strip_html(item.findtext("title") or "")
                desc = strip_html(item.findtext("description") or "")
                link = (item.findtext("link") or "").strip()
                if title:
                    items.append({"title": title, "desc": desc[:260], "link": link})
                if len(items) >= limit:
                    return items
        except Exception as exc:
            print(f"[warn] RSS fetch skipped ({url}): {exc}", file=sys.stderr)
    return items


def format_bn_date(dt: datetime.date):
    day_name = BN_DAYS[dt.weekday()]
    greg_str = f"{to_bn(dt.day)} {BN_MONTHS[dt.month - 1]} {to_bn(dt.year)}"
    return day_name, greg_str


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="Fetch feeds and print summary without writing files")
    args = parser.parse_args()

    bst = datetime.timezone(datetime.timedelta(hours=6))
    today = datetime.datetime.now(bst).date()
    today_iso = today.isoformat()
    day_name, greg_bn = format_bn_date(today)

    latest_path = DATA_DIR / "latest.json"
    editions_path = DATA_DIR / "editions.json"
    latest = json.loads(latest_path.read_text(encoding="utf-8"))
    editions = json.loads(editions_path.read_text(encoding="utf-8"))

    prev_date = latest["meta"]["date"]
    nat_items = fetch_rss_items(RSS_SOURCES["national"], limit=3)
    intl_items = fetch_rss_items(RSS_SOURCES["international"], limit=3)
    cse_items = fetch_rss_items(RSS_SOURCES["cse"], limit=3)

    print(f"Today (BST): {today_iso} ({day_name}, {greg_bn})")
    print(f"Fetched RSS counts -> national={len(nat_items)}, intl={len(intl_items)}, cse={len(cse_items)}")

    if args.dry_run:
        return

    # Archive previous edition if date advanced
    if prev_date != today_iso:
        ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
        archive_file = ARCHIVE_DIR / f"{prev_date}.json"
        if not archive_file.exists():
            archive_file.write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")

        # Increment issue number cleanly
        issue_num = int(latest["meta"].get("issueNumber", 1)) + 1
        latest["meta"]["date"] = today_iso
        latest["meta"]["issueNumber"] = issue_num
        latest["meta"]["issueLabel"] = f"বর্ষ ২৭, সংখ্যা {to_bn(f'{issue_num:02d}')}"
        latest["meta"]["updatedAt"] = datetime.datetime.now(bst).isoformat(timespec="seconds")

        # Update dynamic daily briefs from live RSS when available (preserving core layout & photos)
        if nat_items:
            for idx, item in enumerate(nat_items[:3], start=1):
                key = f"p2-brief-{idx}"
                if key in latest["articles"]:
                    latest["articles"][key]["headline"] = item["title"]
                    if item["desc"]:
                        latest["articles"][key]["deck"] = item["desc"]
                        latest["articles"][key]["paragraphs"] = [item["desc"]]
                    latest["articles"][key]["date"] = f"{day_name}, {greg_bn}"

        if cse_items:
            latest["cseDailyWire"] = [
                {"title": i["title"], "url": i["link"]} for i in cse_items[:3]
            ]

        if intl_items:
            latest["worldWire"] = [
                {"title": i["title"], "url": i["link"]} for i in intl_items[:3]
            ]

        latest_path.write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")

        # Refresh editions manifest (keep latest + up to 14 archived editions)
        new_entries = [
            {
                "date": today_iso,
                "label": f"{greg_bn} ({day_name})",
                "issue": latest["meta"]["issueLabel"],
                "file": "data/latest.json",
                "isLatest": True,
            }
        ]
        for old in editions.get("editions", []):
            if old["date"] == today_iso:
                continue
            old_copy = dict(old)
            old_copy["isLatest"] = False
            if old_copy["file"] == "data/latest.json":
                old_copy["file"] = f"data/archive/{old_copy['date']}.json"
            new_entries.append(old_copy)

        editions["latest"] = today_iso
        editions["editions"] = new_entries[:15]
        editions_path.write_text(json.dumps(editions, ensure_ascii=False, indent=2), encoding="utf-8")

    # Rebuild per-article SEO pages, sitemap.xml, robots.txt & articles.js bundle
    subprocess.run([sys.executable, str(ROOT / "scripts" / "build_edition.py")], check=True)


if __name__ == "__main__":
    main()
