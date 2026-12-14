"""Teaching-block layout: the model says what to write, the board decides where it goes."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from backend.app.explainer import board_agent
from backend.app.explainer.board_agent import BoardAgentRequest, run_board_agent, stream_board_agent
from backend.app.explainer.board_layout import BOARD_W, START_Y, place_block, strip_decoration


def _flow(blocks: list[dict[str, Any]]) -> list[Any]:
    """Place blocks one after another the way the agent does."""
    placed = []
    cursor = START_Y
    for block in blocks:
        result = place_block(block, cursor)
        if result is None:
            continue
        placed.append(result)
        cursor = result.bottom
    return placed


def test_heading_is_underlined_and_starts_at_the_top() -> None:
    placed = place_block({"type": "heading", "text": "Solving quadratics"}, START_Y)
    assert placed is not None
    tools = [c["tool"] for c in placed.calls]
    assert tools == ["write_text", "draw_shape"]
    assert placed.calls[0]["args"]["y"] == START_Y
    assert placed.calls[1]["args"]["shape"] == "line"


def test_blocks_flow_down_without_overlapping() -> None:
    placed = _flow(
        [
            {"type": "heading", "text": "Gradient descent"},
            {"type": "point", "text": "Walk downhill one small step at a time"},
            {"type": "math", "latex": r"\theta_{t+1}=\theta_t-\eta\nabla J(\theta_t)"},
            {"type": "note", "text": "eta is the step size"},
            {"type": "answer", "latex": r"\theta^*=\arg\min J"},
        ]
    )
    assert len(placed) == 5
    for above, below in zip(placed, placed[1:], strict=False):
        assert below.top >= above.bottom, "a block starts before the previous one ends"


def test_answer_is_boxed_in_green() -> None:
    placed = place_block({"type": "answer", "latex": "x=3"}, START_Y)
    assert placed is not None
    rect = [c for c in placed.calls if c["tool"] == "draw_shape"][0]["args"]
    assert rect["shape"] == "rect"
    assert rect["color"] == "#15803d"


def test_answer_in_words_is_also_boxed() -> None:
    placed = place_block({"type": "answer", "text": "The roots are 2 and 3"}, START_Y)
    assert placed is not None
    assert [c["tool"] for c in placed.calls] == ["write_text", "draw_shape"]


def test_flow_diagram_draws_boxes_labels_and_arrows() -> None:
    placed = place_block({"type": "flow", "labels": ["Input", "Hidden layer", "Output"]}, START_Y)
    assert placed is not None
    tools = [c["tool"] for c in placed.calls]
    assert tools.count("draw_shape") == 3
    assert tools.count("write_text") == 3
    assert tools.count("draw_arrow") == 2
    assert placed.right <= 1500


def test_flow_needs_at_least_two_labels() -> None:
    assert place_block({"type": "flow", "labels": ["Only one"]}, START_Y) is None


def test_invalid_latex_degrades_to_a_readable_note_instead_of_vanishing() -> None:
    placed = place_block({"type": "math", "latex": r"\frac{a}{b +"}, START_Y, sanitize_latex=lambda _s: None)
    assert placed is not None
    assert placed.calls[0]["tool"] == "write_note"


def test_plot_block_reserves_room_and_defers_sampling() -> None:
    placed = place_block({"type": "plot", "expression_latex": "x^2", "x_min": -2, "x_max": 2}, START_Y)
    assert placed is not None
    assert placed.calls == []
    assert placed.plot is not None
    assert placed.plot_box is not None
    assert placed.bottom - placed.top > 300


def test_emojis_are_removed() -> None:
    assert strip_decoration("Great job \U0001f389 done") == "Great job done"
    placed = place_block({"type": "point", "text": "Remember this \U0001f4a1"}, START_Y)
    assert placed is not None
    assert "\U0001f4a1" not in placed.calls[0]["args"]["text"]


def test_unknown_block_with_text_is_kept_as_a_note() -> None:
    placed = place_block({"type": "mystery", "text": "still useful"}, START_Y)
    assert placed is not None
    assert placed.calls[0]["tool"] == "write_note"


block_strategy = st.one_of(
    st.fixed_dictionaries({"type": st.just("heading"), "text": st.text(min_size=1, max_size=120)}),
    st.fixed_dictionaries({"type": st.just("point"), "text": st.text(min_size=1, max_size=400)}),
    st.fixed_dictionaries({"type": st.just("note"), "text": st.text(min_size=1, max_size=400)}),
    st.fixed_dictionaries({"type": st.just("math"), "latex": st.sampled_from([r"x^{2}+1=0", r"\frac{a}{b}", r"\sum_{i=1}^{n} i", "x=3"])}),
    st.fixed_dictionaries({"type": st.just("answer"), "latex": st.just("x=3")}),
    st.fixed_dictionaries({"type": st.just("flow"), "labels": st.lists(st.text(min_size=1, max_size=40), min_size=2, max_size=8)}),
    st.fixed_dictionaries({"type": st.just("divider")}),
)


@settings(max_examples=60, suppress_health_check=[HealthCheck.too_slow], deadline=None)
@given(st.lists(block_strategy, min_size=1, max_size=18))
def test_property_blocks_never_overlap_and_stay_on_the_sheet(blocks: list[dict[str, Any]]) -> None:
    placed = _flow(blocks)
    for above, below in zip(placed, placed[1:], strict=False):
        assert below.top >= above.bottom
    for p in placed:
        assert p.top >= START_Y - 1
        for call in p.calls:
            for key in ("x", "x1", "x2"):
                if key in call["args"]:
                    assert 0 <= call["args"][key] <= BOARD_W
            for key in ("y", "y1", "y2"):
                if key in call["args"]:
                    assert call["args"][key] >= 0


# ---- end to end through the agent ------------------------------------------------------------


def _lesson(steps: list[dict[str, Any]], **extra: Any) -> str:
    return json.dumps({"plan": "understand it", "steps": steps, "summary": "taught it", "next_subtopic": "", **extra})


QUAD = [
    {"say": "Let's solve this together.", "write": {"type": "heading", "text": "Solve x^2 - 5x + 6 = 0"}},
    {"say": "Here is the equation as given.", "write": {"type": "math", "latex": "x^{2}-5x+6=0"}},
    {"say": "Factor it.", "write": {"type": "math", "latex": "(x-2)(x-3)=0"}},
    {"say": "So the roots are two and three.", "write": {"type": "answer", "latex": "x=2 \\text{ or } x=3"}},
    {"say": "Here is the curve.", "write": {"type": "plot", "expression_latex": "x^{2}-5x+6", "x_min": -1, "x_max": 6, "label": "y = x^2 - 5x + 6"}},
]


@pytest.mark.asyncio
async def test_agent_places_a_lesson_one_beat_per_block_with_its_own_narration() -> None:
    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return _lesson(QUAD)

    resp = await run_board_agent(BoardAgentRequest(prompt="Solve x^2-5x+6=0"), ask_chat=fake_chat)
    assert len(resp.steps) == 5
    assert all(s.narration for s in resp.steps), "every beat keeps the teacher's own explanation"
    assert [s.step_number for s in resp.steps] == [1, 2, 3, 4, 5]

    ys = []
    for step in resp.steps[:4]:
        first = step.tool_calls[0].args
        ys.append(first.get("y"))
    assert ys == sorted(ys) and len(set(ys)) == 4, f"blocks must flow downward, got {ys}"
    assert any(c.tool == "draw_path" and len(c.args["points"]) >= 10 for c in resp.steps[4].tool_calls)
    assert resp.cursor_y > max(ys)


@pytest.mark.asyncio
async def test_consecutive_equivalent_math_lines_are_marked_verified() -> None:
    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return _lesson(QUAD[:3])

    resp = await run_board_agent(BoardAgentRequest(prompt="Solve x^2-5x+6=0"), ask_chat=fake_chat)
    factored = resp.steps[2].tool_calls[0].args
    assert factored.get("status") == "verified"


@pytest.mark.asyncio
async def test_a_step_listing_several_blocks_is_split_and_only_the_first_speaks() -> None:
    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return _lesson(
            [{"say": "Two ideas together.", "write": [{"type": "heading", "text": "Ideas"}, {"type": "point", "text": "First idea"}]}]
        )

    resp = await run_board_agent(BoardAgentRequest(prompt="ideas"), ask_chat=fake_chat)
    assert len(resp.steps) == 2
    assert resp.steps[0].narration == "Two ideas together."
    assert resp.steps[1].narration == ""


@pytest.mark.asyncio
async def test_unusable_first_reply_is_retried_once() -> None:
    calls: list[str] = []

    async def fake_chat(_system: str, user: str, **_k: Any) -> str:
        calls.append(user)
        return "not json at all" if len(calls) == 1 else _lesson(QUAD[:2])

    resp = await run_board_agent(BoardAgentRequest(prompt="Solve it"), ask_chat=fake_chat)
    assert len(calls) == 2
    assert "previous reply could not be used" in calls[1]
    assert len(resp.steps) == 2


@pytest.mark.asyncio
async def test_two_unusable_replies_raise_a_clear_error() -> None:
    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return "still nothing useful"

    with pytest.raises(ValueError):
        await run_board_agent(BoardAgentRequest(prompt="Solve it"), ask_chat=fake_chat)


@pytest.mark.asyncio
async def test_new_writing_starts_below_what_is_already_on_the_board() -> None:
    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return _lesson([{"say": "More.", "write": {"type": "heading", "text": "Next part"}}])

    existing = [{"id": "a", "kind": "text", "label": "Earlier", "bounds": {"left": 76, "top": 96, "right": 400, "bottom": 900}}]
    resp = await run_board_agent(BoardAgentRequest(prompt="continue", board_items=existing), ask_chat=fake_chat)
    assert resp.steps[0].tool_calls[0].args["y"] > 900


@pytest.mark.asyncio
async def test_streaming_emits_lesson_steps_as_they_complete(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = _lesson(QUAD[:4])
    chunks = [payload[i : i + 37] for i in range(0, len(payload), 37)]

    async def fake_stream(*_a: Any, **_k: Any) -> AsyncIterator[str]:
        for chunk in chunks:
            yield chunk

    monkeypatch.setattr(board_agent, "stream_omniroute_chat", fake_stream)
    events = [e async for e in stream_board_agent(BoardAgentRequest(prompt="Solve x^2-5x+6=0"))]
    step_events = [e for e in events if e.startswith("event: step")]
    assert len(step_events) == 4
    assert events[-1].startswith("event: done")
    done = json.loads(events[-1].split("data: ", 1)[1])
    assert done["total_steps"] == 4
    assert done["cursor_y"] > 96
