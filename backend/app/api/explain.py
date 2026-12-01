"""Board explainer route: POST a topic, get a validated step-by-step whiteboard lesson."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from backend.app.core.llm_client import extract_json_object, post_omniroute_chat
from backend.app.explainer import pdf_lesson
from backend.app.explainer.explain import (
    SYSTEM_PROMPT,
    Explanation,
    Level,
    build_user_prompt,
    parse_explanation,
)
from backend.app.explainer.pdf_lesson import CHUNK_TIMEOUT_S, PdfLesson, PdfLessonError, PdfTextError, explain_pdf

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


@router.post("/pdf", response_model=PdfLesson)
async def explain_pdf_on_board(
    file: Annotated[UploadFile, File(...)],
    level: Annotated[Level, Form()] = "beginner",
) -> PdfLesson:
    """Read an uploaded PDF and return a whiteboard lesson on its first sections.

    The PDF's text is sent to the model in chunks. Chunks that fail are left out, and the
    response says how many were explained and which pages they covered.
    """
    name = file.filename or ""
    if not name.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files can be explained.")
    content = await file.read(pdf_lesson.MAX_UPLOAD_BYTES + 1)
    if len(content) > pdf_lesson.MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="This PDF is larger than 10 MB.")
    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="The file is not a PDF.")

    async def ask(system_prompt: str, user_prompt: str) -> str:
        return await post_omniroute_chat(
            system_prompt,
            user_prompt,
            temperature=0.4,
            max_tokens=700,
            timeout_s=CHUNK_TIMEOUT_S,
            persona="board_explainer",
        )

    try:
        return await explain_pdf(content, name, level, ask)
    except PdfTextError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except PdfLessonError as exc:
        status = 503 if exc.kind == "model" else 502
        raise HTTPException(status_code=status, detail=str(exc)) from exc
