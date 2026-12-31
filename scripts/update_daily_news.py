#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Automated 8-Hour Verified News Updater
Runs automatically on GitHub Actions every 8 hours (06:00 AM, 02:00 PM, 10:00 PM BST).
ONLY ingests headlines from an explicit allowlist of official public broadcasters
and Tier-1 editorial/scientific publications.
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
        {"name": "বিবিসি নিউজ বাংলা", "url": "https://feeds.bbci.co.uk/bengali/rss.xml"},
    ],
    "international": [
        {"name": "BBC World News", "url": "https://feeds.bbci.co.uk/news/world/rss.xml"},
        {"name": "Al Jazeera", "url": "https://www.aljazeera.com/xml/rss/all.xml"},
    ],
    "cse": [
        {"name": "MIT Technology Review", "url": "https://www.technologyreview.com/feed/"},
        {"name": "BBC Technology", "url": "https://feeds.bbci.co.uk/news/technology/rss.xml"},
        {"name": "IEEE Spectrum", "url": "https://spectrum.ieee.org/feeds/feed.rss"},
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
    seen_titles = set()
    headers = {"User-Agent": "RobirekhaVerifiedBot/3.0 (+https://raziul915-pixel.github.io/newspaper/)"}
    for src in sources:
        try:
            req = urllib.request.Request(src["url"], headers=headers)
            with urllib.request.urlopen(req, timeout=14) as resp:
                xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)
            for item in root.findall(".//item"):
                title = strip_html(item.findtext("title") or "")
                desc = strip_html(item.findtext("description") or "")
                link = (item.findtext("link") or "").strip()
                if title and link and title not in seen_titles and is_verified_url(link):
                    seen_titles.add(title)
                    items.append({
                        "title": title,
                        "desc": desc[:340],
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


def format_bst_slot(now_bst: datetime.datetime) -> str:
    h = now_bst.hour
    m = now_bst.minute
    if 5 <= h < 12:
        period = "Morning"
    elif 12 <= h < 17:
        period = "Afternoon"
    elif 17 <= h < 21:
        period = "Evening"
    else:
        period = "Night"
    h12 = h % 12 or 12
    ampm = "AM" if h < 12 else "PM"
    return f"{period} Update • {h12}:{m:02d} {ampm} BST"


def apply_item(article: dict, item: dict, date_label: str):
    article["headline"] = item["title"]
    body = item["desc"] if item["desc"] else item["title"]
    article["deck"] = body
    article["paragraphs"] = [body]
    article["sourceName"] = item["sourceName"]
    article["sourceUrl"] = item["link"]
    article["byline"] = f"Source: {item['sourceName']}"
    article["date"] = date_label


WMO_CONDITIONS = {
    0: "Clear sky", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Foggy", 48: "Dense fog", 51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain", 80: "Rain showers", 81: "Showers",
    82: "Heavy showers", 95: "Thunderstorm",
}


def fetch_dhaka_weather_8h():
    """Fetch real Dhaka forecast aligned to the active 8-hour edition slot
    (Morning 6 AM-2 PM, Afternoon 2 PM-10 PM, Night 10 PM-6 AM BST) from Open-Meteo."""
    url = (
        "https://api.open-meteo.com/v1/forecast"
        "?latitude=23.8103&longitude=90.4125"
        "&current=temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m,is_day"
        "&hourly=temperature_2m,precipitation_probability,wind_speed_10m,weather_code"
        "&timezone=Asia%2FDhaka&past_days=1&forecast_days=2"
    )
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "RobirekhaVerifiedBot/3.0"})
        raw = json.loads(urllib.request.urlopen(req, timeout=14).read().decode("utf-8"))
        cur = raw.get("current") or {}
        hr = raw.get("hourly") or {}
        times = hr.get("time") or []
        temps = hr.get("temperature_2m") or []
        precips = hr.get("precipitation_probability") or []
        winds = hr.get("wind_speed_10m") or []
        codes = hr.get("weather_code") or []
        if not times:
            return None

        cur_time_str = cur.get("time") or times[0]
        cur_dt = datetime.datetime.fromisoformat(cur_time_str)
        if 6 <= cur_dt.hour < 14:
            slot_name = "Morning"
            slot_range = "6 AM – 2 PM"
            slot_start = cur_dt.replace(hour=6, minute=0, second=0, microsecond=0)
        elif 14 <= cur_dt.hour < 22:
            slot_name = "Afternoon"
            slot_range = "2 PM – 10 PM"
            slot_start = cur_dt.replace(hour=14, minute=0, second=0, microsecond=0)
        else:
            slot_name = "Night"
            slot_range = "10 PM – 6 AM"
            if cur_dt.hour >= 22:
                slot_start = cur_dt.replace(hour=22, minute=0, second=0, microsecond=0)
            else:
                slot_start = (cur_dt - datetime.timedelta(days=1)).replace(hour=22, minute=0, second=0, microsecond=0)

        idx_by_time = {t: i for i, t in enumerate(times)}
        points = []
        for offset in range(9):
            t_dt = slot_start + datetime.timedelta(hours=offset)
            key = t_dt.strftime("%Y-%m-%dT%H:00")
            i = idx_by_time.get(key)
            hh = t_dt.hour
            h12 = hh % 12 or 12
            ampm = "AM" if hh < 12 else "PM"
            points.append({
                "time": f"{h12} {ampm}",
                "tempC": round(float(temps[i])) if i is not None and i < len(temps) and temps[i] is not None else round(float(cur.get("temperature_2m", 20))),
                "precip": int(round(float(precips[i]))) if i is not None and i < len(precips) and precips[i] is not None else 0,
                "wind": int(round(float(winds[i]))) if i is not None and i < len(winds) and winds[i] is not None else 5,
                "code": int(codes[i]) if i is not None and i < len(codes) and codes[i] is not None else 1,
            })

        wcode = int(cur.get("weather_code", 1))
        return {
            "city": "Dhaka",
            "slotName": slot_name,
            "slotRange": slot_range,
            "tempC": round(float(cur.get("temperature_2m", points[0]["tempC"]))),
            "humidity": int(round(float(cur.get("relative_humidity_2m", 75)))),
            "precip": int(round(float(cur.get("precipitation_probability", points[0]["precip"])))),
            "wind": int(round(float(cur.get("wind_speed_10m", points[0]["wind"])))),
            "code": wcode,
            "isDay": int(cur.get("is_day", 1)),
            "condition": WMO_CONDITIONS.get(wcode, "Partly cloudy"),
            "observedAt": cur_time_str,
            "hourly8h": points,
        }
    except Exception as exc:
        print(f"[warn] Weather fetch skipped: {exc}", file=sys.stderr)
        return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="Verify allowlisted RSS feeds without writing files")
    args = parser.parse_args()

    bst = datetime.timezone(datetime.timedelta(hours=6))
    now_bst = datetime.datetime.now(bst)
    today = now_bst.date()
    today_iso = today.isoformat()
    day_name, greg_bn = format_bn_date(today)
    date_label = f"{day_name}, {greg_bn}"
    slot_label = format_bst_slot(now_bst)

    latest_path = DATA_DIR / "latest.json"
    editions_path = DATA_DIR / "editions.json"
    latest = json.loads(latest_path.read_text(encoding="utf-8"))
    editions = json.loads(editions_path.read_text(encoding="utf-8"))

    prev_date = latest["meta"]["date"]
    nat_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["national"], limit=3)
    intl_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["international"], limit=2)
    cse_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["cse"], limit=3)

    print(f"Now (BST): {now_bst.isoformat(timespec='seconds')} | {slot_label}")
    print(f"Verified items -> national={len(nat_items)}, intl={len(intl_items)}, cse={len(cse_items)}")
    for group, arr in [("national", nat_items), ("international", intl_items), ("cse", cse_items)]:
        for x in arr:
            print(f"  [{group}] {x['sourceName']} -> {x['title'][:70]}")

    if args.dry_run:
        return

    if not (nat_items or intl_items or cse_items):
        print("[warn] No verified RSS items returned; keeping current edition untouched.")
        return

    # 1. If calendar date rolled forward in BST, archive the prior day's edition first
    if prev_date != today_iso:
        ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
        archive_file = ARCHIVE_DIR / f"{prev_date}.json"
        if not archive_file.exists():
            archive_file.write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")

        issue_num = int(latest["meta"].get("issueNumber", 1)) + 1
        latest["meta"]["date"] = today_iso
        latest["meta"]["issueNumber"] = issue_num
        latest["meta"]["issueLabel"] = f"Vol. 27, Issue {issue_num:02d}"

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

    # 2. Every 8-hour cycle: refresh live verified briefs across National, World & Tech snapshots!
    latest["meta"]["updatedAt"] = now_bst.isoformat(timespec="seconds")
    latest["meta"]["lastUpdatedLabel"] = slot_label

    if nat_items:
        for idx, item in enumerate(nat_items[:3], start=1):
            key = f"p2-brief-{idx}"
            if key in latest["articles"]:
                apply_item(latest["articles"][key], item, date_label)

    if intl_items:
        intl_keys = ["p3-us-auto-ban", "p3-newyear-2027"]
        for key, item in zip(intl_keys, intl_items[:2]):
            if key in latest["articles"]:
                apply_item(latest["articles"][key], item, date_label)

    if cse_items:
        latest["p4TechSnapshot"] = [
            {"label": item["sourceName"], "text": item["title"]}
            for item in cse_items[:3]
        ]

    weather_8h = fetch_dhaka_weather_8h()
    if weather_8h:
        latest["weather"] = weather_8h

    latest_path.write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")

    # 3. Rebuild per-article SEO share pages, sitemap.xml, minified JS/CSS & versioned cache tokens
    subprocess.run([sys.executable, str(ROOT / "scripts" / "build_edition.py")], check=True)


if __name__ == "__main__":
    main()
