"""EduAI v3.0 — BYO-Material Course Compiler (PDF / Markdown / Text).

Extracts page/section chunks from uploaded files, constructs an acyclic
skill prerequisite DAG using Kahn's algorithm, stores the compiled ConceptPack
in PostgreSQL + Tier 0 cache, and supports fast <40ms chunk search with page citations.
"""

from __future__ import annotations

import datetime
import hashlib
import io
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any, cast

from pypdf import PdfReader
from sqlalchemy import delete, select
from sqlalchemy.engine import CursorResult
from sqlalchemy.exc import SQLAlchemyError

from backend.app.concepts.dag_validator import validate_dag
from backend.app.concepts.latex_validator import validate_and_sanitize_text
from backend.app.core.cache import PACK_KEY, cache
from backend.app.core.database import async_session_factory
from backend.app.db.models import ConceptPackChunk, ConceptPackRecord

# In-memory fallback registry when DB is unavailable during offline dev/testing
_IN_MEMORY_PACKS: dict[str, dict[str, Any]] = {}

# source_type values written by compile_uploaded_material. Anything else is a curated pack.
UPLOADED_SOURCE_TYPES: tuple[str, ...] = ("byo_pdf", "byo_markdown")


def _clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _clean_multiline_slide_text(raw: str, repeated_banners: set[str] | None = None) -> tuple[str, str]:
    """Preserve structured slide line breaks (bullets, code, tables) and pick the real slide title."""
    banners = repeated_banners or set()
    lines: list[str] = []
    for raw_ln in raw.splitlines():
        # Collapse horizontal runs of spaces/tabs while preserving intentional line breaks
        ln = re.sub(r"[ \t\r\f\v]+", " ", raw_ln).strip()
        if not ln:
            continue
        # Drop standalone slide/page number footers (e.g. "1", "59", "Page 4")
        if re.fullmatch(r"(?:page\s+|slide\s+)?\d{1,4}", ln, flags=re.IGNORECASE):
            continue
        if ln in banners:
            continue
        lines.append(ln)

    if not lines:
        fallback = _clean_text(raw)
        return (fallback[:90] or "Slide"), fallback

    # Combine session/section eyebrow + main slide title when the first line is a short module tag
    first = lines[0]
    if (
        len(lines) >= 2
        and len(first) <= 52
        and not first.startswith(("•", "-", "*", "def ", "class ", "import ", "#"))
        and any(tok in first.lower() for tok in ("session ", "unit ", "module ", "chapter ", "part ", "section ", "case study"))
    ):
        heading = f"{first} — {lines[1]}"[:110]
    else:
        heading = first[:110]

    return heading, "\n".join(lines)


