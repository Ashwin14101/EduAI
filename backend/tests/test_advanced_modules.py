"""Tests for FSRS flashcards, dynamic 3D compiler, roadmaps, continuous lecture, and mock interviews."""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from backend.app.engine.lecture_conductor import build_dynamic_scene3d_spec
from backend.app.main import app
from backend.app.memory.fsrs_engine import create_flashcard, list_flashcards, review_flashcard


def test_fsrs_flashcard_scheduling() -> None:
    card = create_flashcard(topic="Transformers", front="What is sqrt(d_k)?", back="Variance scaling factor.")
    card = create_flashcard(
        topic="Transformers",
        front="What is sqrt(d_k)?",
        back="Variance scaling factor.",
        pack_id="pack_demo_1",
    )
    assert card["pack_id"] == "pack_demo_1"
    listed = list_flashcards(topic="Transformers")
    assert any(c["card_id"] == card["card_id"] for c in listed)
    updated = review_flashcard(card["card_id"], 3)
    assert updated["reps"] == 1
    assert updated["last_rating"] == "Good"
    assert updated["stability"] > 0


def test_dynamic_3d_compiler_handles_arbitrary_domains() -> None:
    dna = build_dynamic_scene3d_spec("Show a 3D DNA double helix molecule")
    assert dna["kind"] == "nodes_links_3d"
    assert len(dna["nodes"]) >= 10

    orbit = build_dynamic_scene3d_spec("Solar system planetary orbit simulation")
    assert orbit["kind"] == "orbital_system"
    assert len(orbit["bodies"]) >= 2

    wave = build_dynamic_scene3d_spec("Plot wave interference in 3D")
    assert wave["kind"] == "parametric_surface"
    assert "sin" in wave["expression"]


def test_mit_interview_personas_and_custom_session(monkeypatch: Any) -> None:
    async def offline(*_args: Any, **_kwargs: Any) -> str:
        raise RuntimeError("offline")

    monkeypatch.setattr("backend.app.api.interviews.post_omniroute_chat", offline)
    with TestClient(app) as client:
        r_list = client.get("/api/v1/interviews/personas")
        assert r_list.status_code == 200
        assert r_list.json()["count"] >= 45

        r_start = client.post(
            "/api/v1/interviews/start",
            json={"persona_slug": "rate-limiter-interviewer", "candidate_level": "Senior"},
        )
        assert r_start.status_code == 200
        sid = r_start.json()["session_id"]

        r_turn = client.post(
            "/api/v1/interviews/turn",
            json={"session_id": sid, "message": "I would use Redis Lua scripts with Token Bucket."},
        )
        assert r_turn.status_code == 200
        assert r_turn.json()["phase"] >= 1

        r_fin = client.post("/api/v1/interviews/finish", json={"session_id": sid})
        assert r_fin.status_code == 200
        assert len(r_fin.json()["pillars"]) == 4


def test_continuous_lecture_and_custom_roadmap(monkeypatch: Any) -> None:
    async def offline(*_args: Any, **_kwargs: Any) -> str:
        raise RuntimeError("offline")

    monkeypatch.setattr("backend.app.engine.lecture_conductor.post_omniroute_chat", offline)
    monkeypatch.setattr("backend.app.api.knowledge.post_omniroute_chat", offline)
    with TestClient(app) as client:
        r_plan = client.post("/api/v1/tutor/course/plan", json={"topic": "Attention Mechanisms"})
        assert r_plan.status_code == 200
        plan = r_plan.json()
        assert len(plan["acts"]) >= 3

        r_beat = client.post(
            "/api/v1/tutor/course/beat",
            json={
                "course_id": plan["course_id"],
                "topic": "Attention Mechanisms",
                "act_number": 1,
                "total_acts": len(plan["acts"]),
                "act_title": plan["acts"][0]["title"],
            },
        )
        assert r_beat.status_code == 200
        assert len(r_beat.json()["line_by_line"]) >= 2

        r_map = client.post("/api/v1/knowledge/roadmaps/generate", json={"goal": "Quantum Computing"})
        assert r_map.status_code == 200
        assert len(r_map.json()["roadmap"]["topological_order"]) >= 5


def test_dynamic_personas_endpoint() -> None:
    with TestClient(app) as client:
        r = client.get("/api/v1/personas")
        assert r.status_code == 200
        data = r.json()
        assert data["count"] >= 5
        assert len(data["voices"]) >= 4
