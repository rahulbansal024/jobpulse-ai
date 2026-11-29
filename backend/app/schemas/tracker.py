from typing import Any, Dict, Optional
from pydantic import BaseModel, Field


class ApplicationCreate(BaseModel):
    jobId: Optional[str] = None
    jobTitle: str
    company: str
    status: str = "Saved"
    appliedDate: Optional[str] = None
    deadlineDate: Optional[str] = None
    interviewDate: Optional[str] = None
    followUpDate: Optional[str] = None
    resumeUsed: str = ""
    notes: str = ""
    contactDetails: Optional[str] = None


class ApplicationUpdate(BaseModel):
    status: Optional[str] = None
    notes: Optional[str] = None
    interviewDate: Optional[str] = None
    followUpDate: Optional[str] = None


class ApplicationOut(ApplicationCreate):
    id: str


class CalendarEventCreate(BaseModel):
    title: str
    eventType: str = "Study Task"
    date: str
    relatedJobId: Optional[str] = None
    isVerifiedDate: bool = True
    note: str = ""


class CalendarEventOut(CalendarEventCreate):
    id: str


class SavedSearchCreate(BaseModel):
    name: str
    filters: Dict[str, Any] = Field(default_factory=dict)
    alertFrequency: str = "daily"


class SavedSearchOut(SavedSearchCreate):
    id: str


class NotificationOut(BaseModel):
    id: str
    category: str
    title: str
    message: str
    targetPage: str
    isRead: bool
    createdAt: str
