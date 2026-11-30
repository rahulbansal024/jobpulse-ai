from typing import Any, Dict, List

from app.engines.normalizer import (
    compute_skill_relevance,
    extract_skills_from_text,
    infer_education_tier,
)
from app.models.job import Job
from app.models.user import Profile


DEFAULT_WEIGHTS = {
    "skills": 40,
    "education": 20,
    "experience": 15,
    "careerRelevance": 10,
    "location": 5,
    "salary": 5,
    "jobType": 5,
}


def compute_backend_job_match(job: Job, profile: Profile) -> Dict[str, Any]:
    """
    Deterministic weighted job alignment calculator.
    Returns structured scores, matched/missing/partial skills, explanation, and improvements.
    Note: Alignment score is NOT a probability of selection.
    """
    user_skills = [s.skill_name for s in profile.skills]
    user_norm = [s.lower().strip() for s in user_skills]

    req_skills = list(job.required_skills or [])
    pref_skills = list(job.preferred_skills or [])
    all_job_skills = req_skills + [s for s in pref_skills if s not in req_skills]

    matched: List[str] = []
    partial: List[str] = []
    missing: List[str] = []

    for sk in all_job_skills:
        sk_l = sk.lower().strip()
        if sk_l in user_norm:
            matched.append(sk)
        elif any(sk_l in u or u in sk_l for u in user_norm):
            partial.append(sk)
        else:
            missing.append(sk)

    total_req = max(len(req_skills), 1)
    req_matched = sum(1 for s in req_skills if s in matched)
    req_partial = sum(1 for s in req_skills if s in partial)
    direct_skills_score = min(100, round(((req_matched + req_partial * 0.5) / total_req) * 100))

    skill_rel_score, _, is_skill_relevant = compute_skill_relevance(
        job.title,
        job.description,
        job.category,
        req_skills,
        pref_skills,
        user_skills,
    )
    skills_score = max(direct_skills_score, round(direct_skills_score * 0.65 + skill_rel_score * 0.35))

    # Education alignment (supports multi-level 10th, 12th, Graduation, and MCA / CS-IT)
    job_tier = getattr(job, "education_tier", None) or infer_education_tier(
        job.title, job.degree_requirements, job.description, job.sector
    )
    user_edu_strings = [
        f"{e.degree} {e.specialization}".lower() for e in profile.educations
    ]
    prefs = profile.preferences
    enabled_tiers = list((prefs.education_tiers if prefs else []) or [
        "10th Pass", "12th Pass", "Graduation (Any Degree)", "MCA / CS-IT"
    ])
    degree_reqs = list(job.degree_requirements or [])
    tier_match = job_tier in enabled_tiers
    edu_match = tier_match or any(
        any(
            req.lower() in ud
            or ("mca" in req.lower() and "mca" in ud)
            or ("computer" in req.lower() and ("mca" in ud or "bca" in ud or "ai" in ud or "cs" in ud))
            or ("graduate" in req.lower() and len(ud) > 0)
            or ("10th" in req.lower() and len(ud) > 0)
            or ("12th" in req.lower() and len(ud) > 0)
            for ud in user_edu_strings
        )
        for req in degree_reqs
    )
    education_score = 100 if (edu_match or not degree_reqs) else 55

    # Experience / fresher suitability
    experience_score = 100 if (job.fresher_eligible or job.exp_min_years <= 0) else 45

    # Career relevance
    preferred_roles = (prefs.preferred_roles if prefs else []) or []
    gov_interests = (prefs.gov_interests if prefs else []) or []
    title_l = job.title.lower()
    cat_l = (job.category or "").lower()
    role_hit = any(
        r.lower() in title_l or title_l in r.lower() or r.lower() in cat_l
        for r in (preferred_roles + gov_interests)
    )
    career_relevance_score = 95 if role_hit else 65

    # Location & mode
    pref_locs = (prefs.preferred_locations if prefs else []) or []
    loc_hit = (
        job.work_mode == "Remote"
        or any(
            l.lower() == "anywhere in india"
            or l.lower() in (job.city or "").lower()
            or l.lower() in (job.state or "").lower()
            for l in pref_locs
        )
    )
    location_score = 100 if loc_hit else 60

    # Salary
    min_sal = prefs.min_salary_lpa if prefs else 4.5
    salary_score = 95 if (not job.salary_max_lpa or job.salary_max_lpa >= min_sal) else 65

    # Job type / sector preference
    sector_pref = prefs.sector_preference if prefs else "Both"
    sector_ok = (
        sector_pref == "Both"
        or (sector_pref == "Private" and job.sector == "Private")
        or (sector_pref == "Government" and job.sector != "Private")
    )
    job_type_score = 100 if sector_ok else 50

    weights = dict(DEFAULT_WEIGHTS)
    if prefs and prefs.match_weights:
        weights.update(prefs.match_weights)

    total_w = max(sum(weights.values()), 1)
    weighted = (
        skills_score * weights.get("skills", 40)
        + education_score * weights.get("education", 20)
        + experience_score * weights.get("experience", 15)
        + career_relevance_score * weights.get("careerRelevance", 10)
        + location_score * weights.get("location", 5)
        + salary_score * weights.get("salary", 5)
        + job_type_score * weights.get("jobType", 5)
    ) / total_w

    overall_score = round(weighted)
    explanation = (
        f"Strong profile alignment across matched skills ({', '.join(matched[:4])})."
        if not missing
        else f"Matches {len(matched)} skills; building {', '.join(missing[:3])} will strengthen role fit."
    )
    improvements = [
        f"Complete hands-on practice and add a verifiable mini-project in {sk}."
        for sk in missing[:3]
    ]

    return {
        "overallScore": overall_score,
        "skillRelevanceScore": skill_rel_score,
        "isSkillRelevant": is_skill_relevant,
        "educationTier": job_tier,
        "breakdown": {
            "skillsScore": skills_score,
            "educationScore": education_score,
            "experienceScore": experience_score,
            "careerRelevanceScore": career_relevance_score,
            "locationScore": location_score,
            "salaryScore": salary_score,
            "jobTypeScore": job_type_score,
        },
        "matchedSkills": matched,
        "missingSkills": missing,
        "partialSkills": partial,
        "explanation": explanation,
        "improvements": improvements,
        "disclaimer": "Deterministic alignment score based on profile criteria — not a selection probability.",
    }


def deterministic_semantic_jd(job: Job) -> Dict[str, Any]:
    """Fallback semantic JD breakdown when external LLM API keys are not configured."""
    skills = extract_skills_from_text(f"{job.title} {job.description}", job.required_skills)
    return {
        "summary": (job.description or "")[:320] or f"{job.title} at {job.organization}.",
        "mandatory_skills": list(job.required_skills or skills),
        "preferred_skills": list(job.preferred_skills or []),
        "soft_skills": ["Analytical Communication", "Problem Solving"] if "analyst" in job.title.lower() else ["Collaboration"],
        "role_focus": job.category or job.employment_type,
        "provenance": "Deterministic JD Parser (No external LLM key configured)",
    }
