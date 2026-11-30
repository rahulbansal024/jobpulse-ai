import hashlib
import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional, Tuple

ROLE_EXPANSION_MAP: Dict[str, List[str]] = {
    "data analyst": [
        "junior data analyst",
        "associate data analyst",
        "reporting analyst",
        "business intelligence analyst",
        "bi analyst",
        "power bi analyst",
        "sql analyst",
        "mis analyst",
        "mis executive",
        "data operations",
        "product analyst",
        "operations analyst",
        "analytics associate",
    ],
    "ai": [
        "ai intern",
        "ml intern",
        "junior ml engineer",
        "data science intern",
        "associate data scientist",
        "ai developer",
        "applied ai engineer",
    ],
    "software": [
        "python developer",
        "java developer",
        "backend developer",
        "junior software engineer",
        "full stack developer",
        "mern developer",
        "application developer",
    ],
    "cloud": [
        "cloud support",
        "aws intern",
        "cloud operations",
        "junior cloud engineer",
        "devops intern",
        "infrastructure support",
    ],
    "government": [
        "it officer",
        "technical assistant",
        "programmer",
        "scientific assistant",
        "computer operator",
        "data entry operator",
        "informatics assistant",
        "computer instructor",
        "system administrator",
        "assistant programmer",
        "scientist-b",
    ],
}

EDUCATION_TIERS = (
    "10th Pass",
    "12th Pass",
    "Graduation (Any Degree)",
    "MCA / CS-IT",
)

CORE_COMPUTER_SKILL_TERMS = (
    "sql",
    "python",
    "power bi",
    "excel",
    "ms excel",
    "data analysis",
    "data analytics",
    "data operations",
    "computer operations",
    "computer knowledge",
    "computer fundamentals",
    "office automation",
    "ms office",
    "dbms",
    "database",
    "computer networks",
    "networking",
    "operating systems",
    "linux",
    "pandas",
    "numpy",
    "tableau",
    "mis",
    "deo",
    "data entry operator",
    "typing",
    "informatics",
    "programmer",
    "it officer",
    "software",
    "data structures",
    "algorithms",
    "cyber security",
    "cloud",
    "fastapi",
    "react",
    "typescript",
    "java",
    "c++",
    "machine learning",
    "statistics",
    "reporting",
    "analytics",
    "rscit",
    "copa",
)

NON_COMPUTER_UNRELATED_RE = re.compile(
    r"\b(driver|peon|housekeeping|sweeper|cook|gardener|mali|constable\s+gd|"
    r"security\s+guard|chowkidar|delivery\s+partner|field\s+sales|telecaller|"
    r"wireman|plumber|carpenter|mason)\b",
    re.IGNORECASE,
)

KNOWN_SKILLS = [
    "Python", "SQL", "Pandas", "NumPy", "Power BI", "Tableau", "Excel",
    "Data Analysis", "Computer Operations", "MS Office", "Office Automation",
    "Machine Learning", "Scikit-learn", "PyTorch", "TensorFlow", "FastAPI",
    "Django", "Flask", "React", "TypeScript", "JavaScript", "Java", "C++",
    "PostgreSQL", "MySQL", "MongoDB", "Docker", "Kubernetes", "AWS", "Azure",
    "Linux", "Git", "DBMS", "Computer Networks", "Operating Systems",
    "Data Structures", "Algorithms", "Cyber Security", "Ansible", "OpenShift",
    "Statistics", "Computer Knowledge", "Typing & DEO",
]


def normalize_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip())


def clean_job_title(title: str) -> str:
    """Strip common scraped anchor tails such as 'Read More', 'View Details', 'Click Here'."""
    cleaned = normalize_whitespace(title or "")
    cleaned = re.sub(
        r"(?:\s*[-|:\u2022/]*\s*\b(?:read\s+more|view\s+details|click\s+here|more\s+details)\b\s*\.{0,3})+$",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"[\s\-|:.,]+$", "", cleaned)
    return normalize_whitespace(cleaned) or "Untitled Role"


def infer_gov_lifecycle_status(
    title: str,
    description: str = "",
    existing_status: Optional[str] = None,
) -> str:
    """Auto-tag government notice lifecycle from title/description keywords."""
    title_low = (title or "").lower()
    combined = f"{title_low} {(description or '').lower()}"
    if re.search(r"\b(admit\s*card|hall\s*ticket|call\s*letter)\b", combined):
        return "Admit Card"
    if re.search(r"\b(result|results|merit\s*list|final\s*list|score\s*card|shortlisted\s*candidates?)\b", combined):
        return "Result Announced"
    if re.search(r"\binterview\b", combined):
        return "Interview Scheduled"
    return existing_status or "Active"


