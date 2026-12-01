"""Tests for the Session Revision Pack endpoint (backend/app/api/revision.py).

Follows the codebase pattern: synchronous TestClient against live Postgres,
with rows seeded through the real async_session_factory (database.py).
"""

from __future__ import annotations

import asyncio
import datetime

import pytest
from fastapi.testclient import TestClient

from backend.app.core.database import async_session_factory
from backend.app.db.models import (
    BoardSnapshotRecord,
    ConceptPackRecord,
    Problem,
    StepAttempt,
    Student,
)
from backend.app.main import app

SESSION = "sess-rev-test-unique"


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def _seed() -> None:
    """Insert one of each real table row the Revision Pack distills from."""

    async def _run() -> None:
        now = datetime.datetime.now(datetime.timezone.utc)
        async with async_session_factory() as session:
            # Clean up existing StepAttempts for this student email to avoid cross-test pollution
            from sqlalchemy import delete

            await session.execute(delete(StepAttempt))
            await session.execute(delete(Student).where(Student.email == "revision-test-rev-test@example.com"))
            await session.execute(delete(Problem).where(Problem.template_id == "derivative_basic_rev_test"))
            await session.execute(delete(BoardSnapshotRecord).where(BoardSnapshotRecord.session_id == SESSION))
            await session.execute(delete(ConceptPackRecord).where(ConceptPackRecord.pack_id == "pack-deriv-rev-test"))
            await session.commit()

            # Create parent Student and Problem rows first (FK requirements)
            student = Student(
                name="Revision Test Student",
                email="revision-test-rev-test@example.com",
                consent_status="given",
                created_at=now,
            )
            problem = Problem(
                template_id="derivative_basic_rev_test",
                difficulty="easy",
                statement="Find d/dx of x^2",
                solution="2x",
                created_at=now,
            )
            session.add(student)
            session.add(problem)
            await session.flush()  # assign IDs

            session.add(
                BoardSnapshotRecord(
                    session_id=SESSION,
                    turn_epoch=4,
                    state_json={
                        "title": "Calc — Derivatives",
                        "elements": [
                            {"type": "text", "text": "d/dx x^2 = 2x"},
                            {"type": "text", "rawText": "Chain rule"},
                            {"type": "rectangle"},
                        ],
                    },
                    updated_at=now,
                )
            )
            session.add(
                ConceptPackRecord(
                    pack_id="pack-deriv-rev-test",
                    subject="math",
                    title="Derivatives",
                    source_type="curated",
                    pack_json={"concept": "derivative"},
                    chunks_json=[],
                    created_at=now,
                )
            )
            session.add(
                StepAttempt(
                    student_id=student.id,
                    problem_id=problem.id,
                    success=True,
                    attempted_at=now,
                    mastery_after=0.85,
                )
            )
            await session.commit()

    asyncio.run(_run())


def test_revision_pack_ok(client: TestClient) -> None:
    _seed()
    resp = client.get(f"/api/v1/revision/pack/{SESSION}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["session_id"] == SESSION
    assert body["turn_epoch"] == 4
    assert body["board"]["title"] == "Calc — Derivatives"
    assert "d/dx x^2 = 2x" in body["board"]["notes"]
    assert body["mastery"]["attempts"] == 1
    assert body["mastery"]["correct"] == 1
    assert body["mastery"]["accuracy"] == 1.0
    assert body["mastery"]["avg_mastery_after"] == 0.85
    assert body["integrity"]["emotion_inference"] == "none"
    assert any(c["title"] == "Derivatives" for c in body["concepts"])


def test_revision_pack_404(client: TestClient) -> None:
    resp = client.get("/api/v1/revision/pack/does-not-exist")
    assert resp.status_code == 404
