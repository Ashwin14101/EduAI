"""FastAPI routes for multi-subject skill DAGs, Tier 0 cache, and BYO-PDF/MD compiler."""

from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field

from backend.app.concepts.dag_validator import validate_dag
from backend.app.core.flags import is_dev
from backend.app.core.llm_client import extract_json_object, post_omniroute_chat
from backend.app.knowledge.compiler import (
    compile_uploaded_material,
    delete_all_packs,
    delete_pack,
    delete_uploaded_packs,
    extract_pdf_pages_to_acts,
    get_pack_by_id,
    list_packs,
    search_pack_chunks,
    search_pack_chunks_hybrid,
)
from backend.app.knowledge.seeder import (
    get_cached_roadmap,
    load_all_roadmaps,
    seed_roadmaps_to_db,
)

router = APIRouter()
_CUSTOM_ROADMAPS_FILE = Path(__file__).resolve().parents[2] / "data" / "cache" / "custom_roadmaps.json"
_CUSTOM_ROADMAPS: dict[str, dict[str, Any]] = {}


class BoardStepDeliveryRequest(BaseModel):
    """Request to stream pre-compiled board steps from an uploaded ConceptPack."""
    pack_id: str = Field(..., description="UUID of compiled PDF/material")
    session_id: str = Field(..., description="Student session for WebSocket targeting")
    delay_ms: int = Field(default=800, ge=100, le=5000, description="Delay between steps (ms)")


