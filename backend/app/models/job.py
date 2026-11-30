import uuid
from datetime import datetime, timezone
from typing import List, Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class JobSource(Base):
    __tablename__ = "job_sources"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    source_type: Mapped[str] = mapped_column(String(50), default="official_portal")
    base_url: Mapped[str] = mapped_column(String(500), default="")
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class Job(Base):
    __tablename__ = "jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    external_id: Mapped[Optional[str]] = mapped_column(String(150), index=True, nullable=True)
    source_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("job_sources.id", ondelete="SET NULL"), nullable=True
    )
    dedup_hash: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)

    title: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    normalized_title: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    company: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    organization: Mapped[str] = mapped_column(String(255), nullable=False)
    logo_text: Mapped[str] = mapped_column(String(8), default="JP")
    logo_bg: Mapped[str] = mapped_column(String(40), default="bg-blue-600")

    sector: Mapped[str] = mapped_column(String(40), index=True, default="Private")
    category: Mapped[str] = mapped_column(String(120), default="Software & Data")
    employment_type: Mapped[str] = mapped_column(String(60), default="Full-time")
    work_mode: Mapped[str] = mapped_column(String(40), default="Hybrid")

    city: Mapped[str] = mapped_column(String(120), default="India")
    state: Mapped[str] = mapped_column(String(120), default="Pan-India")
    country: Mapped[str] = mapped_column(String(80), default="India")

    salary_min_lpa: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    salary_max_lpa: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    salary_label: Mapped[str] = mapped_column(String(120), default="Not Disclosed")

    exp_min_years: Mapped[float] = mapped_column(Float, default=0.0)
    exp_max_years: Mapped[float] = mapped_column(Float, default=1.0)
    fresher_eligible: Mapped[bool] = mapped_column(Boolean, default=True)

    degree_requirements: Mapped[list] = mapped_column(JSON, default=list)
    education_tier: Mapped[str] = mapped_column(String(60), index=True, default="Graduation (Any Degree)")
    region: Mapped[str] = mapped_column(String(60), index=True, default="All India")
    min_percentage_or_cgpa: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    required_skills: Mapped[list] = mapped_column(JSON, default=list)
    preferred_skills: Mapped[list] = mapped_column(JSON, default=list)

    description: Mapped[str] = mapped_column(Text, default="")
    responsibilities: Mapped[list] = mapped_column(JSON, default=list)

    source_name: Mapped[str] = mapped_column(String(150), default="Phase 2 Seed")
    source_url: Mapped[str] = mapped_column(String(500), default="")
    official_apply_url: Mapped[str] = mapped_column(String(500), default="")
    official_notification_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    posted_date: Mapped[str] = mapped_column(String(40), default="")
    deadline_date: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    exam_date: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)

    provenance: Mapped[str] = mapped_column(String(60), default="Sample Data")
    verification_timestamp: Mapped[str] = mapped_column(String(100), default="")
    trust_risk_level: Mapped[str] = mapped_column(String(40), default="Low Risk")
    trust_indicators: Mapped[list] = mapped_column(JSON, default=list)
    extra_metadata: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    gov_notification: Mapped[Optional["GovNotification"]] = relationship(
        back_populates="job", uselist=False, cascade="all, delete-orphan"
    )
    skills: Mapped[List["JobSkill"]] = relationship(
        back_populates="job", cascade="all, delete-orphan"
    )


class JobSkill(Base):
    __tablename__ = "job_skills"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    job_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False
    )
    skill_name: Mapped[str] = mapped_column(String(100), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    is_mandatory: Mapped[bool] = mapped_column(Boolean, default=True)

    job: Mapped["Job"] = relationship(back_populates="skills")


class GovNotification(Base):
    __tablename__ = "gov_notifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    job_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("jobs.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    vacancy_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    pay_level: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    age_limit: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    age_cutoff_date: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    age_relaxation: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    application_fee: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    selection_process: Mapped[list] = mapped_column(JSON, default=list)
    exam_stages: Mapped[list] = mapped_column(JSON, default=list)
    lifecycle_status: Mapped[str] = mapped_column(String(60), default="Active")

    job: Mapped["Job"] = relationship(back_populates="gov_notification")
