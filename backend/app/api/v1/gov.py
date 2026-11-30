from typing import Any, Dict, List, Optional
import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.v1.jobs import _serialize_job
from app.core.security import get_current_user
from app.db.session import get_db
from app.engines.normalizer import compute_skill_relevance, infer_education_tier, infer_gov_region
from app.engines.pdf_ocr import (
    MAX_PDF_BYTES,
    answer_notification_question,
    extract_notification_fields,
    extract_pages_from_pdf,
    validate_pdf_bytes,
)
from app.models.intelligence import NotificationDocument
from app.models.job import Job
from app.models.user import User
from app.providers.sources.url_importer import _validate_public_http_url

router = APIRouter(prefix="/gov-notifications", tags=["Government Intelligence"])


class NotificationAskRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=400)


def _serialize_doc(doc: NotificationDocument) -> Dict[str, Any]:
    return {
        "id": doc.id,
        "filename": doc.filename,
        "sourceUrl": doc.source_url,
        "ocrUsed": doc.ocr_used,
        "ocrStatus": doc.ocr_status,
        "pageCount": len(doc.pages_json or []),
        "extractedOfficial": doc.extracted_json or {},
        "pageCitations": doc.page_citations or {},
        "unverifiedFields": doc.unverified_fields or [],
        "aiSummary": doc.ai_summary,
        "aiInferredGuidance": doc.ai_guidance or [],
        "createdAt": doc.created_at.isoformat(),
    }


@router.get("")
def list_gov_notifications(
    education_tier: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
    skill_relevant: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    """List government, banking, and PSU opportunities with tier, status, region & skill filters."""
    jobs = (
        db.query(Job)
        .filter(Job.sector.in_(["Government", "Banking", "PSU"]))
        .order_by(Job.created_at.desc())
        .all()
    )
    if education_tier and education_tier != "All":
        allowed = {t.strip().lower() for t in education_tier.split(",") if t.strip()}
        jobs = [
            j
            for j in jobs
            if (
                getattr(j, "education_tier", None)
                or infer_education_tier(j.title, j.degree_requirements, j.description, j.sector)
            ).lower()
            in allowed
        ]
    if region and region != "All":
        r_low = region.strip().lower()
        if r_low != "all india":
            jobs = [
                j
                for j in jobs
                if r_low in (
                    getattr(j, "region", None)
                    or infer_gov_region(j.title, j.company, j.organization, j.state, j.sector)
                ).lower()
            ]
    if status and status != "All":
        st_low = status.strip().lower()
        jobs = [
            j
            for j in jobs
            if st_low == (j.gov_notification.lifecycle_status.lower() if j.gov_notification else "active")
            or (
                st_low == "active"
                and (j.gov_notification.lifecycle_status.lower() if j.gov_notification else "active")
                in ("active", "deadline approaching")
            )
        ]
    if skill_relevant:
        scored = []
        for j in jobs:
            s_score, _, is_rel = compute_skill_relevance(
                j.title, j.description, j.category, j.required_skills, j.preferred_skills
            )
            if is_rel:
                scored.append((s_score, j))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        jobs = [pair[1] for pair in scored]

    return [_serialize_job(j).model_dump() for j in jobs]


@router.get("/documents")
def list_notification_documents(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    rows = (
        db.query(NotificationDocument)
        .filter(NotificationDocument.user_id == current_user.id)
        .order_by(NotificationDocument.created_at.desc())
        .all()
    )
    return [_serialize_doc(r) for r in rows]


@router.post("/analyze-pdf")
async def analyze_notification_pdf(
    file: Optional[UploadFile] = File(default=None),
    pdf_url: Optional[str] = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Analyze an uploaded notification PDF or permitted official PDF URL with page citations."""
    if not file and not pdf_url:
        raise HTTPException(
            status_code=400,
            detail="Provide either a PDF file upload or a permitted official PDF URL.",
        )

    filename = "official_notification.pdf"
    source_url = ""
    if file is not None:
        filename = file.filename or filename
        data = await file.read()
    else:
        source_url = (pdf_url or "").strip()
        try:
            _validate_public_http_url(source_url)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        try:
            with httpx.Client(
                timeout=15.0,
                follow_redirects=True,
                headers={"User-Agent": "JobPulseAI/0.5 (Gov PDF Analyzer)"},
            ) as client:
                resp = client.get(source_url)
            if resp.status_code in (401, 403, 429):
                raise HTTPException(
                    status_code=403,
                    detail=f"Official site restricted fetch (HTTP {resp.status_code}). Download and upload the PDF manually.",
                )
            resp.raise_for_status()
            data = resp.content[: MAX_PDF_BYTES + 1]
            filename = source_url.split("/")[-1] or filename
            if not filename.lower().endswith(".pdf"):
                filename = f"{filename}.pdf"
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Failed to download PDF URL: {exc}") from exc

    try:
        validate_pdf_bytes(data, filename=filename)
        pages, ocr_used, ocr_status = extract_pages_from_pdf(data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse PDF: {exc}") from exc

    analysis = extract_notification_fields(pages, source_label=filename)

    doc = NotificationDocument(
        user_id=current_user.id,
        filename=filename,
        source_url=source_url,
        ocr_used=ocr_used,
        ocr_status=ocr_status,
        pages_json=pages,
        extracted_json=analysis["extracted_official"],
        page_citations=analysis["page_citations"],
        unverified_fields=analysis["unverified_fields"],
        ai_summary=analysis["ai_summary"],
        ai_guidance=analysis["ai_inferred_guidance"],
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc)


@router.get("/documents/{doc_id}")
def get_notification_document(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    doc = (
        db.query(NotificationDocument)
        .filter(
            NotificationDocument.id == doc_id,
            NotificationDocument.user_id == current_user.id,
        )
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Notification document not found.")
    return _serialize_doc(doc)


@router.post("/documents/{doc_id}/ask")
def ask_notification_document(
    doc_id: str,
    payload: NotificationAskRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    doc = (
        db.query(NotificationDocument)
        .filter(
            NotificationDocument.id == doc_id,
            NotificationDocument.user_id == current_user.id,
        )
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Notification document not found.")

    return answer_notification_question(
        pages=doc.pages_json or [],
        extracted=doc.extracted_json or {},
        question=payload.question,
    )
