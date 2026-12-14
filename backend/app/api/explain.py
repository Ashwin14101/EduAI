"""Board explainer route: POST a topic, get a validated step-by-step whiteboard lesson."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from backend.app.core.llm_client import extract_json_object, post_omniroute_chat
from backend.app.explainer import pdf_lesson
from backend.app.explainer.board_agent import (
    BoardAgentRequest,
    BoardAgentResponse,
    MasteryEvalRequest,
    MasteryEvalResponse,
    OneNoteLecturePlanRequest,
    OneNoteLecturePlanResponse,
    PartCheckpointRequest,
    PartCheckpointResponse,
    evaluate_part_mastery,
    generate_part_checkpoint,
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
from backend.app.knowledge.compiler import get_pack_by_id, search_pack_chunks
from backend.app.memory.agent_sync import persist_mastery_evaluation, persist_part_checkpoint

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
        pack = await get_pack_by_id(body.active_pack_id)
        chunks = list((pack or {}).get("chunks") or [])
        pack_title = str((pack or {}).get("title") or body.active_pack_id)
        q_low = body.prompt.lower().strip()
        is_broad_doc_request = body.lecture_mode or any(
            tok in q_low
            for tok in (
                "uploaded document",
                "explain ",
                "teach ",
                "summarize",
                "summary",
                "slide",
                "unit ",
                "all ",
                ".pdf",
                "step by step",
            )
        ) or q_low == pack_title.lower()

        if chunks and is_broad_doc_request:
            # Skip boilerplate title-card cover slides when they only repeat course code / instructor name
            def _is_cover_card(c: dict) -> bool:
                txt = str(c.get("text", "")).strip()
                low = txt.lower()
                return (
                    c.get("page") == 1
                    and len(txt) < 260
                    and any(tok in low for tok in ("semester ", "university", "b.tech", "instructor", "mr.", "dr.", "prof."))
                )

            first_idx = 1 if len(chunks) > 2 and _is_cover_card(chunks[0]) else 0
            # Teach 3 slides per Part in deep, concrete detail (never rush 5 slides superficially!)
            per_part = 3
            start = first_idx + (body.part_number - 1) * per_part
            end = min(len(chunks), start + per_part)

            if start < len(chunks):
                sliced = chunks[start:end]
                remaining = len(chunks) - end
                next_end = min(len(chunks), end + per_part)
                next_heading = str(chunks[end].get("heading", f"Slide {end + 1}")) if remaining > 0 else ""
                cover_prefix = (
                    f"(Course Context from Cover Slide 1: {str(chunks[0].get('text', '')).replace(chr(10), ' · ')[:220]} — weave a 1-sentence welcome into your first slide's narration; DO NOT waste an entire step just listing the cover card!)\n"
                    if first_idx == 1 and body.part_number == 1
                    else ""
                )
                header = (
                    f"[STRICT DEEP SLIDE-BY-SLIDE TEACHING — Document: \"{pack_title}\" | "
                    f"Slides {sliced[0].get('page', start + 1)} to {sliced[-1].get('page', end)} of {len(chunks)} total.\n"
                    + cover_prefix
                    + "MANDATORY DEPTH & ANTI-VAGUENESS RULES:\n"
                    "1. Dedicate 1–2 thorough board Steps to EACH slide below in exact slide order (label headings e.g. 'Slide N: <Exact Slide Title>').\n"
                    "2. NEVERmerely read or repeat the slide bullets aloud! Your spoken `narration` (5–8 plain-English sentences, 95–155 words per step) MUST unpack EVERY SINGLE TERM, SESSION, CODE LINE, AND TRACE STEP on the slide with a concrete real-world example:\n"
                    "   - If a slide lists roadmap/architecture items (e.g. Reason/ReAct S28, Plan S29, Reflect S30, Remember S31, Collaborate S32-33, Orchestrate S34, Patterns S35, Enterprise S36), explain in plain everyday English WHAT each capability actually means, HOW an AI agent uses it on a real task, and WHY a single prompt isn't enough without it!\n"
                    "   - If a slide shows a loop, trace, or code block, walk through every line and parameter step-by-step like a patient human professor.\n"
                    "3. On the board (`write_note`), expand terse 1-word slide labels into crisp, self-contained 1-line definitions (e.g. '• Reason (S28, ReAct): Think step-by-step & call external tools before answering' instead of bare 'Reason (S28)') while keeping 100% faithful to the slide facts (ZERO invented math formulas, ZERO skipped points!).\n"
                    + (
                        f"4. {remaining} slides remain after Slide {sliced[-1].get('page', end)}: MUST set `next_subtopic` to \"Slides {end + 1}–{next_end}: {next_heading[:80]}\"!]"
                        if remaining > 0
                        else "4. This is the FINAL batch of slides in the document: set `next_subtopic` to \"\" once every slide below is taught.]"
                    )
                )
                slide_blocks = [
                    f"=== SLIDE {c.get('page', idx)} | TITLE: {c.get('heading', '')} ===\n{str(c.get('text', ''))[:2600]}"
                    for idx, c in enumerate(sliced, start=start + 1)
                ]
                return header + "\n\n" + "\n\n".join(slide_blocks)

        hits = await search_pack_chunks(body.active_pack_id, body.prompt, top_k=6)
        # Sort retrieved slides in natural page order and preserve full slide content (up to 2200 chars)
        hits_sorted = sorted(hits, key=lambda h: int(h.get("page", 0)))
        return (
            f"[STRICT REFERENCE FROM UPLOADED DOCUMENT \"{pack_title}\" — Answer ONLY from these exact slides; cite Slide numbers and NEVER invent facts outside them:]\n\n"
            + "\n\n".join(
                f"=== SLIDE {c['page']} | TITLE: {c['heading']} ===\n{c['snippet']}" for c in hits_sorted
            )
        )
    except Exception:
        return ""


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


@router.post("/checkpoint", response_model=PartCheckpointResponse)
async def create_part_checkpoint_route(body: PartCheckpointRequest) -> PartCheckpointResponse:
    """Synthesize Part N active-recall flashcards, auto-save them to FSRS + Weekly Goals, and return mastery check."""
    pack_ctx = await _load_pack_context(
        BoardAgentRequest(prompt=f"{body.topic} {body.part_title}".strip(), active_pack_id=body.active_pack_id)
    )
    cp = await generate_part_checkpoint(body, pack_ctx=pack_ctx, ask_chat=post_omniroute_chat)
    cp.saved_records_summary = await persist_part_checkpoint(
        topic=body.topic,
        part_number=body.part_number,
        part_title=cp.part_title,
        summary=body.summary,
        flashcards=cp.flashcards,
        pack_id=body.active_pack_id,
    )
    return cp


@router.post("/mastery-eval", response_model=MasteryEvalResponse)
async def evaluate_part_mastery_route(body: MasteryEvalRequest) -> MasteryEvalResponse:
    """Evaluate Part N mastery, persist score + gaps to Weekly Goals/Plan/Memory, and prescribe remediation if needed."""
    res = await evaluate_part_mastery(body, ask_chat=post_omniroute_chat)
    res.saved_records_summary = await persist_mastery_evaluation(
        topic=body.topic,
        part_number=body.part_number,
        part_title=body.part_title or body.topic,
        understood=res.understood,
        mastery_score=res.mastery_score,
        diagnosis=res.diagnosis,
    )
    return res
