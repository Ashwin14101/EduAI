"""Session Revision Pack — read-only distillation of real persisted rows.

No new tables, no LLM calls, no writes. Distills a compact JSON-safe
RevisionPack from the three tables that actually exist:
    board_snapshots, concept_packs, step_attempts.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import get_db
from backend.app.db.models import BoardSnapshotRecord, ConceptPackRecord, StepAttempt

router = APIRouter()


def _distill(
    snapshot: BoardSnapshotRecord,
    concepts: list[ConceptPackRecord],
    attempts: list[StepAttempt],
) -> dict[str, object]:
    """Compact RevisionPack from real rows. Returns a JSON-safe dict."""
    state = snapshot.state_json or {}
    # state_json is the Excalidraw/board payload; pull title + freeform text.
    board_title = state.get("title") or state.get("appState", {}).get("name") or "Untitled"
    notes = [
        el.get("text") or el.get("rawText")
        for el in state.get("elements", [])
        if el.get("type") in {"text", "textarea"}
        and (el.get("text") or el.get("rawText"))
    ]
    correct = sum(1 for a in attempts if a.success)
    total = len(attempts)
    mastery_vals = [a.mastery_after for a in attempts]
    avg_mastery = round(sum(mastery_vals) / len(mastery_vals), 4) if mastery_vals else None

    return {
        "session_id": snapshot.session_id,
        "turn_epoch": snapshot.turn_epoch,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "board": {"title": board_title, "notes": notes[:20]},
        "concepts": [
            {
                "pack_id": c.pack_id,
                "subject": c.subject,
                "title": c.title,
                "source_type": c.source_type,
            }
            for c in concepts
        ],
        "mastery": {
            "attempts": total,
            "correct": correct,
            "accuracy": round(correct / total, 4) if total else None,
            "avg_mastery_after": avg_mastery,
        },
        "integrity": {
            "biometric_inference": "none",
            "emotion_inference": "none",
            "consent_bound": True,
            "notes": "Zero facial/vocal-stress/gaze inference per DPDP & EU AI Act Art. 5(1)(f).",
        },
    }


@router.get("/pack/{session_id}")
async def get_revision_pack(
    session_id: str,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, object]:
    """Distill a compact RevisionPack for one session from real persisted rows."""
    snapshot = (
        await db.execute(
            select(BoardSnapshotRecord).where(
                BoardSnapshotRecord.session_id == session_id
            )
        )
    ).scalar_one_or_none()
    if not snapshot:
        raise HTTPException(status_code=404, detail="no snapshot for session")

    concepts = (await db.execute(select(ConceptPackRecord))).scalars().all()
    attempts = (await db.execute(select(StepAttempt))).scalars().all()
    return _distill(snapshot, list(concepts), list(attempts))
