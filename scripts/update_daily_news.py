#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Automated 8-Hour Verified News, Photos & Weather Updater (v4.0)
Tier 1: Multi-source round-robin diversity, fuzzy near-duplicate removal, <pubDate>
        freshness sorting, og:image photo extraction, aspect-ratio filtering, lean
        skip-unchanged image updates, Special CSE Report auto-rotation.
Tier 2: Optional zero-hallucination Gen-Z Bangla-English Gemini API summarizer
        (when GEMINI_API_KEY is configured, with seamless RSS fallback).
Tier 3: Optional Cloudflare R2 media upload hook + strict post-build verification.
"""

import argparse
import datetime
import email.utils
import html as html_lib
import io
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    Image = None

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import genz_summarizer  # noqa: E402

DATA_DIR = ROOT / "data"
ARCHIVE_DIR = DATA_DIR / "archive"
IMAGES_DIR = ROOT / "images"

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
            "min_desc": 25,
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
    "special_cse": [
        {"name": "MIT Technology Review", "url": "https://www.technologyreview.com/feed/", "min_desc": 30},
        {"name": "IEEE Spectrum", "url": "https://spectrum.ieee.org/feeds/feed.rss", "min_desc": 30},
        {"name": "BBC Technology", "url": "https://feeds.bbci.co.uk/news/technology/rss.xml", "min_desc": 30},
    ],
}

ALLOWED_LINK_DOMAINS = {
    "bbc.com", "bbc.co.uk", "aljazeera.com", "technologyreview.com",
    "ieee.org", "bssnews.net", "prothomalo.com", "thedailystar.net",
    "reuters.com", "apnews.com", "theguardian.com", "cbc.ca",
}

ALLOWED_IMAGE_HOSTS = {
    "media.prothomalo.com", "ichef.bbci.co.uk", "i.guim.co.uk",
    "upload.wikimedia.org", "www.aljazeera.com", "aljazeera.com",
    "wp.technologyreview.com", "technologyreview.com",
    "spectrum.ieee.org", "tds-images.thedailystar.net",
}

# Bilingual named-person lookup -> official English Wikipedia page title for portrait fallback
NAMED_PEOPLE_WIKI = [
    (("তারেক রহমান", "tarique rahman"), "Tarique_Rahman"),
    (("মুহাম্মদ ইউনূস", "ড. ইউনূস", "muhammad yunus", "yunus"), "Muhammad_Yunus"),
    (("ডোনাল্ড ট্রাম্প", "ট্রাম্প", "donald trump", "trump"), "Donald_Trump"),
    (("নরেন্দ্র মোদি", "মোদি", "narendra modi", "modi"), "Narendra_Modi"),
    (("ভ্লাদিমির পুতিন", "পুতিন", "vladimir putin", "putin"), "Vladimir_Putin"),
    (("জেলেনস্কি", "zelensky", "zelenskyy"), "Volodymyr_Zelenskyy"),
    (("শি জিনপিং", "xi jinping"), "Xi_Jinping"),
    (("ইলন মাস্ক", "elon musk"), "Elon_Musk"),
    (("মার্ক জুকারবার্গ", "জুকারবার্গ", "zuckerberg"), "Mark_Zuckerberg"),
    (("জো বাইডেন", "বাইডেন", "joe biden", "biden"), "Joe_Biden"),
    (("ম্যাক্রোঁ", "emmanuel macron", "macron"), "Emmanuel_Macron"),
    (("কিয়ার স্টারমার", "স্টারমার", "keir starmer", "starmer"), "Keir_Starmer"),
    (("নেতানিয়াহু", "নেতানিয়াহু", "netanyahu"), "Benjamin_Netanyahu"),
    (("মির্জা ফখরুল", "mirza fakhrul"), "Mirza_Fakhrul_Islam_Alamgir"),
    (("খামেনি", "khamenei"), "Ali_Khamenei"),
    (("স্যাম অল্টম্যান", "sam altman"), "Sam_Altman"),
    (("সুন্দর পিচাই", "sundar pichai"), "Sundar_Pichai"),
    (("সত্য নাদেলা", "satya nadella"), "Satya_Nadella"),
    (("জেনসেন হুয়াং", "jensen huang"), "Jensen_Huang"),
    (("টিম কুক", "tim cook"), "Tim_Cook"),
]

BN_MONTHS = [
    "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
    "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
]
BN_DAYS = ["সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার", "রবিবার"]
BN_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")
STOPWORDS = {"the", "and", "for", "with", "from", "that", "this", "after", "over", "into", "says", "র", "এর", "ও", "এ", "থেকে", "নিয়ে", "করে"}


def to_bn(val) -> str:
    return str(val).translate(BN_DIGITS)


def strip_html(text: str) -> str:
    text = html_lib.unescape(text or "")
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def normalize_tokens(title: str) -> set:
    clean = re.sub(r"[^\w\u0980-\u09FF\s]", " ", (title or "").lower())
    return {w for w in clean.split() if len(w) > 1 and w not in STOPWORDS}


def is_near_duplicate(title: str, existing_titles: list) -> bool:
    """Reject exact or fuzzy near-duplicate headlines (e.g. 'পদ্মা ব্যাংক কীভাবে ডুবল' vs 'যেভাবে ডুবল')."""
    t_norm = re.sub(r"\s+", " ", (title or "").strip().lower())
    toks = normalize_tokens(title)
    for prev in existing_titles:
        if t_norm == re.sub(r"\s+", " ", prev.strip().lower()):
            return True
        prev_toks = normalize_tokens(prev)
        if not toks or not prev_toks:
            continue
        inter = len(toks & prev_toks)
        union = len(toks | prev_toks)
        smaller = min(len(toks), len(prev_toks))
        if (union and inter / union >= 0.45) or (smaller >= 3 and inter / smaller >= 0.65):
            return True
    return False


def is_verified_url(url: str) -> bool:
    try:
        host = (urllib.parse.urlparse(url).hostname or "").lower()
        return any(host == d or host.endswith("." + d) for d in ALLOWED_LINK_DOMAINS)
    except Exception:
        return False


def is_allowed_image_url(url: str) -> bool:
    try:
        u = urllib.parse.urlparse(url)
        host = (u.hostname or "").lower()
        path_low = (u.path or "").lower()
        if any(bad in path_low for bad in ("logo", "favicon", "default-share", "placeholder", "sprite")):
            return False
        return any(host == d or host.endswith("." + d) for d in ALLOWED_IMAGE_HOSTS)
    except Exception:
        return False


def parse_pub_timestamp(item_el) -> float:
    """Parse RFC-2822 or ISO-8601 publication date for freshness sorting (newest first)."""
    for tag in ("pubDate", "{http://purl.org/dc/elements/1.1/}date", "published", "updated"):
        raw = (item_el.findtext(tag) or "").strip()
        if not raw:
            continue
        try:
            dt = email.utils.parsedate_to_datetime(raw)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=datetime.timezone.utc)
            return dt.timestamp()
        except Exception:
            pass
        try:
            dt = datetime.datetime.fromisoformat(raw.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=datetime.timezone.utc)
            return dt.timestamp()
        except Exception:
            pass
    return 0.0


def upgrade_rss_image_url(url: str) -> str:
    if not url:
        return ""
    if "ichef.bbci.co.uk" in url:
        url = re.sub(r"/(?:240|320|400)/", "/976/", url)
    if "media.prothomalo.com" in url and "?w=" in url:
        url = url.split("?")[0]
    return url


def extract_rss_image(item_el) -> str:
    best = ""
    thumb = ""
    for el in item_el.iter():
        tag = el.tag.lower()
        u = (el.attrib.get("url") or el.attrib.get("href") or "").strip()
        if not u.startswith("http"):
            continue
        if tag.endswith("content") and (
            "image" in (el.attrib.get("medium", "") + el.attrib.get("type", "")).lower()
            or re.search(r"\.(jpe?g|png|webp)(\?|$)", u, re.I)
        ):
            best = u
        elif tag.endswith("enclosure") and "image" in (el.attrib.get("type", "")).lower():
            best = best or u
        elif tag.endswith("thumbnail"):
            thumb = thumb or u
    return upgrade_rss_image_url(best or thumb)


def fetch_article_og_image(article_url: str) -> str:
    """Tier-1 fallback: extract <meta property="og:image"> from verified article HTML
    when the RSS feed omits media tags (unlocks Al Jazeera & MIT Tech Review photos!)."""
    if not is_verified_url(article_url):
        return ""
    try:
        req = urllib.request.Request(
            article_url,
            headers={"User-Agent": "Mozilla/5.0 (compatible; RobirekhaVerifiedBot/4.0; +https://robirekha.pages.dev/)"},
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            head_chunk = resp.read(36_000).decode("utf-8", errors="ignore")
        patterns = [
            r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\'](https?://[^"\']+)["\']',
            r'<meta[^>]+content=["\'](https?://[^"\']+)["\'][^>]+property=["\']og:image["\']',
            r'<meta[^>]+name=["\']twitter:image["\'][^>]+content=["\'](https?://[^"\']+)["\']',
        ]
        for pat in patterns:
            m = re.search(pat, head_chunk, re.I)
            if m:
                candidate = upgrade_rss_image_url(html_lib.unescape(m.group(1).strip()))
                if is_allowed_image_url(candidate):
                    return candidate
    except Exception:
        pass
    return ""


def detect_person_wiki_title(text: str):
    low = (text or "").lower()
    for aliases, wiki_title in NAMED_PEOPLE_WIKI:
        for alias in aliases:
            if alias in low:
                return wiki_title
    return None


def fetch_wikipedia_portrait_url(wiki_title: str) -> str:
    if not wiki_title:
        return ""
    api_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(wiki_title)}"
    try:
        req = urllib.request.Request(
            api_url,
            headers={"User-Agent": "RobirekhaVerifiedBot/4.0 (https://robirekha.pages.dev/)"},
        )
        data = json.loads(urllib.request.urlopen(req, timeout=10).read().decode("utf-8"))
        orig = (data.get("originalimage") or {}).get("source") or ""
        thumb = (data.get("thumbnail") or {}).get("source") or ""
        candidate = thumb if thumb else orig
        if candidate and is_allowed_image_url(candidate):
            candidate = re.sub(r"/\d+px-", "/800px-", candidate)
            return candidate
    except Exception as exc:
        print(f"[warn] Wikipedia portrait lookup failed ({wiki_title}): {exc}", file=sys.stderr)
    return ""


def download_and_save_slot_photo(slot_base: str, item: dict, prefer_person: bool = False, unchanged: bool = False):
    """Download a verified editorial photo (RSS media -> og:image -> Wikipedia portrait),
    validate aspect ratio & resolution, and save optimized .jpg, .webp, and -sm.webp."""
    if Image is None or not item:
        return False, ""

    # Lean Git check: if story headline didn't change and optimized WebP already exists, skip re-encoding!
    if unchanged and (IMAGES_DIR / f"{slot_base}-sm.webp").exists() and (IMAGES_DIR / f"{slot_base}.webp").exists():
        print(f"  [photo] {slot_base} unchanged — skipped re-encode")
        return True, f"ছবি: {item.get('sourceName', 'Verified Source')}"

    text_blob = f"{item.get('title', '')} {item.get('desc', '')}"
    wiki_person = detect_person_wiki_title(text_blob)

    candidates = []
    rss_img = item.get("imageUrl") or ""
    if prefer_person and wiki_person:
        wiki_url = fetch_wikipedia_portrait_url(wiki_person)
        if wiki_url:
            candidates.append((wiki_url, f"প্রতিকৃতি: Wikimedia Commons ({wiki_person.replace('_', ' ')})"))

    if rss_img and is_allowed_image_url(rss_img):
        candidates.append((rss_img, f"ছবি: {item.get('sourceName', 'Verified Source')}"))
    else:
        og_img = fetch_article_og_image(item.get("link", ""))
        if og_img:
            candidates.append((og_img, f"ছবি: {item.get('sourceName', 'Verified Source')}"))

    if not prefer_person and wiki_person:
        wiki_url = fetch_wikipedia_portrait_url(wiki_person)
        if wiki_url:
            candidates.append((wiki_url, f"প্রতিকৃতি: Wikimedia Commons ({wiki_person.replace('_', ' ')})"))

    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; RobirekhaVerifiedBot/4.0; +https://robirekha.pages.dev/)",
        "Accept": "image/webp,image/jpeg,image/png,*/*;q=0.8",
    }

    for url, credit in candidates:
        try:
            req = urllib.request.Request(url, headers=headers)
            raw = urllib.request.urlopen(req, timeout=14).read()
            if len(raw) < 4500 or len(raw) > 12_000_000:
                continue
            im = Image.open(io.BytesIO(raw))
            w, h = im.size
            ratio = w / max(h, 1)
            # Reject tiny thumbnails and awkward tall screenshots / ultra-wide banners
            if w < 280 or h < 150 or ratio < 0.55 or ratio > 2.4:
                continue
            im = im.convert("RGB")

            IMAGES_DIR.mkdir(exist_ok=True)
            desk = im.copy()
            if desk.width > 960:
                desk.thumbnail((960, 960), Image.Resampling.LANCZOS)
            desk.save(IMAGES_DIR / f"{slot_base}.jpg", "JPEG", quality=82, optimize=True, progressive=True)
            desk.save(IMAGES_DIR / f"{slot_base}.webp", "WEBP", quality=72, method=6)

            mob = im.copy()
            if mob.width > 440:
                mob.thumbnail((440, 440), Image.Resampling.LANCZOS)
            mob.save(IMAGES_DIR / f"{slot_base}-sm.webp", "WEBP", quality=70, method=6)

            print(f"  [photo] {slot_base} <- {credit} ({desk.width}x{desk.height})")
            return True, credit
        except Exception as exc:
            print(f"[warn] Photo download skipped ({slot_base} <- {url[:60]}): {exc}", file=sys.stderr)

    return False, ""


def fetch_verified_rss(sources, limit=6, exclude_titles=None, max_age_hours=72):
    """Multi-source round-robin RSS fetcher with <pubDate> freshness sorting and
    fuzzy near-duplicate removal so every page blends multiple verified publications."""
    now_ts = datetime.datetime.now(datetime.timezone.utc).timestamp()
    min_fresh_ts = now_ts - max_age_hours * 3600
    headers = {"User-Agent": "RobirekhaVerifiedBot/4.0 (+https://robirekha.pages.dev/)"}

    per_source_buckets = []
    for src in sources:
        bucket = []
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
                if path_allow and not any(seg in link for seg in path_allow):
                    continue
                if min_desc and len(desc) < min_desc:
                    continue
                pub_ts = parse_pub_timestamp(item)
                bucket.append({
                    "title": title,
                    "desc": desc[:450],
                    "link": link,
                    "sourceName": src["name"],
                    "imageUrl": extract_rss_image(item),
                    "pubTs": pub_ts,
                })
            # Prefer fresh stories within max_age_hours, sorted newest-first
            fresh = [x for x in bucket if x["pubTs"] >= min_fresh_ts]
            ordered = sorted(fresh if fresh else bucket, key=lambda x: x["pubTs"], reverse=True)
            if ordered:
                per_source_buckets.append(ordered)
        except Exception as exc:
            print(f"[warn] Verified feed skipped ({src['url']}): {exc}", file=sys.stderr)

    # Round-robin across all verified sources with fuzzy near-duplicate protection
    chosen = []
    seen_titles = list(exclude_titles or [])
    cursors = [0] * len(per_source_buckets)
    while len(chosen) < limit:
        progressed = False
        for b_idx, bucket in enumerate(per_source_buckets):
            while cursors[b_idx] < len(bucket):
                cand = bucket[cursors[b_idx]]
                cursors[b_idx] += 1
                if is_near_duplicate(cand["title"], seen_titles):
                    continue
                seen_titles.append(cand["title"])
                chosen.append(cand)
                progressed = True
                break
            if len(chosen) >= limit:
                break
        if not progressed:
            break
    return chosen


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
    p2 = f"এই সংবাদটি {date_label} তারিখে যাচাইকৃত সংবাদমাধ্যম {source_name}-এর সর্বশেষ ফিড থেকে সংগৃহীত। বিস্তারিত জানতে উপরের '✓ Source ↗' লিঙ্কে ক্লিক করুন।"
    return [body, p2]


def apply_item(article: dict, item: dict, date_label: str, photo_slot: str = None, prefer_person: bool = False):
    prev_source_url = article.get("sourceUrl", "")
    prev_hl = article.get("headline", "")
    gemini_active = genz_summarizer.is_gemini_enabled()
    has_target_copy = (
        article.get("aiVersion") == "gemini-v1"
        if gemini_active
        else (genz_summarizer.is_mostly_bengali(prev_hl) and bool(re.search(r"[A-Za-z]{2,}", prev_hl)))
    )
    unchanged = bool(prev_source_url and prev_source_url == item.get("link") and has_target_copy)

    # Always adapt every verified story into Robirekha's signature Gen-Z Bangla-English mix!
    # (Uses Gemini 2.5 Flash if GEMINI_API_KEY is set, otherwise keyless Translate + Gen-Z Blend)
    ai_copy = genz_summarizer.summarize_verified_item(item, article.get("section", "News"), date_label) if not unchanged else None

    if ai_copy:
        article["headline"] = ai_copy["headline"]
        article["deck"] = ai_copy["deck"]
        article["paragraphs"] = ai_copy["paragraphs"]
        article["highlights"] = ai_copy["highlights"]
        if ai_copy.get("engine") == "gemini":
            article["aiVersion"] = "gemini-v1"
    elif not unchanged:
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

    if photo_slot and article.get("image"):
        ok, credit = download_and_save_slot_photo(
            photo_slot, item, prefer_person=prefer_person, unchanged=unchanged
        )
        if ok:
            article["caption"] = f"{article['headline'][:95]} • {credit}"
            article["imageAlt"] = article["headline"][:110]
        else:
            article["caption"] = f"ফাইল ছবি • সংবাদ সূত্র: {item['sourceName']} ({date_label})"
    elif article.get("image"):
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
        req = urllib.request.Request(url, headers={"User-Agent": "RobirekhaVerifiedBot/4.0"})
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

    # Tier 1: Multi-source round-robin + fuzzy near-duplicate filtering across ALL 4 pages!
    used_titles = []
    front_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["bd_front"], limit=5, exclude_titles=used_titles)
    used_titles.extend(x["title"] for x in front_items)

    nat_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["national"], limit=6, exclude_titles=used_titles)
    used_titles.extend(x["title"] for x in nat_items)

    intl_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["international"], limit=5, exclude_titles=used_titles)
    used_titles.extend(x["title"] for x in intl_items)

    cse_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["cse"], limit=5, exclude_titles=used_titles)
    used_titles.extend(x["title"] for x in cse_items)

    special_items = fetch_verified_rss(VERIFIED_RSS_ALLOWLIST["special_cse"], limit=1, exclude_titles=used_titles)

    print(f"Now (BST): {now_bst.isoformat(timespec='seconds')} | {slot_label} | Gen-Z AI: {genz_summarizer.is_enabled()}")
    print(
        f"Verified items -> front={len(front_items)}, national={len(nat_items)}, "
        f"intl={len(intl_items)}, cse={len(cse_items)}, special={len(special_items)}"
    )
    for group, arr in [
        ("front", front_items),
        ("national", nat_items),
        ("international", intl_items),
        ("cse", cse_items),
        ("special", special_items),
    ]:
        for x in arr:
            img_flag = "IMG" if x.get("imageUrl") else "OG?"
            print(f"  [{group}|{img_flag}] {x['sourceName']} -> {x['title'][:66]}")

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

    # 2. Every 8-hour cycle: refresh ALL 4 PAGES + SPECIAL REPORT + MATCHING PHOTOS!
    latest["meta"]["updatedAt"] = now_bst.isoformat(timespec="seconds")
    latest["meta"]["lastUpdatedLabel"] = slot_label

    p1_slots = [
        ("p1-lead-unity", "p1_hero"),
        ("p1-border-diplomacy", None),
        ("p1-parliament-bill", None),
        ("p1-parliament-watch", None),
        ("p1-election-mandate", None),
    ]
    for (key, photo_slot), item in zip(p1_slots, front_items):
        if key in latest["articles"]:
            apply_item(latest["articles"][key], item, date_label, photo_slot=photo_slot)

    # Auto-rotate Page 1 Right-Column Special CSE Deep-Dive Report!
    if special_items and "p1-special-cse" in latest["articles"]:
        apply_item(latest["articles"]["p1-special-cse"], special_items[0], date_label, photo_slot="p1_interview")

    p2_slots = [
        ("p2-trillion-roadmap", "p2_national_lead"),
        ("p2-gas-wells", "p2_national_energy"),
        ("p2-waste-energy", None),
        ("p2-brief-1", None),
        ("p2-brief-2", None),
        ("p2-brief-3", None),
    ]
    for (key, photo_slot), item in zip(p2_slots, nat_items):
        if key in latest["articles"]:
            apply_item(latest["articles"][key], item, date_label, photo_slot=photo_slot)

    p3_slots = [
        ("p3-russia-ukraine", "p3_intl_lead"),
        ("p3-cuba-us", None),
        ("p3-kashmir-snow", "p3_intl_winter"),
        ("p3-us-auto-ban", None),
        ("p3-newyear-2027", None),
    ]
    for (key, photo_slot), item in zip(p3_slots, intl_items):
        if key in latest["articles"]:
            apply_item(latest["articles"][key], item, date_label, photo_slot=photo_slot)
    if intl_items:
        latest["p3WorldSnapshot"] = [
            {"label": item["sourceName"], "text": genz_summarizer.adapt_headline_to_genz(item["title"])}
            for item in intl_items[:3]
        ]

    p4_slots = [
        ("p4-agentic-quantum", "p4_cse_ai"),
        ("p4-bd-cse-career", "p4_cse_bd"),
        ("p4-cyber-hardware", None),
    ]
    for (key, photo_slot), item in zip(p4_slots, cse_items):
        if key in latest["articles"]:
            apply_item(latest["articles"][key], item, date_label, photo_slot=photo_slot)
    if cse_items:
        latest["p4TechSnapshot"] = [
            {"label": item["sourceName"], "text": genz_summarizer.adapt_headline_to_genz(item["title"])}
            for item in cse_items[:3]
        ]

    # Sync Page 1 Skybox 4 Cards + Left/Right Promo Photos (distinct sources/people!)
    sky = latest.get("skybox") or {}
    cards = sky.get("cards") or []
    if len(cards) >= 4:
        if nat_items:
            cards[0]["title"] = short_card_title(latest["articles"]["p2-trillion-roadmap"]["headline"])
        if intl_items:
            cards[1]["title"] = short_card_title(latest["articles"]["p3-russia-ukraine"]["headline"])
        if cse_items:
            cards[2]["title"] = short_card_title(latest["articles"]["p4-agentic-quantum"]["headline"])
        if len(front_items) >= 2:
            cards[3]["title"] = short_card_title(latest["articles"]["p1-border-diplomacy"]["headline"])
            cards[3]["section"] = "Front Page"
            cards[3]["pageRef"] = "১"
            cards[3]["openArticle"] = "p1-border-diplomacy"

    all_fresh = front_items + intl_items + nat_items + cse_items
    person_item = next((x for x in all_fresh if detect_person_wiki_title(f"{x['title']} {x['desc']}")), None)
    left_candidate = person_item or (front_items[1] if len(front_items) >= 2 else (front_items[0] if front_items else None))
    if left_candidate and sky.get("leftPhoto"):
        ok_l, cred_l = download_and_save_slot_photo("p1_promo_left", left_candidate, prefer_person=bool(person_item))
        if ok_l:
            sky["leftPhoto"]["alt"] = left_candidate["title"][:90]
            sky["leftPhoto"]["title"] = f"{left_candidate['title'][:90]} ({cred_l})"

    left_person = detect_person_wiki_title(f"{left_candidate['title']} {left_candidate['desc']}") if left_candidate else None
    right_pool = [
        x for x in (cse_items + intl_items)
        if x is not left_candidate and (not left_person or detect_person_wiki_title(f"{x['title']} {x['desc']}") != left_person)
    ]
    right_candidate = right_pool[0] if right_pool else (cse_items[0] if cse_items else None)
    if right_candidate and sky.get("rightPhoto"):
        ok_r, cred_r = download_and_save_slot_photo("p1_promo_right", right_candidate, prefer_person=False)
        if ok_r:
            sky["rightPhoto"]["alt"] = right_candidate["title"][:90]
            sky["rightPhoto"]["title"] = f"{right_candidate['title'][:90]} ({cred_r})"

    # Refresh live 8-hour Dhaka Weather synced to active Morning/Afternoon/Night BST slot
    weather_8h = fetch_dhaka_weather_8h()
    if weather_8h:
        latest["weather"] = weather_8h

    latest_path.write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")

    # 3. Rebuild per-article SEO share pages, sitemap.xml, minified JS/CSS & versioned cache tokens
    subprocess.run([sys.executable, str(ROOT / "scripts" / "build_edition.py")], check=True)

    # 4. Tier 3 optional R2 upload hook (runs cleanly only if R2_* env vars are configured)
    if os.environ.get("R2_BUCKET") and os.environ.get("R2_ENDPOINT"):
        subprocess.run([sys.executable, str(ROOT / "scripts" / "r2_sync.py")], check=True)


if __name__ == "__main__":
    main()
