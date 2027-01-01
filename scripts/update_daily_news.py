#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Automated 8-Hour Verified News & Weather Updater
Runs automatically on GitHub Actions every 8 hours (06:00 AM, 02:00 PM, 10:00 PM BST).
Refreshes Front Page (Page 1), National (Page 2), International (Page 3),
CSE & Tech (Page 4), Top Highlights cards, and 8-hour Dhaka Weather —
strictly from official public broadcasters and Tier-1 verified publications.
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
    "bd_front": [
        {
            "name": "প্রথম আলো",
            "url": "https://www.prothomalo.com/feed/",
            "path_allow": ("/bangladesh/", "/politics/"),
            "min_desc": 40,
        },
        {
            "name": "বিবিসি নিউজ বাংলা",
            "url": "https://feeds.bbci.co.uk/bengali/rss.xml",
            "min_desc": 20,
        },
    ],
    "national": [
        {
            "name": "প্রথম আলো",
            "url": "https://www.prothomalo.com/feed/",
            "path_allow": ("/business/", "/bangladesh/"),
            "min_desc": 20,
        },
        {
            "name": "বিবিসি নিউজ বাংলা",
            "url": "https://feeds.bbci.co.uk/bengali/rss.xml",
            "min_desc": 20,
        },
    ],
    "international": [
        {"name": "BBC World News", "url": "https://feeds.bbci.co.uk/news/world/rss.xml", "min_desc": 20},
        {"name": "Al Jazeera", "url": "https://www.aljazeera.com/xml/rss/all.xml", "min_desc": 20},
        {"name": "The Guardian", "url": "https://www.theguardian.com/world/rss", "min_desc": 20},
    ],
    "cse": [
        {"name": "BBC Technology", "url": "https://feeds.bbci.co.uk/news/technology/rss.xml", "min_desc": 20},
        {"name": "MIT Technology Review", "url": "https://www.technologyreview.com/feed/", "min_desc": 20},
        {"name": "IEEE Spectrum", "url": "https://spectrum.ieee.org/feeds/feed.rss", "min_desc": 20},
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


def fetch_verified_rss(sources, limit=6, exclude_titles=None):
    items = []
    seen_titles = set(exclude_titles or ())
    headers = {"User-Agent": "RobirekhaVerifiedBot/3.1 (+https://robirekha.pages.dev/)"}
    for src in sources:
        try:
            req = urllib.request.Request(src["url"], headers=headers)
            with urllib.request.urlopen(req, timeout=14) as resp:
                xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)
            path_allow = src.get("path_allow")
            min_desc = src.get("min_desc", 0)
            for item in root.findall(".//item"):
                title = strip_html(item.findtext("title") or "")
                desc = strip_html(item.findtext("description") or "")
                link = (item.findtext("link") or "").strip()
                if not (title and link and is_verified_url(link)):
                    continue
                if title in seen_titles:
                    continue
                if path_allow and not any(seg in link for seg in path_allow):
                    continue
                if min_desc and len(desc) < min_desc:
                    continue
                seen_titles.add(title)
                items.append({
                    "title": title,
                    "desc": desc[:420],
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
    if 6 <= h < 14:
        period = "Morning"
    elif 14 <= h < 22:
        period = "Afternoon"
    else:
        period = "Night"
    h12 = h % 12 or 12
    ampm = "AM" if h < 12 else "PM"
    return f"{period} Update • {h12}:{m:02d} {ampm} BST"


def split_paragraphs(desc: str, title: str, source_name: str, date_label: str):
    body = desc if desc else title
    sentences = [s.strip() for s in re.split(r"(?<=[।.!?])\s+", body) if s.strip()]
    if len(sentences) >= 2:
        mid = max(1, len(sentences) // 2)
        p1 = " ".join(sentences[:mid])
        p2 = " ".join(sentences[mid:])
        p3 = f"বিস্তারিত পূর্ণাঙ্গ প্রতিবেদনটি সরাসরি যাচাইকৃত মূল সূত্র {source_name}-এ ({date_label}) প্রকাশিত হয়েছে। উপরের '✓ Source ↗' লিঙ্কে ক্লিক করে মূল প্রতিবেদন পড়ুন।"
        return [p1, p2, p3]
    p2 = f"এই সংবাদটি {date_label} তারিখে যাচাইকৃত আন্তর্জাতিক/জাতীয় সংবাদমাধ্যম {source_name}-এর সর্বশেষ ফিড থেকে সংগৃহীত। বিস্তারিত জানতে উপরের '✓ Source ↗' লিঙ্কে ক্লিক করুন।"
    return [body, p2]


def apply_item(article: dict, item: dict, date_label: str):
    article["headline"] = item["title"]
    body = item["desc"] if item["desc"] else item["title"]
    article["deck"] = body[:220] + ("…" if len(body) > 220 else "")
    article["paragraphs"] = split_paragraphs(body, item["title"], item["sourceName"], date_label)
    article["highlights"] = [
        f"Verified Source: {item['sourceName']} ({date_label})",
        body[:160] + ("…" if len(body) > 160 else ""),
    ]
    article["sourceName"] = item["sourceName"]
    article["sourceUrl"] = item["link"]
    article["byline"] = f"Source: {item['sourceName']}"
    article["date"] = date_label
    if article.get("image"):
        article["caption"] = f"ফাইল ছবি • সংবাদ সূত্র: {item['sourceName']} ({date_label})"


def short_card_title(title: str, max_len: int = 72) -> str:
    return title if len(title) <= max_len else title[: max_len - 1].rstrip() + "…"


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
        req = urllib.request.Request(url, headers={"User-Agent": "RobirekhaVerifiedBot/3.1"})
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

    # Fetch deduplicated verified feeds for all 4 pages
    used_titles = set()
    front_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["bd_front"], limit=5, exclude_titles=used_titles)
    used_titles.update(x["title"] for x in front_items)

    nat_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["national"], limit=6, exclude_titles=used_titles)
    used_titles.update(x["title"] for x in nat_items)

    intl_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["international"], limit=5, exclude_titles=used_titles)
    used_titles.update(x["title"] for x in intl_items)

    cse_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["cse"], limit=5, exclude_titles=used_titles)

    print(f"Now (BST): {now_bst.isoformat(timespec='seconds')} | {slot_label}")
    print(f"Verified items -> front={len(front_items)}, national={len(nat_items)}, intl={len(intl_items)}, cse={len(cse_items)}")
    for group, arr in [("front", front_items), ("national", nat_items), ("international", intl_items), ("cse", cse_items)]:
        for x in arr:
            print(f"  [{group}] {x['sourceName']} -> {x['title'][:72]}")

    if args.dry_run:
        return

    if not (front_items or nat_items or intl_items or cse_items):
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

    # 2. Every 8-hour cycle: refresh ALL 4 PAGES (Front Page, National, World & CSE/Tech)!
    latest["meta"]["updatedAt"] = now_bst.isoformat(timespec="seconds")
    latest["meta"]["lastUpdatedLabel"] = slot_label

    # Page 1: Front Page headlines (Hero + Left Column + Center Bottom Sub-stories)
    p1_keys = [
        "p1-lead-unity",
        "p1-border-diplomacy",
        "p1-parliament-bill",
        "p1-parliament-watch",
        "p1-election-mandate",
    ]
    for key, item in zip(p1_keys, front_items):
        if key in latest["articles"]:
            apply_item(latest["articles"][key], item, date_label)

    # Page 2: National Lead, Sub-stories & National Briefs
    p2_keys = [
        "p2-trillion-roadmap",
        "p2-gas-wells",
        "p2-waste-energy",
        "p2-brief-1",
        "p2-brief-2",
        "p2-brief-3",
    ]
    for key, item in zip(p2_keys, nat_items):
        if key in latest["articles"]:
            apply_item(latest["articles"][key], item, date_label)

    # Page 3: International Lead, Sub-stories & World Snapshot
    p3_keys = [
        "p3-russia-ukraine",
        "p3-cuba-us",
        "p3-kashmir-snow",
        "p3-us-auto-ban",
        "p3-newyear-2027",
    ]
    for key, item in zip(p3_keys, intl_items):
        if key in latest["articles"]:
            apply_item(latest["articles"][key], item, date_label)
    if intl_items:
        latest["p3WorldSnapshot"] = [
            {"label": item["sourceName"], "text": item["title"]}
            for item in intl_items[:3]
        ]

    # Page 4: CSE & Technology Lead, Sub-stories & Tech Snapshot
    p4_keys = [
        "p4-agentic-quantum",
        "p4-bd-cse-career",
        "p4-cyber-hardware",
    ]
    for key, item in zip(p4_keys, cse_items):
        if key in latest["articles"]:
            apply_item(latest["articles"][key], item, date_label)
    if cse_items:
        latest["p4TechSnapshot"] = [
            {"label": item["sourceName"], "text": item["title"]}
            for item in cse_items[:3]
        ]

    # Sync Page 1 Top Highlights (Skybox 4 cards) to latest stories across all 4 pages!
    cards = latest.get("skybox", {}).get("cards") or []
    if len(cards) >= 4:
        if nat_items:
            cards[0]["title"] = short_card_title(nat_items[0]["title"])
        if intl_items:
            cards[1]["title"] = short_card_title(intl_items[0]["title"])
        if cse_items:
            cards[2]["title"] = short_card_title(cse_items[0]["title"])
        if len(front_items) >= 2:
            cards[3]["title"] = short_card_title(front_items[1]["title"])
            cards[3]["section"] = "Front Page"
            cards[3]["pageRef"] = "১"
            cards[3]["openArticle"] = "p1-border-diplomacy"

    # Refresh live 8-hour Dhaka Weather synced to active Morning/Afternoon/Night BST slot
    weather_8h = fetch_dhaka_weather_8h()
    if weather_8h:
        latest["weather"] = weather_8h

    latest_path.write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")

    # 3. Rebuild per-article SEO share pages, sitemap.xml, minified JS/CSS & versioned cache tokens
    subprocess.run([sys.executable, str(ROOT / "scripts" / "build_edition.py")], check=True)


if __name__ == "__main__":
    main()
