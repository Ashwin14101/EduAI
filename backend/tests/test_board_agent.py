"""Tests for the OneNote AI Board Agent, SSE incremental scanner, LaTeX repair, and CGPA checks."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from backend.app.api import explain as explain_api
from backend.app.core.llm_client import extract_json_object
from backend.app.explainer.board_agent import (
    BoardAgentRequest,
    IncrementalStepScanner,
    run_board_agent,
)
from backend.app.main import app
from backend.app.mathsolver.checker import check_equivalent


def test_extract_json_restores_mangled_latex_control_chars() -> None:
    # Raw single backslashes returned over HTTP decode \f, \t, \b, \r, \n into ASCII control chars unless restored
    raw_json_with_single_slash = (
        r'{"latex": "\frac{\sum_{i=1}^{n} (G_i \times C_i)}{\sum_{i=1}^{n} C_i}", '
        r'"note": "\text{CGPA} \neq \bar{x} \right)"}'
    )
    parsed = extract_json_object(raw_json_with_single_slash)
    assert r"\frac" in parsed["latex"]
    assert r"\times" in parsed["latex"]
    assert r"\text{CGPA}" in parsed["note"]
    assert r"\neq" in parsed["note"]
    assert r"\bar{x}" in parsed["note"]
    assert r"\right)" in parsed["note"]


@pytest.mark.asyncio
async def test_cgpa_checker_handles_text_label_and_rounded_decimal() -> None:
    res1 = await check_equivalent(r"\text{CGPA} = \frac{4 \cdot 9 + 2 \cdot 8}{4 + 2}", r"\frac{52}{6}")
    assert res1["same"] is True, res1
    res2 = await check_equivalent(r"\frac{52}{6}", r"\text{CGPA} = 8.67")
    assert res2["same"] is True, res2
    res_wrong = await check_equivalent(r"\frac{52}{6}", r"\text{CGPA} = 9.10")
    assert res_wrong["same"] is False, res_wrong
    res_chain_ok = await check_equivalent(r"\text{Total Points} = 36.0 + 16.0 = 52.0", r"\text{Total Credits} = 4 + 2 = 6")
    assert res_chain_ok["same"] is True, res_chain_ok
    res_chain_bad = await check_equivalent(r"\text{Total Points} = 36.0 + 16.0 = 52.0", r"\text{Total Credits} = 4 + 2 = 9")
    assert res_chain_bad["same"] is False, res_chain_bad


def test_incremental_scanner_emits_steps_as_stream_arrives() -> None:
    scanner = IncrementalStepScanner()
    full = json.dumps(
        {
            "summary": "CGPA explained",
            "steps": [
                {
                    "step_number": 1,
                    "title": "CGPA Formula",
                    "narration": "CGPA is the weighted average of grade points.",
                    "tool_calls": [
                        {"tool": "write_math", "args": {"latex": r"\text{CGPA} = \frac{\sum (G_i \cdot C_i)}{\sum C_i}", "x": 80, "y": 110}}
                    ],
                },
                {
                    "step_number": 2,
                    "title": "Worked Example",
                    "narration": "Substitute two courses to find 8.67.",
                    "tool_calls": [
                        {"tool": "write_note", "args": {"text": "4 credits A=9, 2 credits B=8", "x": 80, "y": 230}}
                    ],
                },
            ],
        }
    )
    mid = full.find("Worked Example") - 25
    first_chunk_steps = scanner.feed(full[:mid])
    assert len(first_chunk_steps) == 1
    assert first_chunk_steps[0]["title"] == "CGPA Formula"

    second_chunk_steps = scanner.feed(full[mid:])
    assert len(second_chunk_steps) == 1
    assert second_chunk_steps[0]["title"] == "Worked Example"


@pytest.mark.asyncio
async def test_board_agent_normalizes_colors_prevents_overlap_and_samples_plot() -> None:
    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return json.dumps(
            {
                "summary": "CGPA and parabola sketch",
                "steps": [
                    {
                        "step_number": 1,
                        "title": "Write formula and calculate",
                        "narration": "Let's write the weighted average CGPA formula.",
                        "tool_calls": [
                            {"tool": "write_math", "args": {"latex": r"\text{CGPA} = \frac{4 \cdot 9 + 2 \cdot 8}{4 + 2}", "x": 80, "y": 100, "color": "blue", "size": 30}},
                            {"tool": "write_math", "args": {"latex": r"\frac{52}{6}", "x": 80, "y": 115, "color": "green", "size": 30}},
                            {"tool": "draw_arrow", "args": {"x1": 400, "y1": 120, "x2": 560, "y2": 120, "color": "red"}},
                        ],
                        "plot": {"expression_latex": "x^{2} - 4x + 3", "x_min": -1, "x_max": 5, "label": "y = x^2 - 4x + 3"},
                    }
                ],
            }
        )

    req = BoardAgentRequest(prompt="Write CGPA formula and sketch parabola")
    resp = await run_board_agent(req, ask_chat=fake_chat)
    assert len(resp.steps) == 1
    calls = resp.steps[0].tool_calls
    math_calls = [c for c in calls if c.tool == "write_math"]
    assert len(math_calls) == 2
    assert math_calls[0].args["color"] == "#1e3a8a"
    assert math_calls[1].args["color"] == "#15803d"
    # Second formula must be nudged downward so it never overlaps the stacked fraction above
    assert math_calls[1].args["y"] > math_calls[0].args["y"] + 40
    # SymPy verification confirms 52/6 equals (4*9 + 2*8)/(4+2)
    assert math_calls[1].args.get("status") == "verified"
    # SymPy graph sampling emitted axes + curve draw_path
    assert any(c.tool == "draw_path" and len(c.args.get("points", [])) >= 10 for c in calls)


@pytest.fixture()
def client() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def test_agent_route_returns_validated_tool_calls(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    payload = json.dumps(
        {
            "summary": "Wrote Bayes rule",
            "steps": [
                {
                    "step_number": 1,
                    "title": "Bayes Rule",
                    "narration": "Posterior probability updates prior belief.",
                    "tool_calls": [
                        {"tool": "write_text", "args": {"text": "Bayes Theorem", "x": 75, "y": 64, "bold": True, "color": "#0f172a"}},
                        {"tool": "write_math", "args": {"latex": r"P(A|B) = \frac{P(B|A)P(A)}{P(B)}", "x": 75, "y": 128, "color": "#1e3a8a"}},
                    ],
                }
            ],
        }
    )

    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return payload

    monkeypatch.setattr(explain_api, "post_omniroute_chat", fake_chat)
    resp = client.post("/api/v1/explain/agent", json={"prompt": "Write Bayes theorem on the board"})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["steps"][0]["tool_calls"][1]["tool"] == "write_math"
    assert r"\frac" in data["steps"][0]["tool_calls"][1]["args"]["latex"]


def test_onenote_lecture_plan_route_generates_dynamic_chapters(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    captured_prompts: list[str] = []

    async def fake_chat(_sys: str, user: str, **_k: Any) -> str:
        captured_prompts.append(user)
        return json.dumps(
            {
                "chapters": [
                    {
                        "chapter_number": i + 1,
                        "title": f"Eigenvalue Insight {i + 1}",
                        "estimated_minutes": 6,
                        "focus_objective": f"Derive property {i + 1}",
                        "prompt": f"Write derivation and worked matrix example {i + 1}",
                    }
                    for i in range(10)
                ]
            }
        )

    monkeypatch.setattr(explain_api, "post_omniroute_chat", fake_chat)
    resp = client.post(
        "/api/v1/explain/lecture/plan",
        json={
            "topic": "Eigenvalues and Eigenvectors",
            "target_minutes": 60,
            "chapter_count": 10,
            "completed_titles": ["Linear Transformations Intro"],
        },
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["total_estimated_minutes"] == 60
    assert len(data["chapters"]) == 10
    assert data["chapters"][0]["chapter_number"] == 2
    assert "Linear Transformations Intro" in captured_prompts[0]


def test_onenote_lecture_plan_returns_503_when_model_down(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    async def down(*_a: Any, **_k: Any) -> str:
        raise RuntimeError("offline")

    monkeypatch.setattr(explain_api, "post_omniroute_chat", down)
    resp = client.post("/api/v1/explain/lecture/plan", json={"topic": "Gradient Descent"})
    assert resp.status_code == 503
