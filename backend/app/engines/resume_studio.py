import io
import re
from typing import Any, Dict, List

from docx import Document
from pypdf import PdfReader

from app.models.job import Job
from app.models.user import Profile

ACTION_VERBS = (
    "built", "designed", "developed", "implemented", "analyzed", "automated",
    "optimized", "created", "led", "reduced", "improved", "deployed", "modeled",
)


def parse_resume_bytes(data: bytes, filename: str) -> str:
    """Extract plain text from uploaded PDF, DOCX, or TXT resume files."""
    lower = filename.lower()
    if lower.endswith(".pdf"):
        if not data[:8].startswith(b"%PDF-"):
            raise ValueError("Invalid PDF signature.")
        reader = PdfReader(io.BytesIO(data))
        return "\n".join((p.extract_text() or "").strip() for p in reader.pages).strip()

    if lower.endswith(".docx"):
        doc = Document(io.BytesIO(data))
        lines = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        return "\n".join(lines)

    if lower.endswith(".txt") or lower.endswith(".md"):
        return data.decode("utf-8", errors="replace").strip()

    raise ValueError("Supported resume formats: .pdf, .docx, .txt, .md")


def analyze_resume_against_job(
    resume_text: str,
    profile: Profile,
    job: Job | None = None,
) -> Dict[str, Any]:
    """
    Analyze ATS readability, JD keyword coverage, and bullet quality.
    Never invents experience, certifications, skills, or metrics.
    """
    text = (resume_text or "").strip()
    text_lower = text.lower()

    # ATS readability checks
    readability = 60
    suggestions: List[str] = []
    if len(text) >= 250:
        readability += 15
    else:
        suggestions.append("Resume text appears short; include structured Education, Skills, and Project details.")

    if any(sec in text_lower for sec in ("education", "skills", "projects")):
        readability += 15
    else:
        suggestions.append("Add clear ATS headings: Education, Skills, Projects, Certifications.")

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    bullet_lines = [ln for ln in lines if ln.startswith(("-", "*", "•"))]
    weak_bullets = [
        ln
        for ln in bullet_lines
        if not any(v in ln.lower() for v in ACTION_VERBS) or not re.search(r"\d", ln)
    ]
    if weak_bullets:
        suggestions.append(
            f"{len(weak_bullets)} bullet(s) lack a strong action verb or measurable outcome — add real metrics you observed (do not fabricate numbers)."
        )
    else:
        readability += 10

    # JD comparison
    missing_keywords: List[str] = []
    covered_keywords: List[str] = []
    keyword_coverage = 100
    if job:
        jd_keywords = list(dict.fromkeys([*(job.required_skills or []), *(job.preferred_skills or [])]))
        for kw in jd_keywords:
            if kw.lower() in text_lower:
                covered_keywords.append(kw)
            else:
                missing_keywords.append(kw)
        keyword_coverage = round((len(covered_keywords) / max(len(jd_keywords), 1)) * 100)
        if missing_keywords:
            suggestions.append(
                f"Only add missing JD skills ({', '.join(missing_keywords[:4])}) after completing verifiable hands-on practice."
            )

    ats_score = min(100, round(readability * 0.5 + keyword_coverage * 0.5))

    # Build honest tailored Markdown draft strictly from genuine profile data
    edu_lines = [
        f"- **{e.degree}** in {e.specialization} ({e.institution}, {e.graduation_year}) — {e.score_value} {e.score_type}{' (Pursuing)' if e.is_pursuing else ''}"
        for e in profile.educations
    ]
    skill_list = [s.skill_name for s in profile.skills]
    proj_lines = [
        f"- **{p.title}** ({', '.join(p.tech_stack or [])}): {p.description}"
        for p in profile.projects
    ]
    cert_lines = [f"- {c.name}" for c in profile.certifications]

    target_line = f"Target Role: {job.title} at {job.company}\n\n" if job else ""
    tailored_md = (
        f"# {profile.full_name}\n"
        f"{profile.city}, {profile.state}, {profile.country} | {profile.phone}\n\n"
        f"{target_line}"
        f"## Summary\n{profile.headline}\n\n"
        f"## Education\n" + "\n".join(edu_lines) + "\n\n"
        f"## Technical Skills\n{', '.join(skill_list)}\n\n"
        f"## Projects\n" + "\n".join(proj_lines) + "\n\n"
        f"## Certifications\n" + ("\n".join(cert_lines) if cert_lines else "- None listed")
    )

    return {
        "atsScore": ats_score,
        "readabilityScore": min(100, readability),
        "keywordCoverage": keyword_coverage,
        "coveredKeywords": covered_keywords,
        "missingKeywords": missing_keywords,
        "weakBullets": weak_bullets[:5],
        "suggestions": suggestions,
        "tailoredDraftMd": tailored_md,
        "integrityNote": "Generated strictly from your verified profile/resume text without inventing experience, skills, or metrics.",
    }


def export_markdown_to_docx_bytes(markdown_text: str) -> bytes:
    """Render an ATS-friendly plain DOCX document from tailored resume text."""
    doc = Document()
    for raw_line in markdown_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("# "):
            doc.add_heading(line[2:].strip(), level=1)
        elif line.startswith("## "):
            doc.add_heading(line[3:].strip(), level=2)
        elif line.startswith("- "):
            clean = line[2:].replace("**", "")
            doc.add_paragraph(clean, style="List Bullet")
        else:
            doc.add_paragraph(line.replace("**", ""))

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
