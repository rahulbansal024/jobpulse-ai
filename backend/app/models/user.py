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


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    profile: Mapped[Optional["Profile"]] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), default="")
    city: Mapped[str] = mapped_column(String(100), default="Jaipur")
    state: Mapped[str] = mapped_column(String(100), default="Rajasthan")
    country: Mapped[str] = mapped_column(String(80), default="India")
    age: Mapped[int] = mapped_column(Integer, default=23)
    nationality: Mapped[str] = mapped_column(String(80), default="India")
    category: Mapped[str] = mapped_column(String(40), default="General")
    headline: Mapped[str] = mapped_column(String(255), default="")
    career_goals: Mapped[str] = mapped_column(Text, default="")
    github_url: Mapped[str] = mapped_column(String(255), default="")
    daily_study_hours: Mapped[int] = mapped_column(Integer, default=4)
    languages: Mapped[list] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )

    user: Mapped["User"] = relationship(back_populates="profile")
    educations: Mapped[List["Education"]] = relationship(
        back_populates="profile", cascade="all, delete-orphan"
    )
    skills: Mapped[List["UserSkill"]] = relationship(
        back_populates="profile", cascade="all, delete-orphan"
    )
    projects: Mapped[List["Project"]] = relationship(
        back_populates="profile", cascade="all, delete-orphan"
    )
    certifications: Mapped[List["Certification"]] = relationship(
        back_populates="profile", cascade="all, delete-orphan"
    )
    preferences: Mapped[Optional["CareerPreference"]] = relationship(
        back_populates="profile", uselist=False, cascade="all, delete-orphan"
    )


class Education(Base):
    __tablename__ = "educations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    profile_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    degree: Mapped[str] = mapped_column(String(100), nullable=False)
    specialization: Mapped[str] = mapped_column(String(150), default="")
    institution: Mapped[str] = mapped_column(String(200), default="")
    graduation_year: Mapped[int] = mapped_column(Integer, default=2026)
    score_type: Mapped[str] = mapped_column(String(30), default="CGPA")
    score_value: Mapped[float] = mapped_column(Float, default=0.0)
    is_pursuing: Mapped[bool] = mapped_column(Boolean, default=False)

    profile: Mapped["Profile"] = relationship(back_populates="educations")


class UserSkill(Base):
    __tablename__ = "user_skills"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    profile_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    skill_name: Mapped[str] = mapped_column(String(100), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    proficiency: Mapped[str] = mapped_column(String(40), default="Intermediate")

    profile: Mapped["Profile"] = relationship(back_populates="skills")


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    profile_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    tech_stack: Mapped[list] = mapped_column(JSON, default=list)
    url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    profile: Mapped["Profile"] = relationship(back_populates="projects")


class Certification(Base):
    __tablename__ = "certifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    profile_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    issuer: Mapped[str] = mapped_column(String(150), default="")

    profile: Mapped["Profile"] = relationship(back_populates="certifications")


class CareerPreference(Base):
    __tablename__ = "career_preferences"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    profile_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("profiles.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    preferred_roles: Mapped[list] = mapped_column(JSON, default=list)
    gov_interests: Mapped[list] = mapped_column(JSON, default=list)
    preferred_locations: Mapped[list] = mapped_column(JSON, default=list)
    work_modes: Mapped[list] = mapped_column(JSON, default=list)
    sector_preference: Mapped[str] = mapped_column(String(40), default="Both")
    min_salary_lpa: Mapped[float] = mapped_column(Float, default=4.5)
    education_tiers: Mapped[list] = mapped_column(
        JSON,
        default=lambda: ["10th Pass", "12th Pass", "Graduation (Any Degree)", "MCA / CS-IT"],
    )
    match_weights: Mapped[dict] = mapped_column(JSON, default=dict)

    profile: Mapped["Profile"] = relationship(back_populates="preferences")
