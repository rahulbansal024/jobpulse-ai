import re
from typing import Any, Dict, List

from app.models.job import Job
from app.models.user import Profile


def _parse_age_range(age_limit: str | None) -> tuple[int | None, int | None]:
    if not age_limit:
        return (None, None)
    nums = [int(n) for n in re.findall(r"\b(\d{2})\b", age_limit)]
    if not nums:
        return (None, None)
    low = age_limit.lower()
    if "up to" in low or "upto" in low or "max" in low or len(nums) == 1:
        return (18, max(nums))
    return (nums[0], max(nums[1:]))


def evaluate_backend_eligibility(job: Job, profile: Profile) -> Dict[str, Any]:
    """
    Gate-based eligibility analyzer.
    Mandatory government and degree rules act as strict pass/fail/unclear gates,
    never weighted points. Never guarantees eligibility.
    """
    gates: List[Dict[str, Any]] = []
    conditions: List[str] = []
    missing_info: List[str] = []

    primary_edu = profile.educations[0] if profile.educations else None
    completed_edus = [e for e in profile.educations if not e.is_pursuing]
    all_edu_text = " ".join(f"{e.degree} {e.specialization}" for e in profile.educations).lower()
    completed_edu_text = " ".join(f"{e.degree} {e.specialization}" for e in completed_edus).lower()
    degree_label = (
        f"{primary_edu.degree} ({primary_edu.specialization})"
        + (" - Pursuing" if primary_edu.is_pursuing else "")
        if primary_edu
        else "Not specified"
    )

    degree_reqs = list(job.degree_requirements or [])
    job_tier = getattr(job, "education_tier", None) or "Graduation (Any Degree)"
    is_lower_tier = job_tier in ("10th Pass", "12th Pass", "Graduation (Any Degree)")

    degree_ok = True
    if degree_reqs and profile.educations:
        if is_lower_tier and (completed_edus or any(k in all_edu_text for k in ("bca", "b.tech", "b.sc", "mca", "b.a", "b.com", "graduate"))):
            degree_ok = True
        else:
            degree_ok = any(
                req.lower() in all_edu_text
                or ("mca" in req.lower() and "mca" in all_edu_text)
                or ("any graduate" in req.lower())
                or ("graduation" in req.lower())
                or ("10th" in req.lower())
                or ("12th" in req.lower())
                or ("relevant" in req.lower())
                or ("computer" in req.lower() and ("mca" in all_edu_text or "bca" in all_edu_text or "cs" in all_edu_text or "ai" in all_edu_text))
                for req in degree_reqs
            )
    elif degree_reqs and not profile.educations:
        degree_ok = False

    # Government notifications require degree completion before cutoff date
    is_gov = job.sector != "Private"
    deg_gate_result: Any = degree_ok
    requires_mca_or_pg = job_tier == "MCA / CS-IT" or any(
        "mca" in r.lower() or "post graduate" in r.lower() for r in degree_reqs
    )
    if is_gov and primary_edu and primary_edu.is_pursuing and (requires_mca_or_pg or not completed_edu_text):
        deg_gate_result = "unclear"
        conditions.append(
            "Final degree/provisional passing certificate must be declared on or before official closing date."
        )
        missing_info.append("Official notification final-result cutoff date vs graduation date")

    gates.append(
        {
            "criterion": "Educational Qualification Gate",
            "required": " / ".join(degree_reqs) if degree_reqs else "Not specified in posting",
            "userValue": degree_label,
            "passed": deg_gate_result,
        }
    )

    # Experience Gate
    exp_ok = bool(job.fresher_eligible or job.exp_min_years <= 0)
    gates.append(
        {
            "criterion": "Experience Gate",
            "required": "Fresher Eligible (0 yrs)" if exp_ok else f"{job.exp_min_years}+ yrs",
            "userValue": "Fresher / Early Career",
            "passed": exp_ok,
        }
    )

    # Nationality Gate
    nat_ok = (profile.nationality or "").strip().lower() == "india"
    gates.append(
        {
            "criterion": "Nationality Gate",
            "required": "Citizen of India / Eligible",
            "userValue": profile.nationality or "Not specified",
            "passed": nat_ok,
        }
    )

    # Age Gate for government / PSU notifications
    if job.gov_notification and job.gov_notification.age_limit:
        min_a, max_a = _parse_age_range(job.gov_notification.age_limit)
        cutoff = job.gov_notification.age_cutoff_date
        age_passed: Any = True
        if min_a is not None and max_a is not None:
            if profile.age < min_a or profile.age > max_a:
                age_passed = "unclear" if profile.category != "General" else False
            elif not cutoff or "verify" in cutoff.lower():
                age_passed = "unclear"
                missing_info.append("Official age calculation cutoff date")
        gates.append(
            {
                "criterion": "Age Limit Gate",
                "required": f"{job.gov_notification.age_limit} (Cutoff: {cutoff or 'Check official PDF'})",
                "userValue": f"{profile.age} yrs ({profile.category})",
                "passed": age_passed,
            }
        )

    has_fail = any(g["passed"] is False for g in gates)
    has_unclear = any(g["passed"] == "unclear" for g in gates)

    if has_fail:
        status = "Not Eligible"
        explanation = "One or more mandatory eligibility gates (degree, experience, or age) are not met."
    elif has_unclear:
        status = "Eligibility Unclear"
        explanation = "Eligibility unclear – verify directly from the official notification."
    elif is_gov:
        status = "Likely Eligible"
        explanation = "Primary degree, age, and nationality align; confirm exact notification clauses before applying."
    else:
        status = "Eligible"
        explanation = "Structured profile criteria align with listed role requirements."

    return {
        "status": status,
        "explanation": explanation,
        "conditions": conditions,
        "missingInfo": missing_info,
        "gates": gates,
        "source": job.source_name,
        "officialNotification": job.official_notification_url or job.official_apply_url,
        "verificationDate": job.verification_timestamp,
    }
