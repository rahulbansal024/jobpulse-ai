import inspect
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.engines.dedup import find_duplicate_job, merge_job_record
from app.engines.normalizer import expand_search_keywords, is_irrelevant_noise_job, normalize_raw_job
from app.engines.trust import evaluate_job_trust
from app.models.job import GovNotification, Job, JobSkill, JobSource
from app.providers.sources import ALL_SOURCES, BaseJobSource


def upsert_normalized_job(db: Session, raw: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize, score trust, deduplicate, and insert or merge a job record."""
    normalized = normalize_raw_job(raw)
    lifecycle_status = normalized.pop("lifecycle_status", "Active")
    risk_level, indicators = evaluate_job_trust(normalized)
    normalized["trust_risk_level"] = risk_level
    normalized["trust_indicators"] = indicators

    source_row = db.query(JobSource).filter(JobSource.name == normalized["source_name"]).first()
    if not source_row:
        source_row = JobSource(
            name=normalized["source_name"],
            source_type="discovered",
            base_url=normalized.get("source_url", "")[:500],
            is_enabled=True,
        )
        db.add(source_row)
        db.flush()

    existing = find_duplicate_job(db, normalized)
    if existing:
        merge_job_record(existing, normalized)
        existing.title = normalized["title"]
        existing.normalized_title = normalized["normalized_title"]
        existing.trust_risk_level = risk_level
        existing.trust_indicators = indicators
        if existing.sector in ("Government", "Banking", "PSU"):
            if existing.gov_notification:
                existing.gov_notification.lifecycle_status = lifecycle_status
            else:
                db.add(
                    GovNotification(
                        job_id=existing.id,
                        pay_level="Check Official PDF",
                        lifecycle_status=lifecycle_status,
                    )
                )
        db.flush()
        return {"action": "merged", "job": existing}

    job = Job(
        source_id=source_row.id,
        **normalized,
    )
    db.add(job)
    db.flush()

    if job.sector in ("Government", "Banking", "PSU"):
        db.add(
            GovNotification(
                job_id=job.id,
                pay_level="Check Official PDF",
                lifecycle_status=lifecycle_status,
            )
        )

    for sk in normalized.get("required_skills", []):
        db.add(
            JobSkill(
                job_id=job.id,
                skill_name=sk,
                normalized_name=sk.lower(),
                is_mandatory=True,
            )
        )
    return {"action": "inserted", "job": job}


def run_discovery_pipeline(
    db: Session,
    query: str = "data analyst",
    limit_per_source: int = 10,
    sources: Optional[List[BaseJobSource]] = None,
    include_quota_sources: bool = True,
    max_days_old: Optional[int] = None,
) -> Dict[str, Any]:
    """Run enabled compliant sources, normalize, deduplicate, and return transparent per-source report."""
    active_sources = sources if sources is not None else ALL_SOURCES
    expanded_terms = expand_search_keywords(query)
    search_term = expanded_terms[0] if expanded_terms else query

    reports = []
    total_inserted = 0
    total_merged = 0

    for src in active_sources:
        if not include_quota_sources and getattr(src, "quota_protected", False):
            reports.append(
                {
                    "source": src.name,
                    "source_type": src.source_type,
                    "status": "skipped_quota_protection",
                    "fetched": 0,
                    "inserted": 0,
                    "merged": 0,
                    "message": "Skipped in background schedule to protect test API quota (run manually to include).",
                }
            )
            continue

        sig = inspect.signature(src.fetch_jobs)
        if "max_days_old" in sig.parameters and max_days_old is not None:
            res = src.fetch_jobs(query=search_term, limit=limit_per_source, max_days_old=max_days_old)
        else:
            res = src.fetch_jobs(query=search_term, limit=limit_per_source)
        inserted = 0
        merged = 0

        source_row = db.query(JobSource).filter(JobSource.name == src.name).first()
        if not source_row:
            source_row = JobSource(
                name=src.name,
                source_type=src.source_type,
                base_url=src.base_url,
                is_enabled=True,
            )
            db.add(source_row)
            db.flush()

        for raw_item in res.items:
            if is_irrelevant_noise_job(
                raw_item.get("title", ""),
                raw_item.get("description", ""),
                raw_item.get("exp_min_years"),
                raw_item.get("sector", "Private"),
            ):
                continue
            outcome = upsert_normalized_job(db, raw_item)
            if outcome["action"] == "inserted":
                inserted += 1
            else:
                merged += 1

        source_row.last_synced_at = datetime.now(timezone.utc)
        total_inserted += inserted
        total_merged += merged

        reports.append(
            {
                "source": src.name,
                "source_type": src.source_type,
                "status": res.status,
                "fetched": len(res.items),
                "inserted": inserted,
                "merged": merged,
                "message": res.message,
            }
        )

    db.commit()
    return {
        "query": query,
        "max_days_old": max_days_old,
        "expanded_terms": expanded_terms,
        "total_inserted": total_inserted,
        "total_merged": total_merged,
        "sources": reports,
    }
