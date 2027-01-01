#!/usr/bin/env python3
"""
রবিরেখা (Robirekha) — Tier-3 Optional Cloudflare R2 Media Offload (Pure Stdlib SigV4)
Uploads optimized WebP & JPG images to Cloudflare R2 (10 GB free forever) when
R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_PUBLIC_URL
are set in environment / GitHub Actions Secrets, eliminating Git binary growth.
"""

import datetime
import hashlib
import hmac
import json
import mimetypes
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IMAGES_DIR = ROOT / "images"


def _sign(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _sigv4_key(secret: str, date_stamp: str, region: str = "auto", service: str = "s3") -> bytes:
    k_date = _sign(("AWS4" + secret).encode("utf-8"), date_stamp)
    k_region = _sign(k_date, region)
    k_service = _sign(k_region, service)
    return _sign(k_service, "aws4_request")


def upload_file_r2(endpoint: str, bucket: str, key: str, data: bytes, content_type: str, access_key: str, secret_key: str):
    now = datetime.datetime.now(datetime.timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(data).hexdigest()

    ep = endpoint.rstrip("/")
    parsed = urllib.parse.urlparse(ep)
    host = parsed.netloc
    canonical_uri = f"/{bucket}/{urllib.parse.quote(key, safe='/')}"
    canonical_headers = (
        f"content-type:{content_type}\n"
        f"host:{host}\n"
        f"x-amz-content-sha256:{payload_hash}\n"
        f"x-amz-date:{amz_date}\n"
    )
    signed_headers = "content-type;host;x-amz-content-sha256;x-amz-date"
    canonical_req = f"PUT\n{canonical_uri}\n\n{canonical_headers}\n{signed_headers}\n{payload_hash}"

    scope = f"{date_stamp}/auto/s3/aws4_request"
    string_to_sign = f"AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n{hashlib.sha256(canonical_req.encode('utf-8')).hexdigest()}"
    signature = hmac.new(_sigv4_key(secret_key, date_stamp), string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()
    auth_header = f"AWS4-HMAC-SHA256 Credential={access_key}/{scope}, SignedHeaders={signed_headers}, Signature={signature}"

    url = f"{ep}{canonical_uri}"
    req = urllib.request.Request(
        url,
        data=data,
        method="PUT",
        headers={
            "Content-Type": content_type,
            "Cache-Control": "public, max-age=31536000, immutable",
            "x-amz-content-sha256": payload_hash,
            "x-amz-date": amz_date,
            "Authorization": auth_header,
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.status


def main():
    endpoint = os.environ.get("R2_ENDPOINT", "").strip()
    bucket = os.environ.get("R2_BUCKET", "").strip()
    access_key = os.environ.get("R2_ACCESS_KEY_ID", "").strip()
    secret_key = os.environ.get("R2_SECRET_ACCESS_KEY", "").strip()
    public_url = os.environ.get("R2_PUBLIC_URL", "").strip().rstrip("/")

    if not all((endpoint, bucket, access_key, secret_key, public_url)):
        print("[info] R2_SYNC skipped: set R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_URL to enable.")
        return

    latest_path = ROOT / "data" / "latest.json"
    latest = json.loads(latest_path.read_text(encoding="utf-8"))
    ver = latest.get("meta", {}).get("imgVersion") or "latest"

    uploaded = 0
    for img_path in sorted(IMAGES_DIR.glob("*")):
        if img_path.suffix.lower() not in (".webp", ".jpg", ".jpeg", ".png"):
            continue
        key = f"media/{ver}/{img_path.name}"
        ctype = mimetypes.guess_type(img_path.name)[0] or "application/octet-stream"
        upload_file_r2(endpoint, bucket, key, img_path.read_bytes(), ctype, access_key, secret_key)
        uploaded += 1

    latest["meta"]["mediaBaseUrl"] = f"{public_url}/media/{ver}"
    latest_path.write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[R2 SYNC OK] Uploaded {uploaded} files -> {latest['meta']['mediaBaseUrl']}")


if __name__ == "__main__":
    main()
