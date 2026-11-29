from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.services.notification_service import build_user_digest, send_test_email_or_fallback
from app.workers.scheduler import get_scheduler_status

router = APIRouter(tags=["Automation & Digests"])


class TestEmailRequest(BaseModel):
    recipientEmail: Optional[str] = None


@router.get("/automation/status")
def automation_status() -> Dict[str, Any]:
    """Return APScheduler background job status and honest SMTP configuration flags."""
    settings = get_settings()
    status_data = get_scheduler_status()
    status_data["smtpConfigured"] = bool(
        settings.smtp_host and settings.smtp_user and settings.smtp_password
    )
    status_data["smtpHost"] = settings.smtp_host or ""
    status_data["smtpPort"] = settings.smtp_port
    status_data["emailToHint"] = settings.email_to or settings.smtp_user or ""
    return status_data


@router.post("/notifications/digest/preview")
def preview_notification_digest(
    frequency: str = Query(default="daily", pattern="^(daily|weekly)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Generate deduplicated alerts and return a daily/weekly digest preview."""
    return build_user_digest(db, current_user, frequency=frequency)


@router.post("/notifications/test-email")
def send_test_email(
    payload: Optional[TestEmailRequest] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Test SMTP email delivery (e.g. Gmail port 587 STARTTLS) or fall back gracefully to in-app alerts."""
    recipient = payload.recipientEmail if payload else None
    return send_test_email_or_fallback(db, current_user, recipient_email=recipient)
