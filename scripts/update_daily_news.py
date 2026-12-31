#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Strict Verified-Sources Daily Edition Updater
ONLY ingests headlines from an explicit allowlist of official public broadcasters,
national news agencies, and Tier-1 editorial/scientific publications.
Never pulls from unverified social feeds, YouTube summaries, or community aggregators.
"""

import argparse
import datetime
import json
import re
import subprocess
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ARCHIVE_DIR = DATA_DIR / "archive"

# STRICT ALLOWLIST: Official public broadcasters & Tier-1 verified publications ONLY
VERIFIED_RSS_ALLOWLIST = {
    "national": [
        {"name": "বিবিসি নিউজ বাংলা", "url": "https://feeds.bbci.co.uk/bengali/rss.xml", "domain": "bbc.com"},
    ],
    "international": [
        {"name": "বিবিসি ওয়ার্ল্ড নিউজ", "url": "https://feeds.bbci.co.uk/news/world/rss.xml", "domain": "bbc.com"},
        {"name": "আল জাজিরা", "url": "https://www.aljazeera.com/xml/rss/all.xml", "domain": "aljazeera.com"},
    ],
    "cse": [
        {"name": "এমআইটি টেকনোলজি রিভিউ", "url": "https://www.technologyreview.com/feed/", "domain": "technologyreview.com"},
        {"name": "বিবিসি টেকনোলজি", "url": "https://feeds.bbci.co.uk/news/technology/rss.xml", "domain": "bbc.com"},
        {"name": "আইইইই স্পেকট্রাম", "url": "https://spectrum.ieee.org/feeds/feed.rss", "domain": "ieee.org"},
    ],
}

ALLOWED_LINK_DOMAINS = {
    "bbc.com", "bbc.co.uk", "aljazeera.com", "technologyreview.com",
    "ieee.org", "bssnews.net", "prothomalo.com", "thedailystar.net",
    "reuters.com", "apnews.com", "theguardian.com", "cbc.ca",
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
    return re.sub(r"\s+", " ", text).strip()


def is_verified_url(url: str) -> bool:
    try:
        host = (urllib.parse.urlparse(url).hostname or "").lower()
        return any(host == d or host.endswith("." + d) for d in ALLOWED_LINK_DOMAINS)
    except Exception:
        return False


def fetch_verified_rss(sources, limit=3):
    items = []
    headers = {"User-Agent": "RobirekhaVerifiedBot/2.0 (+https://raziul915-pixel.github.io/newspaper/)"}
    for src in sources:
        try:
            req = urllib.request.Request(src["url"], headers=headers)
            with urllib.request.urlopen(req, timeout=12) as resp:
                xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)
            for item in root.findall(".//item"):
                title = strip_html(item.findtext("title") or "")
                desc = strip_html(item.findtext("description") or "")
                link = (item.findtext("link") or "").strip()
                if title and link and is_verified_url(link):
                    items.append({
                        "title": title,
                        "desc": desc[:320],
                        "link": link,
                        "sourceName": src["name"],
                    })
                if len(items) >= limit:
                    return items
        except Exception as exc:
            print(f"[warn] Verified feed skipped ({src['url']}): {exc}", file=sys.stderr)
    return items


def format_bn_date(dt: datetime.date):
    day_name = BN_DAYS[dt.weekday()]
    greg_str = f"{to_bn(dt.day)} {BN_MONTHS[dt.month - 1]} {to_bn(dt.year)}"
    return day_name, greg_str


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="Verify allowlisted RSS feeds without writing files")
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
    nat_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["national"], limit=3)
    intl_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["international"], limit=3)
    cse_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["cse"], limit=3)

    print(f"Today (BST): {today_iso} ({day_name}, {greg_bn})")
    print(f"Verified allowlisted items -> national={len(nat_items)}, intl={len(intl_items)}, cse={len(cse_items)}")
    for group, arr in [("national", nat_items), ("international", intl_items), ("cse", cse_items)]:
        for x in arr:
            print(f"  [{group}] {x['sourceName']} -> {x['link']}")

    if args.dry_run:
        return

    # Only update when real calendar date advances and verified items are present
    if prev_date != today_iso and (nat_items or intl_items or cse_items):
        ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
        archive_file = ARCHIVE_DIR / f"{prev_date}.json"
        if not archive_file.exists():
            archive_file.write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")

        issue_num = int(latest["meta"].get("issueNumber", 1)) + 1
        latest["meta"]["date"] = today_iso
        latest["meta"]["issueNumber"] = issue_num
        latest["meta"]["issueLabel"] = f"বর্ষ ২৭, সংখ্যা {to_bn(f'{issue_num:02d}')}"
        latest["meta"]["updatedAt"] = datetime.datetime.now(bst).isoformat(timespec="seconds")

        if nat_items:
            for idx, item in enumerate(nat_items[:3], start=1):
                key = f"p2-brief-{idx}"
                if key in latest["articles"]:
                    latest["articles"][key]["headline"] = item["title"]
                    latest["articles"][key]["deck"] = item["desc"]
                    latest["articles"][key]["paragraphs"] = [item["desc"]] if item["desc"] else [item["title"]]
                    latest["articles"][key]["sourceName"] = item["sourceName"]
                    latest["articles"][key]["sourceUrl"] = item["link"]
                    latest["articles"][key]["byline"] = f"সূত্র: {item['sourceName']}"
                    latest["articles"][key]["date"] = f"{day_name}, {greg_bn}"

        latest_path.write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")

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

    subprocess.run([sys.executable, str(ROOT / "scripts" / "build_edition.py")], check=True)


if __name__ == "__main__":
    main()
