from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.session import get_db
from app.models.tracker import Application, CalendarEvent, Notification, SavedSearch
from app.models.user import User
from app.schemas.tracker import (
    ApplicationCreate,
    ApplicationOut,
    ApplicationUpdate,
    CalendarEventCreate,
    CalendarEventOut,
    NotificationOut,
    SavedSearchCreate,
    SavedSearchOut,
)

router = APIRouter(tags=["Tracker & Calendar"])


@router.get("/applications", response_model=List[ApplicationOut])
def list_applications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Application)
        .filter(Application.user_id == current_user.id)
        .order_by(Application.updated_at.desc())
        .all()
    )
    return [
        ApplicationOut(
            id=r.id,
            jobId=r.job_id,
            jobTitle=r.job_title,
            company=r.company,
            status=r.status,
            appliedDate=r.applied_date,
            deadlineDate=r.deadline_date,
            interviewDate=r.interview_date,
            followUpDate=r.follow_up_date,
            resumeUsed=r.resume_used,
            notes=r.notes,
            contactDetails=r.contact_details,
        )
        for r in rows
    ]


@router.post("/applications", response_model=ApplicationOut, status_code=status.HTTP_201_CREATED)
def create_application(
    payload: ApplicationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = Application(
        user_id=current_user.id,
        job_id=payload.jobId,
        job_title=payload.jobTitle,
        company=payload.company,
        status=payload.status,
        applied_date=payload.appliedDate,
        deadline_date=payload.deadlineDate,
        interview_date=payload.interviewDate,
        follow_up_date=payload.followUpDate,
        resume_used=payload.resumeUsed,
        notes=payload.notes,
        contact_details=payload.contactDetails,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return ApplicationOut(id=row.id, **payload.model_dump())


@router.patch("/applications/{app_id}", response_model=ApplicationOut)
def update_application(
    app_id: str,
    payload: ApplicationUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(Application)
        .filter(Application.id == app_id, Application.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Application not found.")

    if payload.status is not None:
        row.status = payload.status
    if payload.notes is not None:
        row.notes = payload.notes
    if payload.interviewDate is not None:
        row.interview_date = payload.interviewDate
    if payload.followUpDate is not None:
        row.follow_up_date = payload.followUpDate

    db.commit()
    db.refresh(row)
    return ApplicationOut(
        id=row.id,
        jobId=row.job_id,
        jobTitle=row.job_title,
        company=row.company,
        status=row.status,
        appliedDate=row.applied_date,
        deadlineDate=row.deadline_date,
        interviewDate=row.interview_date,
        followUpDate=row.follow_up_date,
        resumeUsed=row.resume_used,
        notes=row.notes,
        contactDetails=row.contact_details,
    )


@router.delete("/applications/{app_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_application(
    app_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(Application)
        .filter(Application.id == app_id, Application.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Application not found.")
    db.delete(row)
    db.commit()
    return None


@router.get("/calendar/events", response_model=List[CalendarEventOut])
def list_calendar_events(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(CalendarEvent)
        .filter(CalendarEvent.user_id == current_user.id)
        .order_by(CalendarEvent.event_date.asc())
        .all()
    )
    return [
        CalendarEventOut(
            id=r.id,
            title=r.title,
            eventType=r.event_type,
            date=r.event_date,
            relatedJobId=r.related_job_id,
            isVerifiedDate=r.is_verified_date,
            note=r.note,
        )
        for r in rows
    ]


@router.post("/calendar/events", response_model=CalendarEventOut, status_code=status.HTTP_201_CREATED)
def create_calendar_event(
    payload: CalendarEventCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = CalendarEvent(
        user_id=current_user.id,
        title=payload.title,
        event_type=payload.eventType,
        event_date=payload.date,
        related_job_id=payload.relatedJobId,
        is_verified_date=payload.isVerifiedDate,
        note=payload.note,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return CalendarEventOut(id=row.id, **payload.model_dump())


@router.get("/saved-searches", response_model=List[SavedSearchOut])
def list_saved_searches(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(SavedSearch).filter(SavedSearch.user_id == current_user.id).all()
    return [
        SavedSearchOut(
            id=r.id,
            name=r.name,
            filters=r.filters_json or {},
            alertFrequency=r.alert_frequency,
        )
        for r in rows
    ]


@router.post("/saved-searches", response_model=SavedSearchOut, status_code=status.HTTP_201_CREATED)
def create_saved_search(
    payload: SavedSearchCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = SavedSearch(
        user_id=current_user.id,
        name=payload.name,
        filters_json=payload.filters,
        alert_frequency=payload.alertFrequency,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return SavedSearchOut(id=row.id, **payload.model_dump())


@router.get("/notifications", response_model=List[NotificationOut])
def list_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .all()
    )
    return [
        NotificationOut(
            id=r.id,
            category=r.category,
            title=r.title,
            message=r.message,
            targetPage=r.target_page,
            isRead=r.is_read,
            createdAt=r.created_at.isoformat(),
        )
        for r in rows
    ]


@router.patch("/notifications/{notif_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notif_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(Notification)
        .filter(Notification.id == notif_id, Notification.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Notification not found.")
    row.is_read = True
    db.commit()
    db.refresh(row)
    return NotificationOut(
        id=row.id,
        category=row.category,
        title=row.title,
        message=row.message,
        targetPage=row.target_page,
        isRead=row.is_read,
        createdAt=row.created_at.isoformat(),
    )
