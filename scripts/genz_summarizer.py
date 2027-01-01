#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Tier-2 Zero-Hallucination Gen-Z Bangla-English Summarizer
Uses the Gemini API (free tier, gemini-2.5-flash) via Python stdlib when
GEMINI_API_KEY is configured in environment / GitHub Actions Secrets.
Strictly grounded in verified RSS title & description; falls back gracefully
when GEMINI_API_KEY is unset or unavailable.
"""

import json
import os
import sys
import urllib.request

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
GEMINI_ENDPOINT = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"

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


def is_enabled() -> bool:
    return bool(os.environ.get("GEMINI_API_KEY", "").strip())


def summarize_verified_item(item: dict, section_hint: str, date_label: str):
    """Return rewritten {headline, deck, paragraphs, highlights} dict or None on fallback."""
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

    payload = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": 0.2,
            "maxOutputTokens": 650,
            "responseMimeType": "application/json",
        },
    }

    try:
        req = urllib.request.Request(
            f"{GEMINI_ENDPOINT}?key={api_key}",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        raw = json.loads(urllib.request.urlopen(req, timeout=14).read().decode("utf-8"))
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
        }
    except Exception as exc:
        print(f"[warn] Gemini summarizer fallback ({item.get('title', '')[:40]}): {exc}", file=sys.stderr)
        return None


if __name__ == "__main__":
    print("Gemini Gen-Z Summarizer enabled:", is_enabled(), "| model:", GEMINI_MODEL)
