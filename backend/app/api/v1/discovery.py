from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.v1.jobs import _serialize_job
from app.core.security import get_current_user
from app.db.session import get_db
from app.engines.trust import evaluate_job_trust
from app.models.job import Job, JobSource
from app.models.user import User
from app.providers.sources import ALL_SOURCES
from app.providers.sources.url_importer import fetch_and_extract_job_url
from app.schemas.job import JobOut
from app.services.discovery_service import run_discovery_pipeline, upsert_normalized_job

router = APIRouter(tags=["Discovery & Trust"])


class DiscoveryRunRequest(BaseModel):
    query: str = Field(default="data analyst", max_length=120)
    limit_per_source: int = Field(default=10, ge=1, le=25)
    include_quota_sources: bool = True
    max_days_old: Optional[int] = Field(default=None, ge=1, le=90)


class IngestUrlRequest(BaseModel):
    url: str = Field(..., min_length=10, max_length=500)


class TrustCheckResponse(BaseModel):
    jobId: str
    trustRiskLevel: str
    trustIndicators: List[str]
    disclaimer: str = (
        "Heuristic risk indicators only; verify official domain ownership before applying or paying fees."
    )


@router.get("/discovery/sources")
def list_discovery_sources(db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    """List configured compliant job sources and their latest sync timestamps."""
    db_rows = {r.name: r for r in db.query(JobSource).all()}
    result = []
    for src in ALL_SOURCES:
        row = db_rows.get(src.name)
        result.append(
            {
                "name": src.name,
                "source_type": src.source_type,
                "base_url": src.base_url,
                "requires_auth": src.requires_auth,
                "is_enabled": row.is_enabled if row else True,
                "last_synced_at": row.last_synced_at.isoformat() if row and row.last_synced_at else None,
            }
        )
    return result


@router.post("/discovery/run")
def run_discovery(
    payload: DiscoveryRunRequest,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Run compliant discovery pipeline across enabled sources."""
    return run_discovery_pipeline(
        db=db,
        query=payload.query,
        limit_per_source=payload.limit_per_source,
        include_quota_sources=payload.include_quota_sources,
        max_days_old=payload.max_days_old,
    )


@router.post("/jobs/ingest-url", response_model=JobOut)
def ingest_official_url(
    payload: IngestUrlRequest,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch, normalize, deduplicate, and trust-score a permitted official career URL."""
    try:
        raw = fetch_and_extract_job_url(payload.url.strip())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to fetch URL: {exc}") from exc

    outcome = upsert_normalized_job(db, raw)
    db.commit()
    db.refresh(outcome["job"])
    return _serialize_job(outcome["job"])


@router.post("/jobs/{job_id}/trust-check", response_model=TrustCheckResponse)
def check_job_trust(job_id: str, db: Session = Depends(get_db)):
    """Run Trust & Scam Risk Analyzer on a stored job record."""
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    risk_level, indicators = evaluate_job_trust(
        {
            "title": job.title,
            "company": job.company,
            "description": job.description,
            "official_apply_url": job.official_apply_url,
            "source_url": job.source_url,
            "sector": job.sector,
            "salary_max_lpa": job.salary_max_lpa,
            "fresher_eligible": job.fresher_eligible,
            "employment_type": job.employment_type,
        }
    )
    job.trust_risk_level = risk_level
    job.trust_indicators = indicators
    db.commit()

    return TrustCheckResponse(
        jobId=job.id,
        trustRiskLevel=risk_level,
        trustIndicators=indicators,
    )
