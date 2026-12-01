"""Tests for Block 1: Multi-subject DAG seeding, Tier 0 cache, BYO-PDF/MD compiler & board persistence."""

from __future__ import annotations

import datetime
import io

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter

from backend.app.concepts.dag_validator import validate_dag
from backend.app.core.cache import CacheLayer
from backend.app.db.models import BoardSnapshotRecord, ConceptPackRecord, Skill
from backend.app.knowledge.seeder import load_all_roadmaps
from backend.app.main import app


def test_models_instantiate_without_mapper_errors() -> None:
    now = datetime.datetime.now(datetime.timezone.utc)
    skill = Skill(id=999, name="Linear Algebra", subject="math", prerequisites_json=[202], created_at=now)
    pack = ConceptPackRecord(
        pack_id="test_pack",
        subject="math",
        title="Test Pack",
        source_type="curated",
        pack_json={"acts": []},
        chunks_json=[{"page": 1, "text": "sample"}],
        created_at=now,
    )
    snap = BoardSnapshotRecord(
        session_id="sess_test",
        turn_epoch=1,
        state_json={"elements": []},
        updated_at=now,
    )
    assert skill.prerequisites_json == [202]
    assert pack.pack_id == "test_pack"
    assert snap.turn_epoch == 1


def test_dag_validator_detects_cycles() -> None:
    cyclic = [
        {"id": 1, "prerequisites_json": [2]},
        {"id": 2, "prerequisites_json": [1]},
    ]
    res = validate_dag(cyclic)
    assert res["valid"] is False
    assert set(res["cycle_skill_ids"]) == {1, 2}


@pytest.mark.asyncio
async def test_all_subject_roadmaps_acyclic_and_tier0_cached() -> None:
    roadmaps = await load_all_roadmaps()
    assert {"cs", "math", "science"}.issubset(set(roadmaps.keys()))
    for payload in roadmaps.values():
        assert len(payload["topological_order"]) == payload["total_skills"]

    local_cache = CacheLayer(redis_url="redis://127.0.0.1:6399/0")
    await local_cache.set_pack("demo_pack", {"title": "Gradient Descent"})
    hit = await local_cache.get_pack("demo_pack")
    assert hit == {"title": "Gradient Descent"}


def test_knowledge_api_roadmaps_and_byo_markdown_ingest() -> None:
    with TestClient(app) as client:
        r_maps = client.get("/api/v1/knowledge/roadmaps")
        assert r_maps.status_code == 200
        body = r_maps.json()
        assert {"cs", "math", "science"}.issubset(set(body["subjects"]))

        r_seed = client.post("/api/v1/knowledge/roadmaps/seed")
        assert r_seed.status_code == 200
        assert r_seed.json()["total_skills"] >= 21

        md_bytes = (
            b"# Gradient Descent Intuition\n"
            b"Move opposite the gradient vector to minimize loss J(theta).\n\n"
            b"# Learning Rate Scaling\n"
            b"Too large eta causes divergence; small eta converges smoothly.\n"
        )
        r_ingest = client.post(
            "/api/v1/knowledge/materials/ingest",
            files={"file": ("gd_notes.md", md_bytes, "text/markdown")},
            data={"subject": "math", "title": "Gradient Descent Notes"},
        )
        assert r_ingest.status_code == 200
        ingested = r_ingest.json()
        assert ingested["total_chunks"] == 2
        assert ingested["dag_valid"] is True
        assert ingested["topological_order"] == [1, 2]

        pack_id = ingested["pack_id"]
        r_list = client.get("/api/v1/knowledge/materials")
        assert r_list.status_code == 200
        assert any(p["pack_id"] == pack_id for p in r_list.json()["packs"])

        r_search = client.get(f"/api/v1/knowledge/materials/{pack_id}/search?q=gradient+loss")
        assert r_search.status_code == 200
        hits = r_search.json()["results"]
        assert len(hits) >= 1
        assert hits[0]["page"] == 1


def test_byo_empty_pdf_rejected_cleanly() -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)

    with TestClient(app) as client:
        r = client.post(
            "/api/v1/knowledge/materials/ingest",
            files={"file": ("blank.pdf", buf.getvalue(), "application/pdf")},
            data={"subject": "science"},
        )
        assert r.status_code == 400
