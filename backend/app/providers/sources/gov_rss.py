import html as html_lib
import re
import xml.etree.ElementTree as ET
from typing import Dict, List, Tuple
from urllib.parse import urljoin

import httpx

from app.engines.normalizer import clean_job_title, infer_gov_lifecycle_status
from app.providers.sources.base import BaseJobSource, SourceFetchResult

# Official Indian central, banking, technical, and Rajasthan recruitment portals
# Format: (label, url, org, category, mode)
GOV_PORTALS: List[Tuple[str, str, str, str, str]] = [
    ("IBPS Official Portal", "https://www.ibps.in/", "IBPS", "Banking Recruitment", "html"),
    ("ISRO Careers", "https://www.isro.gov.in/Careers.html", "ISRO", "Scientific & Technical", "html"),
    ("UPSC Recruitment", "https://upsc.gov.in/advertisements/", "UPSC", "Central Gov Recruitment", "html"),
    ("RPSC Advertisements", "https://rpsc.rajasthan.gov.in/viewcommon?Slice=RA", "RPSC", "Rajasthan State Gov", "html"),
    ("NIC Careers", "https://www.nic.gov.in/work-with-us/", "NIC", "Central Gov IT", "html"),
    ("SSC Official Portal", "https://ssc.gov.in/", "SSC", "Central Gov Recruitment", "spa_monitored"),
    ("RSSB Rajasthan", "https://rssb.rajasthan.gov.in/", "RSSB", "Rajasthan State Gov", "html"),
    ("NCS Official Portal", "https://www.ncs.gov.in/", "NCS", "National Career Service", "spa_monitored"),
]

RECRUITMENT_LINK_RE = re.compile(
    r"(recruit|advt|advertisement|vacancy|vacancies|scientist|programmer|specialist\s*officer|"
    r"it\s*officer|technical|notification|crp[-\s]|apprentice|scientific\s*assistant|"
    r"computer|assistant\s*programmer|probationary|po/mt|clerical)",
    re.I,
)

NOISE_LINK_RE = re.compile(
    r"(login|privacy|copyright|sitemap|disclaimer|contact\s*us|feedback|tender|rti|faq|archive|skip\s*to)",
    re.I,
)


def _clean_text(raw: str) -> str:
    txt = re.sub(r"<[^>]+>", " ", html_lib.unescape(raw or ""))
    return re.sub(r"\s+", " ", txt).strip()


def _parse_xml_feed(xml_text: str, label: str, org: str, category: str, base_url: str, query: str, limit: int) -> List[Dict]:
    items: List[Dict] = []
    root = ET.fromstring(xml_text)
    for item in root.findall(".//item")[: limit * 2]:
        title = clean_job_title(_clean_text(item.findtext("title") or ""))
        link = (item.findtext("link") or base_url).strip()
        desc = _clean_text(item.findtext("description") or "")
        pub = (item.findtext("pubDate") or "").strip()
        if query and query.lower() not in f"{title} {desc}".lower():
            continue
        lifecycle_status = infer_gov_lifecycle_status(title, desc)
        items.append(
            {
                "external_id": link,
                "title": title or f"{org} Recruitment Notification",
                "company": org,
                "organization": org,
                "sector": "Banking" if org in ("IBPS", "SBI", "RBI") else "Government",
                "category": category,
                "location": "Rajasthan" if org in ("RPSC", "RSSB") else "Pan-India",
                "state": "Rajasthan" if org in ("RPSC", "RSSB") else "Pan-India",
                "work_mode": "Onsite",
                "description": desc or f"Official {org} notice published on {label}. Inspect link for eligibility & dates.",
                "source_name": label,
                "source_url": link,
                "official_apply_url": link,
                "official_notification_url": link,
                "posted_date": pub,
                "lifecycle_status": lifecycle_status,
                "provenance": "Official Portal Ref",
            }
        )
        if len(items) >= limit:
            break
    return items