def normalize_title(title: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s/+.-]", " ", (title or "").lower())
    return normalize_whitespace(cleaned)


def parse_iso_date(raw: Optional[str]) -> str:
    """Parse common ISO / RFC-2822 / Indian date strings into YYYY-MM-DD, or empty string if unparseable."""
    if not raw:
        return ""
    val = raw.strip()
    # Try ISO prefix first
    iso_match = re.match(r"^(\d{4}-\d{2}-\d{2})", val)
    if iso_match:
        return iso_match.group(1)

    for fmt in ("%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%b %d, %Y", "%d %b %Y"):
        try:
            return datetime.strptime(val, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue

    try:
        dt = parsedate_to_datetime(val)
        return dt.strftime("%Y-%m-%d")
    except (TypeError, ValueError):
        return ""


def extract_skills_from_text(text: str, extra_tags: Optional[List[str]] = None) -> List[str]:
    """Extract only skills explicitly present in description/tags without inventing anything."""
    found: List[str] = []
    seen = set()
    hay = f" {text or ''} ".lower()

    for tag in extra_tags or []:
        t = normalize_whitespace(tag)
        if t and t.lower() not in seen and len(t) <= 40:
            seen.add(t.lower())
            found.append(t)

    for skill in KNOWN_SKILLS:
        pattern = r"(?<![a-z0-9])" + re.escape(skill.lower()) + r"(?![a-z0-9])"
        if re.search(pattern, hay) and skill.lower() not in seen:
            seen.add(skill.lower())
            found.append(skill)

    return found[:12]


def infer_work_mode(text: str, location: str) -> str:
    combined = f"{text} {location}".lower()
    if "remote" in combined or "work from home" in combined or "wfh" in combined:
        return "Remote"
    if "hybrid" in combined:
        return "Hybrid"
    return "Onsite"


def infer_employment_type(title: str, raw_type: str = "") -> str:
    combined = f"{title} {raw_type}".lower()
    if "intern" in combined:
        return "Internship"
    if "apprentice" in combined:
        return "Apprenticeship"
    if "trainee" in combined:
        return "Graduate Trainee"
    if "contract" in combined or "freelance" in combined:
        return "Contract"
    if "part-time" in combined or "part time" in combined:
        return "Part-time"
    return "Full-time"


def infer_fresher_eligible(title: str, description: str) -> Tuple[bool, float, float]:
    hay = f"{title} {description}".lower()
    senior_match = re.search(r"(\d+)\s*\+?\s*(?:to|-)?\s*(\d+)?\s*years?\s+(?:of\s+)?experience", hay)
    if senior_match:
        min_exp = float(senior_match.group(1))
        max_exp = float(senior_match.group(2) or min_exp + 2)
        return (min_exp <= 1.0, min_exp, max_exp)
    if any(k in hay for k in ["senior", "lead ", "principal", "staff ", "architect", "manager"]):
        return (False, 3.0, 6.0)
    return (True, 0.0, 1.0)


_NOISE_TITLE_PATTERNS = re.compile(
    r"\b(office\s+assistant|wordpress|photoshop|telecaller|tele[-\s]*sales|"
    r"data\s+entry|back\s+office|receptionist|front\s+desk|field\s+sales|"
    r"bpo|voice\s+process|graphic\s+designer|video\s+editor|content\s+writer|"
    r"delivery\s+partner|driver|peon|housekeeping|security\s+guard)\b",
    re.IGNORECASE,
)

_SENIOR_ROLE_PATTERNS = re.compile(
    r"\b(senior\s+|sr\.?\s+|principal\s+|staff\s+|director\s+|vp\s+|head\s+of\s+|architect\b|"
    r"(?:5|6|7|8|9|10)\+?\s*(?:to\s*\d+\s*)?years?\s+(?:of\s+)?(?:experience|exp))\b",
    re.IGNORECASE,
)


def is_irrelevant_noise_job(
    title: str,
    description: str = "",
    exp_min_years: Optional[float] = None,
    sector: str = "Private",
) -> bool:
    """Filter out non-tech noise (WordPress/Photoshop/Office Assistant) and senior 5+ yrs private roles."""
    if sector in ("Government", "Banking", "PSU"):
        return False
    title_low = (title or "").lower()
    combined = f"{title_low} {(description or '').lower()}"
    if _NOISE_TITLE_PATTERNS.search(title_low):
        return True
    if exp_min_years is not None and exp_min_years >= 4.0:
        return True
    if _SENIOR_ROLE_PATTERNS.search(title_low):
        return True
    if re.search(r"\b(?:minimum|at\s+least|requires?)\s+(?:[5-9]|1\d)\+?\s*years?\b", combined):
        return True
    return False


def compute_dedup_hash(title: str, company: str, city: str) -> str:
    key = f"{normalize_title(title)}|{normalize_whitespace(company).lower()}|{normalize_whitespace(city).lower()}"
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:32]


