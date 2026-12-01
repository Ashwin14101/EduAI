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
        ("y=x^{2}-4x", "y=(x-2)^{2}-4", True),
        ("y=x^{2}-4x", "y=x^{2}+1", False),
        ("(x-2)^{2}-4", "x^{2}-4x", True),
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


# ------------------------------------------------------------------ operation notes and graphs
def test_operation_notes_are_kept_per_line() -> None:
    raw = {
        "steps": [
            {"latex": "2x+3=11", "op": "", "note": "problem"},
            {"latex": "2x=8", "op": "-3 both sides", "note": "subtract 3"},
            {"latex": "x=4", "op": "/2 both sides", "note": "divide by 2"},
        ],
        "final_answer_latex": "x=4",
    }
    solution = parse_solution(raw, "p", "beginner")
    assert [s.op for s in solution.steps] == ["", "-3 both sides", "/2 both sides"]


def test_unusable_plot_request_is_dropped() -> None:
    raw = {
        "steps": [{"latex": "x=1"}, {"latex": "x=1"}],
        "plot": {"expression_latex": "x^{2}", "x_min": 5, "x_max": -5},
    }
    assert parse_solution(raw, "p", "beginner").plot is None


@pytest.mark.asyncio
async def test_plot_points_are_sampled_in_isolated_process() -> None:
    from backend.app.mathsolver.checker import sample_graph

    result = await sample_graph("x^{2}-4x", -1, 5, 7)
    assert result["error"] is None
    assert result["points"][0] == [-1.0, 5.0]
    assert [0.0, 0.0] in result["points"]


@pytest.mark.asyncio
async def test_solution_with_graph_gets_points_and_range() -> None:
    raw = {
        "steps": [{"latex": "y=x^{2}-4x", "op": "", "note": "the function"}, {"latex": "y=x^{2}-4x", "op": "", "note": "same"}],
        "plot": {"expression_latex": "x^{2}-4x", "x_min": -1, "x_max": 5, "label": "y = x^2 - 4x"},
    }
    solution = await verify_chain(parse_solution(raw, "sketch y = x^2 - 4x", "beginner"))
    assert solution.plot is not None
    assert len(solution.plot.points) > 10
    assert solution.plot.y_min < -4 < solution.plot.y_max


# ------------------------------------------------------------------ any maths: proofs and integrals
def test_reasoning_line_without_latex_is_kept_and_not_claimed_as_checked() -> None:
    raw = {
        "steps": [
            {"latex": "", "text": "Let f be convex and L-smooth.", "op": "given"},
            {"latex": "x_{k+1} = x_{k} - \\eta \\nabla f(x_{k})", "op": "gradient step"},
        ],
    }
    solution = parse_solution(raw, "prove gradient descent step", "advanced")
    assert solution.steps[0].text.startswith("Let f")
    assert solution.steps[0].latex == ""


@pytest.mark.asyncio
async def test_reasoning_pair_is_marked_unverified_with_reason() -> None:
    raw = {
        "steps": [
            {"latex": "", "text": "Assume f is convex.", "op": "given"},
            {"latex": "x=1", "op": "substitute"},
        ],
    }
    solution = await verify_chain(parse_solution(raw, "p", "advanced"))
    assert solution.steps[1].check == "unverified"
    assert "not machine-checked" in (solution.steps[1].check_detail or "")


@pytest.mark.asyncio
async def test_integral_worked_to_constant_is_verified() -> None:
    raw = {
        "steps": [
            {"latex": "\\int 2x \\, dx", "op": "", "text": ""},
            {"latex": "x^{2}+C", "op": "integrate", "text": ""},
        ],
        "final_answer_latex": "x^{2}+C",
    }
    solution = await verify_chain(parse_solution(raw, "integrate 2x", "beginner"))
    assert solution.steps[1].check == "verified"
    assert solution.final_check == "verified"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("first", "second", "expected"),
    [
        ("x^{2}-5x+6=0", "x=\\frac{-(-5)\\pm\\sqrt{(-5)^{2}-4(1)(6)}}{2(1)}", True),
        ("x=\\frac{5\\pm\\sqrt{1}}{2}", "x=3 \\text{ or } x=2", True),
        ("x=3 \\text{ or } x=2", "x=3", None),
        ("2(3)(4)", "24", True),
    ],
)
async def test_checker_reads_plus_minus_and_or_and_implicit_products(first: str, second: str, expected: bool) -> None:
    result = await check_equivalent(first, second)
    assert result["same"] is expected, result


def test_triangle_figure_is_kept_when_valid() -> None:
    raw = {
        "steps": [{"latex": "c^{2}=a^{2}+b^{2}", "op": "", "note": "Pythagoras"}, {"latex": "c=5", "op": "root", "note": "c"}],
        "figure": {"kind": "triangle", "points": [[0, 0], [4, 0], [0, 3]], "labels": ["A", "B", "C"], "sides": ["4", "3", "5"]},
    }
    solution = parse_solution(raw, "right triangle with legs 3 and 4", "beginner")
    assert solution.figure is not None
    assert solution.figure.kind == "triangle"
    assert len(solution.figure.points) == 3


def test_collinear_or_missing_figure_is_dropped() -> None:
    raw = {
        "steps": [{"latex": "x=1"}, {"latex": "x=1"}],
        "figure": {"kind": "triangle", "points": [[0, 0], [1, 1], [2, 2]]},
    }
    assert parse_solution(raw, "p", "beginner").figure is None
    assert parse_solution({"steps": [{"latex": "x=1"}, {"latex": "x=1"}]}, "p", "beginner").figure is None


@pytest.mark.asyncio
async def test_positive_root_restriction_is_not_called_a_mismatch() -> None:
    result = await check_equivalent("c^{2}=25", "c=5")
    assert result["same"] is None
