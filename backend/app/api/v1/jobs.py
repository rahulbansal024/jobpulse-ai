from datetime import datetime, timedelta, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.session import get_db
from app.engines.gov_guides import resolve_gov_portal_guide
from app.engines.normalizer import (
    clean_job_title,
    compute_skill_relevance,
    infer_education_tier,
    infer_gov_lifecycle_status,
    infer_gov_region,
    is_irrelevant_noise_job,
)
from app.models.job import GovNotification, Job, JobSkill
from app.models.user import User
from app.schemas.job import GovMetaSchema, JobCreate, JobOut

router = APIRouter(prefix="/jobs", tags=["Jobs"])


def _serialize_job(job: Job) -> JobOut:
    cleaned_title = clean_job_title(job.title)
    gov_meta = None
    if job.gov_notification or job.sector in ("Government", "Banking", "PSU"):
        guide = resolve_gov_portal_guide(
            title=cleaned_title,
            company=job.company,
            organization=job.organization,
            source_name=job.source_name,
            apply_url=job.official_apply_url or job.source_url,
        )
        g = job.gov_notification
        lifecycle = infer_gov_lifecycle_status(
            cleaned_title,
            job.description,
            g.lifecycle_status if g else "Active",
        )
        raw_pay = g.pay_level if g else None
        pay_level = raw_pay if (raw_pay and raw_pay != "Check Official PDF") else "Verify Pay Scale in Official PDF"
        gov_meta = GovMetaSchema(
            vacancyCount=g.vacancy_count if g else None,
            payLevel=pay_level,
            ageLimit=(g.age_limit if g and g.age_limit else guide.get("defaultAge")),
            ageCutoffDate=g.age_cutoff_date if g else None,
            ageRelaxation=g.age_relaxation if g else None,
            applicationFee=(g.application_fee if g and g.application_fee else guide.get("defaultFee")),
            selectionProcess=(g.selection_process if g and g.selection_process else guide.get("defaultSelection", [])),
            examStages=(g.exam_stages if g and g.exam_stages else guide.get("defaultStages", [])),
            lifecycleStatus=lifecycle,
            portalName=guide.get("portalName"),
            howToApplySteps=guide.get("howToApplySteps", []),
            documentsChecklist=guide.get("documentsChecklist", []),
        )

    return JobOut(
        id=job.id,
        title=cleaned_title,
        company=job.company,
        organization=job.organization,
        logoText=job.logo_text,
        logoBg=job.logo_bg,
        sector=job.sector,
        category=job.category,
        employmentType=job.employment_type,
        workMode=job.work_mode,
        city=job.city,
        state=job.state,
        country=job.country,
        salaryMinLpa=job.salary_min_lpa,
        salaryMaxLpa=job.salary_max_lpa,
        salaryLabel=job.salary_label,
        expMinYears=job.exp_min_years,
        expMaxYears=job.exp_max_years,
        fresherEligible=job.fresher_eligible,
        degreeRequirements=job.degree_requirements or [],
        educationTier=(
            getattr(job, "education_tier", None)
            or infer_education_tier(cleaned_title, job.degree_requirements, job.description, job.sector)
        ),
        region=(
            getattr(job, "region", None)
            or infer_gov_region(cleaned_title, job.company, job.organization, job.state, job.sector)
        ),
        minPercentageOrCgpa=job.min_percentage_or_cgpa,
        requiredSkills=job.required_skills or [],
        preferredSkills=job.preferred_skills or [],
        description=job.description,
        responsibilities=job.responsibilities or [],
        source=job.source_name,
        sourceUrl=job.source_url,
        officialApplyUrl=job.official_apply_url,
        officialNotificationUrl=job.official_notification_url,
        postedDate=job.posted_date,
        deadlineDate=job.deadline_date,
        examDate=job.exam_date,
        provenance=job.provenance,
        verificationTimestamp=job.verification_timestamp,
        trustRiskLevel=job.trust_risk_level,
        trustIndicators=job.trust_indicators or [],
        govMeta=gov_meta,
        extraMetadata=job.extra_metadata or {},
    )


