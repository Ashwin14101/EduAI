"""SQLAlchemy 2.0 model definitions for EduAI core tables.

Week 1 Step 1 schema inventory:
- students: id, name, email, consent_status, created_at
- skills: id, name, subject, prerequisites_json, created_at
- problems: id, template_id, difficulty, statement, solution, created_at
- step_attempts: id, student_id, problem_id, success, attempted_at, mastery_after
- consent_records: id, student_id, consent_type, consent_date, expires_at

Design principle: models match the Alembic migration inventory from C7.5-C7.6.
`create_all(engine)` generates correct DDL for Week 1 DB schema.
Key gotcha: column types must be compatible with PostgreSQL + pgvector.
"""

from __future__ import annotations

import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
)
from sqlalchemy.orm import (
    Mapped,
    Relationship,
    mapped_column,
)

from backend.app.core.database import Base

# ---------------------------------------------------------------------------
# Students table — learner profiles with consent tracking
# ---------------------------------------------------------------------------


class Student(Base):
    """Learner profile with DPDP consent tracking.

    Attributes:
        id: Primary key.
        name: Student name (for audit/logging).
        email: Unique email address.
        consent_status: 'given', 'withdrawn', 'pending'.
        created_at: Timestamp of record creation.
    """

    __tablename__ = "students"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(191), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(191), unique=True, nullable=False, index=True)
    consent_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending", index=True
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    # Relationships (lazy="selectin" avoids N+1 on queries)
    step_attempts: Mapped[list["StepAttempt"]] = Relationship(
        back_populates="student", lazy="selectin"
    )
    consent_records: Mapped[list["ConsentRecord"]] = Relationship(
        back_populates="student", lazy="selectin"
    )


# ---------------------------------------------------------------------------
# Skills table — prerequisite DAG nodes (cross-subject)
# ---------------------------------------------------------------------------


class Skill(Base):
    """Prerequisite skill node in the cross-subject DAG.

    Attributes:
        id: Primary key.
        name: Skill name (e.g. "linear_equations", "historical_reasoning").
        subject: Subject area ("math", "cs", "science", "humanities").
        prerequisites_json: JSON list of skill IDs that must be mastered first.
        created_at: Timestamp of record creation.
    """

    __tablename__ = "skills"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(127), nullable=False, index=True)
    subject: Mapped[str] = mapped_column(String(31), nullable=False, index=True)
    prerequisites_json: Mapped[list[int] | None] = mapped_column(
        JSON, nullable=True
    )  # pg.JSON — list of skill IDs
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )


# ---------------------------------------------------------------------------
# Problems table — problem templates from registry
# ---------------------------------------------------------------------------


class Problem(Base):
    """Problem template from the registry (linear_eq, quadratic_eq, circle_area, etc.).

    Attributes:
        id: Primary key.
        template_id: Canonical ID from template_registry (e.g. "linear_equation_1").
        difficulty: "easy" | "medium" | "hard".
        statement: Full problem text with {{placeholders}}.
        solution: Expected solution / answer key.
        created_at: Timestamp of record creation.
    """

    __tablename__ = "problems"

    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[str] = mapped_column(
        String(63), nullable=False, unique=True, index=True
    )
    difficulty: Mapped[str] = mapped_column(
        String(16), nullable=False, default="easy"
    )
    statement: Mapped[str] = mapped_column(Text, nullable=False)
    solution: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    # Step attempts referencing this problem
    step_attempts: Mapped[list["StepAttempt"]] = Relationship(
        back_populates="problem", lazy="selectin"
    )


# ---------------------------------------------------------------------------
# StepAttempts table — one row per student attempt per problem
# ---------------------------------------------------------------------------


