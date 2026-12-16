"""Board explainer route: POST a topic, get a validated step-by-step whiteboard lesson."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from backend.app.core.llm_client import extract_json_object, post_omniroute_chat
from backend.app.explainer import pdf_lesson
from backend.app.explainer.board_agent import (
    BoardAgentRequest,
    BoardAgentResponse,
    OneNoteLecturePlanRequest,
    OneNoteLecturePlanResponse,
    plan_onenote_lecture,
    run_board_agent,
    stream_board_agent,
)
from backend.app.explainer.explain import (
    SYSTEM_PROMPT,
    Explanation,
    Level,
    build_user_prompt,
    parse_explanation,
)
from backend.app.explainer.pdf_lesson import CHUNK_TIMEOUT_S, PdfLesson, PdfLessonError, PdfTextError, explain_pdf
from backend.app.explainer.teaching_styles import DEFAULT_STYLE, list_styles
from backend.app.explainer.understanding import GradeRequest, GradeResponse, QuizRequest, QuizResponse, grade, make_quiz
from backend.app.knowledge.compiler import search_pack_chunks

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


async def _load_pack_context(body: BoardAgentRequest) -> str:
    if not body.active_pack_id:
        return ""
    try:
        query = body.prompt
        if any(w in query.lower() for w in ("explain", "summarize", "summary", "pdf", "document", "notes", "all")):
            query = f"{query} overview key concepts formulas equations examples"
        hits = await search_pack_chunks(body.active_pack_id, query, top_k=12)
        # Relevance picks WHICH passages; reading order is how a teacher walks through them.
        hits = sorted(hits, key=lambda c: int(c.get("page") or 0))
        return "\n".join(f"[Page {c['page']}] {c['heading']}: {c['snippet']}" for c in hits)
    except Exception:
        return ""


@router.post("/check", response_model=QuizResponse)
async def check_understanding(body: QuizRequest) -> QuizResponse:
    """Three questions on the lesson that is on the board."""
    try:
        return await make_quiz(body, ask_chat=post_omniroute_chat)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The AI tutor is not reachable right now.") from exc


@router.post("/check/grade", response_model=GradeResponse)
async def grade_answer(body: GradeRequest) -> GradeResponse:
    """Grade one answer: maths by SymPy equivalence, choices by index."""
    return await grade(body)


@router.get("/styles")
async def teaching_styles() -> dict[str, Any]:
    """List the board teaching styles (name, tagline, voice) for the style picker."""
    return {"default": DEFAULT_STYLE, "styles": list_styles()}


@router.post("/agent", response_model=BoardAgentResponse)
async def explain_board_agent(body: BoardAgentRequest) -> BoardAgentResponse:
    """Have the AI agent generate validated OneNote board tool calls step by step."""
    pack_ctx = await _load_pack_context(body)
    try:
        return await run_board_agent(body, pack_ctx=pack_ctx, ask_chat=post_omniroute_chat)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="The AI tutor is not reachable right now. Start the model server and try again.",
        ) from exc


@router.post("/agent/stream")
async def explain_board_agent_stream(body: BoardAgentRequest) -> StreamingResponse:
    """Stream validated OneNote board tool steps via SSE as soon as each step completes."""
    pack_ctx = await _load_pack_context(body)
    return StreamingResponse(
        stream_board_agent(body, pack_ctx=pack_ctx),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/lecture/plan", response_model=OneNoteLecturePlanResponse)
async def plan_onenote_lecture_route(body: OneNoteLecturePlanRequest) -> OneNoteLecturePlanResponse:
    """Dynamically plan a multi-chapter (~60 min) OneNote lecture via live AI."""
    pack_ctx = await _load_pack_context(
        BoardAgentRequest(prompt=body.topic, active_pack_id=body.active_pack_id)
    )
    try:
        return await plan_onenote_lecture(body, pack_ctx=pack_ctx, ask_chat=post_omniroute_chat)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="The AI planner is not reachable right now. Start the model server and try again.",
        ) from exc
