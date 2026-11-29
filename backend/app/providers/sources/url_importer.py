import ipaddress
import json
import re
import socket
from typing import Any, Dict
from urllib.parse import urlparse

import httpx


def _validate_public_http_url(url: str) -> None:
    """Reject non-HTTP(S) schemes and private/loopback IP targets (SSRF defense)."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Only valid http/https URLs are permitted.")
    host = parsed.hostname
    if host.lower() in ("localhost", "127.0.0.1", "::1"):
        raise ValueError("Localhost URLs are not permitted.")
    try:
        ip = ipaddress.ip_address(socket.gethostbyname(host))
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise ValueError("Private or internal network addresses are not permitted.")
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve hostname '{host}'.") from exc


def _extract_jsonld_job(html: str) -> Dict[str, Any]:
    """Extract schema.org JobPosting JSON-LD when published on an official career page."""
    scripts = re.findall(
        r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    for block in scripts:
        try:
            data = json.loads(block.strip())
        except json.JSONDecodeError:
            continue
        candidates = data if isinstance(data, list) else [data]
        for item in candidates:
            if isinstance(item, dict) and item.get("@type") == "JobPosting":
                return item
    return {}


def fetch_and_extract_job_url(url: str) -> Dict[str, Any]:
    """Fetch a permitted public job URL and extract structured fields without fabrication."""
    _validate_public_http_url(url)

    with httpx.Client(
        timeout=12.0,
        follow_redirects=True,
        headers={"User-Agent": "JobPulseAI/0.3 (Official URL Importer)"},
    ) as client:
        resp = client.get(url)
    if resp.status_code in (401, 403, 429):
        raise PermissionError(
            f"Target site restricted automated fetch (HTTP {resp.status_code}). Respecting access limits."
        )
    resp.raise_for_status()
    html = resp.text

    if any(marker in html.lower() for marker in ("captcha", "verify you are human", "cf-turnstile")):
        raise PermissionError("Target URL is gated by CAPTCHA/anti-bot protection; cannot automate.")

    jp = _extract_jsonld_job(html)
    if jp:
        org = (jp.get("hiringOrganization") or {}).get("name") if isinstance(jp.get("hiringOrganization"), dict) else None
        loc = jp.get("jobLocation") or {}
        if isinstance(loc, list):
            loc = loc[0] if loc else {}
        addr = loc.get("address") if isinstance(loc, dict) else {}
        city = addr.get("addressLocality", "India") if isinstance(addr, dict) else "India"
        return {
            "title": jp.get("title") or "Imported Career Role",
            "company": org or urlparse(url).netloc,
            "location": city,
            "description": re.sub(r"<[^>]+>", " ", jp.get("description") or ""),
            "posted_date": jp.get("datePosted", ""),
            "deadline_date": jp.get("validThrough", ""),
            "source_name": "Official URL Importer",
            "source_url": url,
            "official_apply_url": url,
            "provenance": "AI-Extracted",
        }

    # Fallback to HTML <title> & <meta name="description">
    title_match = re.search(r"<title[^>]*>(.*?)</title>", html, flags=re.IGNORECASE | re.DOTALL)
    meta_match = re.search(
        r'<meta[^>]+name=["\']description["\'][^>]+content=["\'](.*?)["\']',
        html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    return {
        "title": (title_match.group(1).strip() if title_match else urlparse(url).netloc)[:200],
        "company": urlparse(url).netloc,
        "location": "Verify on Page",
        "description": meta_match.group(1).strip() if meta_match else "Imported official career link; inspect page for full details.",
        "source_name": "Official URL Importer",
        "source_url": url,
        "official_apply_url": url,
        "provenance": "Official Portal Ref",
    }
