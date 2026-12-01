"""Tests for conversational /api/v1/tutor/ask dynamic intent, DAG-driven fallback & suggestions."""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from backend.app.main import app


def _offline_llm(monkeypatch: Any) -> None:
    async def boom(*_args: Any, **_kwargs: Any) -> str:
        raise RuntimeError("gateway offline")

    monkeypatch.setattr("backend.app.api.tutor.post_omniroute_chat", boom)


def test_tutor_ask_selects_appropriate_canvas_per_question(monkeypatch: Any) -> None:
    _offline_llm(monkeypatch)
    with TestClient(app) as client:
        r_3d = client.post("/api/v1/tutor/ask", json={"question": "Show me gradient descent in 3D"})
        assert r_3d.status_code == 200
        assert r_3d.json()["recommended_canvas"] == "3d"
        assert r_3d.json()["key_formula_latex"] != ""

        r_py = client.post("/api/v1/tutor/ask", json={"question": "Write a python sorting algorithm example"})
        assert r_py.status_code == 200
        assert r_py.json()["recommended_canvas"] == "python"
        assert "sorted" in r_py.json()["python_starter_code"]


def test_fallback_uses_real_skill_dag_prerequisites(monkeypatch: Any) -> None:
    _offline_llm(monkeypatch)
    with TestClient(app) as client:
        r = client.post("/api/v1/tutor/ask", json={"question": "Teach me Newton's Laws of Motion"})
        assert r.status_code == 200
        body = r.json()
        assert body["answer_title"] == "Newton's Laws of Motion"
        # Prerequisites come from science_physics.json, not hardcoded text
        assert "Kinematics" in body["explanation"]
        assert "-->" in body["mermaid_diagram"]


def test_suggestions_are_generated_from_data(monkeypatch: Any) -> None:
    _offline_llm(monkeypatch)
    with TestClient(app) as client:
        r = client.get("/api/v1/tutor/suggestions")
        assert r.status_code == 200
        items = r.json()["suggestions"]
        assert len(items) >= 3
        assert all("text" in i and "subject" in i for i in items)


def test_resolve_student_doubt_returns_clarification_steps(monkeypatch: Any) -> None:
    async def boom(*_args: Any, **_kwargs: Any) -> str:
        raise RuntimeError("gateway offline")

    monkeypatch.setattr("backend.app.engine.lecture_conductor.post_omniroute_chat", boom)
    with TestClient(app) as client:
        r = client.post(
            "/api/v1/tutor/resolve-doubt",
            json={
                "topic": "Transformer Attention",
                "doubt_question": "Why do we divide by sqrt(d_k)?",
                "step_number": 2,
                "step_content": "softmax(Q K^T / sqrt(d_k)) V",
            },
        )
        assert r.status_code == 200
        body = r.json()
        assert body["acknowledgment"]
        assert body["direct_answer"]
        assert len(body["clarification_lines"]) >= 2
        assert body["check_question"]
