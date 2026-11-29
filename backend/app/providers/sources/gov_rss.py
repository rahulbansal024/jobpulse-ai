import xml.etree.ElementTree as ET
from typing import List, Tuple
import httpx

from app.providers.sources.base import BaseJobSource, SourceFetchResult

# Permitted official government RSS / public announcement endpoints
GOV_RSS_FEEDS: List[Tuple[str, str, str]] = [
    ("UPSC Official RSS", "https://upsc.gov.in/rss.xml", "UPSC"),
    ("SSC Official Portal", "https://ssc.gov.in/", "SSC"),
    ("NCS Official Portal", "https://www.ncs.gov.in/", "NCS"),
    ("NIC Official Portal", "https://www.nic.in/", "NIC"),
    ("ISRO Careers", "https://www.isro.gov.in/Careers.html", "ISRO"),
]


class OfficialGovFeedSource(BaseJobSource):
    """
    Polite official government RSS/feed reader.
    Strictly parses XML RSS/Atom when exposed publicly; never bypasses CAPTCHAs or anti-bot walls.
    """

    name = "Official Government Feeds"
    source_type = "official_rss"
    base_url = "https://www.ncs.gov.in/"

    def fetch_jobs(self, query: str = "", limit: int = 10) -> SourceFetchResult:
        items = []
        notes = []

        for label, url, org in GOV_RSS_FEEDS:
            if not url.endswith(".xml"):
                notes.append(f"{label}: portal monitored (manual PDF/URL import supported)")
                continue
            try:
                with httpx.Client(
                    timeout=10.0,
                    follow_redirects=True,
                    headers={"User-Agent": "JobPulseAI/0.3 (Educational Career Tracker)"},
                ) as client:
                    resp = client.get(url)
                if resp.status_code in (403, 429):
                    notes.append(f"{label}: blocked/rate-limited (HTTP {resp.status_code})")
                    continue
                if "xml" not in resp.headers.get("content-type", "").lower() and not resp.text.lstrip().startswith("<"):
                    notes.append(f"{label}: non-XML response; skipped safely")
                    continue

                root = ET.fromstring(resp.text)
                for item in root.findall(".//item")[:limit]:
                    title = (item.findtext("title") or "").strip()
                    link = (item.findtext("link") or url).strip()
                    desc = (item.findtext("description") or "").strip()
                    pub = (item.findtext("pubDate") or "").strip()
                    if query and query.lower() not in f"{title} {desc}".lower():
                        continue
                    items.append(
                        {
                            "external_id": link,
                            "title": title or f"{org} Recruitment Notification",
                            "company": org,
                            "organization": org,
                            "sector": "Government",
                            "category": "Government Recruitment",
                            "location": "Pan-India",
                            "work_mode": "Onsite",
                            "description": desc,
                            "source_name": label,
                            "source_url": link,
                            "official_apply_url": link,
                            "official_notification_url": link,
                            "posted_date": pub,
                            "provenance": "Official Portal Ref",
                        }
                    )
                notes.append(f"{label}: OK")
            except Exception as exc:
                notes.append(f"{label}: unavailable ({exc.__class__.__name__})")

        status = "ok" if items else "unavailable"
        return SourceFetchResult(
            source_name=self.name,
            status=status,
            items=items[:limit],
            message="; ".join(notes),
        )
