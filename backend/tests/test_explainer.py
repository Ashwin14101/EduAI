"""Tests for the board explainer: reply validation and the /explain route (model mocked)."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from backend.app.api import explain as explain_api
from backend.app.explainer.explain import (
    MAX_STEPS,
    MAX_WRITE_CHARS,
    build_user_prompt,
    parse_explanation,
)
from backend.app.main import app


def _step(title: str, writes: list[str] | None = None, formulas: list[str] | None = None) -> dict[str, Any]:
    return {
        "title": title,
        "narration": f"We look at {title.lower()}.",
        "writes": writes if writes is not None else [f"Idea: {title}"],
        "formulas": formulas or [],
    }


def _reply(steps: list[dict[str, Any]], title: str = "Photosynthesis") -> dict[str, Any]:
    return {"title": title, "steps": steps}


# ------------------------------------------------------------------ parsing (pure)
def test_valid_reply_keeps_steps_in_order() -> None:
    raw = _reply([_step("Definition"), _step("Key idea"), _step("Example"), _step("Summary")])
    lesson = parse_explanation(raw, "photosynthesis", "beginner")
    assert lesson.title == "Photosynthesis"
    assert [s.title for s in lesson.steps] == ["Definition", "Key idea", "Example", "Summary"]
    assert lesson.level == "beginner"


def test_formula_is_kept_when_valid_and_dollar_signs_are_stripped() -> None:
    raw = _reply(
        [_step("A"), _step("B"), _step("C", formulas=["$E = mc^{2}$"])]
    )
    lesson = parse_explanation(raw, "energy", "intermediate")
    assert lesson.steps[2].formulas
    assert "$" not in lesson.steps[2].formulas[0]


def test_invalid_formula_is_dropped_not_rendered() -> None:
    raw = _reply([_step("A"), _step("B"), _step("C", formulas=["x^{2", "a + b"])])
    lesson = parse_explanation(raw, "algebra", "beginner")
    assert "x^{2" not in lesson.steps[2].formulas
    assert "a + b" in lesson.steps[2].formulas


def test_steps_without_content_are_skipped() -> None:
    raw = _reply([_step("A"), {"title": "Empty", "narration": "", "writes": [], "formulas": []}, _step("B"), _step("C")])
    lesson = parse_explanation(raw, "topic", "beginner")
    assert [s.title for s in lesson.steps] == ["A", "B", "C"]


def test_too_few_usable_steps_raises() -> None:
    with pytest.raises(ValueError, match="usable steps"):
        parse_explanation(_reply([_step("A"), _step("B")]), "topic", "beginner")


def test_more_than_max_steps_is_capped() -> None:
    steps = [_step(f"Step {i}") for i in range(12)]
    lesson = parse_explanation(_reply(steps), "topic", "beginner")
    assert len(lesson.steps) == MAX_STEPS


def test_long_write_line_is_trimmed_to_board_width() -> None:
    raw = _reply([_step("A", writes=["w" * 400]), _step("B"), _step("C")])
    lesson = parse_explanation(raw, "topic", "beginner")
    assert len(lesson.steps[0].writes[0]) <= MAX_WRITE_CHARS


def test_missing_title_falls_back_to_topic() -> None:
    raw = {"steps": [_step("A"), _step("B"), _step("C")]}
    lesson = parse_explanation(raw, "The French Revolution", "beginner")
    assert lesson.title == "The French Revolution"


def test_non_list_steps_is_rejected() -> None:
    with pytest.raises(ValueError, match="no steps list"):
        parse_explanation({"title": "x", "steps": "oops"}, "topic", "beginner")


def test_prompt_names_topic_and_level() -> None:
    text = build_user_prompt("  Supply and demand  ", "advanced")
    assert "Supply and demand" in text
    assert "advanced" in text


# ------------------------------------------------------------------ route (model mocked)
@pytest.fixture()
def client() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _mock_reply(monkeypatch: pytest.MonkeyPatch, reply: str) -> None:
    async def fake(*_a: Any, **_k: Any) -> str:
        return reply

    monkeypatch.setattr(explain_api, "post_omniroute_chat", fake)


def test_route_returns_validated_lesson(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    body = json.dumps(_reply([_step("Definition"), _step("Idea"), _step("Summary")], title="Supply and demand"))
    _mock_reply(monkeypatch, f"```json\n{body}\n```")  # models often wrap JSON in fences
    resp = client.post("/api/v1/explain", json={"topic": "supply and demand", "level": "beginner"})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["title"] == "Supply and demand"
    assert len(data["steps"]) == 3


def test_route_reports_unreachable_model_clearly(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    async def down(*_a: Any, **_k: Any) -> str:
        raise RuntimeError("gateway down")

    monkeypatch.setattr(explain_api, "post_omniroute_chat", down)
    resp = client.post("/api/v1/explain", json={"topic": "photosynthesis"})
    assert resp.status_code == 503
    assert "not reachable" in resp.json()["detail"]


def test_route_rejects_unreadable_reply(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_reply(monkeypatch, "Sorry, I cannot help with that.")
    resp = client.post("/api/v1/explain", json={"topic": "photosynthesis"})
    assert resp.status_code == 502


def test_route_rejects_lesson_with_too_few_steps(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_reply(monkeypatch, json.dumps(_reply([_step("only one")])))
    resp = client.post("/api/v1/explain", json={"topic": "photosynthesis"})
    assert resp.status_code == 502


def test_route_validates_topic_length(client: TestClient) -> None:
    assert client.post("/api/v1/explain", json={"topic": "ab"}).status_code == 422
    assert client.post("/api/v1/explain", json={"topic": "ok topic", "level": "expert"}).status_code == 422
