from typing import Any, Dict
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.services.notification_service import build_user_digest
from app.workers.scheduler import get_scheduler_status

router = APIRouter(tags=["Automation & Digests"])


@router.get("/automation/status")
def automation_status() -> Dict[str, Any]:
    """Return APScheduler background job status."""
    return get_scheduler_status()


@router.post("/notifications/digest/preview")
def preview_notification_digest(
    frequency: str = Query(default="daily", pattern="^(daily|weekly)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Generate deduplicated alerts and return a daily/weekly digest preview."""
    return build_user_digest(db, current_user, frequency=frequency)