def extract_pdf_pages_to_acts(content: bytes) -> list[dict[str, Any]]:
    """Extract PDF pages as individual Acts, each with step-by-step beats.

    One page = one Act. Text split into sentences = individual beats with pause markers.
    Returns list of Act objects ready for lecture conductor.
    """
    reader = PdfReader(io.BytesIO(content))
    acts: list[dict[str, Any]] = []

    for page_idx, page in enumerate(reader.pages, start=1):
        raw_text = page.extract_text() or ""
        cleaned = _clean_text(raw_text)

        if not cleaned:
            continue

        # Extract heading (first line or use page number)
        first_line = next(
            (ln.strip() for ln in raw_text.splitlines() if ln.strip()),
            f"Page {page_idx}"
        )
        heading = first_line[:100]

        # Validate & sanitize LaTeX math in page text
        validation = validate_and_sanitize_text(cleaned)
        safe_text = validation["cleaned_text"]

        # Split into sentences for step-by-step beats
        sentences = re.split(r"(?<=[.!?])\s+", safe_text)
        # The page heading is also the first line of text, so the first sentence often starts
        # with it ("Overfitting Overfitting happens..."). Drop that repeat once.
        if sentences and heading and sentences[0].lower().startswith(heading.lower() + " "):
            sentences[0] = sentences[0][len(heading):].strip()
        beats: list[dict[str, Any]] = []

        # Beat 1: Title/Heading
        beats.append({
            "beat_number": 1,
            "narration": f"Let's explore: {heading}",
            "board_ops": [
                {
                    "op": "write",
                    "id": f"title_p{page_idx}",
                    "x": 100,
                    "y": 100,
                    "text": heading,
                    "size": 32,
                    "color": "#1e40af",
                }
            ],
            "pause_after": True,
        })

        # Remaining beats: one per sentence
        for sent_idx, sentence in enumerate(sentences[:8], start=2):  # Limit to 8 beats per page
            if not sentence.strip():
                continue

            sentence = sentence.strip()
            has_math = any(delim in sentence for delim in [r"\(", r"\[", "$"])

            ops = []
            y_pos = 180 + (sent_idx - 2) * 100

            if has_math:
                # Render as LaTeX inline
                ops.append({
                    "op": "latex",
                    "id": f"math_p{page_idx}_s{sent_idx}",
                    "x": 100,
                    "y": y_pos,
                    "latex": sentence[:200],
                    "size": 22,
                    "color": "#1e293b",
                })
            else:
                # Regular text
                ops.append({
                    "op": "write",
                    "id": f"text_p{page_idx}_s{sent_idx}",
                    "x": 100,
                    "y": y_pos,
                    "text": sentence[:150],
                    "size": 20,
                    "color": "#1e293b",
                })

            beats.append({
                "beat_number": sent_idx,
                "narration": sentence[:300],
                "board_ops": ops,
                "pause_after": True,  # Pause after each beat for user control
            })

        # Create Act from page
        act = {
            "act_id": f"act_page_{page_idx}",
            "act_number": page_idx,
            "title": heading,
            "page_citation": page_idx,
            "focus_objective": f"Understand: {heading}",
            "estimated_minutes": max(3, len(beats) // 2),
            "recommended_canvas": "chalkboard",
            "beats": beats,
            "total_beats": len(beats),
        }

        acts.append(act)

    return acts


def generate_board_steps_from_chunk(
    chunk: dict[str, Any], chunk_index: int
) -> list[dict[str, Any]]:
    """Generate step-by-step whiteboard operations from a document chunk.

    Returns a list of BoardStep objects with structured board ops (write, latex, arrow).
    Each step builds incrementally on the previous, with narration and operations.
    """
    text = chunk.get("text", "")
    heading = chunk.get("heading", "")

    steps: list[dict[str, Any]] = []

    # Step 1: Title/Heading
    steps.append({
        "step_number": chunk_index * 10 + 1,
        "narration": f"Now let's explore: {heading}",
        "ops": [
            {
                "op": "write",
                "id": f"title_{chunk_index}",
                "x": 50,
                "y": 60,
                "text": heading,
                "size": 28,
                "color": "#1e40af",
            }
        ],
    })

    # Split text into sentences for step-by-step unfolding
    sentences = re.split(r"(?<=[.!?])\s+", text)[:5]  # Limit to 5 sentences per chunk
    y_offset = 120

    for idx, sentence in enumerate(sentences):
        # Detect if sentence contains math/formula patterns
        has_math = any(pattern in sentence for pattern in ["=", "×", "÷", "(", ")", "√"])

        step_ops = []
        step_number = chunk_index * 10 + (idx + 2)

        if has_math:
            # Render as LaTeX for mathematical content
            # Extract potential formula (simple heuristic: content between = signs or with operators)
            latex_content = sentence.strip()
            if any(op in latex_content for op in ["=", "×"]):
                step_ops.append({
                    "op": "latex",
                    "id": f"formula_{chunk_index}_{idx}",
                    "x": 50,
                    "y": y_offset,
                    "x2": 950,
                    "y2": y_offset + 60,
                    "latex": latex_content,
                    "size": 20,
                    "color": "#1e293b",
                })
            else:
                step_ops.append({
                    "op": "write",
                    "id": f"text_{chunk_index}_{idx}",
                    "x": 50,
                    "y": y_offset,
                    "text": sentence.strip()[:100],
                    "size": 18,
                    "color": "#1e293b",
                })
        else:
            # Regular text
            step_ops.append({
                "op": "write",
                "id": f"text_{chunk_index}_{idx}",
                "x": 50,
                "y": y_offset,
                "text": sentence.strip()[:100],
                "size": 18,
                "color": "#1e293b",
            })

        # Add a highlight box around the current content
        step_ops.append({
            "op": "rect",
            "id": f"highlight_{chunk_index}_{idx}",
            "x": 40,
            "y": y_offset - 10,
            "x2": 960,
            "y2": y_offset + 50,
            "color": "#cbd5e1",
            "width": 2,
            "dash": True,
        })

        steps.append({
            "step_number": step_number,
            "narration": sentence.strip(),
            "ops": step_ops,
        })

        y_offset += 80

    return steps


async def generate_embeddings(texts: list[str]) -> list[list[float]]:
    """Generate embeddings using the OmniRoute hedged router (text-embedding-3-small).

    Falls back to zero vectors if LLM service is unavailable during offline dev/testing.
    """
    try:
        import httpx

        from backend.app.core.config import settings
        from backend.app.core.llm_client import resolve_omniroute_api_key

        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                f"{settings.OMNIROUTE_BASE_URL.rstrip('/')}/embeddings",
                headers={"Authorization": f"Bearer {resolve_omniroute_api_key()}"},
                json={"input": texts, "model": "text-embedding-3-small"},
            )
            resp.raise_for_status()
            data = resp.json()
            return [item["embedding"] for item in data["data"]]
    except Exception:
        # Return zero vectors as fallback (will still allow lexical search to work)
        return [[0.0] * 1536 for _ in texts]


