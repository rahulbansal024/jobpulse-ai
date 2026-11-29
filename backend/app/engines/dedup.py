import re
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from sqlalchemy.orm import Session

from app.models.job import Job

OFFICIAL_DOMAIN_HINTS = (".gov.in", ".nic.in", ".ac.in", "ibps.in", "sbi.co.in", "rbi.org.in")


def _token_set(text: str) -> set:
    return set(re.findall(r"[a-z0-9]{3,}", (text or "").lower()))


def jaccard_similarity(a: str, b: str) -> float:
    sa, sb = _token_set(a), _token_set(b)
    if not sa or not sb:
        return 0.0
    return len(sa & sb) / len(sa | sb)


def _is_official_url(url: str) -> bool:
    host = (urlparse(url or "").netloc or "").lower()
    return any(hint in host for hint in OFFICIAL_DOMAIN_HINTS)


def find_duplicate_job(db: Session, normalized: Dict[str, Any]) -> Optional[Job]:
    """Locate an existing Job matching external_id, URL, dedup_hash, or high title+company+desc similarity."""
    if normalized.get("external_id"):
        by_ext = (
            db.query(Job)
            .filter(
                Job.external_id == normalized["external_id"],
                Job.source_name == normalized["source_name"],
            )
            .first()
        )
        if by_ext:
            return by_ext

    if normalized.get("official_apply_url"):
        by_url = (
            db.query(Job)
            .filter(Job.official_apply_url == normalized["official_apply_url"])
            .first()
        )
        if by_url:
            return by_url

    by_hash = (
        db.query(Job)
        .filter(Job.dedup_hash == normalized["dedup_hash"])
        .first()
    )
    if by_hash:
        return by_hash

    # Fuzzy check across same normalized title + company prefix
    candidates = (
        db.query(Job)
        .filter(Job.normalized_title == normalized["normalized_title"])
        .all()
    )
    for cand in candidates:
        company_sim = jaccard_similarity(cand.company, normalized["company"])
        desc_sim = jaccard_similarity(cand.description, normalized["description"])
        if company_sim >= 0.6 and (desc_sim >= 0.55 or not normalized["description"]):
            return cand

    return None


def merge_job_record(existing: Job, incoming: Dict[str, Any]) -> Job:
    """Merge newer/official information into an existing Job while preserving source provenance."""
    meta: Dict[str, Any] = dict(existing.extra_metadata or {})
    merged_sources: List[Dict[str, str]] = list(meta.get("merged_sources") or [])

    if existing.source_url and existing.source_url not in [m.get("url") for m in merged_sources]:
        merged_sources.append({"source": existing.source_name, "url": existing.source_url})

    if incoming.get("source_url") and incoming["source_url"] not in [m.get("url") for m in merged_sources]:
        merged_sources.append({"source": incoming["source_name"], "url": incoming["source_url"]})

    meta["merged_sources"] = merged_sources
    existing.extra_metadata = meta

    # Prefer official URL over third-party aggregator URL
    incoming_apply = incoming.get("official_apply_url") or ""
    if incoming_apply and (_is_official_url(incoming_apply) or not existing.official_apply_url):
        existing.official_apply_url = incoming_apply

    if not existing.deadline_date and incoming.get("deadline_date"):
        existing.deadline_date = incoming["deadline_date"]

    if len(incoming.get("description") or "") > len(existing.description or ""):
        existing.description = incoming["description"]

    if incoming.get("required_skills"):
        merged_skills = list(dict.fromkeys([*(existing.required_skills or []), *incoming["required_skills"]]))
        existing.required_skills = merged_skills

    existing.verification_timestamp = incoming.get("verification_timestamp") or existing.verification_timestamp
    return existing
