import io
import re
from typing import Any, Dict, List, Optional

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from pypdf import PdfReader

from app.models.job import Job
from app.models.user import Profile
from app.providers.llm import get_llm_provider
from app.services.ats_audit import (
    categorize_skills_for_ats,
    clean_resume_bullet_rule_based,
    contains_unverified_numbers,
    evaluate_ats_90_audit,
)

ACTION_VERBS = (
    "built", "designed", "developed", "implemented", "analyzed", "automated",
    "optimized", "created", "led", "reduced", "improved", "deployed", "modeled",
    "engineered", "migrated", "integrated", "tested", "validated", "queried",
)

ALLOWED_RESUME_EXTENSIONS = (".pdf", ".docx", ".txt", ".md")


def _clean_extracted_lines(lines: List[str]) -> str:
    cleaned: List[str] = []
    for ln in lines:
        norm = re.sub(r"[ \t]+", " ", (ln or "").strip())
        if norm:
            cleaned.append(norm)
    return "\n".join(cleaned).strip()


def _keyword_present(keyword: str, text_lower: str) -> bool:
    kw = (keyword or "").strip().lower()
    if not kw:
        return False
    if len(kw) <= 2 or any(ch in kw for ch in "+#/."):
        pattern = r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])"
    else:
        pattern = r"\b" + re.escape(kw) + r"\b"
    return bool(re.search(pattern, text_lower))


def parse_resume_bytes(data: bytes, filename: str) -> str:
    """
    Validate and extract plain text from uploaded .pdf, .docx, .txt, or .md resume files.
    Rejects unsupported extensions, corrupted signatures, and empty/image-only files cleanly.
    """
    lower = (filename or "").lower().strip()
    if not lower.endswith(ALLOWED_RESUME_EXTENSIONS):
        raise ValueError("Unsupported file type. Upload a .pdf, .docx, .txt, or .md resume.")

    if lower.endswith(".pdf"):
        if not data[:8].startswith(b"%PDF-"):
            raise ValueError("Invalid PDF file signature.")
        reader = PdfReader(io.BytesIO(data))
        if getattr(reader, "is_encrypted", False):
            raise ValueError("Encrypted/password-protected PDFs are not supported. Export an unlocked PDF.")
        extracted = _clean_extracted_lines(
            [line for page in reader.pages for line in (page.extract_text() or "").splitlines()]
        )
        if len(extracted) < 20:
            provider = get_llm_provider()
            if provider.is_configured():
                ocr_text = provider.extract_pdf_text_ocr(data[: 4 * 1024 * 1024])
                if ocr_text and len(ocr_text.strip()) >= 20:
                    return ocr_text.strip()
            raise ValueError(
                "Could not extract readable text from this PDF (it may be scanned/image-only). "
                "Please upload a text-selectable PDF or .docx file."
            )
        return extracted

    if lower.endswith(".docx"):
        if not data[:4].startswith(b"PK\x03\x04"):
            raise ValueError("Invalid DOCX archive signature.")
        doc = Document(io.BytesIO(data))
        lines: List[str] = []
        seen_table_rows = set()
        for p in doc.paragraphs:
            if p.text.strip():
                lines.append(p.text.strip())
        for tbl in doc.tables:
            for row in tbl.rows:
                row_vals = [re.sub(r"\s+", " ", cell.text.strip()) for cell in row.cells if cell.text.strip()]
                if row_vals:
                    joined = " | ".join(dict.fromkeys(row_vals))
                    if joined not in seen_table_rows:
                        seen_table_rows.add(joined)
                        lines.append(joined)
        extracted = _clean_extracted_lines(lines)
        if not extracted:
            raise ValueError("The uploaded DOCX file appears to be empty.")
        return extracted

    text = data.decode("utf-8", errors="replace").strip()
    if not text:
        raise ValueError("The uploaded text resume is empty.")
    return text


