from typing import Optional
import httpx

from app.core.config import get_settings
from app.providers.sources.base import BaseJobSource, SourceFetchResult


class AdzunaIndiaSource(BaseJobSource):
    """Authorized Adzuna India Jobs API (requires ADZUNA_APP_ID & ADZUNA_APP_KEY)."""

    name = "Adzuna India API"
    source_type = "authorized_api"
    base_url = "https://api.adzuna.com/v1/api/jobs/in/search/1"
    requires_auth = True
    quota_protected = True

    def fetch_jobs(
        self,
        query: str = "data analyst",
        limit: int = 15,
        max_days_old: Optional[int] = None,
    ) -> SourceFetchResult:
        settings = get_settings()
        if not settings.adzuna_app_id or not settings.adzuna_app_key:
            return SourceFetchResult(
                source_name=self.name,
                status="not_configured",
                message="ADZUNA_APP_ID / ADZUNA_APP_KEY not set in .env; skipping without fabricating results.",
            )

        params = {
            "app_id": settings.adzuna_app_id,
            "app_key": settings.adzuna_app_key,
            "results_per_page": min(limit, 25),
            "what": query or "data analyst python fresher",
            "content-type": "application/json",
        }
        if max_days_old is not None and max_days_old > 0:
            params["max_days_old"] = int(max_days_old)
        try:
            with httpx.Client(timeout=12.0) as client:
                resp = client.get(self.base_url, params=params)
            resp.raise_for_status()
            results = resp.json().get("results", [])
            items = []
            for j in results:
                sal_min = j.get("salary_min")
                sal_max = j.get("salary_max")
                sal_label = (
                    f"₹{round(sal_min / 100000, 1)}–{round(sal_max / 100000, 1)} LPA"
                    if sal_min and sal_max
                    else "Not Disclosed"
                )
                items.append(
                    {
                        "external_id": str(j.get("id", "")),
                        "title": j.get("title", ""),
                        "company": (j.get("company") or {}).get("display_name", "Unspecified"),
                        "category": (j.get("category") or {}).get("label", "Tech & Analytics"),
                        "location": (j.get("location") or {}).get("display_name", "India"),
                        "salary_min_lpa": round(sal_min / 100000, 2) if sal_min else None,
                        "salary_max_lpa": round(sal_max / 100000, 2) if sal_max else None,
                        "salary_label": sal_label,
                        "description": j.get("description", ""),
                        "source_name": self.name,
                        "source_url": j.get("redirect_url", self.base_url),
                        "official_apply_url": j.get("redirect_url", ""),
                        "posted_date": j.get("created", ""),
                        "provenance": "Official Portal Ref",
                        "sector": "Private",
                    }
                )
            return SourceFetchResult(
                source_name=self.name,
                status="ok",
                items=items,
                message=f"Fetched {len(items)} India listings from Adzuna.",
            )
        except Exception as exc:
            return SourceFetchResult(
                source_name=self.name,
                status="unavailable",
                message=f"Adzuna API error: {exc}",
            )
