"""Tests for the maths solver: real isolated checks plus parsing and route behaviour (model mocked)."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from backend.app.api import math_solver as math_api
from backend.app.main import app
from backend.app.mathsolver.checker import check_equivalent
from backend.app.mathsolver.solve import MAX_STEPS, parse_solution, verify_chain


# ------------------------------------------------------------------ checker (real, isolated process)
@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("first", "second", "expected"),
    [
        ("2x+3=11", "2x=8", True),
        ("2x+3=11", "2x=9", False),
        ("(x+1)^{2}", "x^{2}+2x+1", True),
        ("\\frac{d}{dx} x^{2}", "2x", True),
        ("x^{2}", "x^{3}", False),
        ("2x=9", "x=4.5", True),
    ],
)
async def test_checker_decides_known_pairs(first: str, second: str, expected: bool) -> None:
    result = await check_equivalent(first, second)
    assert result["same"] is expected, result


@pytest.mark.asyncio
async def test_checker_reports_undecidable_input_as_unknown() -> None:
    result = await check_equivalent("hello world ###", "x+1")
    assert result["same"] is None
    assert result["error"]


@pytest.mark.asyncio
async def test_checker_enforces_timeout() -> None:
    result = await check_equivalent("2x+3=11", "2x=8", timeout_s=0.0001)
    assert result["same"] is None
    assert "too long" in (result["error"] or "")


@pytest.mark.asyncio
async def test_checker_rejects_empty_and_oversized_steps() -> None:
    assert (await check_equivalent("", "x=1"))["same"] is None
    assert (await check_equivalent("x" * 400, "x=1"))["same"] is None


# ------------------------------------------------------------------ parsing (pure)
def test_parse_keeps_unreadable_step_marked_instead_of_dropping_it() -> None:
    raw = {
        "title": "Linear equation",
        "steps": [
            {"latex": "2x+3=11", "note": "problem"},
            {"latex": "x^{2", "note": "broken braces"},
            {"latex": "x=4", "note": "answer"},
        ],
        "final_answer_latex": "x=4",
    }
    solution = parse_solution(raw, "solve 2x+3=11", "beginner")
    assert len(solution.steps) == 3
    assert solution.steps[1].check == "unverified"
    assert solution.steps[1].check_detail == "this step could not be read"


def test_parse_requires_two_steps() -> None:
    with pytest.raises(ValueError, match="at least 2"):
        parse_solution({"steps": [{"latex": "x=1"}]}, "p", "beginner")


def test_parse_caps_steps() -> None:
    raw = {"steps": [{"latex": f"x={i}", "note": ""} for i in range(20)]}
    solution = parse_solution(raw, "p", "beginner")
    assert len(solution.steps) == MAX_STEPS


# ------------------------------------------------------------------ verification pipeline (real checks)
@pytest.mark.asyncio
async def test_correct_working_is_fully_verified() -> None:
    raw = {
        "title": "Linear equation",
        "steps": [
            {"latex": "2x+3=11", "note": "problem"},
            {"latex": "2x=8", "note": "subtract 3 from both sides"},
            {"latex": "x=4", "note": "divide both sides by 2"},
        ],
        "final_answer_latex": "x=4",
    }
    solution = await verify_chain(parse_solution(raw, "solve 2x+3=11", "beginner"))
    assert [s.check for s in solution.steps] == ["start", "verified", "verified"]
    assert solution.final_check == "verified"
    assert solution.verified_count == solution.total_checks == 3


@pytest.mark.asyncio
async def test_wrong_step_is_flagged_as_mismatch() -> None:
    raw = {
        "title": "Linear equation",
        "steps": [
            {"latex": "2x+3=11", "note": "problem"},
            {"latex": "2x=9", "note": "subtract 3 (wrong: 11-3 is 8)"},
            {"latex": "x=4.5", "note": "divide by 2"},
        ],
        "final_answer_latex": "x=4",
    }
    solution = await verify_chain(parse_solution(raw, "solve 2x+3=11", "beginner"))
    assert solution.steps[1].check == "mismatch"
    assert solution.steps[1].check_detail
    assert solution.final_check == "mismatch"
    assert solution.verified_count < solution.total_checks


# ------------------------------------------------------------------ route (model mocked)
@pytest.fixture()
def client() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _mock(monkeypatch: pytest.MonkeyPatch, reply: str) -> None:
    async def fake(*_a: Any, **_k: Any) -> str:
        return reply

    monkeypatch.setattr(math_api, "post_omniroute_chat", fake)


def test_route_checks_model_working(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    body = json.dumps(
        {
            "title": "Linear equation",
            "steps": [
                {"latex": "2x+3=11", "note": "problem"},
                {"latex": "2x=8", "note": "subtract 3"},
                {"latex": "x=4", "note": "divide by 2"},
            ],
            "final_answer_latex": "x=4",
        }
    )
    _mock(monkeypatch, f"```json\n{body}\n```")
    resp = client.post("/api/v1/explain/math", json={"problem": "solve 2x+3=11"})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["verified_count"] == data["total_checks"] == 3
    assert data["steps"][2]["check"] == "verified"


def test_route_reports_unreachable_model(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    async def down(*_a: Any, **_k: Any) -> str:
        raise RuntimeError("gateway down")

    monkeypatch.setattr(math_api, "post_omniroute_chat", down)
    resp = client.post("/api/v1/explain/math", json={"problem": "solve 2x+3=11"})
    assert resp.status_code == 503


def test_route_rejects_unreadable_reply(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    _mock(monkeypatch, "I think the answer is 4.")
    resp = client.post("/api/v1/explain/math", json={"problem": "solve 2x+3=11"})
    assert resp.status_code == 502
