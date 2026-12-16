"""Teaching styles, opt-in lesson logging, and the training tools (quality scorer, dataset builder)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from backend.app.explainer.board_agent import BoardAgentRequest, build_agent_user_prompt, run_board_agent
from backend.app.explainer.teaching_styles import DEFAULT_STYLE, STYLES, get_style
from backend.app.main import app
from backend.training.build_sft_dataset import build, to_chat_record
from backend.training.lesson_quality import score_lesson

SEED = Path(__file__).resolve().parents[1] / "training" / "data" / "seed_lessons.jsonl"


def _seed() -> list[dict[str, Any]]:
    return [json.loads(line) for line in SEED.read_text(encoding="utf-8").splitlines() if line.strip()]


def test_each_style_changes_the_user_prompt() -> None:
    prompts = {slug: build_agent_user_prompt(BoardAgentRequest(prompt="Explain limits", teaching_style=slug)) for slug in STYLES}
    assert len(set(prompts.values())) == len(STYLES)
    assert "Exam coach" in prompts["exam"]
    assert "Q:" in prompts["socratic"]


def test_unknown_style_falls_back_to_the_default() -> None:
    assert get_style("does-not-exist").slug == DEFAULT_STYLE
    assert get_style(None).slug == DEFAULT_STYLE
    prompt = build_agent_user_prompt(BoardAgentRequest(prompt="Explain limits", teaching_style="nope"))
    assert STYLES[DEFAULT_STYLE].name in prompt


def test_styles_endpoint_lists_every_style_without_prompts() -> None:
    with TestClient(app) as client:
        res = client.get("/api/v1/explain/styles")
    assert res.status_code == 200
    data = res.json()
    assert data["default"] == DEFAULT_STYLE
    assert {s["slug"] for s in data["styles"]} == set(STYLES)
    assert all("prompt" not in s and s["voice"] for s in data["styles"])


@pytest.mark.asyncio
async def test_lesson_log_is_written_only_when_enabled(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    lesson = _seed()[0]["lesson"]

    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return json.dumps(lesson)

    log = tmp_path / "lessons.jsonl"
    monkeypatch.delenv("EDUAI_LESSON_LOG", raising=False)
    await run_board_agent(BoardAgentRequest(prompt="Solve 2x + 3 = 11"), ask_chat=fake_chat)
    assert not log.exists()

    monkeypatch.setenv("EDUAI_LESSON_LOG", str(log))
    await run_board_agent(BoardAgentRequest(prompt="Solve 2x + 3 = 11", teaching_style="exam"), ask_chat=fake_chat)
    rows = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()]
    assert len(rows) == 1
    assert rows[0]["teaching_style"] == "exam"
    assert set(rows[0]) == {"ts", "prompt", "level", "teaching_style", "lecture_mode", "reply"}


def test_every_seed_lesson_passes_the_quality_checks() -> None:
    for ex in _seed():
        quality = score_lesson(ex["lesson"], ex["teaching_style"])
        assert quality.passed, (ex["prompt"], quality.problems)
        assert quality.score == 1.0


def test_quality_scorer_explains_failures() -> None:
    assert not score_lesson("not json").passed
    bad = {"steps": [{"say": "hi", "write": {"type": "banner", "text": "x"}}]}
    quality = score_lesson(bad)
    assert not quality.passed
    assert any("unknown block type" in p for p in quality.problems)
    no_practice = _seed()[0]["lesson"]  # a patient-style lesson has no "Practice" subheading
    assert not score_lesson(no_practice, "exam").style_markers_ok


def test_dataset_builder_rejects_bad_lessons_and_uses_runtime_prompts() -> None:
    examples = _seed() + [{"prompt": "x", "lesson": {"steps": []}}, {"prompt": "y"}]
    train, held_out, rejected = build(examples, eval_fraction=0.2, seed=1)
    assert len(train) + len(held_out) == 5
    assert len(rejected) == 2
    record = to_chat_record(_seed()[1])
    roles = [m["role"] for m in record["messages"]]
    assert roles == ["system", "user", "assistant"]
    assert "Teaching style: Exam coach" in record["messages"][1]["content"]
    assert json.loads(record["messages"][2]["content"])["steps"]