def expand_search_keywords(query: str) -> List[str]:
    """Expand a user query into related job titles per Section 6."""
    q = normalize_whitespace(query).lower()
    terms = [q] if q else []
    for anchor, expansions in ROLE_EXPANSION_MAP.items():
        if anchor in q or any(e in q for e in expansions):
            terms.extend(expansions)
    # Deduplicate preserving order
    return list(dict.fromkeys(terms))


def infer_education_tier(
    title: str,
    degree_requirements: Optional[List[str]] = None,
    description: str = "",
    sector: str = "Private",
) -> str:
    """Classify a job/exam into one of the 4 supported education tiers."""
    deg_text = " ".join(degree_requirements or [])
    hay = f"{title or ''} {deg_text} {description or ''}".lower()

    if any(k in hay for k in ("10th pass", "10th /", "matriculation", "ssc mts", "court attendant", "computer apprentice", "iti / 10th", "copa")):
        return "10th Pass"
    if any(k in hay for k in ("12th pass", "12th /", "10+2", "higher secondary", "chsl", "ldc", "ntpc 12th", "cet (12th", "12th level")):
        return "12th Pass"
    if any(k in hay for k in ("ssc cgl", "cgl", "ibps po", "ibps clerk", "ntpc graduate", "cet (grad", "graduate level", "informatics assistant", "suchna sahayak", "mis executive")):
        return "Graduation (Any Degree)"
    if any(k in hay for k in ("mca", "b.tech", "b.e.", "m.sc (cs", "m.sc (it", "scientist-b", "scientist 'b'", "scientist / engineer", "programmer", "it officer", "computer instructor", "c-dac", "cdac", "psu it", "full stack", "machine learning", "ai /")):
        return "MCA / CS-IT"
    if any(k in hay for k in ("graduation", "any degree", "any graduate", "bachelor", "bca", "b.sc")):
        return "Graduation (Any Degree)"
    if sector == "Private":
        return "Graduation (Any Degree)"
    return "Graduation (Any Degree)"


def infer_gov_region(
    title: str,
    company: str = "",
    organization: str = "",
    state: str = "",
    sector: str = "Private",
) -> str:
    """Classify government/PSU/banking jobs into All India, Rajasthan RPSC & RSSB, or Central & Banking."""
    hay = f"{title or ''} {company or ''} {organization or ''} {state or ''}".lower()
    if any(k in hay for k in ("rajasthan", "rpsc", "rssb", "rsmssb", "jaipur", "ajmer")):
        return "Rajasthan RPSC & RSSB"
    if sector in ("Banking", "PSU") or any(
        k in hay for k in ("ibps", "sbi", "rbi", "ssc", "rrb", "upsc", "nic", "nielit", "isro", "drdo", "c-dac", "cdac", "central")
    ):
        return "Central & Banking"
    return "All India"


def compute_skill_relevance(
    title: str,
    description: str = "",
    category: str = "",
    required_skills: Optional[List[str]] = None,
    preferred_skills: Optional[List[str]] = None,
    user_skills: Optional[List[str]] = None,
) -> Tuple[int, List[str], bool]:
    """
    Score how strongly a job aligns with computer/data/IT/MIS/DEO skills
    so 10th/12th/Graduate/MCA listings prioritize relevant tech/data/office-IT roles.
    """
    req = list(required_skills or [])
    pref = list(preferred_skills or [])
    hay = f"{title or ''} {category or ''} {description or ''} {' '.join(req + pref)}".lower()

    if NON_COMPUTER_UNRELATED_RE.search(title or "") and not any(
        t in hay for t in ("computer", "sql", "python", "excel", "data", "it ", "mis", "deo")
    ):
        return (15, [], False)

    user_norm = [u.strip().lower() for u in (user_skills or []) if u.strip()]
    matched_terms: List[str] = []
    for term in CORE_COMPUTER_SKILL_TERMS:
        if term in hay and term not in matched_terms:
            matched_terms.append(term)

    user_hits = 0
    for u in user_norm:
        if u in hay:
            user_hits += 1

    # Direct skill overlap + core computer/data/IT signal
    base = 25
    if matched_terms:
        base += min(45, len(matched_terms) * 11)
    if user_hits:
        base += min(30, user_hits * 8)

    score = min(100, base)
    is_relevant = bool(matched_terms or user_hits >= 1)
    return (score, matched_terms[:8], is_relevant)