class StepAttempt(Base):
    """One attempt by a student on a single problem.

    Attributes:
        id: Primary key.
        student_id: FK to students.id.
        problem_id: FK to problems.id.
        success: True if the student got it right.
        attempted_at: Timestamp of the attempt.
        mastery_after: Mastery score [0.0, 1.0] after this attempt.
    """

    __tablename__ = "step_attempts"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    problem_id: Mapped[int] = mapped_column(
        ForeignKey("problems.id", ondelete="CASCADE"), nullable=False, index=True
    )
    success: Mapped[bool] = mapped_column(Boolean, nullable=False)
    attempted_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    mastery_after: Mapped[float] = mapped_column(
        nullable=False
    )  # 0.0 - 1.0

    # Relationships
    student: Mapped["Student"] = Relationship(
        back_populates="step_attempts", lazy="selectin"
    )
    problem: Mapped["Problem"] = Relationship(
        back_populates="step_attempts", lazy="selectin"
    )


# ---------------------------------------------------------------------------
# ConsentRecords table — DPDP consent audit trail
# ---------------------------------------------------------------------------


class ConsentRecord(Base):
    """DPDP (Digital Personal Data Protection) consent audit trail.

    Attributes:
        id: Primary key.
        student_id: FK to students.id.
        consent_type: e.g. "media", "voice", "email".
        consent_date: When consent was given.
        expires_at: When consent expires (may be None = indefinite).
    """

    __tablename__ = "consent_records"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    consent_type: Mapped[str] = mapped_column(String(31), nullable=False)
    consent_date: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    expires_at: Mapped[datetime.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Relationship
    student: Mapped["Student"] = Relationship(
        back_populates="consent_records", lazy="selectin"
    )


# ---------------------------------------------------------------------------
# ConceptPacks table — curated & BYO-Material compiled packs
# ---------------------------------------------------------------------------


class ConceptPackRecord(Base):
    """Persisted multi-subject ConceptPack compiled from JSON or BYO-PDF/MD."""

    __tablename__ = "concept_packs"

    id: Mapped[int] = mapped_column(primary_key=True)
    pack_id: Mapped[str] = mapped_column(String(127), unique=True, nullable=False, index=True)
    subject: Mapped[str] = mapped_column(String(31), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    source_type: Mapped[str] = mapped_column(String(31), nullable=False, default="curated")
    pack_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    chunks_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )


# ---------------------------------------------------------------------------
# ConceptPackChunks table — individual chunks with pgvector embeddings for Tier 1 search
# ---------------------------------------------------------------------------


class ConceptPackChunk(Base):
    """Individual chunk from a ConceptPack with pgvector embedding for hybrid search.

    Attributes:
        id: Primary key.
        pack_id: FK to concept_packs.pack_id.
        chunk_id: Stable identifier within pack (e.g., "chunk_001").
        page: Source page number from PDF/slides.
        heading: Section heading for context.
        text: Full chunk text for lexical search and citation.
        embedding: 1536-dim vector (text-embedding-3-small) for semantic search.
        token_count: Approximate token count for budgeting.
        created_at: Timestamp of record creation.
    """

    __tablename__ = "concept_pack_chunks"

    id: Mapped[int] = mapped_column(primary_key=True)
    pack_id: Mapped[str] = mapped_column(
        String(127), ForeignKey("concept_packs.pack_id", ondelete="CASCADE"), nullable=False, index=True
    )
    chunk_id: Mapped[str] = mapped_column(String(63), nullable=False)
    page: Mapped[int] = mapped_column(nullable=False, default=1)
    heading: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    text: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float]] = mapped_column(Vector(1536), nullable=True)
    token_count: Mapped[int] = mapped_column(nullable=False, default=0)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    # Composite index for pack + chunk_id lookups
    __table_args__ = (
        Index("ix_concept_pack_chunks_pack_chunk", "pack_id", "chunk_id", unique=True),
    )


# ---------------------------------------------------------------------------
# BoardSnapshots table — persistent Excalidraw & turn_epoch board state
# ---------------------------------------------------------------------------


class BoardSnapshotRecord(Base):
    """Persistent Excalidraw whiteboard state per session."""

    __tablename__ = "board_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(String(127), unique=True, nullable=False, index=True)
    turn_epoch: Mapped[int] = mapped_column(nullable=False, default=1)
    state_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
