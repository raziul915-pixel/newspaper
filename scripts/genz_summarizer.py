#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Always-On Gen-Z Bangla-English Editorial Engine
Layer 1: Gemini 2.5 Flash API when GEMINI_API_KEY is configured in GitHub Secrets.
Layer 2: Free, keyless, zero-hallucination Translate + Suffix-Safe Bangla-English
         Gen-Z Blend — ensures EVERY story on all 4 pages (Bangla AND English feeds)
         reads in Robirekha's signature Gen-Z Bangla-English voice automatically!
"""

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

_RESOLVED_MODEL = None


def _resolve_gemini_model(api_key: str) -> str:
    """Auto-discover the best active Gemini Flash model from Google's live /v1beta/models
    endpoint so model version renames/retirements never cause HTTP 404."""
    global _RESOLVED_MODEL
    if _RESOLVED_MODEL:
        return _RESOLVED_MODEL

    env_model = os.environ.get("GEMINI_MODEL", "").strip()
    if env_model:
        _RESOLVED_MODEL = env_model
        return _RESOLVED_MODEL

    preferred = [
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-flash-latest",
        "gemini-3-flash-preview",
        "gemini-3.0-flash",
        "gemini-2.0-flash",
        "gemini-2.0-flash-lite",
    ]
    try:
        req = urllib.request.Request(
            f"https://generativelanguage.googleapis.com/v1beta/models?key={api_key}",
            headers={"Accept": "application/json"},
        )
        data = json.loads(urllib.request.urlopen(req, timeout=12).read().decode("utf-8"))
        available = [
            (m.get("name") or "").replace("models/", "")
            for m in (data.get("models") or [])
            if "generateContent" in (m.get("supportedGenerationMethods") or [])
        ]
        for cand in preferred:
            if cand in available:
                _RESOLVED_MODEL = cand
                print(f"[info] Auto-selected live Gemini model: {_RESOLVED_MODEL}", file=sys.stderr)
                return _RESOLVED_MODEL
        flash_any = [m for m in available if "flash" in m.lower() and "tts" not in m.lower() and "image" not in m.lower() and "audio" not in m.lower()]
        if flash_any:
            _RESOLVED_MODEL = flash_any[0]
            print(f"[info] Auto-selected live Gemini model: {_RESOLVED_MODEL}", file=sys.stderr)
            return _RESOLVED_MODEL
        if available:
            _RESOLVED_MODEL = available[0]
            print(f"[info] Auto-selected live Gemini model: {_RESOLVED_MODEL}", file=sys.stderr)
            return _RESOLVED_MODEL
    except Exception as exc:
        print(f"[warn] Gemini model discovery skipped: {exc}", file=sys.stderr)

    _RESOLVED_MODEL = "gemini-flash-latest"
    return _RESOLVED_MODEL

SYSTEM_PROMPT = (
    "You are an editorial copywriter for Robirekha (রবিরেখা), a verified Bangladeshi digital newspaper "
    "written in a natural, crisp Bangla-English mix that Gen-Z readers in Bangladesh love.\n"
    "STRICT AUTHENTICITY RULES:\n"
    "1. Use ONLY facts explicitly stated in the provided verified title and summary.\n"
    "2. NEVER invent quotes, numbers, dates, locations, or claims not in the source text.\n"
    "3. Keep Bangla sentences natural with common English terms (e.g., Economy, Tech, Parliament, AI, Tariff).\n"
    "4. Return strict JSON with keys:\n"
    '   - "headline": punchy Bangla-English headline (max 95 chars)\n'
    '   - "deck": 1-sentence crisp summary (max 190 chars)\n'
    '   - "paragraphs": array of 2-3 short, factual paragraphs in Bangla-English mix\n'
    '   - "highlights": array of 2-3 ultra-short bullet takeaways (max 110 chars each)\n'
)

# Suffix-safe Bangla -> Gen-Z Bangla-English vocabulary pairs (longest matched first!)
# Every inflected form uses clean Bangladeshi Gen-Z hyphenation (e.g., "Market-এ", "AI-এর", "Law-তে")
GENZ_EXACT_SWAPS = [
    # Inflected forms first (prevents dangling Bengali vowel signs!)
    ("সাইবার-আক্রমণের", "Cyber-Attack-এর"), ("সাইবার আক্রমণের", "Cyber-Attack-এর"),
    ("সাইবার হামলার", "Cyber-Attack-এর"), ("সাইবার-আক্রমণ", "Cyber-Attack"),
    ("সাইবার আক্রমণ", "Cyber-Attack"), ("সাইবার হামলা", "Cyber-Attack"),
    ("সাইবার নিরাপত্তা", "Cybersecurity"),
    ("কৃত্রিম বুদ্ধিমত্তার", "AI-এর"), ("কৃত্রিম বুদ্ধিমত্তা", "AI"),
    ("কম্পিউটার বিজ্ঞানের", "Computer Science-এর"), ("কম্পিউটার বিজ্ঞান", "Computer Science"),
    ("কম্পিউটার সায়েন্সকে", "Computer Science-কে"), ("কম্পিউটার সায়েন্স", "Computer Science"),
    ("বেসিক কম্পিউটার", "Basic Computer"), ("ইঞ্জিনিয়ার", "Engineer"),
    ("ফ্যামিলি বোর্ড গেমে", "Family Board Game-এ"), ("বোর্ড গেমের", "Board Game-এর"),
    ("বোর্ড গেমে", "Board Game-এ"), ("বোর্ড গেম", "Board Game"),
    ("শক্তি ঋণের", "Energy Debt-এর"), ("শক্তি ঋণ", "Energy Debt"),
    ("সিটিজেনস অ্যাডভাইস", "Citizens Advice"), ("টর্নেডো", "Tornado"),
    ("এলএ-তে", "LA-তে"), ("নববর্ষ", "New Year"), ("রেকর্ড সংখ্যা", "Record Number"),
    ("এমপি", "MP"), ("বিএনপির", "BNP-র"), ("বিএনপি", "BNP"),
    ("নিউরাল ইমপ্ল্যান্ট", "Neural Implant"), ("পরিচ্ছন্ন শিপিংয়ের", "Clean Shipping-এর"),
    ("পরিচ্ছন্ন শিপিং", "Clean Shipping"), ("ক্লিন শিপিং", "Clean Shipping"),
    ("জলবায়ু পরিবর্তনের", "Climate Change-এর"), ("জলবায়ু পরিবর্তন", "Climate Change"),
    ("জলবায়ুর", "Climate-এর"), ("জলবায়ু", "Climate"),
    ("জ্বালানি ঋণের", "Energy Debt-এর"), ("জ্বালানি ঋণ", "Energy Debt"),
    ("জ্বালানির", "Energy-র"), ("জ্বালানি", "Energy"),
    ("শিশু নিরাপত্তার", "Child Safety-র"), ("শিশু নিরাপত্তা", "Child Safety"),
    ("বাণিজ্য যুদ্ধের", "Trade War-এর"), ("বাণিজ্য যুদ্ধে", "Trade War-এ"), ("বাণিজ্য যুদ্ধ", "Trade War"),
    ("মার্কিন বাজারে", "US Market-এ"), ("মার্কিন বাজার", "US Market"),
    ("চীনা গাড়ি", "Chinese Cars"), ("অটো শুল্ক", "Auto Tariff"),
    ("বোর্ড গেমের", "Board Game-এর"), ("বোর্ড গেম", "Board Game"),
    ("সুপারমার্কেট", "Supermarket"), ("সফটওয়্যার", "Software"), ("হার্ডওয়্যার", "Hardware"),
    ("প্রযুক্তির", "Tech-এর"), ("প্রযুক্তিতে", "Tech-এ"), ("প্রযুক্তি", "Tech"),
    ("ডোনাল্ড ট্রাম্পের", "Trump-এর"), ("ডোনাল্ড ট্রাম্প", "Donald Trump"),
    ("ট্রাম্পের", "Trump-এর"), ("ট্রাম্প", "Trump"),
    ("মার্কিন যুক্তরাষ্ট্রের", "US-এর"), ("মার্কিন যুক্তরাষ্ট্র", "US"),
    ("যুক্তরাষ্ট্রের", "US-এর"), ("যুক্তরাষ্ট্রে", "US-এ"), ("যুক্তরাষ্ট্র", "US"),
    ("কানাডার", "Canada-র"), ("কানাডায়", "Canada-য়"), ("কানাডা", "Canada"),
    ("কিউবার", "Cuba-র"), ("কিউবায়", "Cuba-য়"), ("কিউবা", "Cuba"),
    ("ক্যালিফোর্নিয়ার", "California-র"), ("ক্যালিফোর্নিয়া", "California"),
    ("লস অ্যাঞ্জেলেসে", "LA-তে"), ("লস অ্যাঞ্জেলেস", "LA"),
    ("কোপেনহেগেন", "Copenhagen"), ("অস্ট্রেলিয়ান", "Australian"), ("অস্ট্রেলিয়ার", "Australia-র"),
    ("গুগলের", "Google-এর"), ("গুগল", "Google"),
    ("মেটা এআই", "Meta AI"), ("মেটার", "Meta-র"), ("মেটা", "Meta"),
    ("স্ন্যাপচ্যাটের", "Snapchat-এর"), ("স্ন্যাপচ্যাট", "Snapchat"),
    ("উলওয়ার্থস", "Woolworths"), ("উলওয়ার্থ", "Woolworths"),
    ("নেতানিয়াহুর", "Netanyahu-র"), ("নেতানিয়াহুর", "Netanyahu-র"),
    ("নেতানিয়াহু", "Netanyahu"), ("নেতানিয়াহু", "Netanyahu"),
    ("নরেন্দ্র মোদি", "Modi"), ("মোদির", "Modi-র"), ("পুতিনের", "Putin-এর"), ("পুতিন", "Putin"),
    ("জেলেনস্কির", "Zelenskyy-র"), ("জেলেনস্কি", "Zelenskyy"),
    ("বাইডেনের", "Biden-এর"), ("বাইডেন", "Biden"),
    ("ইলন মাস্ক", "Elon Musk"), ("জুকারবার্গ", "Zuckerberg"),
    # Bangladesh Gen-Z Everyday News Mix
    ("সংসদ সদস্য", "MP"), ("জাতীয় সংসদে", "Parliament-এ"), ("জাতীয় সংসদ", "Parliament"),
    ("প্রধানমন্ত্রীর", "PM-এর"), ("প্রধানমন্ত্রী", "PM"),
    ("সরকারের", "Government-এর"), ("সরকারে", "Government-এ"), ("সরকার", "Government"),
    ("অর্থনীতির", "Economy-র"), ("অর্থনীতিতে", "Economy-তে"), ("অর্থনীতি", "Economy"),
    ("রাজনীতির", "Politics-এর"), ("রাজনীতিতে", "Politics-এ"), ("রাজনীতি", "Politics"),
    ("বিশ্ববিদ্যালয়ের", "University-র"), ("বিশ্ববিদ্যালয়ের", "University-র"),
    ("বিশ্ববিদ্যালয়", "University"), ("বিশ্ববিদ্যালয়", "University"),
    ("ভর্তি পরীক্ষার", "Admission Test-এর"), ("ভর্তি পরীক্ষা", "Admission Test"),
    ("করোনার টিকা", "Corona Vaccine"), ("করোনা", "Corona"), ("টিকার", "Vaccine-এর"), ("টিকা", "Vaccine"),
    ("দোকানপাট", "Shop-Market"), ("যানবাহনের", "Transport-এর"), ("যানবাহন", "Transport"),
    ("যানজটের", "Traffic Jam-এর"), ("যানজট", "Traffic Jam"),
    ("সংঘর্ষের", "Clash-এর"), ("সংঘর্ষে", "Clash-এ"), ("সংঘর্ষ", "Clash"),
    ("বিপর্যয়ের", "Disaster-এর"), ("বিপর্যয়ের", "Disaster-এর"),
    ("বিপর্যয়", "Disaster"), ("বিপর্যয়", "Disaster"),
    ("অভিযানের", "Operation-এর"), ("অভিযানে", "Operation-এ"), ("অভিযান", "Operation"),
    ("নির্বাচনের", "Election-এর"), ("নির্বাচনে", "Election-এ"), ("নির্বাচন", "Election"),
    ("আদালতের", "Court-এর"), ("আদালতে", "Court-এ"), ("আদালত", "Court"),
    ("পুলিশের", "Police-এর"), ("পুলিশ", "Police"),
    ("ব্যাংকের", "Bank-এর"), ("ব্যাংকে", "Bank-এ"), ("ব্যাংক", "Bank"),
    ("বাজারের", "Market-এর"), ("বাজারে", "Market-এ"), ("বাজার", "Market"),
    ("শুল্কের", "Tariff-এর"), ("শুল্ক", "Tariff"),
    ("আইনে", "Law-তে"), ("আইনের", "Law-এর"), ("আইন", "Law"),
    ("নিষিদ্ধ", "Ban"), ("হামলার", "Attack-এর"), ("হামলায়", "Attack-এ"), ("হামলা", "Attack"),
    ("বহিষ্কার", "Suspend"), ("চুক্তির", "Deal-এর"), ("চুক্তি", "Deal"),
    ("প্রকল্পের", "Project-এর"), ("প্রকল্প", "Project"),
    ("ডেটার", "Data-র"), ("ডেটা", "Data"), ("ডাটা", "Data"),
    ("কোডের", "Code-এর"), ("কোড", "Code"), ("হ্যাকিং", "Hacking"), ("হ্যাক", "Hack"),
    ("অনলাইনে", "Online-এ"), ("অনলাইন", "Online"), ("ডিজিটাল", "Digital"),
    ("ইন্টারনেট", "Internet"), ("স্মার্টফোন", "Smartphone"), ("অ্যাপ", "App"),
    ("ডলারের", "Dollar-এর"), ("ডলার", "Dollar"), ("কোটি টাকা", "Crore Taka"),
]

# Pre-compile boundary-safe regexes so a Bangla word never matches mid-word or leaves a dangling vowel kar
_COMPILED_SWAPS = [
    (
        re.compile(r"(?<![\u0980-\u09FF])" + re.escape(bn) + r"(?![\u0980-\u09FF])"),
        en,
    )
    for bn, en in sorted(GENZ_EXACT_SWAPS, key=lambda x: len(x[0]), reverse=True)
]


def is_gemini_enabled() -> bool:
    return bool(os.environ.get("GEMINI_API_KEY", "").strip())


def is_enabled() -> bool:
    """Always True: uses Gemini when GEMINI_API_KEY is set, otherwise keyless Gen-Z Bangla-English engine."""
    return True


def is_mostly_bengali(text: str) -> bool:
    if not text:
        return False
    bn_chars = sum(1 for ch in text if "\u0980" <= ch <= "\u09FF")
    alpha_chars = sum(1 for ch in text if ch.isalpha())
    return alpha_chars > 0 and (bn_chars / alpha_chars) >= 0.30


def translate_en_to_bn(text: str) -> str:
    """Free keyless Google Translate endpoint (literal factual translation, zero hallucination)."""
    clean = re.sub(r"\s+", " ", (text or "")).strip()
    if not clean or is_mostly_bengali(clean):
        return clean
    try:
        url = (
            "https://translate.googleapis.com/translate_a/single"
            "?client=gtx&sl=en&tl=bn&dt=t&q=" + urllib.parse.quote(clean[:900])
        )
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        data = json.loads(urllib.request.urlopen(req, timeout=10).read().decode("utf-8"))
        out = "".join(seg[0] for seg in (data[0] or []) if seg and seg[0])
        return re.sub(r"\s+", " ", out).strip() or clean
    except Exception as exc:
        print(f"[warn] Keyless EN->BN translate skipped: {exc}", file=sys.stderr)
        return clean


def apply_genz_mix(text: str) -> str:
    """Blend natural Bangladeshi Gen-Z English keywords cleanly into Bangla text."""
    out = re.sub(r"\s+", " ", (text or "")).strip()
    for pat, en in _COMPILED_SWAPS:
        out = pat.sub(en, out)
    # Clean spacing around punctuation
    out = re.sub(r"\s+([,।?!:;])", r"\1", out)
    return re.sub(r"\s+", " ", out).strip()


def adapt_headline_to_genz(title: str) -> str:
    """Convert any Bangla or English headline into crisp Gen-Z Bangla-English mix."""
    bn = title if is_mostly_bengali(title) else translate_en_to_bn(title)
    return apply_genz_mix(bn)


def _summarize_with_gemini(item: dict, section_hint: str, date_label: str):
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    user_prompt = (
        f"Section: {section_hint}\n"
        f"Verified Source: {item.get('sourceName', 'Verified News')}\n"
        f"Date: {date_label}\n"
        f"Original Title: {item.get('title', '')}\n"
        f"Original Verified Summary: {item.get('desc', '')}\n"
        "Rewrite faithfully into Robirekha's crisp Gen-Z Bangla-English JSON format."
    )

    model_name = _resolve_gemini_model(api_key)
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
    gen_cfg = {
        "temperature": 0.25,
        "maxOutputTokens": 900,
        "responseMimeType": "application/json",
    }
    if "2.5" in model_name or "3" in model_name:
        gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}

    payload = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": gen_cfg,
    }

    for attempt in range(2):
        try:
            time.sleep(2.2 if attempt == 0 else 8.0)
            req = urllib.request.Request(
                f"{endpoint}?key={api_key}",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            raw = json.loads(urllib.request.urlopen(req, timeout=18).read().decode("utf-8"))
            text = (
                raw.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
                .strip()
            )
            parsed = json.loads(text)
            headline = str(parsed.get("headline", "")).strip()
            deck = str(parsed.get("deck", "")).strip()
            paragraphs = [str(p).strip() for p in (parsed.get("paragraphs") or []) if str(p).strip()]
            highlights = [str(h).strip() for h in (parsed.get("highlights") or []) if str(h).strip()]
            if not headline or not paragraphs:
                return None
            return {
                "headline": headline[:120],
                "deck": (deck or paragraphs[0])[:220],
                "paragraphs": paragraphs[:3],
                "highlights": highlights[:3],
                "engine": "gemini",
            }
        except urllib.error.HTTPError as exc:
            err_body = ""
            try:
                err_body = exc.read().decode("utf-8", errors="ignore")[:180]
            except Exception:
                pass
            if exc.code == 400 and "thinkingConfig" in gen_cfg and attempt == 0:
                gen_cfg.pop("thinkingConfig", None)
                continue
            if exc.code == 429 and attempt == 0:
                print("[info] Gemini 429 rate-limit — backing off 8s...", file=sys.stderr)
                continue
            print(f"[warn] Gemini HTTP {exc.code} ({model_name}) fallback: {err_body}", file=sys.stderr)
            return None
        except Exception as exc:
            print(f"[warn] Gemini summarizer fallback ({item.get('title', '')[:40]}): {exc}", file=sys.stderr)
            return None
    return None


def summarize_verified_item(item: dict, section_hint: str, date_label: str):
    """Always returns crisp Gen-Z Bangla-English {headline, deck, paragraphs, highlights}."""
    # Layer 1: Gemini 2.5 Flash if API key is configured
    ai_copy = _summarize_with_gemini(item, section_hint, date_label)
    if ai_copy:
        return ai_copy

    # Layer 2: Keyless Translate + Suffix-Safe Gen-Z Bangla-English Engine (always works!)
    raw_title = item.get("title", "").strip()
    raw_desc = (item.get("desc", "") or raw_title).strip()
    source_name = item.get("sourceName", "Verified Source")

    genz_hl = adapt_headline_to_genz(raw_title)
    genz_desc = apply_genz_mix(raw_desc if is_mostly_bengali(raw_desc) else translate_en_to_bn(raw_desc))

    sentences = [s.strip() for s in re.split(r"(?<=[।.!?])\s+", genz_desc) if s.strip()]
    if len(sentences) >= 2:
        mid = max(1, len(sentences) // 2)
        p1 = " ".join(sentences[:mid])
        p2 = " ".join(sentences[mid:])
        p3 = f"📌 Full Verified Report: এই update-টি {date_label} তারিখে {source_name}-এ published হয়েছে। Original report পড়তে উপরের '✓ Source ↗' button-এ tap করুন।"
        paragraphs = [p1, p2, p3]
    else:
        p1 = genz_desc
        p2 = f"📌 Quick Context ({section_hint}): {source_name}-এর সর্বশেষ verified feed থেকে এই update-টি নেওয়া হয়েছে ({date_label})। Full details দেখতে উপরের '✓ Source ↗' link-এ tap করুন।"
        paragraphs = [p1, p2]

    deck = genz_desc[:210] + ("…" if len(genz_desc) > 210 else "")
    highlights = [
        f"🔥 Headline Takeaway: {genz_hl[:115]}",
        f"📌 Key Detail: {genz_desc[:145]}" + ("…" if len(genz_desc) > 145 else ""),
        f"✓ Official Source: {source_name} ({date_label})",
    ]

    return {
        "headline": genz_hl[:125],
        "deck": deck,
        "paragraphs": paragraphs,
        "highlights": highlights,
    }


if __name__ == "__main__":
    print("Gen-Z Engine active | Gemini API key set:", is_gemini_enabled())