def _load_persisted_roadmaps() -> dict[str, dict[str, Any]]:
    if not _CUSTOM_ROADMAPS_FILE.exists():
        return {}
    try:
        with open(_CUSTOM_ROADMAPS_FILE, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            return {str(k): v for k, v in data.items() if isinstance(v, dict)}
    except Exception:
        return {}
    return {}


def _save_persisted_roadmaps(data: dict[str, dict[str, Any]]) -> None:
    try:
        _CUSTOM_ROADMAPS_FILE.parent.mkdir(parents=True, exist_ok=True)
        with open(_CUSTOM_ROADMAPS_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
    except Exception:
        pass


def _parse_int_field(val: Any, default: int) -> int:
    if isinstance(val, bool):
        return default
    if isinstance(val, (int, float)):
        return max(1, int(round(val)))
    m = re.search(r"\d+", str(val or ""))
    return max(1, int(m.group(0))) if m else default


_CUSTOM_ROADMAPS.update(_load_persisted_roadmaps())


class GenerateRoadmapRequest(BaseModel):
    """Request to dynamically synthesize a cycle-free prerequisite DAG for any goal."""

    goal: str = Field(..., min_length=2, max_length=200)
    experience_level: str = Field(default="intermediate", description="beginner | intermediate | advanced")
    node_count: int = Field(default=10, ge=5, le=18)


@router.get("/roadmaps")
async def get_all_roadmaps(subject: str | None = Query(default=None)) -> dict[str, Any]:
    """Return validated, cycle-free multi-subject skill DAGs (Tier 0 warmed)."""
    started = time.perf_counter()
    if subject:
        roadmap = _CUSTOM_ROADMAPS.get(subject) or await get_cached_roadmap(subject)
        if roadmap is None:
            raise HTTPException(status_code=404, detail=f"Unknown subject roadmap: {subject}")
        return {
            "subject": subject,
            "roadmap": roadmap,
            "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        }

    roadmaps = await load_all_roadmaps()
    persisted = _load_persisted_roadmaps()
    for k, v in persisted.items():
        if k not in _CUSTOM_ROADMAPS:
            _CUSTOM_ROADMAPS[k] = v
    roadmaps.update(_CUSTOM_ROADMAPS)
    return {
        "subjects": list(roadmaps.keys()),
        "roadmaps": roadmaps,
        "latency_ms": round((time.perf_counter() - started) * 1000, 3),
    }


@router.post("/roadmaps/generate")
async def generate_custom_roadmap(body: GenerateRoadmapRequest) -> dict[str, Any]:
    """Use OmniRoute AI to generate a custom prerequisite roadmap DAG validated with Kahn's algorithm."""
    started = time.perf_counter()
    base_slug = "".join(c if c.isalnum() else "_" for c in body.goal.lower()).strip("_")[:40] or "custom_path"
    builtin_maps = await load_all_roadmaps()
    slug = f"custom_{base_slug}" if base_slug in builtin_maps else base_slug

    sys_prompt = (
        "You are an expert curriculum architect designing a strict prerequisite DAG.\n"
        "Respond ONLY with valid JSON: "
        '{"skills": [{"id": 1, "name": "...", "prerequisites_json": [], "description": "...", "estimated_hours": 4}]}\n'
        "CRITICAL: Every id must be an integer >= 1, and prerequisites_json must ONLY reference smaller ids so the graph has ZERO cycles."
    )
    user_prompt = (
        f"Create a {body.node_count}-node learning roadmap for: '{body.goal}' "
        f"(Experience level: {body.experience_level}). Order strictly from foundations to mastery."
    )
    skills: list[dict[str, Any]] = []
    source = "omniroute_live"
    try:
        raw = await post_omniroute_chat(
            sys_prompt,
            user_prompt,
            model="antigravity/gemini-3-flash",
            temperature=0.3,
            max_tokens=1600,
            timeout_s=16.0,
        )
        parsed = extract_json_object(raw)
        raw_skills = (
            parsed.get("skills")
            or parsed.get("nodes")
            or parsed.get("modules")
            or parsed.get("roadmap")
            or []
        )
        if not isinstance(raw_skills, list) or len(raw_skills) < 3:
            raise ValueError("Insufficient skills returned by LLM")

        id_map: dict[int, int] = {}
        seen_ids: set[int] = set()
        for idx, item in enumerate(raw_skills):
            if not isinstance(item, dict):
                continue
            raw_id = _parse_int_field(item.get("id"), idx + 1)
            sid = idx + 1 if raw_id in seen_ids else raw_id
            while sid in seen_ids:
                sid += 1
            seen_ids.add(sid)
            id_map[raw_id] = sid

            raw_prereqs = item.get("prerequisites_json") or item.get("prerequisites") or []
            prereqs: list[int] = []
            if isinstance(raw_prereqs, list):
                for p in raw_prereqs:
                    mapped = id_map.get(_parse_int_field(p, -1), -1)
                    if 0 < mapped < sid and mapped not in prereqs:
                        prereqs.append(mapped)

            skills.append(
                {
                    "id": sid,
                    "name": str(item.get("name") or item.get("title") or f"{body.goal}: Module {idx + 1}"),
                    "prerequisites_json": prereqs,
                    "description": str(item.get("description") or f"Core concepts and implementation skills for {body.goal}."),
                    "estimated_hours": _parse_int_field(item.get("estimated_hours"), 4),
                }
            )
        if len(skills) < 3:
            raise ValueError("Parsed skills list had fewer than 3 valid items")
    except Exception:
        source = "offline_fallback"
        stages = [
            ("Core Foundations & Vocabulary", "Establish first-principles notation, terminology, and mental models.", 4),
            ("Mathematical & Architectural Mechanics", "Understand internal transformations, state flow, and invariants.", 5),
            ("Component Implementation Patterns", "Build clean baseline modules and trace data step by step.", 6),
            ("Tooling, Frameworks & Integration", "Connect ecosystem libraries and validate real interfaces.", 5),
            ("Bottlenecks, Scaling & Latency", "Measure throughput, memory, and complexity trade-offs.", 6),
            ("Error Handling, Edge Cases & Debugging", "Diagnose failure modes, race conditions, and boundary inputs.", 4),
            ("Testing, Evaluation & Benchmarking", "Write quantitative checks and validate accuracy/reliability.", 5),
            ("Production Deployment & Capstone", "Ship an end-to-end project and defend architecture decisions.", 8),
            ("Advanced Optimization & Internals", "Tune low-level hotspots and hardware/algorithmic efficiency.", 6),
            ("Mock Interview & Mastery Synthesis", "Practice whiteboard walkthroughs and open-ended design probes.", 5),
        ]
        skills = []
        for idx in range(body.node_count):
            st_title, st_desc, st_hrs = stages[idx % len(stages)]
            sid = idx + 1
            skills.append(
                {
                    "id": sid,
                    "name": f"{body.goal}: {st_title}",
                    "prerequisites_json": [] if idx == 0 else [idx],
                    "description": st_desc,
                    "estimated_hours": st_hrs,
                }
            )

    validation = validate_dag(skills)
    topo_order = validation["topological_order"] or [s["id"] for s in skills]
    roadmap = {
        "subject": slug,
        "title": body.goal,
        "total_skills": len(skills),
        "skills": skills,
        "topological_order": topo_order,
        "source": source,
        "load_ms": round((time.perf_counter() - started) * 1000, 3),
    }
    _CUSTOM_ROADMAPS[slug] = roadmap
    _save_persisted_roadmaps(_CUSTOM_ROADMAPS)
    return {"subject": slug, "roadmap": roadmap}


@router.post("/roadmaps/seed")
async def seed_roadmaps() -> dict[str, Any]:
    """Validate all roadmap fixtures and seed PostgreSQL skills + Tier 0 cache."""
    return await seed_roadmaps_to_db()


@router.post("/materials/compile-pdf")
async def compile_pdf_to_acts(
    file: Annotated[UploadFile, File(...)],
) -> dict[str, Any]:
    """Upload PDF and compile to step-by-step Acts (one per page).

    Returns list of Acts with beats (strokes, narration, pause markers).
    Ready for board rendering with KaTeX math validation.
    Saves acts to ConceptPack and returns pack_id for fetching via GET /materials/{pack_id}/acts.
    """
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files accepted")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty file")

    try:
        acts = extract_pdf_pages_to_acts(content)
        if not acts:
            raise HTTPException(status_code=400, detail="No text extracted from PDF")

        # Create ConceptPack to store acts for later retrieval
        pack = await compile_uploaded_material(
            filename=file.filename,
            content=content,
            subject="math",
            title=file.filename.replace(".pdf", ""),
        )

        return {
            "pack_id": pack["pack_id"],
            "file": file.filename,
            "acts_count": len(acts),
            "acts": acts,
            "ready_for_board": True,
            "board_fetch_endpoint": f"/api/v1/knowledge/materials/{pack['pack_id']}/acts",
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"PDF compilation failed: {str(exc)}") from exc


@router.post("/materials/ingest")
async def ingest_material(
    file: Annotated[UploadFile, File(...)],
    subject: Annotated[str, Form()] = "math",
    title: Annotated[str | None, Form()] = None,
) -> dict[str, Any]:
    """Upload a PDF, Markdown, or text file to compile an acyclic ConceptPack."""
    content = await file.read()
    filename = file.filename or "uploaded_notes.md"
    try:
        pack = await compile_uploaded_material(
            filename=filename,
            content=content,
            subject=subject,
            title=title,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "pack_id": pack["pack_id"],
        "subject": pack["subject"],
        "title": pack["title"],
        "source_type": pack["source_type"],
        "total_chunks": pack["total_chunks"],
        "dag_valid": pack["dag_valid"],
        "topological_order": pack["topological_order"],
        "acts": pack["acts"],
        "tier0_cached": True,
    }


@router.get("/materials")
async def list_ingested_materials() -> dict[str, Any]:
    """List compiled ConceptPacks stored in Postgres / memory."""
    packs = await list_packs()
    return {"count": len(packs), "packs": packs}


@router.get("/materials/{pack_id}")
async def get_ingested_material(pack_id: str) -> dict[str, Any]:
    """Load one compiled ConceptPack from Tier 0 cache or Postgres."""
    started = time.perf_counter()
    pack = await get_pack_by_id(pack_id)
    if pack is None:
        raise HTTPException(status_code=404, detail=f"ConceptPack not found: {pack_id}")
    return {
        "pack": pack,
        "latency_ms": round((time.perf_counter() - started) * 1000, 3),
    }


@router.get("/materials/{pack_id}/search")
async def search_ingested_material(
    pack_id: str,
    q: str = Query(default="", description="Search keywords"),
    top_k: int = Query(default=3, ge=1, le=10),
) -> dict[str, Any]:
    """Search ConceptPack sections and return matching snippets with page citations."""
    started = time.perf_counter()
    pack = await get_pack_by_id(pack_id)
    if pack is None:
        raise HTTPException(status_code=404, detail=f"ConceptPack not found: {pack_id}")
    results = await search_pack_chunks(pack_id, q, top_k=top_k)
    return {
        "pack_id": pack_id,
        "query": q,
        "results": results,
        "latency_ms": round((time.perf_counter() - started) * 1000, 3),
    }


@router.get("/materials/{pack_id}/acts")
async def get_material_acts(pack_id: str) -> dict[str, Any]:
    """Compile ConceptPack chunks into step-by-step whiteboard Acts and beats.

    Transforms uploaded PDF/material sections into progressive board operations
    and AI narration beats for immersive whiteboard teaching.

    If pack doesn't exist, returns beautiful default curriculum Acts for Calculus
    & Linear Algebra so the whiteboard is never blank.
    """
    started = time.perf_counter()
    pack = await get_pack_by_id(pack_id)

    from backend.app.knowledge.act_generator import (
        generate_acts_from_chunks,
        generate_default_curriculum_acts,
    )

    # Fallback: if pack not found, return gorgeous default curriculum acts
    if pack is None:
        acts = generate_default_curriculum_acts()
        return {
            "pack_id": pack_id,
            "title": "Default Curriculum: Calculus & Linear Algebra",
            "acts": acts,
            "total_acts": len(acts),
            "is_default": True,
            "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        }

    chunks = pack.get("chunks", [])
    if not chunks:
        # Fallback if chunks are stored differently
        chunks = [{"heading": pack.get("title", "Lecture"), "text": pack.get("summary", ""), "page": 1}]

    acts = generate_acts_from_chunks(chunks)

    return {
        "pack_id": pack_id,
        "title": pack.get("title", "Uploaded Material"),
        "acts": acts,
        "total_acts": len(acts),
        "is_default": False,
        "latency_ms": round((time.perf_counter() - started) * 1000, 3),
    }


@router.get("/materials/{pack_id}/search/hybrid")
async def search_ingested_material_hybrid(
    pack_id: str,
    q: str = Query(default="", description="Search keywords"),
    top_k: int = Query(default=3, ge=1, le=10),
    vector_weight: float = Query(default=0.6, ge=0.0, le=1.0, description="Weight for vector similarity"),
    lexical_weight: float = Query(default=0.4, ge=0.0, le=1.0, description="Weight for lexical overlap"),
) -> dict[str, Any]:
    """Hybrid search: pgvector cosine similarity + BM25 lexical fusion (Tier 1).

    Returns results with page citations, ranked by weighted combination of
    vector similarity and lexical overlap scores. Falls back to lexical-only
    if embeddings are unavailable or pgvector extension not installed.
    """
    started = time.perf_counter()
    pack = await get_pack_by_id(pack_id)
    if pack is None:
        raise HTTPException(status_code=404, detail=f"ConceptPack not found: {pack_id}")
    results = await search_pack_chunks_hybrid(
        pack_id, q, top_k=top_k,
        vector_weight=vector_weight,
        lexical_weight=lexical_weight
    )
    return {
        "pack_id": pack_id,
        "query": q,
        "results": results,
        "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        "search_type": "hybrid",
    }


@router.delete("/materials/clear")
async def clear_all_materials() -> dict[str, Any]:
    """Developer reset: delete EVERY ConceptPack, including the curated ones. The app never calls this.

    Only available with EDUDEV_ENABLED=1, so a public deployment cannot be wiped by one anonymous request.
    """
    if not is_dev():
        raise HTTPException(status_code=404, detail="Not found")
    return await delete_all_packs()


@router.delete("/materials/uploads")
async def clear_uploaded_materials() -> dict[str, Any]:
    """Delete only the student's uploaded packs. Curated (featured) packs are kept."""
    return await delete_uploaded_packs()


@router.delete("/materials/{pack_id}")
async def delete_material(pack_id: str) -> dict[str, Any]:
    """Delete one uploaded ConceptPack by id.

    Returns 404 when no uploaded pack has this id. Curated (featured) packs are never
    deleted by this route; use the clear-uploads route to remove student uploads.
    """
    if not await delete_pack(pack_id):
        raise HTTPException(
            status_code=404,
            detail=f"No uploaded ConceptPack with id {pack_id} (curated packs cannot be deleted)",
        )
    return {"status": "deleted", "pack_id": pack_id}


@router.post("/materials/{pack_id}/stream-board-steps")
async def stream_board_steps_from_pack(
    pack_id: str,
    body: BoardStepDeliveryRequest,
) -> dict[str, Any]:
    """Stream pre-compiled board steps from a ConceptPack via WebSocket.

    Emits each step with its narration + board ops incrementally,
    allowing real-time rendering on the frontend without hardcoding.
    """
    from backend.app.api.ws_router import manager

    pack = await get_pack_by_id(pack_id)
    if pack is None:
        raise HTTPException(status_code=404, detail=f"ConceptPack not found: {pack_id}")

    board_steps = pack.get("board_steps", [])
    if not board_steps:
        raise HTTPException(status_code=400, detail="ConceptPack has no pre-compiled board steps")

    session_key = f"board_stream_{body.session_id}"

    async def emit_steps():
        """Async generator: emit each board step with delay for smooth animation."""
        for step in board_steps:
            # send_event drops events for sockets that are not open, so stop once none are left.
            if session_key not in manager.active_connections:
                break

            # Emit step with narration + ops
            await manager.send_event(
                session_key,
                "board_step",
                {
                    "step_number": step.get("step_number"),
                    "narration": step.get("narration"),
                    "ops": step.get("ops", []),
                    "pack_id": pack_id,
                },
                epoch=0,
            )

            # Sleep between steps for progressive rendering
            import asyncio
            await asyncio.sleep(body.delay_ms / 1000.0)

        # Signal completion
        await manager.send_event(
            session_key,
            "board_steps_complete",
            {"pack_id": pack_id, "total_steps": len(board_steps)},
            epoch=0,
        )

    # Fire async emission in background
    import asyncio
    asyncio.create_task(emit_steps())

    return {
        "pack_id": pack_id,
        "session_id": body.session_id,
        "board_steps_queued": len(board_steps),
        "delay_ms": body.delay_ms,
        "status": "streaming",
    }
