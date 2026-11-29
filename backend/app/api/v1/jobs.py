from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.session import get_db
from app.engines.normalizer import clean_job_title, infer_gov_lifecycle_status
from app.models.job import GovNotification, Job, JobSkill
from app.models.user import User
from app.schemas.job import GovMetaSchema, JobCreate, JobOut

router = APIRouter(prefix="/jobs", tags=["Jobs"])


def _serialize_job(job: Job) -> JobOut:
    cleaned_title = clean_job_title(job.title)
    gov_meta = None
    if job.gov_notification:
        g = job.gov_notification
        lifecycle = infer_gov_lifecycle_status(cleaned_title, job.description, g.lifecycle_status)
        gov_meta = GovMetaSchema(
            vacancyCount=g.vacancy_count,
            payLevel=g.pay_level,
            ageLimit=g.age_limit,
            ageCutoffDate=g.age_cutoff_date,
            ageRelaxation=g.age_relaxation,
            applicationFee=g.application_fee,
            selectionProcess=g.selection_process or [],
            examStages=g.exam_stages or [],
            lifecycleStatus=lifecycle,
        )
    elif job.sector in ("Government", "Banking", "PSU"):
        gov_meta = GovMetaSchema(
            payLevel="Check Official PDF",
            lifecycleStatus=infer_gov_lifecycle_status(cleaned_title, job.description, "Active"),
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
    fresher_only: bool = Query(default=False),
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
