"""FastAPI routes for Excalidraw whiteboard state, checkpoints, rub, rewind, and interrupts."""

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.app.board.whiteboard import (
    BoardCheckpoint,
    StudentInterruptPayload,
    WhiteboardSessionState,
    load_board_async,
    persist_board_async,
)

router = APIRouter()


class SyncElementsRequest(BaseModel):
    """Replace or sync Excalidraw scene elements from frontend."""

    elements: list[dict[str, Any]] = Field(default_factory=list)


class CheckpointRequest(BaseModel):
    """Named checkpoint creation payload."""

    label: str


class RubRequest(BaseModel):
    """Target element IDs or semantic tag to erase from the board."""

    element_ids: list[str] = Field(default_factory=list)
    tag: str | None = None


@router.get("/{session_id}", response_model=WhiteboardSessionState)
async def get_board_state(session_id: str) -> WhiteboardSessionState:
    """Fetch current Excalidraw scene elements, checkpoints, and undo drawer."""
    return await load_board_async(session_id)


@router.put("/{session_id}/elements", response_model=WhiteboardSessionState)
async def sync_board_elements(
    session_id: str,
    body: SyncElementsRequest,
) -> WhiteboardSessionState:
    """Synchronize live Excalidraw elements for a session and persist snapshot."""
    board = await load_board_async(session_id)
    board.elements = body.elements
    await persist_board_async(board)
    return board


@router.post("/{session_id}/checkpoints", response_model=BoardCheckpoint)
async def create_board_checkpoint(
    session_id: str,
    body: CheckpointRequest,
) -> BoardCheckpoint:
    """Save a rewindable snapshot of the whiteboard."""
    board = await load_board_async(session_id)
    ckpt = board.create_checkpoint(body.label)
    await persist_board_async(board)
    return ckpt


@router.post("/{session_id}/rub")
async def rub_board_region(session_id: str, body: RubRequest) -> dict[str, Any]:
    """Erase targeted board elements into erased_history (undo drawer)."""
    board = await load_board_async(session_id)
    erased = board.rub_elements(element_ids=body.element_ids, tag=body.tag)
    await persist_board_async(board)
    return {"erased_count": erased, "board": board}


@router.post("/{session_id}/rewind/{checkpoint_id}", response_model=WhiteboardSessionState)
async def rewind_board(session_id: str, checkpoint_id: str) -> WhiteboardSessionState:
    """Rewind whiteboard back to a named checkpoint."""
    board = await load_board_async(session_id)
    try:
        board.rewind_to_checkpoint(checkpoint_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await persist_board_async(board)
    return board


@router.post("/{session_id}/interrupt")
async def interrupt_lesson_board(
    session_id: str,
    body: StudentInterruptPayload,
) -> dict[str, Any]:
    """Handle mid-lesson student interrupt with turn_epoch increment & optional rub."""
    board = await load_board_async(session_id)
    result = board.handle_interrupt(body)
    await persist_board_async(board)
    return {"interrupt": result, "board": board}