def _parse_public_html_notices(
    html_text: str,
    label: str,
    org: str,
    category: str,
    base_url: str,
    query: str,
    limit: int,
) -> List[Dict]:
    items: List[Dict] = []
    seen_urls = set()
    anchors = re.findall(
        r"""<a[^>]+href=["']([^"']+)["'][^>]*>(.*?)</a>""",
        html_text,
        flags=re.I | re.S,
    )
    q_tokens = [t for t in (query or "").lower().split() if len(t) >= 3]

    for href, inner in anchors:
        clean_title = clean_job_title(_clean_text(inner))
        if len(clean_title) < 12 or len(clean_title) > 200 or clean_title == "Untitled Role":
            continue
        if NOISE_LINK_RE.search(clean_title):
            continue
        if not RECRUITMENT_LINK_RE.search(f"{clean_title} {href}"):
            continue

        abs_url = urljoin(base_url, href.strip())
        if not abs_url.startswith(("http://", "https://")) or abs_url in seen_urls:
            continue
        seen_urls.add(abs_url)

        # If caller supplied a non-generic query, prefer matching items or IT/technical notices
        if q_tokens and q_tokens[0] not in ("data", "analyst", "gov", "government"):
            if not any(tok in f"{clean_title} {category}".lower() for tok in q_tokens):
                continue

        lifecycle_status = infer_gov_lifecycle_status(clean_title)
        items.append(
            {
                "external_id": abs_url[:150],
                "title": clean_title,
                "company": org,
                "organization": org,
                "sector": "Banking" if org in ("IBPS", "SBI", "RBI") else "Government",
                "category": category,
                "location": "Rajasthan" if org in ("RPSC", "RSSB") else "Pan-India",
                "state": "Rajasthan" if org in ("RPSC", "RSSB") else "Pan-India",
                "work_mode": "Onsite",
                "fresher_eligible": True,
                "degree_requirements": ["Verify exact degree criteria in official portal notification"],
                "description": f"Official notice link from {label}. Verify exact eligibility, dates, and PDF notification directly on the official portal.",
                "source_name": label,
                "source_url": abs_url,
                "official_apply_url": abs_url,
                "official_notification_url": abs_url,
                "lifecycle_status": lifecycle_status,
                "provenance": "Official Portal Ref",
            }
        )
        if len(items) >= limit:
            break

    return items


class OfficialGovFeedSource(BaseJobSource):
    """
    Polite official government RSS and public HTML announcement reader.
    Strictly respects HTTP blocks, anti-bot challenges, TLS rules, and JS-SPA portals
    without bypassing protections; reports per-portal limitations transparently.
    """

    name = "Official Government Feeds"
    source_type = "official_rss"
    base_url = "https://www.ncs.gov.in/"

    def fetch_jobs(self, query: str = "", limit: int = 12) -> SourceFetchResult:
        items: List[Dict] = []
        notes: List[str] = []
        per_portal_limit = max(2, limit // 4)

        for label, url, org, category, mode in GOV_PORTALS:
            if mode == "spa_monitored":
                notes.append(f"{label}: JS-rendered portal (manual PDF/URL import supported)")
                continue

            try:
                with httpx.Client(
                    timeout=10.0,
                    follow_redirects=True,
                    headers={"User-Agent": "JobPulseAI/1.0 (Career Intelligence)"},
                ) as client:
                    resp = client.get(url)

                if resp.status_code in (401, 403, 429):
                    notes.append(f"{label}: blocked/rate-limited (HTTP {resp.status_code})")
                    continue
                if resp.status_code >= 400:
                    notes.append(f"{label}: HTTP {resp.status_code} (skipped)")
                    continue

                body_lower = resp.text[:4000].lower()
                if any(m in body_lower for m in ("captcha", "verify you are human", "cf-turnstile", "access denied")):
                    notes.append(f"{label}: anti-bot/CAPTCHA protected (skipped without bypass)")
                    continue

                ctype = resp.headers.get("content-type", "").lower()
                if "xml" in ctype or resp.text.lstrip().startswith("<?xml"):
                    portal_items = _parse_xml_feed(resp.text, label, org, category, url, query, per_portal_limit)
                else:
                    portal_items = _parse_public_html_notices(
                        resp.text, label, org, category, url, query, per_portal_limit
                    )

                items.extend(portal_items)
                if portal_items:
                    notes.append(f"{label}: OK ({len(portal_items)} public notices)")
                else:
                    notes.append(f"{label}: accessible, 0 matching public notice links")
            except Exception as exc:
                err_msg = str(exc)
                if "UNSAFE_LEGACY_RENEGOTIATION" in err_msg:
                    notes.append(f"{label}: unavailable (legacy TLS renegotiation rejected)")
                else:
                    notes.append(f"{label}: unavailable ({exc.__class__.__name__})")

        status = "ok" if items else "unavailable"
        return SourceFetchResult(
            source_name=self.name,
            status=status,
            items=items[:limit],
            message="; ".join(notes),
        )
