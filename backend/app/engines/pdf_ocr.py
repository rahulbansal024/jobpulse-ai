import io
import re
import shutil
from typing import Any, Dict, List, Optional, Tuple

from pypdf import PdfReader

from app.providers.llm import get_llm_provider

MAX_PDF_BYTES = 15 * 1024 * 1024  # 15 MB upload limit


def validate_pdf_bytes(data: bytes, filename: str = "notification.pdf") -> None:
    """Validate file size, extension, and PDF magic header."""
    if not filename.lower().endswith(".pdf"):
        raise ValueError("Only .pdf files are supported.")
    if not data or len(data) > MAX_PDF_BYTES:
        raise ValueError("PDF file is empty or exceeds the 15 MB size limit.")
    if not data[:8].startswith(b"%PDF-"):
        raise ValueError("Invalid PDF signature; file header must begin with %PDF-.")


def _parse_ocr_pages(raw_text: str, page_count: int) -> List[Dict[str, Any]]:
    """Split transcribed OCR output by page markers into structured page entries."""
    chunks = re.split(r"---\s*PAGE\s+(\d+)\s*---", raw_text, flags=re.I)
    if len(chunks) >= 3:
        parsed: List[Dict[str, Any]] = []
        for idx in range(1, len(chunks), 2):
            try:
                pg = int(chunks[idx])
            except ValueError:
                pg = len(parsed) + 1
            txt = chunks[idx + 1].strip() if idx + 1 < len(chunks) else ""
            parsed.append({"page": pg, "text": txt})
        if parsed:
            return parsed

    return [{"page": 1, "text": raw_text.strip()}] + [
        {"page": i, "text": ""} for i in range(2, page_count + 1)
    ]


def _try_local_tesseract_ocr(data: bytes) -> Optional[List[Dict[str, Any]]]:
    """Run local pytesseract + pdf2image OCR if both binary and Python bindings are installed."""
    if shutil.which("tesseract") is None:
        return None
    try:
        import pytesseract  # type: ignore
        from pdf2image import convert_from_bytes  # type: ignore

        images = convert_from_bytes(data)
        return [
            {"page": idx, "text": (pytesseract.image_to_string(img) or "").strip()}
            for idx, img in enumerate(images, start=1)
        ]
    except Exception:
        return None


def extract_pages_from_pdf(data: bytes) -> Tuple[List[Dict[str, Any]], bool, str]:
    """
    Extract text page-by-page using pypdf.
    For scanned PDFs (avg < 30 chars/page), attempts local Tesseract OCR first,
    then Gemini multimodal PDF OCR if configured. Never fabricates missing text.
    Returns (pages, ocr_used, ocr_status).
    """
    reader = PdfReader(io.BytesIO(data))
    pages: List[Dict[str, Any]] = []
    total_chars = 0

    for idx, page in enumerate(reader.pages, start=1):
        txt = (page.extract_text() or "").strip()
        total_chars += len(txt)
        pages.append({"page": idx, "text": txt})

    avg_chars = total_chars / max(len(pages), 1)
    if avg_chars < 30:
        local_pages = _try_local_tesseract_ocr(data)
        if local_pages and sum(len(p["text"]) for p in local_pages) > 30:
            return (local_pages, True, "tesseract_ocr")

        provider = get_llm_provider()
        if provider.is_configured() and hasattr(provider, "extract_pdf_text"):
            try:
                ocr_text = provider.extract_pdf_text(data)  # type: ignore[attr-defined]
                if ocr_text and len(ocr_text.strip()) > 30:
                    return (
                        _parse_ocr_pages(ocr_text, len(pages)),
                        True,
                        "gemini_multimodal_ocr",
                    )
            except Exception:
                pass

        return (pages, False, "scanned_pdf_ocr_unavailable")

    return (pages, False, "text_extracted")


def _search_field_with_citation(
    pages: List[Dict[str, Any]], patterns: List[str]
) -> Tuple[Optional[str], Optional[str]]:
    """Search pages for the first matching regex pattern and return (value, citation)."""
    for p in pages:
        text = p["text"]
        for pat in patterns:
            m = re.search(pat, text, flags=re.IGNORECASE | re.MULTILINE)
            if m:
                val = re.sub(r"\s+", " ", (m.group(1) if m.lastindex else m.group(0))).strip()
                if val:
                    return (val[:280], f"Page {p['page']}")
    return (None, None)


