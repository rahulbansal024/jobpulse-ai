import re
import httpx

from app.providers.sources.base import BaseJobSource, SourceFetchResult


def _strip_html(html: str) -> str:
    return re.sub(r"<[^>]+>", " ", html or "")


class ArbeitnowSource(BaseJobSource):
    """Arbeitnow public job board JSON API (https://www.arbeitnow.com/api/job-board-api)."""

    name = "Arbeitnow Public API"
    source_type = "public_api"
    base_url = "https://www.arbeitnow.com/api/job-board-api"

    def fetch_jobs(self, query: str = "", limit: int = 15) -> SourceFetchResult:
        try:
            with httpx.Client(timeout=12.0, headers={"User-Agent": "JobPulseAI/0.3 (Career Research)"}) as client:
                resp = client.get(self.base_url)
            if resp.status_code in (403, 429):
                return SourceFetchResult(
                    source_name=self.name,
                    status="blocked",
                    message=f"Restricted or rate-limited (HTTP {resp.status_code}).",
                )
            resp.raise_for_status()
            raw_jobs = resp.json().get("data", [])
            q_lower = query.strip().lower()
            items = []
            for j in raw_jobs:
                title = j.get("title", "")
                desc = _strip_html(j.get("description", ""))
                tags = j.get("tags") or []
                if q_lower and q_lower not in f"{title} {desc} {' '.join(tags)}".lower():
                    continue
                items.append(
                    {
                        "external_id": str(j.get("slug", "")),
                        "title": title,
                        "company": j.get("company_name", ""),
                        "location": j.get("location") or ("Remote" if j.get("remote") else "Global"),
                        "work_mode": "Remote" if j.get("remote") else "Onsite",
                        "raw_type": " ".join(j.get("job_types") or []),
                        "description": desc,
                        "tags": tags,
                        "source_name": self.name,
                        "source_url": j.get("url", self.base_url),
                        "official_apply_url": j.get("url", ""),
                        "provenance": "Official Portal Ref",
                        "sector": "Private",
                    }
                )
                if len(items) >= limit:
                    break
            return SourceFetchResult(
                source_name=self.name,
                status="ok",
                items=items,
                message=f"Fetched {len(items)} public listings.",
            )
        except Exception as exc:
            return SourceFetchResult(
                source_name=self.name,
                status="unavailable",
                message=f"Source unreachable: {exc}",
            )
