"""SQLAlchemy models for the personal mentor: profile, exam plan, study days, goals, reflections.

All tables share the project's ``Base`` but are created explicitly at startup (see
``backend/app/main.py``), so they do not depend on the pgvector-backed tables.
"""

from __future__ import annotations

import datetime
from typing import cast

from sqlalchemy import Date, DateTime, Integer, String, Table, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.app.core.database import Base


def _utcnow() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC)


class MentorProfile(Base):
    """Per-student mentor preferences."""

    __tablename__ = "mentor_profiles"

    student_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    display_name: Mapped[str] = mapped_column(String(120), default="")
    daily_minutes: Mapped[int] = mapped_column(Integer, default=45)
    updated_at: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class MentorExamPlan(Base):
    """The one active exam target for a student."""

    __tablename__ = "mentor_exam_plans"

    student_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    subject: Mapped[str] = mapped_column(String(120))
    exam_date: Mapped[datetime.date] = mapped_column(Date)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class MentorStudyDay(Base):
    """A day on which the student logged study activity."""

    __tablename__ = "mentor_study_days"

    student_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    study_date: Mapped[datetime.date] = mapped_column(Date, primary_key=True)


class MentorGoal(Base):
    """A student-set goal with a numeric target and progress."""

    __tablename__ = "mentor_goals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    student_id: Mapped[str] = mapped_column(String(64), index=True)
    title: Mapped[str] = mapped_column(String(200))
    unit: Mapped[str] = mapped_column(String(40), default="topics")
    target: Mapped[int] = mapped_column(Integer)
    progress: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    completed_at: Mapped[datetime.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class MentorReflection(Base):
    """A weekly 1–5 self-rating. One row per student per week."""

    __tablename__ = "mentor_reflections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    student_id: Mapped[str] = mapped_column(String(64), index=True)
    week_start: Mapped[datetime.date] = mapped_column(Date)
    understanding: Mapped[int] = mapped_column(Integer)
    workload: Mapped[int] = mapped_column(Integer)
    confidence: Mapped[int] = mapped_column(Integer)
    note: Mapped[str] = mapped_column(Text, default="")
    advice: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


MENTOR_TABLES: list[Table] = [
    cast(Table, MentorProfile.__table__),
    cast(Table, MentorExamPlan.__table__),
    cast(Table, MentorStudyDay.__table__),
    cast(Table, MentorGoal.__table__),
    cast(Table, MentorReflection.__table__),
]
