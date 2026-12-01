"""Maths solver route: POST a problem, get step-by-step working with each step checked."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.app.core.llm_client import extract_json_object, post_omniroute_chat
from backend.app.explainer.explain import Level
from backend.app.mathsolver.solve import (
    SYSTEM_PROMPT,
    MathSolution,
    build_user_prompt,
    parse_solution,
    verify_chain,
)

router = APIRouter()


class MathRequest(BaseModel):
    problem: str = Field(min_length=3, max_length=300)
    level: Level = "beginner"


@router.post("/math", response_model=MathSolution)
async def solve_on_board(body: MathRequest) -> MathSolution:
    """Solve a maths problem: model working, then an isolated check of every step."""
    try:
        reply = await post_omniroute_chat(
            SYSTEM_PROMPT,
            build_user_prompt(body.problem, body.level),
            temperature=0.2,
            max_tokens=1600,
            timeout_s=30.0,
            persona="maths_solver",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="The AI tutor is not reachable right now. Start the model server and try again.",
        ) from exc

    try:
        raw = extract_json_object(reply)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="The AI answer could not be read. Please try again.") from exc

    try:
        solution = parse_solution(raw, body.problem, body.level)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return await verify_chain(solution)
