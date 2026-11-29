"""
Deterministic 7-criterion ATS 90+ Audit Checklist ported from ResumeForge AI.
Evaluates Contact, Headings, Formatting/URL Hygiene, Bullet Verbs, Measurable Impact,
Grammar/Spelling Hygiene, and Role/Keyword Relevance on a 100-point scale.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

from app.models.job import Job

STANDARD_ATS_HEADINGS = ("summary", "skills", "experience", "projects", "education")

COMMON_MISSPELLINGS: Dict[str, str] = {
    "recieve": "receive",
    "occured": "occurred",
    "seperate": "separate",
    "acheivement": "achievement",
    "managment": "management",
    "experiance": "experience",
    "responsbility": "responsibility",
    "responsibilites": "responsibilities",
    "developement": "development",
    "algoritm": "algorithm",
    "databse": "database",
    "anaylsis": "analysis",
    "programing": "programming",
    "langauge": "language",
    "sucessful": "successful",
    "enviroment": "environment",
    "performace": "performance",
    "optmized": "optimized",
    "teh": "the",
}

WEAK_OPENER_REPLACEMENTS: List[Tuple[re.Pattern, str]] = [
    (re.compile(r"^(?:was\s+)?responsible\s+for\s+building\s+", re.I), "Built "),
    (re.compile(r"^(?:was\s+)?responsible\s+for\s+developing\s+", re.I), "Developed "),
    (re.compile(r"^(?:was\s+)?responsible\s+for\s+analyzing\s+", re.I), "Analyzed "),
    (re.compile(r"^(?:was\s+)?responsible\s+for\s+managing\s+", re.I), "Managed "),
    (re.compile(r"^(?:was\s+)?responsible\s+for\s+", re.I), "Executed "),
    (re.compile(r"^worked\s+on\s+building\s+", re.I), "Built "),
    (re.compile(r"^worked\s+on\s+developing\s+", re.I), "Developed "),
    (re.compile(r"^worked\s+on\s+creating\s+", re.I), "Created "),
    (re.compile(r"^worked\s+on\s+", re.I), "Developed "),
    (re.compile(r"^helped\s+(?:with|in|to)\s+build(?:ing)?\s+", re.I), "Built "),
    (re.compile(r"^helped\s+(?:with|in|to)\s+analyz(?:e|ing)\s+", re.I), "Analyzed "),
    (re.compile(r"^helped\s+(?:with|in|to)\s+", re.I), "Contributed to "),
    (re.compile(r"^assisted\s+(?:with|in)\s+", re.I), "Supported "),
    (re.compile(r"^duties\s+included\s+", re.I), "Delivered "),
    (re.compile(r"^tasked\s+with\s+", re.I), "Managed "),
]

FILLER_PHRASE_CLEANUPS: List[Tuple[re.Pattern, str]] = [
    (re.compile(r"\bin order to\b", re.I), "to"),
    (re.compile(r"\bwith the help of\b", re.I), "using"),
    (re.compile(r"\bby making use of\b", re.I), "using"),
    (re.compile(r"\bsuccessfully\s+", re.I), ""),
    (re.compile(r"\beffectively\s+", re.I), ""),
    (re.compile(r"\bvarious\s+", re.I), ""),
]

_FILLER_SOFT_SKILLS = {
    "logical reasoning", "communication", "verbal communication", "written communication",
    "interpersonal skills", "teamwork", "collaboration", "problem solving", "problem-solving",
    "time management", "hardworking", "self-motivated", "adaptability", "quick learner",
    "leadership", "critical thinking", "analytical thinking", "attention to detail",
}

STRONG_ACTION_VERBS = (
    "achieved", "analyzed", "architected", "automated", "built", "created", "cleaned",
    "configured", "consolidated", "delivered", "deployed", "designed", "developed",
    "engineered", "enhanced", "evaluated", "executed", "extracted", "generated",
    "identified", "implemented", "improved", "increased", "integrated", "launched",
    "led", "migrated", "modeled", "monitored", "normalized", "optimized", "orchestrated",
    "parsed", "prepared", "produced", "queried", "reduced", "refactored", "resolved",
    "scaled", "streamlined", "structured", "tested", "trained", "transformed",
    "validated", "visualized",
)

SPELLING_CHECK_TERMS = (
    "recieve", "occured", "seperate", "acheivement", "managment", "experiance",
    "responsbility", "responsibilites", "developement", "algoritm", "databse",
    "anaylsis", "programing", "langauge", "sucessful", "enviroment",
    "performace", "optmized", "teh",
)

PASSIVE_OPENER_RE = re.compile(
    r"^(?:was\s+)?(?:responsible for|worked on|helped (?:with|in|to)|assisted (?:with|in)|duties included|tasked with)\b",
    re.I,
)
RAW_MESSY_URL_RE = re.compile(r"https?://[^\s]{45,}|(?:\?utm_|&fbclid=|\bblob/(?:main|master)/)", re.I)
RAW_FILE_EXT_RE = re.compile(r"\b[\w./-]+\.(?:csv|xlsx|ipynb)\b", re.I)
METRIC_RE = re.compile(r"(?:\d+(?:\.\d+)?\s*%|\b\d{1,3}(?:,\d{3})+\b|\b\d+(?:\.\d+)?\s*[KkMmBb]\b|\b\d+(?:\.\d+)?\s*(?:rows?|records?|tables?|views?|queries|columns?|cols?|measures?|kpis?|endpoints?|projects?|users?|ms|sec|s)\b)", re.I)


def _status_label(score: float, max_score: float) -> str:
    ratio = score / max_score if max_score else 0.0
    if ratio >= 0.8:
        return "Pass"
    if ratio >= 0.5:
        return "Warning"
    return "Needs Work"


def _extract_bullets(text: str) -> List[str]:
    bullets: List[str] = []
    for raw in (text or "").splitlines():
        s = raw.strip()
        if re.match(r"^(?:[-*•●▪]\s+|\d+[.)]\s+)", s):
            cleaned = re.sub(r"^(?:[-*•●▪]\s+|\d+[.)]\s+)", "", s).replace("**", "").strip()
            if len(cleaned.split()) >= 4:
                bullets.append(cleaned)
    return bullets


def _detect_headings(text: str) -> set[str]:
    found = set()
    low = (text or "").lower()
    mapping = {
        "summary": ("summary", "professional summary", "profile", "objective"),
        "skills": ("skills", "technical skills", "core skills", "tech stack"),
        "experience": ("experience", "work experience", "professional experience", "internships", "internship", "projects & experience"),
        "projects": ("projects", "personal projects", "academic projects", "projects & experience"),
        "education": ("education", "academic background", "qualifications"),
    }
    for line in low.splitlines():
        clean_ln = re.sub(r"^[#\s]+|[:\s]+$", "", line.strip())
        for key, aliases in mapping.items():
            if clean_ln in aliases or any(re.match(rf"^#{{1,3}}\s+.*{re.escape(a)}", line.strip()) for a in aliases):
                found.add(key)
    return found


def evaluate_ats_90_audit(resume_text: str, job: Optional[Job] = None) -> Dict[str, Any]:
    """Run deterministic 7-criterion ATS 90+ audit on resume text without fabricating claims."""
    text = (resume_text or "").strip()
    low = text.lower()
    words = len(text.split())
    bullets = _extract_bullets(text)

    criteria: List[Dict[str, Any]] = []
    weaknesses: List[str] = []
    recommendations: List[str] = []

    # 1. Contact & Completeness (10 pts)
    has_email = bool(re.search(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", text))
    has_phone = bool(re.search(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|\d{5}[\s.-]?\d{5}|\d{10})", text))
    has_link = bool(re.search(r"(?:linkedin\.com|github\.com|portfolio)", low))
    has_name = bool(text.splitlines() and len(text.splitlines()[0].strip().lstrip("# ").split()) >= 2)
    c1 = (3.0 if has_email else 0.0) + (2.5 if has_phone else 0.0) + (2.5 if has_link else 0.0) + (2.0 if has_name else 0.0)
    c1_recs = []
    if c1 < 10.0:
        missing = [lbl for ok, lbl in ((has_email, "email"), (has_phone, "phone"), (has_link, "LinkedIn/GitHub"), (has_name, "full name header")) if not ok]
        c1_recs.append(f"Include verified {', '.join(missing)} cleanly at the top.")
    criteria.append({
        "name": "Contact & Completeness",
        "score": round(c1, 1),
        "maxScore": 10.0,
        "status": _status_label(c1, 10.0),
        "details": f"Email={'Yes' if has_email else 'No'}, Phone={'Yes' if has_phone else 'No'}, Link={'Yes' if has_link else 'No'}.",
        "recommendations": c1_recs,
    })

    # 2. Structure & Standard Headings (15 pts)
    detected_headings = _detect_headings(text)
    found_h = [h for h in STANDARD_ATS_HEADINGS if h in detected_headings]
    missing_h = [h for h in STANDARD_ATS_HEADINGS if h not in detected_headings]
    c2 = round(15.0 * (len(found_h) / len(STANDARD_ATS_HEADINGS)), 1)
    c2_recs = [f"Add standard ATS section(s): {', '.join(h.title() for h in missing_h)}."] if missing_h else []
    criteria.append({
        "name": "Structure & Standard Headings",
        "score": c2,
        "maxScore": 15.0,
        "status": _status_label(c2, 15.0),
        "details": f"Detected {len(found_h)}/{len(STANDARD_ATS_HEADINGS)} standard ATS sections.",
        "recommendations": c2_recs,
    })

    # 3. Clean Formatting & Zero Messy/Duplicate URLs (20 pts)
    c3 = 20.0
    c3_recs: List[str] = []
    messy_urls = RAW_MESSY_URL_RE.findall(text)
    raw_file_hits = RAW_FILE_EXT_RE.findall(text)
    if messy_urls:
        c3 -= 4.0
        c3_recs.append("Replace long raw/tracking URLs in bullet text with clean anchor labels or portfolio links.")
    if raw_file_hits:
        c3 -= 2.0
        c3_recs.append(f"Remove raw file extensions ({', '.join(raw_file_hits[:2])}) from resume bullets.")

    # Duplicate line / bullet detection
    norm_bullets = [re.sub(r"\s+", " ", b.lower()) for b in bullets]
    duplicates_found = len(norm_bullets) != len(set(norm_bullets))
    if duplicates_found:
        c3 -= 4.0
        c3_recs.append("Remove duplicate bullets detected across project/experience entries.")

    if words < 140:
        c3 -= 4.0
        c3_recs.append(f"Low word count ({words} words); expand verified projects, skills, and education.")
    elif words > 950:
        c3 -= 3.0
        c3_recs.append(f"High word count ({words} words); keep concise for single-page ATS readability.")

    c3 = max(0.0, round(c3, 1))
    criteria.append({
        "name": "Formatting, Deduplication & URL Hygiene",
        "score": c3,
        "maxScore": 20.0,
        "status": _status_label(c3, 20.0),
        "details": f"Words={words}, MessyURLs={len(messy_urls)}, Duplicates={'Yes' if duplicates_found else 'No'}.",
        "recommendations": c3_recs,
    })

    # 4. Bullet Quality & Strong Action Verbs (20 pts)
    b_count = len(bullets)
    count_pts = 6.0 if b_count >= 5 else (4.0 if b_count >= 3 else (2.0 if b_count >= 1 else 0.0))
    strong_ratio = sum(1 for b in bullets if b.split()[0].lower().rstrip(",:.") in STRONG_ACTION_VERBS) / b_count if b_count else 0.0
    concise_ratio = sum(1 for b in bullets if 5 <= len(b.split()) <= 30) / b_count if b_count else 0.0
    c4 = round(count_pts + (strong_ratio * 9.0) + (concise_ratio * 5.0), 1)
    c4_recs = []
    if b_count < 4:
        c4_recs.append("Aim for 4–8 concise bullet points across projects/experience.")
    if b_count > 0 and strong_ratio < 0.7:
        c4_recs.append("Begin bullets with strong action verbs (Built, Automated, Analyzed, Optimized).")
    criteria.append({
        "name": "Bullet Quality & Action Verbs",
        "score": c4,
        "maxScore": 20.0,
        "status": _status_label(c4, 20.0),
        "details": f"{b_count} bullets; {int(strong_ratio * 100)}% action-verb openers.",
        "recommendations": c4_recs,
    })

    # 5. Measurable Impact & Verified Scale (10 pts)
    metric_bullets = sum(1 for b in bullets if METRIC_RE.search(b))
    m_ratio = metric_bullets / b_count if b_count else 0.0
    c5 = 10.0 if m_ratio >= 0.40 else (7.5 if m_ratio >= 0.25 else (5.0 if m_ratio >= 0.10 else (3.0 if METRIC_RE.search(text) else 0.0)))
    c5_recs = ["Import verified GitHub repository metrics or add observed dataset/latency numbers (zero fabrication)."] if c5 < 7.5 else []
    criteria.append({
        "name": "Measurable Impact & Verified Scale",
        "score": round(c5, 1),
        "maxScore": 10.0,
        "status": _status_label(c5, 10.0),
        "details": f"{metric_bullets}/{b_count or 1} bullets contain quantified scale/metrics.",
        "recommendations": c5_recs,
    })

    # 6. Grammar, Spelling & Content Hygiene (10 pts)
    c6 = 10.0
    c6_recs: List[str] = []
    if re.search(r"\breferences\s+(?:are\s+)?available\s+(?:upon|on)\s+request\b", low):
        c6 -= 2.0
        c6_recs.append("Remove 'References available upon request'.")
    if re.search(r"\b(?:date\s+of\s+birth|d\.?o\.?b\.?|marital\s+status|passport\s+no)\b", low):
        c6 -= 2.0
        c6_recs.append("Remove personal bio fields (DOB/marital status) for ATS best practices.")
    if any(PASSIVE_OPENER_RE.match(b) for b in bullets):
        c6 -= 2.0
        c6_recs.append("Replace passive openers ('Worked on', 'Responsible for') with direct action verbs.")
    if any(re.search(r"\b(?:i|my|me)\b", b, re.I) for b in bullets):
        c6 -= 1.5
        c6_recs.append("Remove first-person pronouns ('I', 'my') from bullets.")
    typos = [w for w in SPELLING_CHECK_TERMS if re.search(rf"\b{re.escape(w)}\b", low)]
    if typos:
        c6 -= min(3.0, 1.5 * len(typos))
        c6_recs.append(f"Fix spelling typo(s): {', '.join(typos[:3])}.")
    c6 = max(0.0, round(c6, 1))
    criteria.append({
        "name": "Grammar, Spelling & Content Hygiene",
        "score": c6,
        "maxScore": 10.0,
        "status": _status_label(c6, 10.0),
        "details": "Clean concise ATS phrasing." if not c6_recs else f"{len(c6_recs)} hygiene issue(s) flagged.",
        "recommendations": c6_recs,
    })

    # 7. Role & Keyword Relevance (15 pts)
    has_summary = "summary" in detected_headings
    summary_pts = 3.0 if has_summary else 0.0
    c7_recs: List[str] = []
    if not has_summary:
        c7_recs.append("Include a concise 2-sentence Summary tailored to the target role.")
    if job:
        kws = list(dict.fromkeys([*(job.required_skills or []), *(job.preferred_skills or [])]))
        hits = sum(1 for k in kws if re.search(rf"(?<![a-z0-9]){re.escape(k.lower())}(?![a-z0-9])", low))
        ratio = hits / len(kws) if kws else 1.0
        role_pts = 2.0 if job.title.lower() in low else 0.5
        c7 = round(min(15.0, summary_pts + round(10.0 * ratio, 1) + role_pts), 1)
        c7_details = f"Matched {hits}/{len(kws)} JD keywords for {job.title}."
        if ratio < 0.7:
            c7_recs.append("Prioritize verified projects demonstrating matching target JD skills.")
    else:
        c7 = round(summary_pts + (6.0 if "skills" in detected_headings else 0.0) + (6.0 if ("projects" in detected_headings or "experience" in detected_headings) else 0.0), 1)
        c7_details = "General ATS role completeness check."
    criteria.append({
        "name": "Role & Keyword Relevance",
        "score": c7,
        "maxScore": 15.0,
        "status": _status_label(c7, 15.0),
        "details": c7_details,
        "recommendations": c7_recs,
    })

    for crit in criteria:
        recommendations.extend(crit["recommendations"])
        if crit["status"] != "Pass":
            weaknesses.append(f"{crit['name']}: {crit['details']}")

    total_score = min(100.0, round(sum(c["score"] for c in criteria), 1))
    return {
        "totalScore": total_score,
        "maxScore": 100.0,
        "passes90Target": total_score >= 90.0,
        "criteria": criteria,
        "weaknesses": weaknesses,
        "recommendations": list(dict.fromkeys(recommendations)),
    }


def clean_resume_bullet_rule_based(bullet: str) -> Tuple[str, List[str]]:
    """Deterministic ResumeForge AI bullet improvement preserving verified facts."""
    improved = re.sub(r"^(?:[-*•●▪]\s+|\d+[.)]\s+)", "", (bullet or "").strip()).strip()
    reasons: List[str] = []

    for pat, repl in WEAK_OPENER_REPLACEMENTS:
        if pat.match(improved):
            improved = pat.sub(repl, improved, count=1).strip()
            reasons.append("Replaced passive opener with direct action verb")
            break

    for pat, repl in FILLER_PHRASE_CLEANUPS:
        next_val = pat.sub(repl, improved)
        if next_val != improved:
            improved = re.sub(r"\s{2,}", " ", next_val).strip()
            if "Removed filler phrasing" not in reasons:
                reasons.append("Removed filler phrasing")

    for wrong, right in COMMON_MISSPELLINGS.items():
        if re.search(rf"\b{re.escape(wrong)}\b", improved, re.I):
            improved = re.sub(rf"\b{re.escape(wrong)}\b", right, improved, flags=re.I)
            reasons.append(f"Fixed spelling ('{wrong}' -> '{right}')")

    return improved, reasons


def contains_unverified_numbers(source_text: str, rewritten_text: str) -> bool:
    """Fact guard: return True if rewritten_text introduces numeric values absent from source_text."""
    src_nums = {n.replace(",", "") for n in re.findall(r"\d+(?:,\d{3})*(?:\.\d+)?", source_text or "")}
    new_nums = {n.replace(",", "") for n in re.findall(r"\d+(?:,\d{3})*(?:\.\d+)?", rewritten_text or "")}
    return bool(new_nums - src_nums)


def categorize_skills_for_ats(
    skills: List[str],
    jd_keywords: Optional[List[str]] = None,
) -> List[str]:
    """Group verified skills into clean ATS-scannable category lines prioritized by target JD."""
    if not skills:
        return []
    jd_order = {k.strip().lower(): i for i, k in enumerate(jd_keywords or []) if k.strip()}
    jd_allowed = set(jd_order.keys())

    buckets: Dict[str, List[str]] = {
        "BI & Visualization": [],
        "Databases & SQL": [],
        "Programming & Data Analysis": [],
        "Tools & Platforms": [],
    }
    bi_kw = ("power bi", "dax", "power query", "tableau", "visualization", "dashboard", "reporting", "kpi")
    sql_kw = ("sql", "mysql", "postgresql", "postgres", "sqlite", "mongodb", "dbms", "etl", "eda")
    prog_kw = ("python", "pandas", "numpy", "scikit", "sklearn", "fastapi", "react", "typescript", "javascript", "java", "c++", "excel", "machine learning")

    ordered = sorted(
        list(dict.fromkeys(s.strip() for s in skills if s.strip())),
        key=lambda s: (0 if s.lower() in jd_order else 1, jd_order.get(s.lower(), 999), s.lower()),
    )

    for sk in ordered:
        low = sk.lower()
        if low in _FILLER_SOFT_SKILLS and low not in jd_allowed:
            continue
        if any(k in low for k in bi_kw):
            buckets["BI & Visualization"].append(sk)
        elif any(k in low for k in sql_kw) and not low.startswith(("python", "java", "c++")):
            buckets["Databases & SQL"].append(sk)
        elif any(k in low for k in prog_kw):
            buckets["Programming & Data Analysis"].append(sk)
        else:
            buckets["Tools & Platforms"].append(sk)

    return [f"- **{cat}:** {', '.join(items)}" for cat, items in buckets.items() if items]