def _build_zero_fabrication_rewrites(
    bullet_lines: List[str],
    profile: Profile,
    covered_keywords: List[str],
    job: Optional[Job],
) -> List[Dict[str, Any]]:
    """
    Generate honest bullet rewrite suggestions strictly grounded in user's real bullets/projects.
    Never invents metrics, employers, or skills not present in source experience.
    """
    candidates = list(bullet_lines[:4])
    if not candidates and profile.projects:
        for proj in profile.projects[:2]:
            candidates.append(f"- {proj.title}: {proj.description}")

    rewrites: List[Dict[str, Any]] = []
    role_hint = f"aligned with {job.title}" if job else "for ATS clarity"
    for raw in candidates[:4]:
        clean_orig = raw.lstrip("-*• ").strip()
        rule_improved, rule_reasons = clean_resume_bullet_rule_based(clean_orig)
        words = rule_improved.split()
        starts_with_action = bool(words) and words[0].lower().rstrip(",:.") in ACTION_VERBS
        has_number = bool(re.search(r"\d", rule_improved))

        suggested = rule_improved
        reasons: List[str] = list(rule_reasons)
        if not starts_with_action and len(rule_improved) > 1:
            suggested = f"Built and {rule_improved[0].lower() + rule_improved[1:]}"
            reasons.append("Start with a direct action verb (Action Verb + Stack + Impact)")
        if not has_number:
            suggested = f"{suggested.rstrip('.')} — verified across [add real record/dataset/test count observed]."
            reasons.append("Add a verified outcome/scale metric from your actual work (never fabricate)")

        if covered_keywords and not any(k.lower() in rule_improved.lower() for k in covered_keywords[:3]):
            kw_note = ", ".join(covered_keywords[:2])
            reasons.append(f"Highlight verified tools ({kw_note}) {role_hint} where actually used")

        if reasons:
            rewrites.append(
                {
                    "original": clean_orig,
                    "suggested": suggested,
                    "reason": "; ".join(dict.fromkeys(reasons)),
                    "zeroFabricationRule": "Grounded strictly in your existing bullet; numbers protected against hallucination.",
                }
            )
    return rewrites