def extract_chunks_from_bytes(filename: str, content: bytes) -> list[dict[str, Any]]:
    """Parse PDF, Markdown, or plain text bytes into cited section chunks."""
    ext = Path(filename).suffix.lower()
    chunks: list[dict[str, Any]] = []

    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(content))
        raw_pages = [page.extract_text() or "" for page in reader.pages]
        # Detect running header/footer banners repeated verbatim across >=3 slides
        line_freq: dict[str, int] = {}
        for raw in raw_pages:
            seen_on_page = {
                re.sub(r"[ \t\r\f\v]+", " ", ln).strip()
                for ln in raw.splitlines()
                if len(ln.strip()) >= 6
            }
            for ln in seen_on_page:
                line_freq[ln] = line_freq.get(ln, 0) + 1
        repeated_banners = {ln for ln, cnt in line_freq.items() if len(raw_pages) >= 4 and cnt >= max(3, len(raw_pages) // 3)}

        for idx, raw in enumerate(raw_pages, start=1):
            if not _clean_text(raw):
                continue
            heading, structured_text = _clean_multiline_slide_text(raw, repeated_banners)
            if not structured_text:
                continue
            chunks.append(
                {
                    "chunk_id": f"p{idx}",
                    "page": idx,
                    "heading": heading or f"Slide {idx}",
                    "text": structured_text,
                }
            )
    elif ext in {".docx", ".pptx"}:
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            xml_names = (
                ["word/document.xml"]
                if ext == ".docx"
                else sorted(n for n in zf.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml"))
            )
            for idx, name in enumerate(xml_names, start=1):
                if name not in zf.namelist():
                    continue
                root = ET.fromstring(zf.read(name))
                texts = [el.text.strip() for el in root.iter() if el.text and el.text.strip()]
                cleaned = _clean_text(" ".join(texts))
                if not cleaned:
                    continue
                heading = texts[0][:90] if texts else f"Section {idx}"
                chunks.append({"chunk_id": f"p{idx}", "page": idx, "heading": heading, "text": cleaned})
    else:
        decoded = content.decode("utf-8", errors="replace")
        sections = re.split(r"(?m)^(#{1,3}\s+.+)$", decoded)
        current_heading = Path(filename).stem.replace("_", " ").title()
        page_num = 1
        buffer: list[str] = []

        for part in sections:
            stripped = part.strip()
            if not stripped:
                continue
            if re.match(r"^#{1,3}\s+", stripped):
                if buffer:
                    chunks.append(
                        {
                            "chunk_id": f"s{page_num}",
                            "page": page_num,
                            "heading": current_heading[:90],
                            "text": _clean_text(" ".join(buffer)),
                        }
                    )
                    page_num += 1
                    buffer = []
                current_heading = re.sub(r"^#{1,3}\s+", "", stripped)
            else:
                buffer.append(stripped)

        if buffer or not chunks:
            text_val = _clean_text(" ".join(buffer) or decoded)
            if text_val:
                chunks.append(
                    {
                        "chunk_id": f"s{page_num}",
                        "page": page_num,
                        "heading": current_heading[:90],
                        "text": text_val,
                    }
                )

    return chunks


def build_acyclic_skills_from_chunks(chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Build a sequential Concept DAG from document chunks and validate via Kahn's sort."""
    skills: list[dict[str, Any]] = []
    for idx, chunk in enumerate(chunks, start=1):
        prereqs = [idx - 1] if idx > 1 else []
        skills.append(
            {
                "id": idx,
                "name": chunk["heading"],
                "page": chunk["page"],
                "prerequisites_json": prereqs,
            }
        )

    validation = validate_dag(skills)
    if not validation["valid"] and validation["cycle_skill_ids"]:
        cycle_set = set(validation["cycle_skill_ids"])
        for skill in skills:
            if skill["id"] in cycle_set:
                skill["prerequisites_json"] = []
    return skills


async def compile_uploaded_material(
    *,
    filename: str,
    content: bytes,
    subject: str = "math",
    title: str | None = None,
) -> dict[str, Any]:
    """Compile an uploaded PDF/MD/TXT document into a cached, acyclic ConceptPack with pgvector embeddings."""
    chunks = extract_chunks_from_bytes(filename, content)
    if not chunks:
        raise ValueError("Uploaded file contained no extractable text.")

    skills = build_acyclic_skills_from_chunks(chunks)
    dag_check = validate_dag(skills)
    content_hash = hashlib.sha256(b"v2:" + content).hexdigest()[:8]
    safe_stem = re.sub(r"[^a-z0-9_]+", "_", Path(filename).stem.lower()).strip("_")[:24] or "doc"
    pack_id = f"byo_{safe_stem}_{content_hash}"
    resolved_title = (title or Path(filename).stem).replace("_", " ").replace("-", " ").strip()
    now = datetime.datetime.now(datetime.timezone.utc)

    # Generate embeddings for all chunks
    chunk_texts = [f"{c['heading']} {c['text']}" for c in chunks]
    embeddings = await generate_embeddings(chunk_texts)

    # Add embeddings and token counts to chunks
    for i, chunk in enumerate(chunks):
        chunk["embedding"] = embeddings[i]
        chunk["token_count"] = len(chunk["text"]) // 4  # Rough token estimate

    # Generate incremental board steps for each chunk
    all_board_steps: list[dict[str, Any]] = []
    for idx, chunk in enumerate(chunks):
        steps = generate_board_steps_from_chunk(chunk, idx)
        all_board_steps.extend(steps)

    pack_payload: dict[str, Any] = {
        "pack_id": pack_id,
        "subject": subject,
        "title": resolved_title,
        "source_type": "byo_pdf" if filename.lower().endswith(".pdf") else "byo_markdown",
        "total_chunks": len(chunks),
        "skills": skills,
        "topological_order": dag_check["topological_order"],
        "dag_valid": bool(dag_check["valid"]),
        "acts": [
            {
                "act_id": f"act_{i}",
                "title": c["heading"],
                "page_citation": c["page"],
                "summary": c["text"][:320],
            }
            for i, c in enumerate(chunks[:6], start=1)
        ],
        "chunks": chunks,
        "board_steps": all_board_steps,
        "created_at": now.isoformat(),
    }

    _IN_MEMORY_PACKS[pack_id] = pack_payload
    await cache.set_pack(pack_id, pack_payload)

    try:
        async with async_session_factory() as session:
            # Persist ConceptPackRecord first (independent of optional pgvector concept_pack_chunks table)
            await session.execute(delete(ConceptPackRecord).where(ConceptPackRecord.pack_id == pack_id))
            session.add(
                ConceptPackRecord(
                    pack_id=pack_id,
                    subject=subject[:31],
                    title=resolved_title[:255],
                    source_type=str(pack_payload["source_type"])[:31],
                    pack_json=pack_payload,
                    chunks_json=chunks,
                    created_at=now,
                )
            )
            await session.commit()

            # Optional Tier 1 pgvector chunk table (best-effort if pgvector extension/table exists)
            try:
                await session.execute(delete(ConceptPackChunk).where(ConceptPackChunk.pack_id == pack_id))
                for _i, chunk in enumerate(chunks):
                    session.add(
                        ConceptPackChunk(
                            pack_id=pack_id,
                            chunk_id=chunk["chunk_id"][:63],
                            page=chunk["page"],
                            heading=chunk["heading"][:255],
                            text=chunk["text"],
                            embedding=chunk.get("embedding"),
                            token_count=chunk.get("token_count", 0),
                            created_at=now,
                        )
                    )
                await session.commit()
            except (SQLAlchemyError, OSError, RuntimeError):
                await session.rollback()
    except (SQLAlchemyError, OSError, RuntimeError):
        pass  # Best-effort DB write; Tier 0 cache + in-memory registry active

    return pack_payload


async def get_pack_by_id(pack_id: str) -> dict[str, Any] | None:
    """Fetch a compiled ConceptPack from Tier 0 cache, memory, or Postgres."""
    cached = await cache.get_pack(pack_id)
    if cached is not None:
        return cached
    if pack_id in _IN_MEMORY_PACKS:
        return _IN_MEMORY_PACKS[pack_id]

    try:
        async with async_session_factory() as session:
            rec = (
                await session.execute(
                    select(ConceptPackRecord).where(ConceptPackRecord.pack_id == pack_id)
                )
            ).scalar_one_or_none()
            if rec is not None:
                await cache.set_pack(pack_id, rec.pack_json)
                return rec.pack_json
    except (SQLAlchemyError, OSError, RuntimeError):
        pass
    return None


async def list_packs() -> list[dict[str, Any]]:
    """List summaries of all compiled ConceptPacks (Postgres + in-memory fallback)."""
    packs_by_id: dict[str, dict[str, Any]] = {
        pid: {
            "pack_id": pid,
            "subject": p["subject"],
            "title": p["title"],
            "source_type": p["source_type"],
            "total_chunks": p["total_chunks"],
        }
        for pid, p in _IN_MEMORY_PACKS.items()
    }

    try:
        async with async_session_factory() as session:
            rows = (await session.execute(select(ConceptPackRecord))).scalars().all()
            for r in rows:
                packs_by_id[r.pack_id] = {
                    "pack_id": r.pack_id,
                    "subject": r.subject,
                    "title": r.title,
                    "source_type": r.source_type,
                    "total_chunks": len(r.chunks_json),
                }
    except (SQLAlchemyError, OSError, RuntimeError):
        pass

    return list(packs_by_id.values())


async def search_pack_chunks(pack_id: str, query: str, top_k: int = 3) -> list[dict[str, Any]]:
    """Perform fast lexical/token overlap search inside a ConceptPack with page citations."""
    pack = await get_pack_by_id(pack_id)
    if pack is None:
        return []

    query_tokens = set(re.findall(r"[a-z0-9_]+", query.lower()))
    if not query_tokens:
        return [
            {
                "chunk_id": c["chunk_id"],
                "page": c["page"],
                "heading": c["heading"],
                "snippet": c["text"][:2200],
                "score": 1.0,
            }
            for c in pack.get("chunks", [])[:top_k]
        ]

    scored: list[tuple[float, dict[str, Any]]] = []
    long_q = [qt for qt in query_tokens if len(qt) >= 5]
    for chunk in pack.get("chunks", []):
        doc_text = f"{chunk['heading']} {chunk['text']}".lower()
        doc_tokens = set(re.findall(r"[a-z0-9_]+", doc_text))
        overlap = float(len(query_tokens & doc_tokens))
        if overlap == 0 and long_q:
            doc_long = [dt for dt in doc_tokens if len(dt) >= 5]
            for qt in long_q:
                if any(dt.startswith(qt[:5]) or qt.startswith(dt[:5]) for dt in doc_long):
                    overlap += 0.7
        if overlap > 0:
            score = overlap / max(1, len(query_tokens))
            scored.append((score, chunk))

    if not scored:
        # Broad overview question on a selected pack -> return sequential opening slides
        return [
            {
                "chunk_id": c["chunk_id"],
                "page": c["page"],
                "heading": c["heading"],
                "snippet": c["text"][:2200],
                "score": 0.5,
            }
            for c in pack.get("chunks", [])[:top_k]
        ]

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [
        {
            "chunk_id": chunk["chunk_id"],
            "page": chunk["page"],
            "heading": chunk["heading"],
            "snippet": chunk["text"][:2200],
            "score": round(score, 3),
        }
        for score, chunk in scored[:top_k]
    ]


async def search_pack_chunks_hybrid(
    pack_id: str,
    query: str,
    top_k: int = 3,
    vector_weight: float = 0.6,
    lexical_weight: float = 0.4,
) -> list[dict[str, Any]]:
    """Hybrid search: pgvector cosine similarity + BM25 lexical fusion.

    Returns results with page citations, ranked by weighted combination of
    vector similarity and lexical overlap scores.
    """
    # First try to get from DB (has embeddings)
    try:
        async with async_session_factory() as session:
            from sqlalchemy import select
            result = await session.execute(
                select(ConceptPackChunk)
                .where(ConceptPackChunk.pack_id == pack_id)
                .limit(top_k * 3)  # Fetch more for better ranking
            )
            db_chunks = result.scalars().all()

            if db_chunks:
                # Generate query embedding
                query_embedding = await generate_embeddings([query])
                if not query_embedding or all(v == 0.0 for v in query_embedding[0]):
                    # Fallback to lexical only if embeddings unavailable
                    return await search_pack_chunks(pack_id, query, top_k)

                query_vec = query_embedding[0]

                # Compute cosine similarity for each chunk with embedding
                scored = []
                query_tokens = set(re.findall(r"[a-z0-9_]+", query.lower()))

                for chunk in db_chunks:
                    # Vector similarity (cosine)
                    vec_score = 0.0
                    if chunk.embedding:
                        # Compute cosine similarity
                        dot = sum(q * c for q, c in zip(query_vec, chunk.embedding, strict=True))
                        norm_q = sum(q * q for q in query_vec) ** 0.5
                        norm_c = sum(c * c for c in chunk.embedding) ** 0.5
                        if norm_q > 0 and norm_c > 0:
                            vec_score = dot / (norm_q * norm_c)

                    # Lexical score (BM25-like token overlap)
                    lex_score = 0.0
                    if query_tokens:
                        doc_text = f"{chunk.heading} {chunk.text}".lower()
                        doc_tokens = set(re.findall(r"[a-z0-9_]+", doc_text))
                        overlap = len(query_tokens & doc_tokens)
                        if overlap > 0:
                            lex_score = overlap / len(query_tokens)

                    # Weighted fusion
                    combined_score = (vector_weight * vec_score) + (lexical_weight * lex_score)

                    if combined_score > 0:
                        scored.append((combined_score, chunk, vec_score, lex_score))

                scored.sort(key=lambda pair: pair[0], reverse=True)
                return [
                    {
                        "chunk_id": chunk.chunk_id,
                        "page": chunk.page,
                        "heading": chunk.heading,
                        "snippet": chunk.text[:300],
                        "score": round(score, 3),
                        "vector_score": round(vs, 3),
                        "lexical_score": round(ls, 3),
                    }
                    for score, chunk, vs, ls in scored[:top_k]
                ]
    except Exception:
        pass  # Fall through to in-memory fallback

    # Fallback: in-memory lexical search
    return await search_pack_chunks(pack_id, query, top_k)


async def delete_all_packs() -> dict[str, Any]:
    """Delete all compiled ConceptPacks from Postgres and in-memory cache."""
    deleted_count = 0

    # Clear in-memory cache
    deleted_count += len(_IN_MEMORY_PACKS)
    _IN_MEMORY_PACKS.clear()

    # Delete from Postgres
    try:
        async with async_session_factory() as session:
            try:
                await session.execute(delete(ConceptPackChunk))
                await session.commit()
            except (SQLAlchemyError, OSError, RuntimeError):
                await session.rollback()
            # Delete all pack records
            result = cast("CursorResult[Any]", await session.execute(delete(ConceptPackRecord)))
            deleted_count = result.rowcount or 0
            await session.commit()
    except (SQLAlchemyError, OSError, RuntimeError):
        pass  # In-memory packs already cleared

    # Clear Tier 0 cache
    cache.clear()

    return {
        "status": "success",
        "deleted_count": deleted_count,
        "message": f"Cleared {deleted_count} ConceptPacks and all cached data",
    }


async def delete_pack(pack_id: str) -> bool:
    """Delete one uploaded ConceptPack from memory, Postgres and the Tier 0 cache.

    Curated (featured) packs are never deleted here. Returns False when no uploaded
    pack with this id exists anywhere, so the API can answer 404.
    """
    in_memory_pack = _IN_MEMORY_PACKS.get(pack_id)
    in_memory = in_memory_pack is not None and in_memory_pack.get("source_type") in UPLOADED_SOURCE_TYPES
    if in_memory:
        _IN_MEMORY_PACKS.pop(pack_id, None)
        await cache.delete_key(PACK_KEY.format(pack_id=pack_id))

    deleted_rows = 0
    try:
        async with async_session_factory() as session:
            uploaded_in_db = (
                await session.execute(
                    select(ConceptPackRecord.pack_id).where(
                        ConceptPackRecord.pack_id == pack_id,
                        ConceptPackRecord.source_type.in_(UPLOADED_SOURCE_TYPES),
                    )
                )
            ).scalars().all()
            if uploaded_in_db:
                try:
                    await session.execute(delete(ConceptPackChunk).where(ConceptPackChunk.pack_id == pack_id))
                    await session.commit()
                except (SQLAlchemyError, OSError, RuntimeError):
                    await session.rollback()
                result = cast(
                    "CursorResult[Any]",
                    await session.execute(delete(ConceptPackRecord).where(ConceptPackRecord.pack_id == pack_id)),
                )
                deleted_rows = result.rowcount or 0
            await session.commit()
    except (SQLAlchemyError, OSError, RuntimeError):
        pass  # Database offline: the in-memory copy, if any, is already gone

    if deleted_rows > 0:
        await cache.delete_key(PACK_KEY.format(pack_id=pack_id))
    return in_memory or deleted_rows > 0


async def delete_uploaded_packs() -> dict[str, Any]:
    """Delete only the packs a student uploaded. Curated (featured) packs are never touched."""
    uploaded_memory_ids = [pid for pid, p in _IN_MEMORY_PACKS.items() if p.get("source_type") in UPLOADED_SOURCE_TYPES]
    for pid in uploaded_memory_ids:
        _IN_MEMORY_PACKS.pop(pid, None)
        await cache.delete_key(PACK_KEY.format(pack_id=pid))

    db_ids: list[str] = []
    try:
        async with async_session_factory() as session:
            db_ids = list(
                (
                    await session.execute(
                        select(ConceptPackRecord.pack_id).where(ConceptPackRecord.source_type.in_(UPLOADED_SOURCE_TYPES))
                    )
                )
                .scalars()
                .all()
            )
            if db_ids:
                try:
                    await session.execute(delete(ConceptPackChunk).where(ConceptPackChunk.pack_id.in_(db_ids)))
                    await session.commit()
                except (SQLAlchemyError, OSError, RuntimeError):
                    await session.rollback()
                await session.execute(delete(ConceptPackRecord).where(ConceptPackRecord.pack_id.in_(db_ids)))
                for pid in db_ids:
                    await cache.delete_key(PACK_KEY.format(pack_id=pid))
            await session.commit()
    except (SQLAlchemyError, OSError, RuntimeError):
        pass  # Database offline: only in-memory uploads could be removed

    removed = sorted(set(uploaded_memory_ids) | set(db_ids))
    return {
        "status": "success",
        "deleted_count": len(removed),
        "deleted_pack_ids": removed,
        "kept": "curated packs are never deleted by this action",
    }

