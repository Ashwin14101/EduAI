"""
EduAI v3.0 — Excalidraw Scene-Graph & Checkpoint Manager.
Supports live checkpoints, targeted rub/erase into Undo history, rewind, and student interrupts.
"""

import datetime
from copy import deepcopy
from typing import Any
from uuid import uuid4

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from backend.app.core.database import async_session_factory
from backend.app.db.models import BoardSnapshotRecord


class BoardCheckpoint(BaseModel):
    """Immutable snapshot of Excalidraw elements at a pedagogical milestone."""

    checkpoint_id: str
    label: str
    turn_epoch: int
    elements: list[dict[str, Any]] = Field(default_factory=list)


class StudentInterruptPayload(BaseModel):
    """Mid-lesson student barge-in payload (e.g., Circle-to-Ask on Excalidraw)."""

    question: str
    selected_element_ids: list[str] = Field(default_factory=list)
    target_tag: str = ""
    preferred_recovery: str = Field(
        default="auto",
        description="auto | rub_and_rewrite | rewind | scratchpad",
    )


class WhiteboardSessionState(BaseModel):
    """Synchronizable whiteboard state paired with frontend @excalidraw/excalidraw."""

    session_id: str
    turn_epoch: int = 1
    elements: list[dict[str, Any]] = Field(default_factory=list)
    checkpoints: list[BoardCheckpoint] = Field(default_factory=list)
    erased_history: list[dict[str, Any]] = Field(default_factory=list)
    agenda_stack: list[str] = Field(default_factory=list)

    def create_checkpoint(self, label: str) -> BoardCheckpoint:
        """Capture current canvas elements as a named rewind checkpoint."""
        ckpt = BoardCheckpoint(
            checkpoint_id=f"ckpt_{len(self.checkpoints) + 1}_{uuid4().hex[:6]}",
            label=label,
            turn_epoch=self.turn_epoch,
            elements=deepcopy(self.elements),
        )
        self.checkpoints.append(ckpt)
        return ckpt

    def rub_elements(self, *, element_ids: list[str] | None = None, tag: str | None = None) -> int:
        """Remove targeted elements by ID or customData.tag and push them into erased_history."""
        target_ids = set(element_ids or [])
        kept: list[dict[str, Any]] = []
        removed: list[dict[str, Any]] = []
        for el in self.elements:
            el_tag = (el.get("customData") or {}).get("tag")
            if (target_ids and el.get("id") in target_ids) or (tag and el_tag == tag):
                removed.append(el)
            else:
                kept.append(el)
        self.elements = kept
        if removed:
            self.erased_history.extend(removed)
        return len(removed)

    def rewind_to_checkpoint(self, checkpoint_id: str) -> BoardCheckpoint:
        """Roll canvas back to checkpoint_id, archiving later elements in erased_history."""
        idx = next(
            (i for i, c in enumerate(self.checkpoints) if c.checkpoint_id == checkpoint_id),
            None,
        )
        if idx is None:
            raise KeyError(f"Unknown checkpoint: {checkpoint_id}")
        target = self.checkpoints[idx]
        kept_ids = {el.get("id") for el in target.elements}
        discarded = [el for el in self.elements if el.get("id") not in kept_ids]
        if discarded:
            self.erased_history.extend(discarded)
        self.elements = deepcopy(target.elements)
        self.checkpoints = self.checkpoints[: idx + 1]
        return target

    def handle_interrupt(self, req: StudentInterruptPayload) -> dict[str, Any]:
        """Advance turn_epoch, snapshot PRE_INTERRUPT state, and apply rub/rewind if requested."""
        self.turn_epoch += 1
        pre_ckpt = self.create_checkpoint(f"pre_interrupt: {req.question[:40]}")
        erased_count = 0
        if req.preferred_recovery == "rub_and_rewrite" or req.selected_element_ids or req.target_tag:
            erased_count = self.rub_elements(
                element_ids=req.selected_element_ids,
                tag=req.target_tag or None,
            )
        return {
            "turn_epoch": self.turn_epoch,
            "checkpoint_id": pre_ckpt.checkpoint_id,
            "erased_count": erased_count,
            "question": req.question,
        }


_SESSION_BOARDS: dict[str, WhiteboardSessionState] = {}


def get_or_create_board(session_id: str) -> WhiteboardSessionState:
    """Return existing in-memory board state or create a fresh one."""
    if session_id not in _SESSION_BOARDS:
        _SESSION_BOARDS[session_id] = WhiteboardSessionState(session_id=session_id)
    return _SESSION_BOARDS[session_id]


async def load_board_async(session_id: str) -> WhiteboardSessionState:
    """Load whiteboard state from memory cache or Postgres board_snapshots table."""
    if session_id in _SESSION_BOARDS:
        return _SESSION_BOARDS[session_id]

    try:
        async with async_session_factory() as session:
            rec = (
                await session.execute(
                    select(BoardSnapshotRecord).where(BoardSnapshotRecord.session_id == session_id)
                )
            ).scalar_one_or_none()
            if rec is not None:
                loaded = WhiteboardSessionState.model_validate(rec.state_json)
                _SESSION_BOARDS[session_id] = loaded
                return loaded
    except (SQLAlchemyError, OSError, RuntimeError):
        pass

    return get_or_create_board(session_id)


async def persist_board_async(board: WhiteboardSessionState) -> bool:
    """Persist WhiteboardSessionState to PostgreSQL board_snapshots (best-effort)."""
    _SESSION_BOARDS[board.session_id] = board
    now = datetime.datetime.now(datetime.timezone.utc)
    try:
        async with async_session_factory() as session:
            rec = (
                await session.execute(
                    select(BoardSnapshotRecord).where(
                        BoardSnapshotRecord.session_id == board.session_id
                    )
                )
            ).scalar_one_or_none()
            state_dict = board.model_dump()
            if rec is None:
                session.add(
                    BoardSnapshotRecord(
                        session_id=board.session_id,
                        turn_epoch=board.turn_epoch,
                        state_json=state_dict,
                        updated_at=now,
                    )
                )
            else:
                rec.turn_epoch = board.turn_epoch
                rec.state_json = state_dict
                rec.updated_at = now
            await session.commit()
        return True
    except (SQLAlchemyError, OSError, RuntimeError):
        return False
