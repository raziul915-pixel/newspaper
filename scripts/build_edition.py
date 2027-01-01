#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Static Edition, SEO & Open Graph Share Page Builder
Reads data/latest.json & data/editions.json and generates:
  - articles/<id>.html (per-article WhatsApp/Facebook OG cards + JSON-LD NewsArticle + instant redirect)
  - sitemap.xml & robots.txt
  - articles.js (offline & instant-hydration bundle)
"""

import html
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def resolve_site_url() -> str:
    env_url = os.environ.get("SITE_URL", "").strip().rstrip("/")
    if env_url:
        return env_url
    cname_path = ROOT / "CNAME"
    if cname_path.exists():
        cname = cname_path.read_text(encoding="utf-8").strip().splitlines()[0].strip()
        if cname:
            return f"https://{cname.rstrip('/')}"
    return "https://robirekha.pages.dev"


SITE_URL = resolve_site_url()


def load_json(path: Path):
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def build_article_share_page(article_id: str, article: dict, edition_date: str) -> str:
    title = html.escape(f"{article['headline']} — রবিরেখা")
    headline = html.escape(article["headline"])
    deck = html.escape(article.get("deck") or article["headline"])
    section = html.escape(article.get("section") or "রবিরেখা")
    byline = html.escape(article.get("byline") or "রবিরেখা ডেস্ক")
    image_rel = article.get("image") or "images/p1_hero.jpg"
    image_abs = f"{SITE_URL}/{image_rel}"
    page_url = f"{SITE_URL}/articles/{article_id}.html"
    target_hash = f"../index.html#article/{article_id}"

    paragraphs_html = []
    if article.get("isInterview") and article.get("qa"):
        for pair in article["qa"]:
            paragraphs_html.append(f"<p><strong>{html.escape(pair['q'])}</strong></p>")
            paragraphs_html.append(f"<p>{html.escape(pair['a'])}</p>")
    else:
        for p in article.get("paragraphs") or []:
            paragraphs_html.append(f"<p>{html.escape(p)}</p>")

    json_ld = {
        "@context": "https://schema.org",
        "@type": "NewsArticle",
        "headline": article["headline"],
        "description": article.get("deck") or article["headline"],
        "image": [image_abs],
        "datePublished": f"{edition_date}T06:00:00+06:00",
        "dateModified": f"{edition_date}T06:00:00+06:00",
        "inLanguage": "bn",
        "author": [{"@type": "Organization", "name": article.get("byline") or "রবিরেখা ডেস্ক"}],
        "publisher": {
            "@type": "Organization",
            "name": "রবিরেখা",
            "logo": {"@type": "ImageObject", "url": f"{SITE_URL}/icons/icon-512.png"},
        },
        "mainEntityOfPage": {"@type": "WebPage", "@id": page_url},
    }

    return f"""<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{title}</title>
  <meta name="description" content="{deck}" />
  <link rel="canonical" href="{page_url}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="রবিরেখা" />
  <meta property="og:title" content="{headline}" />
  <meta property="og:description" content="{deck}" />
  <meta property="og:url" content="{page_url}" />
  <meta property="og:image" content="{image_abs}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="{headline}" />
  <meta name="twitter:description" content="{deck}" />
  <meta name="twitter:image" content="{image_abs}" />
  <script type="application/ld+json">{json.dumps(json_ld, ensure_ascii=False)}</script>
  <script>window.location.replace({json.dumps(target_hash)});</script>
  <style>
    body {{ font-family: system-ui, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 18px; line-height: 1.7; color: #1b2026; }}
    .tag {{ display: inline-block; background: #d9232e; color: #fff; padding: 2px 9px; font-size: 13px; font-weight: 700; border-radius: 3px; }}
    .cta {{ display: inline-block; margin-top: 14px; background: #0095da; color: #fff; text-decoration: none; padding: 10px 18px; border-radius: 5px; font-weight: 700; }}
    img {{ max-width: 100%; height: auto; border-radius: 4px; margin: 14px 0; }}
  </style>
</head>
<body>
  <span class="tag">{section}</span>
  <h1>{headline}</h1>
  <p><strong>{deck}</strong></p>
  <p><em>{byline} • {html.escape(edition_date)}</em></p>
  <img src="../{html.escape(image_rel)}" alt="{headline}" />
  {''.join(paragraphs_html)}
  <p><a class="cta" href="{target_hash}">রবিরেখা মূল পত্রিকায় পড়ুন →</a></p>
</body>
</html>
"""


def main():
    latest = load_json(ROOT / "data" / "latest.json")
    editions = load_json(ROOT / "data" / "editions.json")

    articles_dir = ROOT / "articles"
    articles_dir.mkdir(exist_ok=True)

    # Clean stale generated article HTML files
    for old in articles_dir.glob("*.html"):
        old.unlink()

    edition_date = latest["meta"]["date"]
    articles = latest["articles"]

    sitemap_urls = [
        f"""  <url>
    <loc>{SITE_URL}/</loc>
    <lastmod>{edition_date}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>"""
    ]

    for aid, art in articles.items():
        out_html = build_article_share_page(aid, art, edition_date)
        (articles_dir / f"{aid}.html").write_text(out_html, encoding="utf-8")
        sitemap_urls.append(
            f"""  <url>
    <loc>{SITE_URL}/articles/{aid}.html</loc>
    <lastmod>{edition_date}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>"""
        )

    sitemap_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(sitemap_urls)
        + "\n</urlset>\n"
    )
    (ROOT / "sitemap.xml").write_text(sitemap_xml, encoding="utf-8")

    robots_txt = (
        "User-agent: *\n"
        "Allow: /\n\n"
        f"Sitemap: {SITE_URL}/sitemap.xml\n"
    )
    (ROOT / "robots.txt").write_text(robots_txt, encoding="utf-8")

    # Safe CSS minification -> styles.min.css
    import hashlib
    import re
    css_src = (ROOT / "styles.css").read_text(encoding="utf-8")
    css_min = re.sub(r"/\*[\s\S]*?\*/", "", css_src)
    css_min = re.sub(r"\s+", " ", css_min)
    css_min = re.sub(r"\s*([{};:,>~])\s*", r"\1", css_min)
    css_min = css_min.replace(";}", "}").strip()
    (ROOT / "styles.min.css").write_text(css_min + "\n", encoding="utf-8")

    # Safe JS comment/indentation minification -> app.min.js (preserves strings/template literals/regexes)
    js_src = (ROOT / "app.js").read_text(encoding="utf-8")
    out_lines = []
    in_block = False
    for raw in js_src.splitlines():
        s = raw.strip()
        if in_block:
            if "*/" in s:
                s = s.split("*/", 1)[1].strip()
                in_block = False
            else:
                continue
        if s.startswith("/*"):
            if "*/" in s:
                s = s.split("*/", 1)[1].strip()
            else:
                in_block = True
                continue
        if not s or s.startswith("//"):
            continue
        out_lines.append(s)
    js_min = "\n".join(out_lines) + "\n"
    # Safely collapse inter-tag whitespace in HTML template literals without touching strings or regexes
    js_min = re.sub(r">\n+<", "><", js_min)
    (ROOT / "app.min.js").write_text(js_min, encoding="utf-8")

    # Auto-stamp content-hashed cache-busting token (including hero image bytes!) so photos & code refresh immediately!
    updated_at = latest.get("meta", {}).get("updatedAt") or edition_date
    date_part = re.sub(r"[^0-9]", "", updated_at)[:12] or "10"
    h = hashlib.sha1()
    h.update((css_min + js_min).encode("utf-8"))
    h.update(json.dumps(latest, ensure_ascii=False, sort_keys=True).encode("utf-8"))
    hero_sm = ROOT / "images" / "p1_hero-sm.webp"
    if hero_sm.exists():
        h.update(hero_sm.read_bytes())
    ver_token = f"{date_part}-{h.hexdigest()[:6]}"

    # Stamp imgVersion into latest.json + editions.json + articles.min.js so images auto-bust CDN/SW cache!
    latest["meta"]["imgVersion"] = ver_token
    (ROOT / "data" / "latest.json").write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")
    editions["updatedAt"] = updated_at
    (ROOT / "data" / "editions.json").write_text(json.dumps(editions, ensure_ascii=False, indent=2), encoding="utf-8")

    compact_js = (
        f"window.ROBIREKHA_EDITION={json.dumps(latest, ensure_ascii=False, separators=(',', ':'))};"
        f"window.ROBIREKHA_EDITIONS={json.dumps(editions, ensure_ascii=False, separators=(',', ':'))};"
        "window.ROBIREKHA_ARTICLES=window.ROBIREKHA_EDITION.articles;\n"
    )
    (ROOT / "articles.min.js").write_text(compact_js, encoding="utf-8")
    (ROOT / "articles.js").write_text(compact_js, encoding="utf-8")

    idx_path = ROOT / "index.html"
    idx_txt = idx_path.read_text(encoding="utf-8")
    idx_txt = re.sub(r"(fonts/fonts\.css|styles\.min\.css|articles\.min\.js|app\.min\.js|images/p1_hero-sm\.webp|images/p1_hero\.webp)(\?v=[A-Za-z0-9_-]+)?", rf"\1?v={ver_token}", idx_txt)
    idx_path.write_text(idx_txt, encoding="utf-8")

    sw_path = ROOT / "sw.js"
    sw_txt = sw_path.read_text(encoding="utf-8")
    sw_txt = re.sub(r"const CACHE_NAME = 'robirekha-[^']+';", f"const CACHE_NAME = 'robirekha-{ver_token}';", sw_txt)
    sw_txt = re.sub(r"(fonts/fonts\.css|styles\.min\.css|articles\.min\.js|app\.min\.js|images/p1_hero-sm\.webp)(\?v=[A-Za-z0-9_-]+)?", rf"\1?v={ver_token}", sw_txt)
    sw_path.write_text(sw_txt, encoding="utf-8")

    print(
        f"Built {len(articles)} share pages + minified assets (v={ver_token}): "
        f"styles.min.css={len(css_min)//1024}KB, "
        f"articles.min.js={len(compact_js)//1024}KB, "
        f"app.min.js={len(js_min)//1024}KB"
    )


if __name__ == "__main__":
    main()
