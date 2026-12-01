"""Board explainer route: POST a topic, get a validated step-by-step whiteboard lesson."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.app.core.llm_client import extract_json_object, post_omniroute_chat
from backend.app.explainer.explain import (
    SYSTEM_PROMPT,
    Explanation,
    Level,
    build_user_prompt,
    parse_explanation,
)

router = APIRouter()


class ExplainRequest(BaseModel):
    topic: str = Field(min_length=3, max_length=200)
    level: Level = "beginner"


@router.post("", response_model=Explanation)
async def explain_on_board(body: ExplainRequest) -> Explanation:
    """Ask the model for a lesson on ``topic`` and return only validated steps."""
    try:
        reply = await post_omniroute_chat(
            SYSTEM_PROMPT,
            build_user_prompt(body.topic, body.level),
            temperature=0.4,
            max_tokens=1400,
            timeout_s=25.0,
            persona="board_explainer",
        )
    except Exception as exc:  # gateway down, timeout or empty reply
        raise HTTPException(
            status_code=503,
            detail="The AI tutor is not reachable right now. Start the model server and try again.",
        ) from exc

    try:
        raw = extract_json_object(reply)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="The AI answer could not be read. Please try again.") from exc

    try:
        return parse_explanation(raw, body.topic, body.level)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
