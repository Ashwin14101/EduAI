"""FastAPI Study Materials Studio: live AI Flashcards (FSRS) & Cheat Sheets."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.app.core.llm_client import extract_json_object, post_omniroute_chat
from backend.app.knowledge.compiler import get_pack_by_id, search_pack_chunks
from backend.app.memory.fsrs_engine import create_flashcard, list_flashcards, review_flashcard

router = APIRouter()


class GenerateFlashcardsRequest(BaseModel):
    """Generate spaced-repetition flashcards from any topic or uploaded study notes."""

    topic: str = Field(..., min_length=2, max_length=300)
    pack_id: str | None = None
    count: int = Field(default=6, ge=2, le=15)


class ReviewCardRequest(BaseModel):
    """FSRS review rating: 1=Again, 2=Hard, 3=Good, 4=Easy."""

    rating: int = Field(..., ge=1, le=4)


class StudyGuideRequest(BaseModel):
    """Compile a detailed line-by-line study guide & formula sheet from notes or topic."""

    topic: str = Field(..., min_length=2, max_length=300)
    pack_id: str | None = None


@router.post("/flashcards/generate")
async def generate_fsrs_flashcards(body: GenerateFlashcardsRequest) -> dict[str, Any]:
    """Generate live AI flashcards and schedule them into FSRS."""
    pack_ctx = ""
    if body.pack_id:
        try:
            hits = await search_pack_chunks(body.pack_id, body.topic, top_k=5)
            pack_ctx = "\n".join(f"[Page {c['page']}] {c['heading']}: {c['snippet']}" for c in hits)
        except Exception:
            pack_ctx = ""

    sys_prompt = (
        "You are an expert spaced-repetition flashcard designer.\n"
        "Respond ONLY with valid JSON: "
        '{"cards": [{"front": "...", "back": "...", "hint": "...", "formula_latex": "..."}]}'
    )
    user_prompt = (
        f"Create {body.count} high-retention active-recall flashcards for: {body.topic}.\n"
        "Explain clearly what every variable or concept means inside `back`."
    )
    if pack_ctx:
        user_prompt += f"\nGround cards strictly in these uploaded notes:\n{pack_ctx}\n"

    created: list[dict[str, Any]] = []
    source = "omniroute_live"
    try:
        raw = await post_omniroute_chat(sys_prompt, user_prompt, temperature=0.35, max_tokens=1600)
        parsed = extract_json_object(raw)
        for item in (parsed.get("cards") or [])[: body.count]:
            created.append(
                create_flashcard(
                    topic=body.topic,
                    front=str(item.get("front", "")),
                    back=str(item.get("back", "")),
                    hint=str(item.get("hint", "")),
                    formula_latex=str(item.get("formula_latex", "")),
                    pack_id=body.pack_id,
                )
            )
    except Exception:
        source = "offline_fallback"
        created.append(
            create_flashcard(
                topic=body.topic,
                front=f"What core problem does {body.topic} solve, and what are its primary components?",
                back=f"{body.topic} decomposes inputs into structured transformations verified against clear constraints.",
                hint="Think input -> mechanism -> guarantee.",
                pack_id=body.pack_id,
            )
        )

    return {"topic": body.topic, "count": len(created), "cards": created, "source": source}


@router.get("/flashcards")
async def get_flashcards(topic: str | None = None) -> dict[str, Any]:
    """List scheduled FSRS flashcards."""
    cards = list_flashcards(topic=topic)
    return {"count": len(cards), "cards": cards}


@router.post("/flashcards/{card_id}/review")
async def submit_flashcard_review(card_id: str, body: ReviewCardRequest) -> dict[str, Any]:
    """Record an FSRS review rating (1=Again..4=Easy) and return updated due schedule."""
    try:
        updated = review_flashcard(card_id, body.rating)
        return {"card": updated}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/study-guide")
async def compile_study_guide(body: StudyGuideRequest) -> dict[str, Any]:
    """Generate a comprehensive 'what is what' cheat sheet & line-by-line summary."""
    pack_ctx = ""
    if body.pack_id:
        pack = await get_pack_by_id(body.pack_id)
        if pack:
            chunks = pack.get("chunks") or []
            pack_ctx = "\n".join(
                f"[Page {c.get('page', 1)}] {c.get('heading', '')}: {str(c.get('text', ''))[:320]}"
                for c in chunks[:6]
            )

    sys_prompt = (
        "You are an elite university study-guide author.\n"
        "Respond ONLY with valid JSON: "
        '{"title": "...", "executive_summary": "...", '
        '"glossary": [{"term": "...", "meaning": "..."}], '
        '"common_pitfalls": ["..."], "self_check_questions": ["..."]}'
    )
    user_prompt = f"Build a clear, complete study guide for: {body.topic}.\n"
    if pack_ctx:
        user_prompt += f"\nNotes Content:\n{pack_ctx}\n"

    try:
        raw = await post_omniroute_chat(sys_prompt, user_prompt, temperature=0.35, max_tokens=1600)
        parsed = extract_json_object(raw)
        parsed["source"] = "omniroute_live"
        return parsed
    except Exception:
        return {
            "title": f"Study Guide: {body.topic}",
            "executive_summary": f"Core intuition and step-by-step mental models for {body.topic}.",
            "glossary": [{"term": body.topic, "meaning": "Primary subject domain under study."}],
            "common_pitfalls": ["Skipping prerequisite verification before advancing."],
            "self_check_questions": [f"Explain {body.topic} in plain terms without memorizing syntax."],
            "source": "offline_fallback",
        }
