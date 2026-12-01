"""Ask-your-materials chat: pick uploaded materials, ask a question, get a cited answer."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.app.chat.answer import generate_answer
from backend.app.chat.retrieval import Passage, rank_passages
from backend.app.knowledge.compiler import get_pack_by_id, list_packs

router = APIRouter()


class AskRequest(BaseModel):
    material_ids: list[str] = Field(min_length=1, max_length=10)
    question: str = Field(min_length=3, max_length=1000)
    top_k: int = Field(default=4, ge=1, le=6)


class Citation(BaseModel):
    material_id: str
    material_title: str
    chunk_id: str
    page: int
    heading: str
    snippet: str
    score: float


class AskResponse(BaseModel):
    answer: str
    mode: str
    no_match: bool
    citations: list[Citation]


def _passages_from_pack(material_id: str, pack: dict[str, Any]) -> list[Passage]:
    title = str(pack.get("title") or material_id)
    passages: list[Passage] = []
    for chunk in pack.get("chunks", []):
        passages.append(
            Passage(
                material_id=material_id,
                material_title=title,
                chunk_id=str(chunk.get("chunk_id", "")),
                page=int(chunk.get("page", 0) or 0),
                heading=str(chunk.get("heading", "")),
                text=str(chunk.get("text", "")),
            )
        )
    return passages


@router.get("/materials")
async def list_chat_materials() -> dict[str, Any]:
    """Materials the student can ask questions about (uploaded notes and built-in packs)."""
    packs = await list_packs()
    return {
        "materials": [
            {
                "material_id": p["pack_id"],
                "title": p["title"],
                "subject": p["subject"],
                "source_type": p["source_type"],
                "total_chunks": p["total_chunks"],
            }
            for p in packs
        ]
    }


@router.post("/ask", response_model=AskResponse)
async def ask_materials(body: AskRequest) -> AskResponse:
    """Retrieve the best passages from the selected materials, then answer from them."""
    ids = list(dict.fromkeys(body.material_ids))  # drop duplicates, keep order
    passages: list[Passage] = []
    for material_id in ids:
        pack = await get_pack_by_id(material_id)
        if pack is None:
            raise HTTPException(status_code=404, detail=f"Material not found: {material_id}")
        passages.extend(_passages_from_pack(material_id, pack))

    ranked = rank_passages(body.question, passages, top_k=body.top_k)
    answer = await generate_answer(body.question, ranked)
    return AskResponse(
        answer=answer.text,
        mode=answer.mode,
        no_match=answer.mode == "no_match",
        citations=[
            Citation(
                material_id=item.passage.material_id,
                material_title=item.passage.material_title,
                chunk_id=item.passage.chunk_id,
                page=item.passage.page,
                heading=item.passage.heading,
                snippet=item.passage.text[:280],
                score=round(item.score, 2),
            )
            for item in ranked
        ],
    )