def normalize_raw_job(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize heterogeneous source payloads into a standardized Job record dict."""
    title = clean_job_title(raw.get("title") or "Untitled Role")
    company = normalize_whitespace(raw.get("company") or raw.get("organization") or "Unspecified Organization")
    organization = normalize_whitespace(raw.get("organization") or company)
    description = normalize_whitespace(raw.get("description") or "")
    city = normalize_whitespace(raw.get("city") or raw.get("location") or "India")
    state = normalize_whitespace(raw.get("state") or ("Pan-India" if "india" in city.lower() or "remote" in city.lower() else ""))
    country = normalize_whitespace(raw.get("country") or "India")

    work_mode = raw.get("work_mode") or infer_work_mode(description, city)
    employment_type = raw.get("employment_type") or infer_employment_type(title, raw.get("raw_type", ""))
    fresher_ok, exp_min, exp_max = infer_fresher_eligible(title, description)

    if raw.get("fresher_eligible") is not None:
        fresher_ok = bool(raw["fresher_eligible"])
    if raw.get("exp_min_years") is not None:
        exp_min = float(raw["exp_min_years"])

    skills = extract_skills_from_text(
        f"{title} {description}",
        raw.get("tags") or raw.get("required_skills") or [],
    )

    salary_label = normalize_whitespace(raw.get("salary_label") or "") or "Not Disclosed"
    posted_date = parse_iso_date(raw.get("posted_date")) or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    deadline_date = parse_iso_date(raw.get("deadline_date")) or None
    deg_reqs = raw.get("degree_requirements") or ["Graduate / Relevant Degree"]
    edu_tier = raw.get("education_tier") or infer_education_tier(
        title, deg_reqs, description, raw.get("sector") or "Private"
    )
    region = raw.get("region") or infer_gov_region(
        title, company, organization, state, raw.get("sector") or "Private"
    )

    return {
        "external_id": str(raw.get("external_id") or "")[:150] or None,
        "dedup_hash": compute_dedup_hash(title, company, city),
        "title": title[:255],
        "normalized_title": normalize_title(title)[:255],
        "company": company[:200],
        "organization": organization[:255],
        "logo_text": (re.sub(r"[^A-Za-z0-9]", "", company)[:2] or "JP").upper(),
        "logo_bg": raw.get("logo_bg") or ("bg-emerald-600" if raw.get("sector") in ("Government", "Banking", "PSU") else "bg-blue-600"),
        "sector": raw.get("sector") or "Private",
        "category": raw.get("category") or "Tech & Analytics",
        "employment_type": employment_type,
        "work_mode": work_mode,
        "city": city[:120],
        "state": state[:120] or "Pan-India",
        "country": country[:80],
        "salary_min_lpa": raw.get("salary_min_lpa"),
        "salary_max_lpa": raw.get("salary_max_lpa"),
        "salary_label": salary_label[:120],
        "exp_min_years": exp_min,
        "exp_max_years": exp_max,
        "fresher_eligible": fresher_ok,
        "degree_requirements": deg_reqs,
        "education_tier": edu_tier,
        "region": region,
        "required_skills": skills,
        "preferred_skills": raw.get("preferred_skills") or [],
        "description": description[:4000],
        "responsibilities": raw.get("responsibilities") or [],
        "source_name": raw.get("source_name") or "Authorized Feed",
        "source_url": raw.get("source_url") or "",
        "official_apply_url": raw.get("official_apply_url") or raw.get("source_url") or "",
        "official_notification_url": raw.get("official_notification_url"),
        "posted_date": posted_date,
        "deadline_date": deadline_date,
        "exam_date": parse_iso_date(raw.get("exam_date")) or None,
        "provenance": raw.get("provenance") or "AI-Extracted",
        "verification_timestamp": raw.get("verification_timestamp") or datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "lifecycle_status": infer_gov_lifecycle_status(
            title,
            description,
            raw.get("lifecycle_status"),
        ),
    }