@router.get("", response_model=List[JobOut])
def list_jobs(
    q: Optional[str] = Query(default=None),
    sector: Optional[str] = Query(default=None),
    work_mode: Optional[str] = Query(default=None),
    education_tier: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
    fresher_only: bool = Query(default=False),
    fresher_relevant: bool = Query(default=False),
    skill_relevant: bool = Query(default=False),
    max_days_old: Optional[int] = Query(default=None, ge=1, le=365),
    db: Session = Depends(get_db),
):
    query = db.query(Job)
    if sector and sector != "All":
        query = query.filter(Job.sector == sector)
    if work_mode and work_mode != "All":
        query = query.filter(Job.work_mode == work_mode)
    if fresher_only:
        query = query.filter(Job.fresher_eligible.is_(True))

    jobs = query.order_by(Job.created_at.desc()).all()
    if fresher_relevant:
        jobs = [
            j
            for j in jobs
            if not is_irrelevant_noise_job(j.title, j.description, j.exp_min_years, j.sector)
        ]
    if education_tier and education_tier != "All":
        allowed_tiers = {t.strip().lower() for t in education_tier.split(",") if t.strip()}
        jobs = [
            j
            for j in jobs
            if (
                getattr(j, "education_tier", None)
                or infer_education_tier(j.title, j.degree_requirements, j.description, j.sector)
            ).lower()
            in allowed_tiers
        ]
    if region and region != "All":
        reg_low = region.strip().lower()
        jobs = [
            j
            for j in jobs
            if reg_low in (
                getattr(j, "region", None)
                or infer_gov_region(j.title, j.company, j.organization, j.state, j.sector)
            ).lower()
            or (reg_low == "all india")
        ]
    if skill_relevant:
        scored_jobs = []
        for j in jobs:
            rel_score, _, is_rel = compute_skill_relevance(
                j.title, j.description, j.category, j.required_skills, j.preferred_skills
            )
            if is_rel:
                scored_jobs.append((rel_score, j))
        scored_jobs.sort(key=lambda pair: pair[0], reverse=True)
        jobs = [pair[1] for pair in scored_jobs]
    if max_days_old is not None:
        cutoff = (datetime.now(timezone.utc).date() - timedelta(days=max_days_old)).isoformat()
        filtered_by_date = []
        for j in jobs:
            pd = (j.posted_date or "").strip()
            if len(pd) >= 10 and pd[:4].isdigit():
                if pd[:10] >= cutoff:
                    filtered_by_date.append(j)
            else:
                filtered_by_date.append(j)
        jobs = filtered_by_date
    if q:
        needle = q.strip().lower()
        jobs = [
            j
            for j in jobs
            if needle in j.title.lower()
            or needle in j.company.lower()
            or any(needle in s.lower() for s in (j.required_skills or []))
        ]
    return [_serialize_job(j) for j in jobs]


@router.get("/{job_id}", response_model=JobOut)
def get_job(job_id: str, db: Session = Depends(get_db)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return _serialize_job(job)


@router.post("", response_model=JobOut, status_code=status.HTTP_201_CREATED)
def create_job(
    payload: JobCreate,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = Job(
        title=payload.title,
        normalized_title=payload.title.strip().lower(),
        company=payload.company,
        organization=payload.organization or payload.company,
        logo_text=payload.company[:2].upper(),
        sector=payload.sector,
        category=payload.category,
        employment_type=payload.employmentType,
        work_mode=payload.workMode,
        city=payload.city,
        state=payload.state,
        country=payload.country,
        salary_min_lpa=payload.salaryMinLpa,
        salary_max_lpa=payload.salaryMaxLpa,
        salary_label=payload.salaryLabel,
        exp_min_years=payload.expMinYears,
        exp_max_years=payload.expMaxYears,
        fresher_eligible=payload.fresherEligible,
        degree_requirements=payload.degreeRequirements,
        education_tier=(
            payload.educationTier
            or infer_education_tier(payload.title, payload.degreeRequirements, payload.description, payload.sector)
        ),
        region=(
            payload.region
            or infer_gov_region(payload.title, payload.company, payload.organization or payload.company, payload.state, payload.sector)
        ),
        min_percentage_or_cgpa=payload.minPercentageOrCgpa,
        required_skills=payload.requiredSkills,
        preferred_skills=payload.preferredSkills,
        description=payload.description,
        responsibilities=payload.responsibilities,
        source_name=payload.source,
        source_url=payload.sourceUrl,
        official_apply_url=payload.officialApplyUrl,
        official_notification_url=payload.officialNotificationUrl,
        posted_date=payload.postedDate,
        deadline_date=payload.deadlineDate,
        exam_date=payload.examDate,
        provenance=payload.provenance,
        verification_timestamp=payload.verificationTimestamp,
        trust_risk_level=payload.trustRiskLevel,
        trust_indicators=payload.trustIndicators,
    )
    db.add(job)
    db.flush()

    for sk in payload.requiredSkills:
        db.add(JobSkill(job_id=job.id, skill_name=sk, normalized_name=sk.lower(), is_mandatory=True))

    if payload.govMeta:
        db.add(
            GovNotification(
                job_id=job.id,
                vacancy_count=payload.govMeta.vacancyCount,
                pay_level=payload.govMeta.payLevel,
                age_limit=payload.govMeta.ageLimit,
                age_cutoff_date=payload.govMeta.ageCutoffDate,
                age_relaxation=payload.govMeta.ageRelaxation,
                application_fee=payload.govMeta.applicationFee,
                selection_process=payload.govMeta.selectionProcess,
                exam_stages=payload.govMeta.examStages,
                lifecycle_status=payload.govMeta.lifecycleStatus,
            )
        )

    db.commit()
    db.refresh(job)
    return _serialize_job(job)
