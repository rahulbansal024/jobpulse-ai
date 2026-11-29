import re
import httpx

from app.providers.sources.base import BaseJobSource, SourceFetchResult


def _strip_html(html: str) -> str:
    return re.sub(r"<[^>]+>", " ", html or "")


class RemotiveSource(BaseJobSource):
    """Remotive public remote jobs API (https://remotive.com/api/remote-jobs)."""

    name = "Remotive Public API"
    source_type = "public_api"
    base_url = "https://remotive.com/api/remote-jobs"

    def fetch_jobs(self, query: str = "", limit: int = 15) -> SourceFetchResult:
        params = {"limit": limit}
        if query:
            params["search"] = query
        try:
            with httpx.Client(timeout=12.0, headers={"User-Agent": "JobPulseAI/0.3 (Career Research)"}) as client:
                resp = client.get(self.base_url, params=params)
            if resp.status_code in (403, 429):
                return SourceFetchResult(
                    source_name=self.name,
                    status="blocked",
                    message=f"Rate-limited or restricted (HTTP {resp.status_code}).",
                )
            resp.raise_for_status()
            data = resp.json()
            raw_jobs = data.get("jobs", [])[:limit]
            items = []
            for j in raw_jobs:
                items.append(
                    {
                        "external_id": str(j.get("id", "")),
                        "title": j.get("title", ""),
                        "company": j.get("company_name", ""),
                        "category": j.get("category", "Software & Data"),
                        "raw_type": j.get("job_type", ""),
                        "location": j.get("candidate_required_location") or "Remote",
                        "work_mode": "Remote",
                        "salary_label": j.get("salary") or "Not Disclosed",
                        "description": _strip_html(j.get("description", "")),
                        "tags": j.get("tags") or [],
                        "source_name": self.name,
                        "source_url": j.get("url", self.base_url),
                        "official_apply_url": j.get("url", ""),
                        "posted_date": j.get("publication_date", ""),
                        "provenance": "Official Portal Ref",
                        "sector": "Private",
                    }
                )
            return SourceFetchResult(
                source_name=self.name,
                status="ok",
                items=items,
                message=f"Fetched {len(items)} remote listings.",
            )
        except Exception as exc:
            return SourceFetchResult(
                source_name=self.name,
                status="unavailable",
                message=f"Source unreachable: {exc}",
            )