def extract_notification_fields(
    pages: List[Dict[str, Any]],
    source_label: str = "Uploaded PDF",
) -> Dict[str, Any]:
    """
    Extract structured government recruitment details strictly from PDF text.
    Clearly separates Official Extracted Facts (page-cited) vs AI Summary vs AI Guidance.
    Never fabricates missing dates or eligibility; marks unextracted fields 'Unverified'.
    """
    field_specs = {
        "organization": [
            r"(?:Organization|Commission|Bank|Board|Institute)\s*[:\-]\s*([^\n]{4,140})",
            r"\b(IBPS|UPSC|SSC|NIC|NIELIT|ISRO|DRDO|RPSC|RSSB|State Bank of India|Reserve Bank of India)\b",
        ],
        "recruitment_name": [
            r"(?:Recruitment\s*(?:of|for)|Notification\s*(?:No\.?|for)|Advertisement\s*(?:No\.?|for))\s*[:\-]?\s*([^\n]{5,180})",
        ],
        "post_names": [
            r"(?:Post\s*Name|Name\s*of\s*(?:the\s*)?Post|Posts)\s*[:\-]\s*([^\n]{3,160})",
        ],
        "vacancy_count": [
            r"(?:Total\s*Vacancies|No\.?\s*of\s*Vacancies|Vacancies)\s*[:\-]?\s*(\d{1,6}[^\n]{0,40})",
        ],
        "qualification": [
            r"(?:Educational\s*Qualification|Essential\s*Qualification|Eligibility)\s*[:\-]\s*([^\n]{6,220})",
        ],
        "eligible_degrees": [
            r"\b((?:B\.?E\.?|B\.?Tech|MCA|M\.?Sc|BCA|Graduate|Post\s*Graduate)[^\n.;]{0,120})",
        ],
        "age_limit": [
            r"(?:Age\s*Limit|Minimum\s*Age|Maximum\s*Age)\s*[:\-]?\s*([^\n]{4,120})",
        ],
        "age_relaxation": [
            r"(?:Age\s*Relaxation|Relaxation\s*in\s*Upper\s*Age)\s*[:\-]?\s*([^\n]{6,180})",
        ],
        "nationality": [
            r"(?:Nationality|Citizenship)\s*[:\-]?\s*([^\n]{4,120})",
        ],
        "percentage_criteria": [
            r"(?:Minimum\s*Marks|Percentage|CGPA)\s*[:\-]?\s*([^\n]{3,120})",
        ],
        "application_fee": [
            r"(?:Application\s*Fee|Examination\s*Fee|Fee)\s*[:\-]\s*([^\n]{4,150})",
        ],
        "salary_pay_level": [
            r"(?:Pay\s*(?:Scale|Matrix|Level)|Salary|Emoluments)\s*[:\-]\s*([^\n]{4,140})",
        ],
        "selection_process": [
            r"(?:Selection\s*Process|Mode\s*of\s*Selection|Scheme\s*of\s*Examination)\s*[:\-]\s*([^\n]{6,200})",
        ],
        "exam_pattern": [
            r"(?:Exam\s*Pattern|Pattern\s*of\s*Exam|Marks\s*Distribution)\s*[:\-]\s*([^\n]{6,200})",
        ],
        "syllabus": [
            r"(?:Syllabus|Professional\s*Knowledge\s*Topics)\s*[:\-]\s*([^\n]{6,220})",
        ],
        "application_dates": [
            r"(?:Online\s*Registration|Application\s*Start|Opening\s*Date)\s*[:\-]\s*([^\n]{4,120})",
        ],
        "deadline": [
            r"(?:Last\s*Date|Closing\s*Date|Deadline)\s*[:\-]?\s*([^\n]{4,120})",
        ],
        "exam_dates": [
            r"(?:Date\s*of\s*Examination|Exam\s*Date|Tentative\s*Exam)\s*[:\-]\s*([^\n]{4,120})",
        ],
        "official_urls": [
            r"(https?://[^\s\)]+(?:\.gov\.in|\.nic\.in|ibps\.in|sbi\.co\.in|rbi\.org\.in)[^\s\)]*)",
        ],
    }

    extracted_official: Dict[str, str] = {}
    page_citations: Dict[str, str] = {}
    unverified_fields: List[str] = []

    for field, patterns in field_specs.items():
        val, cite = _search_field_with_citation(pages, patterns)
        if val and cite:
            extracted_official[field] = val
            page_citations[field] = cite
        else:
            extracted_official[field] = "Unverified (not confidently found in extracted text)"
            unverified_fields.append(field)

    verified_count = len(field_specs) - len(unverified_fields)
    summary_parts = []
    if verified_count == 0:
        summary_parts.append(
            f"Could not extract structured official clauses from {source_label}. Check whether the PDF is scanned or inspect directly."
        )
    else:
        for k in (
            "organization",
            "recruitment_name",
            "post_names",
            "vacancy_count",
            "qualification",
            "age_limit",
            "deadline",
        ):
            if k not in unverified_fields:
                summary_parts.append(
                    f"{k.replace('_', ' ').title()}: {extracted_official[k]} ({page_citations[k]})"
                )

    ai_summary = " | ".join(summary_parts)

    # Optionally enrich AI Summary strictly from verified extracted text without inventing dates/eligibility
    if verified_count > 0:
        provider = get_llm_provider()
        if provider.is_configured():
            try:
                verified_facts = "\n".join(
                    f"- {k} ({page_citations[k]}): {extracted_official[k]}"
                    for k in field_specs
                    if k not in unverified_fields
                )
                prompt = (
                    "Summarize ONLY these extracted official notification facts in 2-3 concise sentences. "
                    "Do NOT invent or guess any missing dates, fees, vacancies, or eligibility criteria.\n"
                    f"{verified_facts}"
                )
                res = provider.generate_text(
                    prompt,
                    system_prompt="Strictly summarize provided facts only; never fabricate missing information.",
                )
                if res.text.strip():
                    ai_summary = f"[AI Summary from Verified Clauses] {res.text.strip()}"
            except Exception:
                pass

    guidance = [
        "Verify all dates, age calculation cutoffs, and degree equivalence clauses directly against the official PDF pages cited.",
    ]
    if "selection_process" not in unverified_fields or "syllabus" not in unverified_fields:
        guidance.append(
            "Align your Study Planner blocks with the extracted selection stages and core CS/IT subjects."
        )
    else:
        guidance.append(
            "Exam pattern/syllabus was not extracted cleanly; inspect the official syllabus annexure before planning."
        )

    return {
        "page_count": len(pages),
        "extracted_official": extracted_official,
        "page_citations": page_citations,
        "unverified_fields": unverified_fields,
        "ai_summary": ai_summary,
        "ai_inferred_guidance": guidance,
    }


