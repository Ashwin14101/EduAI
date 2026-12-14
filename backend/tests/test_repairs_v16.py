"""Unit tests verifying v16 repairs: config defaults, avatar studio caching, roadmap DAG generation, and parallel tutor board + SVG output."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from backend.app.core import avatar_studio
from backend.app.core.config import settings
from backend.app.engine.lecture_conductor import BoardDiagramResponse
from backend.app.main import app


def test_config_defaults_and_non_hardcoded_tavus() -> None:
    assert settings.OMNIROUTE_CHAT_MODEL == "antigravity/gemini-3-flash"
    assert settings.OMNIROUTE_FAST_MODEL == "gh/gpt-4o"
    assert settings.OMNIROUTE_REASONING_MODEL == "gh/gpt-4.1"
    assert settings.OMNIROUTE_IMAGE_MODEL == "antigravity/gemini-3.1-flash-image"
    assert settings.TAVUS_REPLICA_ID == ""
    assert settings.TAVUS_PERSONA_ID == ""


def test_avatar_studio_caches_live_portrait_and_falls_back_to_svg(
    monkeypatch: Any,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(avatar_studio, "PORTRAIT_CACHE_DIR", tmp_path)

    calls = {"count": 0}

    async def fake_img(*_args: Any, **_kwargs: Any) -> dict[str, Any]:
        calls["count"] += 1
        return {"image_data_url": "data:image/png;base64,ZmFrZV9wbmdfaGVyZQ=="}

    monkeypatch.setattr(avatar_studio, "generate_omniroute_image", fake_img)

    first = asyncio.run(
        avatar_studio.get_or_create_portrait(
            "unit_test_host",
            "studio portrait",
            "Unit Host",
            "AI Coach",
        )
    )
    assert first["source"] == "omniroute_live"
    assert first["cached"] is False
    assert first["portrait_url"].startswith("data:image/png;base64,")
    assert calls["count"] == 1

    second = asyncio.run(
        avatar_studio.get_or_create_portrait(
            "unit_test_host",
            "studio portrait",
            "Unit Host",
            "AI Coach",
        )
    )
    assert second["source"] == "disk_cache"
    assert second["cached"] is True
    assert second["portrait_url"] == first["portrait_url"]
    assert calls["count"] == 1

    async def broken_img(*_args: Any, **_kwargs: Any) -> dict[str, Any]:
        raise RuntimeError("image gateway unavailable")

    monkeypatch.setattr(avatar_studio, "generate_omniroute_image", broken_img)
    fallback = asyncio.run(
        avatar_studio.get_or_create_portrait(
            "unit_test_host",
            "studio portrait",
            "Unit Host",
            "AI Coach",
            force_refresh=True,
        )
    )
    assert fallback["source"] == "svg_studio_fallback"
    assert fallback["portrait_url"].startswith("data:image/svg+xml;utf8,")
    assert fallback["avatar_palette"]["rim_hex"].startswith("#")


def test_personas_portrait_endpoint_returns_distinct_fallback(
    monkeypatch: Any,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(avatar_studio, "PORTRAIT_CACHE_DIR", tmp_path)

    async def broken_img(*_args: Any, **_kwargs: Any) -> dict[str, Any]:
        raise RuntimeError("offline")

    monkeypatch.setattr(avatar_studio, "generate_omniroute_image", broken_img)

    with TestClient(app) as client:
        res = client.post(
            "/api/v1/personas/portrait",
            json={
                "persona_slug": "intuition_storyteller",
                "topic": "Neural Networks",
                "force_refresh": True,
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["portrait_url"].startswith("data:image/svg+xml;utf8,")
        assert isinstance(body["avatar_palette"], dict)


def test_roadmap_generate_handles_string_hours_and_returns_list_topo_order(
    monkeypatch: Any,
) -> None:
    cache_path = (
        Path(__file__).resolve().parents[1] / "data" / "cache" / "custom_roadmaps.json"
    )
    prior_raw = cache_path.read_text(encoding="utf-8") if cache_path.exists() else None

    async def fake_chat(*_args: Any, **_kwargs: Any) -> str:
        return json.dumps(
            {
                "title": "Test GPU Compiler Path",
                "skills": [
                    {
                        "id": 1,
                        "name": "LLVM IR Basics",
                        "difficulty": "beginner",
                        "description": "SSA form and CFG analysis",
                        "estimated_hours": "6 hours",
                        "prerequisites_json": [],
                    },
                    {
                        "id": 2,
                        "name": "Loop Scheduling",
                        "difficulty": "intermediate",
                        "description": "Polyhedral tiling and fusion",
                        "estimated_hours": "8.5",
                        "prerequisites_json": [1, 99],
                    },
                    {
                        "id": 3,
                        "name": "PTX Codegen",
                        "difficulty": "advanced",
                        "description": "Warp-level register allocation",
                        "estimated_hours": 10,
                        "prerequisites_json": [1, 2],
                    },
                ],
            }
        )

    monkeypatch.setattr("backend.app.api.knowledge.post_omniroute_chat", fake_chat)

    try:
        with TestClient(app) as client:
            res = client.post(
                "/api/v1/knowledge/roadmaps/generate",
                json={"goal": "Test GPU Compiler Path"},
            )
            assert res.status_code == 200
            data = res.json()
            roadmap = data["roadmap"]
            assert isinstance(roadmap["topological_order"], list)
            assert roadmap["topological_order"] == [1, 2, 3]
            assert len(roadmap["skills"]) == 3
            assert roadmap["skills"][0]["description"] == "SSA form and CFG analysis"
            assert roadmap["skills"][1]["estimated_hours"] == 8
    finally:
        if prior_raw is None:
            cache_path.unlink(missing_ok=True)
        else:
            cache_path.write_text(prior_raw, encoding="utf-8")


def test_tutor_ask_returns_parallel_board_svg_and_structured_steps(
    monkeypatch: Any,
) -> None:
    async def fake_chat(*_args: Any, **_kwargs: Any) -> str:
        return json.dumps(
            {
                "answer_title": "Chain Rule in Backprop",
                "explanation": "Gradients multiply cleanly backward along computational graphs.",
                "key_formula_latex": r"\frac{\partial L}{\partial x} = \frac{\partial L}{\partial y}\cdot\frac{\partial y}{\partial x}",
                "line_by_line": [
                    {
                        "line_number": 1,
                        "content": "1. Intuition: Measure how nudging x shifts final loss L.",
                        "what_is_what": "Upstream gradient times local slope",
                        "spoken_line": "First, think of sensitivity flowing backward.",
                        "highlight_token": "x",
                        "visual_tag": "intuition",
                        "symbol_glossary": [
                            {
                                "symbol": "L",
                                "meaning": "Scalar training error",
                            }
                        ],
                    },
                    {
                        "line_number": 2,
                        "content": "2. Formula: dL/dx = (dL/dy) * (dy/dx).",
                        "what_is_what": "Local Jacobian product",
                        "spoken_line": "Multiply downstream sensitivity by local derivative.",
                        "highlight_token": "dL/dy",
                        "visual_tag": "formula",
                    },
                    {
                        "line_number": 3,
                        "content": "3. Tiny Example: x=2 -> y=3x=6 -> L=y^2=36, dL/dx=12*3=36.",
                        "what_is_what": "Numeric substitution check",
                        "spoken_line": "With x equals 2, the gradient evaluates to 36.",
                        "highlight_token": "36",
                        "visual_tag": "example",
                    },
                ],
                "steps": [
                    "1. Intuition",
                    "2. Formula",
                    "3. Tiny Example",
                ],
                "recommended_canvas": "chalkboard",
                "practice_prompt": "Compute dL/dx when y = 4x.",
            }
        )

    async def fake_svg(*_args: Any, **_kwargs: Any) -> BoardDiagramResponse:
        return BoardDiagramResponse(
            svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 220"><text x="20" y="40">Chain Rule</text></svg>',
            source="test_mock",
        )

    monkeypatch.setattr("backend.app.api.tutor.post_omniroute_chat", fake_chat)
    monkeypatch.setattr("backend.app.api.tutor.generate_board_diagram_svg", fake_svg)

    with TestClient(app) as client:
        res = client.post(
            "/api/v1/tutor/ask",
            json={"question": "Explain Backpropagation Chain Rule"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["source"] == "omniroute_live"
        assert body["board_svg"].startswith("<svg")
        assert len(body["line_by_line"]) == 3
        assert body["line_by_line"][0]["symbol_glossary"][0]["symbol"] == "L"