def analyze_resume_against_job(
    resume_text: str,
    profile: Profile,
    job: Job | None = None,
    extra_project_bullets: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Analyze ATS readability, JD keyword coverage, ATS 90+ audit checklist, and zero-fabrication bullet rewrites.
    Never invents experience, certifications, skills, or metrics.
    """
    extra_clean = [
        ln.strip() if ln.strip().startswith(("-", "*", "•")) else f"- {ln.strip()}"
        for ln in (extra_project_bullets or [])
        if ln and ln.strip()
    ]
    text = (resume_text or "").strip()
    if extra_clean:
        extra_block = "\n".join(b for b in extra_clean if b.lstrip("-*• ").lower()[:40] not in text.lower())
        if extra_block:
            text = f"{text}\n\n## Verified GitHub Projects\n{extra_block}".strip()
    text_lower = text.lower()

    # ATS readability checks
    readability = 55
    suggestions: List[str] = []
    if len(text) >= 250:
        readability += 15
    else:
        suggestions.append("Resume text appears short; include structured Education, Skills, and Project details.")

    if any(sec in text_lower for sec in ("education", "skills", "projects", "experience")):
        readability += 15
    else:
        suggestions.append("Add clear standard ATS headings: Education, Technical Skills, Projects, Certifications.")

    if re.search(r"(@|\+?\d{10})", text):
        readability += 5
    else:
        suggestions.append("Include a verified email/phone line at the top for recruiter contact parsing.")

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    bullet_lines = [ln for ln in lines if ln.startswith(("-", "*", "•"))]
    weak_bullets = [
        ln
        for ln in bullet_lines
        if not any(v in ln.lower() for v in ACTION_VERBS) or not re.search(r"\d", ln)
    ]
    if weak_bullets:
        suggestions.append(
            f"{len(weak_bullets)} bullet(s) lack a strong action verb or measurable outcome — add real metrics you observed (never fabricate numbers)."
        )
    else:
        readability += 10

    # Transparent JD comparison (only real keywords from selected job)
    missing_keywords: List[str] = []
    covered_keywords: List[str] = []
    keyword_coverage = 100
    if job:
        jd_keywords = list(dict.fromkeys([*(job.required_skills or []), *(job.preferred_skills or [])]))
        for kw in jd_keywords:
            if _keyword_present(kw, text_lower):
                covered_keywords.append(kw)
            else:
                missing_keywords.append(kw)
        keyword_coverage = round((len(covered_keywords) / max(len(jd_keywords), 1)) * 100) if jd_keywords else 100
        if missing_keywords:
            suggestions.append(
                f"Missing JD skills ({', '.join(missing_keywords[:5])}) are NOT auto-added to your resume. Add them only after hands-on verification."
            )

    readability_capped = min(100, readability)
    ats_score = min(100, round(readability_capped * 0.45 + keyword_coverage * 0.55)) if job else readability_capped

    bullet_rewrites = _build_zero_fabrication_rewrites(bullet_lines, profile, covered_keywords, job)

    # Preserve user's verified skills & profile experience — never inject missing JD skills
    edu_lines = [
        f"- **{e.degree}** in {e.specialization} ({e.institution}, {e.graduation_year}) — {e.score_value} {e.score_type}{' (Pursuing)' if e.is_pursuing else ''}"
        for e in profile.educations
    ]
    skill_list = [s.skill_name for s in profile.skills]
    # Include verified skills already evidenced in uploaded resume
    for kw in covered_keywords:
        if kw.lower() not in {s.lower() for s in skill_list}:
            skill_list.append(kw)

    proj_lines = [
        f"- **{p.title}** ({', '.join(p.tech_stack or [])}): {p.description}"
        for p in profile.projects
    ]
    # Include imported verified GitHub project bullets cleanly without duplicates
    for b in extra_clean:
        b_norm = re.sub(r"[^a-z0-9]", "", b.lower())[:32]
        if not any(b_norm and b_norm in re.sub(r"[^a-z0-9]", "", existing.lower()) for existing in proj_lines):
            proj_lines.append(b)
    # Also retain extra verified bullets from uploaded text if they are distinct from seeded project lines
    if bullet_lines and len(proj_lines) == 0:
        proj_lines = [f"- {ln.lstrip('-*• ').strip()}" for ln in bullet_lines[:5]]

    cert_lines = [f"- {c.name}" for c in profile.certifications]

    jd_keywords_all = list(dict.fromkeys([*(job.required_skills or []), *(job.preferred_skills or [])])) if job else []
    skill_section_lines = categorize_skills_for_ats(skill_list, jd_keywords_all)
    skills_block = "\n".join(skill_section_lines) if skill_section_lines else ", ".join(skill_list)

    target_line = f"Target Role: {job.title} | {job.company}\n\n" if job else ""
    base_summary = profile.headline or "Candidate targeting software, data analytics, and technical roles."
    if job and job.title.lower() not in base_summary.lower():
        deg = f"{profile.educations[0].degree} ({profile.educations[0].specialization}) " if profile.educations else ""
        summary_text = (
            f"{deg}{job.title} candidate with hands-on experience in {', '.join(covered_keywords[:4] or skill_list[:4])}. "
            f"{base_summary}."
        ).strip()
    else:
        summary_text = base_summary

    # Optional Gemini zero-fabrication bullet & summary polish (verified against source numbers)
    provider = get_llm_provider()
    if provider.is_configured() and proj_lines:
        try:
            source_guard = f"{text}\n" + "\n".join(proj_lines) + f"\n{summary_text}"
            res = provider.generate_text(
                f"Target Role: {job.title if job else 'Technical Role'}\n"
                f"Verified Skills: {', '.join(skill_list[:15])}\n"
                f"Current Summary: {summary_text}\n"
                "Polish ONLY the Summary into 2 third-person sentences mirroring the target role in sentence 1. "
                "STRICT HONESTY: Do not invent any skills, projects, or numbers absent from the input.",
                system_prompt="You are an ATS 90+ technical editor. Output plain summary text only (no JSON, no first-person pronouns).",
            )
            if res.text and not contains_unverified_numbers(source_guard, res.text):
                cleaned_sum = re.sub(r"\$+", "", res.text.strip())
                if len(cleaned_sum.split()) >= 12 and not re.search(r"\b(?:I|my|me)\b", cleaned_sum):
                    summary_text = cleaned_sum
        except Exception:
            pass

    github_contact = f" | {profile.github_url}" if getattr(profile, "github_url", "") else ""
    tailored_md = (
        f"# {profile.full_name}\n"
        f"{profile.city}, {profile.state}, {profile.country} | {profile.phone}{github_contact}\n\n"
        f"{target_line}"
        f"## Summary\n{summary_text}\n\n"
        f"## Education\n" + ("\n".join(edu_lines) if edu_lines else "- Add verified degree details") + "\n\n"
        f"## Technical Skills\n{skills_block}\n\n"
        f"## Projects & Experience\n" + ("\n".join(proj_lines) if proj_lines else "- Add verified project bullets") + "\n\n"
        f"## Certifications\n" + ("\n".join(cert_lines) if cert_lines else "- None listed")
    )

    ats_90_audit = evaluate_ats_90_audit(text, job)
    for rec in ats_90_audit["recommendations"][:4]:
        if rec not in suggestions:
            suggestions.append(rec)

    return {
        "atsScore": ats_score,
        "readabilityScore": readability_capped,
        "keywordCoverage": keyword_coverage,
        "coveredKeywords": covered_keywords,
        "missingKeywords": missing_keywords,
        "weakBullets": weak_bullets[:5],
        "bulletRewrites": bullet_rewrites,
        "ats90Audit": ats_90_audit,
        "suggestions": suggestions,
        "tailoredDraftMd": tailored_md,
        "integrityNote": (
            "Strict zero-fabrication mode: tailored draft and rewrite suggestions use only your uploaded resume, "
            "verified profile records, and extracted GitHub metrics—no invented skills, projects, or metrics."
        ),
    }


def _add_bottom_border(paragraph) -> None:
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:space"), "2")
    bottom.set(qn("w:color"), "CBD5E1")
    pBdr.append(bottom)
    pPr.append(pBdr)


def _add_formatted_runs(paragraph, text: str, font_size_pt: float, base_color: Optional[RGBColor] = None) -> None:
    parts = re.split(r"(\*\*.*?\*\*)", text)
    for part in parts:
        if not part:
            continue
        is_bold = part.startswith("**") and part.endswith("**") and len(part) > 4
        clean_part = part[2:-2] if is_bold else part.replace("**", "")
        run = paragraph.add_run(clean_part)
        run.bold = is_bold
        run.font.name = "Calibri"
        run.font.size = Pt(font_size_pt)
        if base_color is not None:
            run.font.color.rgb = base_color


def export_markdown_to_docx_bytes(markdown_text: str) -> bytes:
    """
    Render a compact, single-page, single-column ATS-friendly DOCX resume
    with clean Calibri typography, tight margins, section rules, and no ATS-breaking tables.
    """
    doc = Document()

    for section in doc.sections:
        section.page_width = Inches(8.5)
        section.page_height = Inches(11.0)
        section.top_margin = Inches(0.45)
        section.bottom_margin = Inches(0.45)
        section.left_margin = Inches(0.55)
        section.right_margin = Inches(0.55)

    normal_style = doc.styles["Normal"]
    normal_style.font.name = "Calibri"
    normal_style.font.size = Pt(10)

    dark_ink = RGBColor(15, 23, 42)
    muted_ink = RGBColor(71, 85, 105)
    accent_ink = RGBColor(30, 58, 138)

    lines = [ln.strip() for ln in (markdown_text or "").splitlines() if ln.strip()]
    for idx, line in enumerate(lines):
        if line.startswith("# "):
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.line_spacing = 1.05
            run = p.add_run(line[2:].strip())
            run.bold = True
            run.font.name = "Calibri"
            run.font.size = Pt(16)
            run.font.color.rgb = dark_ink
        elif line.startswith("## "):
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(7)
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.keep_with_next = True
            p.paragraph_format.line_spacing = 1.05
            run = p.add_run(line[3:].strip().upper())
            run.bold = True
            run.font.name = "Calibri"
            run.font.size = Pt(10.5)
            run.font.color.rgb = accent_ink
            _add_bottom_border(p)
        elif line.startswith(("- ", "* ", "• ")):
            clean = line[2:].strip()
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Inches(0.18)
            p.paragraph_format.first_line_indent = Inches(-0.12)
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.line_spacing = 1.08
            bullet_run = p.add_run("• ")
            bullet_run.font.name = "Calibri"
            bullet_run.font.size = Pt(9.5)
            bullet_run.font.color.rgb = dark_ink
            _add_formatted_runs(p, clean, 9.5, dark_ink)
        else:
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.line_spacing = 1.08
            is_contact = idx <= 2 and ("|" in line or "@" in line or "Target Role:" in line)
            _add_formatted_runs(p, line, 9.5 if is_contact else 10.0, muted_ink if is_contact else dark_ink)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