def answer_notification_question(
    pages: List[Dict[str, Any]],
    extracted: Dict[str, Any],
    question: str,
) -> Dict[str, Any]:
    """Answer user questions grounded strictly in extracted PDF pages with page citations."""
    q_tokens = [
        t
        for t in re.findall(r"[a-z0-9]{3,}", question.lower())
        if t not in {"what", "when", "does", "this", "that", "with", "from", "the", "for", "are"}
    ]
    best_snippets: List[Dict[str, Any]] = []

    for p in pages:
        lines = [ln.strip() for ln in p["text"].splitlines() if ln.strip()]
        for ln in lines:
            ln_lower = ln.lower()
            hits = sum(1 for tok in q_tokens if tok in ln_lower)
            if hits > 0:
                best_snippets.append({"page": p["page"], "hits": hits, "text": ln[:260]})

    best_snippets.sort(key=lambda x: x["hits"], reverse=True)
    top = best_snippets[:3]

    if not top:
        return {
            "answer": "This clause was not found in the extracted PDF text. Verify directly in the official notification PDF (especially if any annexure is scanned).",
            "citations": [],
            "provenance": "Official PDF Grounded Q&A",
        }

    citations = [f"Page {s['page']}: {s['text']}" for s in top]
    answer = "Based on the extracted notification text: " + " ".join(
        f"[Page {s['page']}] {s['text']}" for s in top[:2]
    )
    return {
        "answer": answer,
        "citations": citations,
        "provenance": "Official PDF Grounded Q&A",
    }
