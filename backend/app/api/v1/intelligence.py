from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.seed import create_default_profile_for_user
from app.db.session import get_db
from app.engines.eligibility import evaluate_backend_eligibility
from app.engines.matching import compute_backend_job_match, deterministic_semantic_jd
from app.models.intelligence import EligibilityAnalysis, JobMatchScore
from app.models.job import Job
from app.models.user import Profile, User
from app.providers.llm import get_llm_provider

router = APIRouter(tags=["AI Matching & Eligibility"])


def _get_or_init_profile(db: Session, user: User) -> Profile:
    profile = db.query(Profile).filter(Profile.user_id == user.id).first()
    if not profile:
        profile = create_default_profile_for_user(db, user)
        db.commit()
        db.refresh(profile)
    return profile


@router.get("/llm/status")
def get_llm_status() -> Dict[str, Any]:
    """Report active LLM provider configuration without exposing secrets."""
    provider = get_llm_provider()
    return {
        "provider": provider.provider_name,
        "model": provider.model_name,
        "configured": provider.is_configured(),
        "fallbackMode": not provider.is_configured(),
    }


@router.post("/jobs/{job_id}/match")
def analyze_job_match(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Compute and persist deterministic profile alignment & skill gap roadmap."""
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    profile = _get_or_init_profile(db, current_user)
    result = compute_backend_job_match(job, profile)

    record = JobMatchScore(
        user_id=current_user.id,
        job_id=job.id,
        overall_score=result["overallScore"],
        breakdown_json=result["breakdown"],
        matched_skills=result["matchedSkills"],
        missing_skills=result["missingSkills"],
        partial_skills=result["partialSkills"],
        explanation=result["explanation"],
    )
    db.add(record)
    db.commit()

    return {"jobId": job.id, "matchId": record.id, **result}


@router.post("/jobs/{job_id}/eligibility")
def analyze_job_eligibility(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Evaluate and persist strict gate-based eligibility analysis."""
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    profile = _get_or_init_profile(db, current_user)
    result = evaluate_backend_eligibility(job, profile)

    record = EligibilityAnalysis(
        user_id=current_user.id,
        job_id=job.id,
        status=result["status"],
        gates_json=result["gates"],
        conditions=result["conditions"],
        missing_info=result["missingInfo"],
        explanation=result["explanation"],
        citation=f"{result['source']} ({result['verificationDate']})",
    )
    db.add(record)
    db.commit()

    return {"jobId": job.id, "analysisId": record.id, **result}


@router.post("/jobs/{job_id}/semantic-analyze")
def semantic_analyze_job(
    job_id: str,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Interpret job description via configured LLM provider or deterministic parser fallback."""
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    provider = get_llm_provider()
    if provider.is_configured():
        try:
            extracted = provider.analyze_job_description(job.title, job.description)
            if extracted:
                return {
                    "jobId": job.id,
                    "provider": provider.provider_name,
                    "model": provider.model_name,
                    "provenance": "AI-Extracted",
                    **extracted,
                }
        except Exception:
            pass

    fallback = deterministic_semantic_jd(job)
    return {"jobId": job.id, "provider": "deterministic", "model": "rule-based", **fallback}
