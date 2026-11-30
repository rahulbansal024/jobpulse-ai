from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.seed import create_default_profile_for_user
from app.db.session import get_db
from app.models.user import (
    CareerPreference,
    Certification,
    Education,
    Profile,
    Project,
    User,
    UserSkill,
)
from app.schemas.profile import (
    DEFAULT_EDUCATION_TIERS,
    EducationSchema,
    GitHubUrlPatch,
    MatchWeightsSchema,
    ProfilePayload,
    ProjectSchema,
)

router = APIRouter(prefix="/profile", tags=["Profile"])


def _serialize_profile(profile: Profile, email: str) -> ProfilePayload:
    prefs = profile.preferences
    weights = MatchWeightsSchema(**(prefs.match_weights or {})) if prefs else MatchWeightsSchema()
    return ProfilePayload(
        fullName=profile.full_name,
        email=email,
        phone=profile.phone,
        city=profile.city,
        state=profile.state,
        country=profile.country,
        age=profile.age,
        nationality=profile.nationality,
        category=profile.category,
        headline=profile.headline,
        careerGoals=profile.career_goals,
        githubUrl=profile.github_url or "",
        dailyStudyHours=profile.daily_study_hours,
        educations=[
            EducationSchema(
                id=e.id,
                degree=e.degree,
                specialization=e.specialization,
                institution=e.institution,
                graduationYear=e.graduation_year,
                scoreType=e.score_type,
                scoreValue=e.score_value,
                isPursuing=e.is_pursuing,
            )
            for e in profile.educations
        ],
        skills=[s.skill_name for s in profile.skills],
        projects=[
            ProjectSchema(
                id=p.id,
                title=p.title,
                description=p.description,
                techStack=p.tech_stack or [],
                url=p.url,
            )
            for p in profile.projects
        ],
        certifications=[c.name for c in profile.certifications],
        languages=profile.languages or [],
        preferredRoles=prefs.preferred_roles if prefs else [],
        govInterests=prefs.gov_interests if prefs else [],
        preferredLocations=prefs.preferred_locations if prefs else [],
        workModes=prefs.work_modes if prefs else [],
        sectorPreference=prefs.sector_preference if prefs else "Both",
        minSalaryLpa=prefs.min_salary_lpa if prefs else 4.5,
        educationTiers=(
            list(prefs.education_tiers)
            if prefs and prefs.education_tiers
            else list(DEFAULT_EDUCATION_TIERS)
        ),
        weights=weights,
    )


@router.get("", response_model=ProfilePayload)
def get_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if not profile:
        profile = create_default_profile_for_user(db, current_user)
        db.commit()
        db.refresh(profile)
    return _serialize_profile(profile, current_user.email)


@router.put("", response_model=ProfilePayload)
def update_profile(
    payload: ProfilePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found.")

    profile.full_name = payload.fullName
    profile.phone = payload.phone
    profile.city = payload.city
    profile.state = payload.state
    profile.country = payload.country
    profile.age = payload.age
    profile.nationality = payload.nationality
    profile.category = payload.category
    profile.headline = payload.headline
    profile.career_goals = payload.careerGoals
    profile.github_url = (payload.githubUrl or "").strip()
    profile.daily_study_hours = payload.dailyStudyHours
    profile.languages = payload.languages

    # Replace child collections cleanly
    profile.educations.clear()
    for edu in payload.educations:
        profile.educations.append(
            Education(
                degree=edu.degree,
                specialization=edu.specialization,
                institution=edu.institution,
                graduation_year=edu.graduationYear,
                score_type=edu.scoreType,
                score_value=edu.scoreValue,
                is_pursuing=edu.isPursuing,
            )
        )

    profile.skills.clear()
    seen = set()
    for sk in payload.skills:
        norm = sk.strip().lower()
        if norm and norm not in seen:
            seen.add(norm)
            profile.skills.append(UserSkill(skill_name=sk.strip(), normalized_name=norm))

    profile.projects.clear()
    for proj in payload.projects:
        profile.projects.append(
            Project(
                title=proj.title,
                description=proj.description,
                tech_stack=proj.techStack,
                url=proj.url,
            )
        )

    profile.certifications.clear()
    for cert in payload.certifications:
        if cert.strip():
            profile.certifications.append(Certification(name=cert.strip()))

    if not profile.preferences:
        profile.preferences = CareerPreference(profile_id=profile.id)

    profile.preferences.preferred_roles = payload.preferredRoles
    profile.preferences.gov_interests = payload.govInterests
    profile.preferences.preferred_locations = payload.preferredLocations
    profile.preferences.work_modes = payload.workModes
    profile.preferences.sector_preference = payload.sectorPreference
    profile.preferences.min_salary_lpa = payload.minSalaryLpa
    profile.preferences.education_tiers = payload.educationTiers or list(DEFAULT_EDUCATION_TIERS)
    profile.preferences.match_weights = payload.weights.model_dump()

    db.commit()
    db.refresh(profile)
    return _serialize_profile(profile, current_user.email)


@router.patch("/github")
def patch_profile_github(
    payload: GitHubUrlPatch,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if not profile:
        profile = create_default_profile_for_user(db, current_user)
    profile.github_url = (payload.githubUrl or "").strip()
    db.commit()
    db.refresh(profile)
    return {"githubUrl": profile.github_url}
