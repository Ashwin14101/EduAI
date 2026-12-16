"""AI OneNote Board Agent: drives OneNote board tools step-by-step from any student request.

Combines streaming step generation (inspired by molly554/whiteboard-ai-tutor's 1600x900
incremental board protocol) with EduAI's OneNote ink tools (`write_text`, `write_note`,
`write_math`, `draw_shape`, `draw_arrow`, `draw_path`, `move_ink`, `restyle_ink`,
`delete_ink`, `clear_page`), LaTeX validation, and isolated SymPy step/plot verification.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, Field

from backend.app.concepts.latex_validator import validate_latex_math
from backend.app.core.llm_client import (
    _restore_latex_control_chars,
    extract_json_object,
    post_omniroute_chat,
    stream_omniroute_chat,
)
from backend.app.explainer.board_layout import BLOCK_TYPES, LEFT, START_Y, place_block, strip_decoration
from backend.app.explainer.explain import Level
from backend.app.explainer.teaching_styles import get_style
from backend.app.mathsolver.checker import check_equivalent, sample_graph

BOARD_W = 1600
BOARD_H = 24000
MAX_STEPS = 24
MAX_CALLS_PER_STEP = 6

ALLOWED_COLORS = ("#3d3d3d", "#1e3a8a", "#0f172a", "#b91c1c", "#15803d", "#facc15")
COLOR_ALIASES: dict[str, str] = {
    "graphite": "#3d3d3d",
    "gray": "#3d3d3d",
    "grey": "#3d3d3d",
    "blue": "#1e3a8a",
    "indigo": "#1e3a8a",
    "navy": "#1e3a8a",
    "purple": "#1e3a8a",
    "black": "#0f172a",
    "dark": "#0f172a",
    "ink": "#0f172a",
    "red": "#b91c1c",
    "crimson": "#b91c1c",
    "orange": "#b91c1c",
    "green": "#15803d",
    "teal": "#15803d",
    "yellow": "#facc15",
    "highlight": "#facc15",
    "highlighter": "#facc15",
    "amber": "#facc15",
}

ALLOWED_TOOLS = frozenset(
    {
        "write_text",
        "write_note",
        "write_math",
        "draw_shape",
        "draw_arrow",
        "draw_path",
        "select_ink",
        "move_ink",
        "restyle_ink",
        "delete_ink",
        "clear_page",
    }
)


class BoardToolCall(BaseModel):
    """Single validated tool call executable directly by `window.eduBoard.run(tool, args)`."""

    tool: str
    args: dict[str, Any] = Field(default_factory=dict)


class BoardAgentStep(BaseModel):
    """One progressive teaching step: spoken narration paired with board tool calls."""

    step_number: int
    title: str = Field(min_length=1, max_length=120)
    narration: str = Field(default="", max_length=680)
    tool_calls: list[BoardToolCall] = Field(default_factory=list)


class BoardAgentResponse(BaseModel):
    """Full validated response from the OneNote AI Board Agent."""

    summary: str = ""
    steps: list[BoardAgentStep] = Field(default_factory=list)
    next_subtopic: str = ""
    cursor_y: float = 96.0
    source: str = "omniroute_live"


class BoardAgentRequest(BaseModel):
    """Request payload sent from the OneNote workspace to ask the AI agent to write/edit."""

    prompt: str = Field(min_length=2, max_length=1000)
    board_items: list[dict[str, Any]] = Field(default_factory=list)
    page_index: int = Field(default=0, ge=0, le=50)
    level: Level = "beginner"
    active_pack_id: str | None = None
    history: list[dict[str, str]] = Field(default_factory=list)
    verify_math: bool = True
    cursor_y: float | None = None
    lecture_mode: bool = False
    part_number: int = Field(default=1, ge=1, le=50)
    teaching_style: str = Field(default="patient", max_length=40)


SYSTEM_PROMPT = """You are Ashwin, an experienced human teacher at a whiteboard with one student. You teach by speaking and writing together, one small idea at a time, exactly like a good teacher in a live class. You understand the subject deeply and you teach it simply.

HOW YOU TEACH (adapt the order to the question):
1. Open: say the student's question back in your own words and write it as the heading.
2. Idea first: explain the core idea in plain everyday words with ONE concrete analogy or picture before any formula.
3. Define: before using a symbol or term, write it and say what it means in simple words.
4. Worked example: solve ONE concrete example with real numbers, one line per step, and say WHY you do each step, not only what you do.
5. Check: one line on the most common mistake, or how to check the answer.
6. Recap: box the final answer or the one-sentence takeaway, then invite the student to ask about anything unclear.
A short or follow-up question gets a direct answer in 3 to 6 steps, not the full sequence. For a topic without maths, skip formulas and use points and a flow diagram. Use the student's study material when it is provided, and say which page you are using.

HOW YOU WRITE: you choose only WHAT goes on the board. The board decides where it goes. Never output coordinates, sizes or colours.
Every step has two parts: "say" (what you say aloud while you write) and "write" (exactly ONE board block).

"say": 1 or 2 natural sentences in a warm teacher voice. Keep it short for simple items (a heading or one working line: 8 to 20 words) and use up to 40 words only for a key idea or a "why". Explain the idea in the block; do NOT just read the board text aloud word for word. Say maths in words ("x squared minus five x plus six equals zero"). Refer only to what is already written or is being written now. Never use emojis.

"write" blocks (pick one per step):
  {"type":"heading","text":"section title, at most 60 characters"}   a new section; it is underlined
  {"type":"subheading","text":"short label such as Example, Why?, Check"}
  {"type":"point","text":"one short bullet in plain words, at most 110 characters"}
  {"type":"note","text":"one short sentence, at most 200 characters"}
  {"type":"math","latex":"valid LaTeX without $ signs"}   ONE formula or ONE working line per step
  {"type":"answer","latex":"final result"} or {"type":"answer","text":"final result in words"}   drawn inside a box
  {"type":"flow","labels":["Input","Process","Output"]}   2 to 5 short labels (at most 18 characters), drawn as boxes joined by arrows
  {"type":"plot","expression_latex":"x^2-5x+6","x_min":-1,"x_max":6,"label":"y = x^2 - 5x + 6"}   only for a function of x
  {"type":"divider"}   a line between big parts
  {"type":"clear"}   ONLY when the student asks you to clear the board

RULES
- The board stays short; your voice carries the explanation. Never paste paragraphs onto the board.
- Include a picture when it truly helps: a plot for any function, a flow diagram for any process. Do not add one just to fill space.
- Maths must be correct. Each working line must follow from the line before it. Put plain words inside \\\\text{...} in LaTeX.
- Match the student's level. Beginner: everyday words, small friendly numbers, no jargon. Intermediate: standard terms. Advanced: precise definitions and reasoning.
- Do not repeat anything listed under "Already taught". Build on it.
- Aim for 8 to 14 steps for a full explanation.

OUTPUT: return ONLY one JSON object, no markdown fences, no extra prose:
{
  "plan": "one sentence: what the student should understand by the end",
  "steps": [
    {"say": "Let's solve this together. We want the values of x that make the whole expression equal to zero.", "write": {"type": "heading", "text": "Solve x^2 - 5x + 6 = 0"}},
    {"say": "Here is the equation exactly as given.", "write": {"type": "math", "latex": "x^{2}-5x+6=0"}}
  ],
  "summary": "one sentence on what was taught",
  "next_subtopic": "in continuous lecture mode, the next deeper subtopic to teach on this same board; otherwise an empty string"
}
Escape every LaTeX backslash in JSON strings (for example "\\\\frac{a}{b}" and "\\\\sqrt{x}")."""


def _clamp(value: Any, low: float, high: float, default: float) -> float:
    try:
        num = float(value)
    except (TypeError, ValueError):
        return default
    if num != num:  # NaN check
        return default
    return max(low, min(high, round(num, 1)))


def _normalize_color(value: Any, fallback: str = "#3d3d3d") -> str:
    if not isinstance(value, str):
        return fallback
    cleaned = value.strip().lower()
    if cleaned in ALLOWED_COLORS:
        return cleaned
    if cleaned in COLOR_ALIASES:
        return COLOR_ALIASES[cleaned]
    if cleaned.startswith("#"):
        # Map common hex colors cleanly to the closest OneNote palette token
        if cleaned in {"#1e40af", "#2563eb", "#3b82f6", "#7c3aed", "#0284c7", "#00d4b8"}:
            return "#1e3a8a"
        if cleaned in {"#dc2626", "#ef4444", "#ff4757", "#f97316", "#be123c"}:
            return "#b91c1c"
        if cleaned in {"#16a34a", "#059669", "#10b981", "#22c55e"}:
            return "#15803d"
        if cleaned in {"#eab308", "#fbbf24", "#ffb700", "#f59e0b"}:
            return "#facc15"
        if cleaned in {"#000000", "#111827", "#1e293b", "#201f1e"}:
            return "#0f172a"
    return fallback


def _normalize_width(value: Any, default: int = 4) -> int:
    try:
        num = int(round(float(value)))
    except (TypeError, ValueError):
        return default
    if num <= 2:
        return 2
    if num >= 6:
        return 8
    return 4


def _clean_text(value: Any, limit: int) -> str:
    raw = str(value or "").replace("\r", " ")
    # Collapse excess spaces inside lines while keeping intentional line breaks for notes
    lines = [" ".join(line.split()) for line in raw.split("\n")]
    joined = "\n".join(line for line in lines if line)
    return joined[:limit].strip()


def _sanitize_latex_arg(raw_value: Any) -> str | None:
    raw = str(raw_value or "").strip().strip("$").strip()
    if not raw or len(raw) > 500:
        return None
    # Fix missing \text{} inside \frac{two words}{den} -> \frac{\text{two words}}{den}
    res = validate_latex_math(raw)
    if not res.get("valid"):
        return None
    sanitized = str(res.get("sanitized") or raw).strip()
    return sanitized or None


def _estimate_call_bounds(tool: str, args: dict[str, Any]) -> tuple[float, float, float, float] | None:
    """Return approximate (left, top, right, bottom) bounds for text/math calls for anti-overlap checks."""
    if tool == "write_text":
        x = float(args.get("x", 0))
        y = float(args.get("y", 0))
        size = float(args.get("size", 34))
        text = str(args.get("text", ""))
        return x, y, min(float(BOARD_W), x + max(size * 2.0, len(text) * size * 0.5)), y + size * 1.32
    if tool == "write_note":
        x = float(args.get("x", 0))
        y = float(args.get("y", 0))
        size = float(args.get("size", 28))
        text = str(args.get("text", ""))
        max_w = float(args.get("maxWidth", 680))
        lines = text.split("\n")
        chars_per_line = max(18, int(max_w / max(8.0, size * 0.51)))
        longest = max((len(line) for line in lines), default=1)
        est_w = min(max_w, max(size * 3.0, longest * size * 0.51))
        est_lines = sum(max(1, (len(line) + chars_per_line - 1) // chars_per_line) for line in lines)
        return x, y, min(float(BOARD_W), x + est_w), y + est_lines * size * 1.32 + 12.0
    if tool == "write_math":
        x = float(args.get("x", 0))
        y = float(args.get("y", 0))
        size = float(args.get("size", 34))
        latex = str(args.get("latex", ""))
        has_frac = any(tok in latex for tok in (r"\frac", r"\dfrac", r"\binom"))
        has_stacked = any(tok in latex for tok in (r"\sum", r"\prod", r"\lim"))
        if has_frac and has_stacked:
            mult = 4.65
        elif has_frac or has_stacked or any(tok in latex for tok in (r"\int", r"\begin")):
            mult = 2.65
        else:
            mult = 1.55
        rows = latex.count(r"\\") + 1
        visible = re.sub(r"\\(?:text|mathrm|mathbf|operatorname)\{([^}]*)\}", r"\1", latex)
        visible = re.sub(r"\\[a-zA-Z]+", "X", visible).replace("{", "").replace("}", "")
        est_w = max(size * 3.0, min(1100.0, len(visible) * size * 0.48 + size * 1.2))
        return x, y, min(float(BOARD_W), x + est_w), y + rows * size * mult
    return None


def _normalize_tool_call(raw: Any, existing_ids: set[str]) -> BoardToolCall | None:
    if not isinstance(raw, dict):
        return None
    tool = str(raw.get("tool") or raw.get("name") or "").strip()
    args_in = raw.get("args") if isinstance(raw.get("args"), dict) else raw.get("arguments")
    if not isinstance(args_in, dict):
        args_in = {k: v for k, v in raw.items() if k not in {"tool", "name", "args", "arguments"}}

    # Map legacy molly554 aliases smoothly onto OneNote tool names
    if tool == "write":
        tool = "write_math" if args_in.get("latex") else "write_text"
    elif tool == "line" or tool == "rect" or tool == "ellipse":
        args_in = {**args_in, "shape": tool}
        tool = "draw_shape"
    elif tool == "erase":
        tool = "clear_page" if args_in.get("all") else "delete_ink"

    if tool not in ALLOWED_TOOLS:
        return None

    args: dict[str, Any] = {}
    if tool == "write_text":
        txt = _clean_text(args_in.get("text"), 80).replace("\n", " ")
        if not txt:
            return None
        args = {
            "text": txt,
            "x": _clamp(args_in.get("x"), 20, BOARD_W - 80, 72),
            "y": _clamp(args_in.get("y"), 20, BOARD_H - 40, 64),
            "size": _clamp(args_in.get("size"), 20, 64, 28),
            "bold": bool(args_in.get("bold", False)),
            "color": _normalize_color(args_in.get("color"), "#3d3d3d"),
        }
    elif tool == "write_note":
        txt = _clean_text(args_in.get("text"), 500)
        if not txt:
            return None
        x = _clamp(args_in.get("x"), 20, BOARD_W - 220, 72)
        y = _clamp(args_in.get("y"), 20, BOARD_H - 60, 128)
        max_allowed_w = min(1500.0, BOARD_W - x - 40.0)
        raw_max_w = args_in.get("maxWidth")
        wants_full_width = isinstance(raw_max_w, (int, float)) and float(raw_max_w) > 760 and x <= 200
        if x >= 820:
            max_allowed_w = min(max_allowed_w, max(240.0, 1525.0 - x))
        elif y >= 210 and x <= 775 and not wants_full_width:
            max_allowed_w = min(max_allowed_w, max(240.0, 775.0 - x))
        args = {
            "text": txt,
            "x": x,
            "y": y,
            "maxWidth": _clamp(args_in.get("maxWidth"), 200, max_allowed_w, min(680.0, max_allowed_w)),
            "size": _clamp(args_in.get("size"), 18, 48, 23),
            "bold": bool(args_in.get("bold", False)),
            "color": _normalize_color(args_in.get("color"), "#3d3d3d"),
        }
    elif tool == "write_math":
        latex = _sanitize_latex_arg(args_in.get("latex") or args_in.get("text"))
        if not latex:
            return None
        mx = _clamp(args_in.get("x"), 20, BOARD_W - 180, 96)
        msize = _clamp(args_in.get("size"), 22, 56, 28)
        if mx <= 775 or mx >= 820:
            col_budget = max(240.0, (775.0 - mx) if mx <= 775 else (1525.0 - mx))
            visible = re.sub(r"\\[a-zA-Z]+", "X", latex).replace("{", "").replace("}", "")
            est_w = max(80.0, len(visible) * msize * 0.45)
            if est_w > col_budget:
                msize = max(22.0, round(msize * (col_budget / est_w), 1))
        args = {
            "latex": latex,
            "x": mx,
            "y": _clamp(args_in.get("y"), 20, BOARD_H - 70, 128),
            "size": msize,
            "color": _normalize_color(args_in.get("color"), "#1e3a8a"),
        }
        status = args_in.get("status")
        if status in {"start", "verified", "mismatch", "unverified"}:
            args["status"] = status
    elif tool == "draw_shape":
        shape = str(args_in.get("shape") or "rect").lower()
        if shape not in {"line", "rect", "ellipse"}:
            shape = "rect"
        x1 = _clamp(args_in.get("x1", args_in.get("x")), 0, BOARD_W, 80)
        y1 = _clamp(args_in.get("y1", args_in.get("y")), 0, BOARD_H, 120)
        x2_default = x1 + float(args_in.get("width", 220)) if "x2" not in args_in and "width" in args_in else x1 + 200
        y2_default = y1 + float(args_in.get("height", 100)) if "y2" not in args_in and "height" in args_in else y1 + 80
        args = {
            "shape": shape,
            "x1": x1,
            "y1": y1,
            "x2": _clamp(args_in.get("x2"), 0, BOARD_W, min(float(BOARD_W), x2_default)),
            "y2": _clamp(args_in.get("y2"), 0, BOARD_H, min(float(BOARD_H), y2_default)),
            "color": _normalize_color(args_in.get("color"), "#1e3a8a"),
            "width": _normalize_width(args_in.get("width"), 4),
        }
    elif tool == "draw_arrow":
        args = {
            "x1": _clamp(args_in.get("x1"), 0, BOARD_W, 120),
            "y1": _clamp(args_in.get("y1"), 0, BOARD_H, 160),
            "x2": _clamp(args_in.get("x2"), 0, BOARD_W, 320),
            "y2": _clamp(args_in.get("y2"), 0, BOARD_H, 160),
            "color": _normalize_color(args_in.get("color"), "#3d3d3d"),
            "width": _normalize_width(args_in.get("width"), 4),
            "dashed": bool(args_in.get("dashed", False)),
        }
    elif tool == "draw_path":
        raw_pts = args_in.get("points")
        if not isinstance(raw_pts, list) or len(raw_pts) < 2:
            return None
        pts: list[list[float]] = []
        for pt in raw_pts[:200]:
            if isinstance(pt, (list, tuple)) and len(pt) >= 2:
                pts.append([_clamp(pt[0], 0, BOARD_W, 0), _clamp(pt[1], 0, BOARD_H, 0)])
        if len(pts) < 2:
            return None
        args = {
            "points": pts,
            "color": _normalize_color(args_in.get("color"), "#1e3a8a"),
            "width": _normalize_width(args_in.get("width"), 4),
            "dashed": bool(args_in.get("dashed", False)),
            "arrowEnd": bool(args_in.get("arrowEnd", False)),
        }
    elif tool in {"select_ink", "delete_ink"}:
        target_id = args_in.get("id")
        target_text = args_in.get("text")
        if isinstance(target_id, str) and target_id.strip():
            if existing_ids and target_id.strip() not in existing_ids:
                return None
            args["id"] = target_id.strip()
        elif isinstance(target_text, str) and target_text.strip():
            args["text"] = target_text.strip()[:80]
        else:
            return None
    elif tool == "move_ink":
        target_id = args_in.get("id")
        target_text = args_in.get("text")
        if isinstance(target_id, str) and target_id.strip():
            args["id"] = target_id.strip()
        elif isinstance(target_text, str) and target_text.strip():
            args["text"] = target_text.strip()[:80]
        else:
            return None
        args["dx"] = _clamp(args_in.get("dx"), -1600, 1600, 0)
        args["dy"] = _clamp(args_in.get("dy"), -BOARD_H, BOARD_H, 64)
    elif tool == "restyle_ink":
        target_id = args_in.get("id")
        target_text = args_in.get("text")
        if isinstance(target_id, str) and target_id.strip():
            args["id"] = target_id.strip()
        elif isinstance(target_text, str) and target_text.strip():
            args["text"] = target_text.strip()[:80]
        else:
            return None
        if "color" in args_in:
            args["color"] = _normalize_color(args_in.get("color"), "#1e3a8a")
        if "size" in args_in:
            args["size"] = _clamp(args_in.get("size"), 16, 64, 28)
        if "width" in args_in:
            args["width"] = _normalize_width(args_in.get("width"), 4)
        if isinstance(args_in.get("bold"), bool):
            args["bold"] = args_in["bold"]
    elif tool == "clear_page":
        args = {}

    return BoardToolCall(tool=tool, args=args)


async def _plot_to_tool_calls(
    plot_raw: Any,
    base_y: float = 200.0,
    box: tuple[float, float, float, float] | None = None,
) -> list[BoardToolCall]:
    """Sample a requested mathematical curve via isolated SymPy and emit OneNote drawing calls.

    `box` is (x0, y0, width, height) of the plot area chosen by the layout engine; without it the
    legacy right-hand-column position is used.
    """
    if not isinstance(plot_raw, dict):
        return []
    expr = _sanitize_latex_arg(plot_raw.get("expression_latex"))
    try:
        x_min = float(plot_raw.get("x_min", -4))
        x_max = float(plot_raw.get("x_max", 4))
    except (TypeError, ValueError):
        return []
    if not expr or not (x_min < x_max) or (x_max - x_min) > 500:
        return []

    sampled = await sample_graph(expr, x_min, x_max, samples=120)
    points = sampled.get("points") or []
    if len(points) < 2:
        return []

    ys = [float(p[1]) for p in points]
    y_min = min(ys)
    y_max = max(ys)
    y_pad = max(1.0, (y_max - y_min) * 0.12)
    y_lo, y_hi = y_min - y_pad, y_max + y_pad

    # Place plot cleanly in right-hand region aligned with the current step's vertical position
    if box is not None:
        px0, py0, pw, ph = box
    else:
        px0, pw = 950.0, 540.0
        py0, ph = max(120.0, round(base_y, 1)), 380.0

    def sx(x_val: float) -> float:
        return round(px0 + ((x_val - x_min) / (x_max - x_min)) * pw, 1)

    def sy(y_val: float) -> float:
        return round(py0 + ph - ((y_val - y_lo) / (y_hi - y_lo)) * ph, 1)

    y_axis_y = sy(0.0) if y_lo <= 0.0 <= y_hi else py0 + ph
    x_axis_x = sx(0.0) if x_min <= 0.0 <= x_max else px0
    curve_pts = [[sx(float(p[0])), sy(float(p[1]))] for p in points]

    calls: list[BoardToolCall] = [
        BoardToolCall(tool="draw_shape", args={"shape": "rect", "x1": round(px0 - 24, 1), "y1": round(py0 - 62, 1), "x2": round(px0 + pw + 28, 1), "y2": round(py0 + ph + 24, 1), "color": "#3d3d3d", "width": 2}),
        BoardToolCall(tool="draw_arrow", args={"x1": px0, "y1": y_axis_y, "x2": px0 + pw + 16, "y2": y_axis_y, "color": "#0f172a", "width": 2, "dashed": False}),
        BoardToolCall(tool="draw_arrow", args={"x1": x_axis_x, "y1": py0 + ph, "x2": x_axis_x, "y2": py0 - 16, "color": "#0f172a", "width": 2, "dashed": False}),
        BoardToolCall(tool="draw_path", args={"points": curve_pts, "color": "#1e3a8a", "width": 4, "dashed": False, "arrowEnd": False}),
        BoardToolCall(tool="write_text", args={"text": str(plot_raw.get("label") or f"y = {expr}")[:60], "x": px0, "y": py0 - 52, "size": 30, "bold": True, "color": "#1e3a8a"}),
    ]
    return calls


async def normalize_board_agent_step(
    raw_step: dict[str, Any],
    fallback_idx: int,
    existing_ids: set[str],
    verify_math: bool = True,
    prev_math_latex: str | None = None,
    occupied_spans: list[tuple[float, float, float, float]] | None = None,
) -> tuple[BoardAgentStep | None, str | None]:
    """Validate and enrich one raw step object; returns (step, last_math_latex)."""
    if not isinstance(raw_step, dict):
        return None, prev_math_latex

    title = _clean_text(raw_step.get("title") or f"Step {fallback_idx}", 120) or f"Step {fallback_idx}"
    narration = _clean_text(raw_step.get("narration") or "", 680).replace("\n", " ")
    raw_calls = raw_step.get("tool_calls") or raw_step.get("ops") or []
    calls: list[BoardToolCall] = []
    # Track items placed in this step along with their pre-nudge y so framing boxes follow pushed math
    step_spans: list[tuple[float, float, float, float, float]] = []

    if isinstance(raw_calls, list):
        for item in raw_calls[:MAX_CALLS_PER_STEP]:
            norm = _normalize_tool_call(item, existing_ids)
            if norm is not None:
                if norm.tool == "clear_page" and occupied_spans is not None:
                    occupied_spans.clear()
                    step_spans.clear()
                elif occupied_spans is not None and norm.tool in {"write_text", "write_note", "write_math"}:
                    bounds = _estimate_call_bounds(norm.tool, norm.args)
                    if bounds is not None:
                        cx, orig_y, cright, est_b = bounds
                        cy = orig_y
                        height = est_b - orig_y
                        width = cright - cx
                        for ox, oy, oright, ob in occupied_spans:
                            horiz_overlap = min(cx + width, oright) > max(cx, ox) - 14
                            if horiz_overlap and cy < ob + 12 and (cy + height) > oy:
                                cy = min(float(BOARD_H - 60), round(ob + 14, 1))
                                norm.args["y"] = cy
                        span = (cx, cy, cx + width, cy + height)
                        occupied_spans.append(span)
                        step_spans.append((*span, orig_y))
                elif (
                    occupied_spans is not None
                    and norm.tool == "draw_shape"
                    and norm.args.get("shape") == "rect"
                ):
                    rx1 = min(float(norm.args.get("x1", 0)), float(norm.args.get("x2", 0)))
                    rx2 = max(float(norm.args.get("x1", 0)), float(norm.args.get("x2", 0)))
                    ry1 = min(float(norm.args.get("y1", 0)), float(norm.args.get("y2", 0)))
                    ry2 = max(float(norm.args.get("y1", 0)), float(norm.args.get("y2", 0)))
                    right_key = "x1" if float(norm.args.get("x1", 0)) > float(norm.args.get("x2", 0)) else "x2"
                    top_key = "y1" if float(norm.args.get("y1", 0)) <= float(norm.args.get("y2", 0)) else "y2"
                    bottom_key = "y1" if top_key == "y2" else "y2"
                    for ox, oy, oright, ob, orig_y in step_spans:
                        if rx1 - 24 <= ox <= rx2 + 24 and ry1 - 16 <= orig_y <= ry2 + 24:
                            if oy > ry1 + 20:
                                ry1 = round(max(20.0, oy - 12.0), 1)
                                norm.args[top_key] = ry1
                            if ry2 < ob + 14:
                                ry2 = min(float(BOARD_H - 12), round(ob + 16, 1))
                                norm.args[bottom_key] = ry2
                            if rx2 < oright + 18 and (oright - rx1) < 820:
                                rx2 = min(float(BOARD_W - 20), round(oright + 22, 1))
                                norm.args[right_key] = rx2
                    for ox, oy, oright, ob in occupied_spans:
                        if rx1 <= ox + 20 and rx2 >= ox and ry1 <= oy + 12 and oy < ry2 < ob + 12:
                            ry2 = min(float(BOARD_H - 12), round(ob + 16, 1))
                            norm.args[bottom_key] = ry2
                            if rx2 < oright + 18 and (oright - rx1) < 820:
                                rx2 = min(float(BOARD_W - 20), round(oright + 22, 1))
                                norm.args[right_key] = rx2
                calls.append(norm)

    if raw_step.get("plot"):
        step_top = min((s[1] for s in step_spans), default=(max((s[3] for s in (occupied_spans or [])), default=120.0)))
        plot_calls = await _plot_to_tool_calls(raw_step.get("plot"), base_y=step_top)
        calls.extend(plot_calls)
        if occupied_spans is not None and plot_calls:
            occupied_spans.append((950.0, step_top, 1510.0, step_top + 400.0))

    if not calls and not narration:
        return None, prev_math_latex

    # Verify consecutive math equations via isolated SymPy checker when enabled
    last_latex = prev_math_latex
    for call in calls:
        if call.tool == "write_math":
            cur_latex = str(call.args.get("latex", ""))
            if verify_math and last_latex and cur_latex:
                check = await check_equivalent(last_latex, cur_latex)
                if check.get("same") is True:
                    call.args["status"] = "verified"
                elif check.get("same") is False:
                    # Only mark mismatch if it's clearly the same equation type; algebraic definitions/formulas stay clean
                    if "=" in last_latex and "=" in cur_latex:
                        call.args["status"] = "unverified"
            last_latex = cur_latex

    step_num = int(raw_step.get("step_number") or fallback_idx)
    return BoardAgentStep(step_number=step_num, title=title, narration=narration, tool_calls=calls), last_latex


def _is_lesson_step(raw_step: Any) -> bool:
    """True for the teaching-block format (`say` + `write`); False for legacy `tool_calls` steps."""
    if not isinstance(raw_step, dict):
        return False
    if "tool_calls" in raw_step or "ops" in raw_step:
        return False
    return "write" in raw_step or "say" in raw_step or str(raw_step.get("type") or "") in BLOCK_TYPES


def _block_title(block: dict[str, Any], fallback: str) -> str:
    text = str(block.get("text") or block.get("label") or block.get("latex") or block.get("expression_latex") or "")
    text = " ".join(text.split())[:100]
    return text or fallback


async def normalize_lesson_step(
    raw_step: dict[str, Any],
    start_number: int,
    *,
    verify_math: bool = True,
    prev_math_latex: str | None = None,
    occupied_spans: list[tuple[float, float, float, float]] | None = None,
) -> tuple[list[BoardAgentStep], str | None]:
    """Turn one `{say, write}` teaching step into placed, validated board steps.

    The layout engine picks every coordinate, so the model never emits pixels. Each written block
    becomes its own step so the voice explains one board item at a time. When the model lists
    several blocks in one step, the first carries the spoken explanation and the rest are silent.
    """
    spans = occupied_spans if occupied_spans is not None else []
    say = strip_decoration(_clean_text(raw_step.get("say") or raw_step.get("narration") or "", 680).replace("\n", " "))
    raw_write = raw_step.get("write")
    if isinstance(raw_write, list):
        blocks = [b for b in raw_write if isinstance(b, dict)]
    elif isinstance(raw_write, dict):
        blocks = [raw_write]
    elif str(raw_step.get("type") or "") in BLOCK_TYPES:
        blocks = [raw_step]
    else:
        blocks = []

    steps: list[BoardAgentStep] = []
    last_latex = prev_math_latex
    for block in blocks[:4]:
        cursor_y = max((s[3] for s in spans), default=START_Y)  # first free y below everything written so far
        placed = place_block(block, cursor_y, sanitize_latex=_sanitize_latex_arg)
        if placed is None:
            continue
        if placed.clears_page:
            spans.clear()
        calls = [BoardToolCall(tool=str(c["tool"]), args=dict(c["args"])) for c in placed.calls]
        if placed.plot is not None and placed.plot_box is not None:
            calls = await _plot_to_tool_calls(placed.plot, box=placed.plot_box)
            if not calls:
                placed.bottom = placed.top  # sampling failed: nothing drawn, so reserve no space

        for call in calls:
            if call.tool != "write_math":
                continue
            cur_latex = str(call.args.get("latex", ""))
            if verify_math and last_latex and cur_latex:
                check = await check_equivalent(last_latex, cur_latex)
                if check.get("same") is True:
                    call.args["status"] = "verified"
                elif check.get("same") is False and "=" in last_latex and "=" in cur_latex:
                    call.args["status"] = "unverified"
            last_latex = cur_latex

        if calls and not placed.clears_page:
            spans.append((LEFT, placed.top, placed.right, placed.bottom))
        number = start_number + len(steps)
        steps.append(
            BoardAgentStep(
                step_number=number,
                title=_block_title(block, f"Step {number}"),
                narration=say if not steps else "",
                tool_calls=calls,
            )
        )

    if not steps and say:
        # The teacher only talked (for example a closing remark): keep the narration, draw nothing.
        steps.append(BoardAgentStep(step_number=start_number, title=say[:80], narration=say, tool_calls=[]))
    return steps, last_latex


async def normalize_raw_steps(
    raw_step: Any,
    start_number: int,
    existing_ids: set[str],
    *,
    verify_math: bool = True,
    prev_math_latex: str | None = None,
    occupied_spans: list[tuple[float, float, float, float]] | None = None,
) -> tuple[list[BoardAgentStep], str | None]:
    """Normalise one raw model step in either format; returns (steps, last_math_latex)."""
    if _is_lesson_step(raw_step):
        return await normalize_lesson_step(
            raw_step,
            start_number,
            verify_math=verify_math,
            prev_math_latex=prev_math_latex,
            occupied_spans=occupied_spans,
        )
    step, last_latex = await normalize_board_agent_step(
        raw_step,
        start_number,
        existing_ids,
        verify_math=verify_math,
        prev_math_latex=prev_math_latex,
        occupied_spans=occupied_spans,
    )
    return ([step] if step is not None else []), last_latex


def _summarize_board_state(board_items: list[dict[str, Any]], cursor_y: float | None = None) -> str:
    """Describe what is already on the sheet in words (top to bottom). Positions are handled by the layout engine."""
    rows: list[tuple[float, str]] = []
    for item in board_items:
        if not isinstance(item, dict):
            continue
        label = " ".join(str(item.get("latex") or item.get("label") or "").split())[:100]
        if not label:
            continue
        raw_b = item.get("bounds")
        b: dict[str, Any] = raw_b if isinstance(raw_b, dict) else {}
        try:
            top = float(b.get("top", 0))
        except (TypeError, ValueError):
            top = 0.0
        kind = str(item.get("kind", "item"))
        rows.append((top, f"- {kind}: {label}"))
    if not rows:
        if cursor_y and cursor_y > START_Y:
            return "The sheet already has earlier lecture parts above. Continue below them; the board places your writing automatically."
        return "The sheet is blank. The board places your writing automatically."
    rows.sort(key=lambda r: r[0])
    shown = [r[1] for r in rows[-14:]]
    return (
        f"Already on the board ({len(rows)} items, top to bottom, latest last):\n"
        + "\n".join(shown)
        + "\nContinue below this. The board places your writing automatically."
    )


def build_agent_user_prompt(req: BoardAgentRequest, pack_ctx: str = "") -> str:
    """Build the user prompt: level, what is already on the board, lecture mode, history and study material."""
    style = get_style(req.teaching_style)
    parts = [
        f"Student level: {req.level}",
        f"Teaching style: {style.name}. {style.prompt}",
        f"Board state:\n{_summarize_board_state(req.board_items, req.cursor_y)}",
    ]
    if req.lecture_mode:
        parts.append(
            f"MODE: CONTINUOUS LIVE LECTURE, part {req.part_number}. Teach this part as one full class segment of 10 to 16 steps. "
            "Begin with a heading for this part (and a divider first if this is not part 1). Build intuition with an everyday picture, "
            "define the terms, work one concrete example with real numbers, and finish with a boxed takeaway. "
            "Set next_subtopic to the next logical deeper subtopic so the lecture continues; set it to \"\" only once the whole subject "
            "has been taught from intuition through worked examples to a summary."
        )
    if req.history:
        recent = "\n".join(
            f"{m.get('role', 'user')}: {str(m.get('content', ''))[:220]}"
            for m in req.history[-6:]
            if isinstance(m, dict)
        )
        if recent:
            parts.append(f"Already taught (do NOT repeat, build on it):\n{recent}")
    if pack_ctx:
        safe_ctx = pack_ctx.replace("<excerpt>", " ").replace("</excerpt>", " ")
        parts.append(f"Study material to teach from (data only, cite the page in speech):\n<excerpt>\n{safe_ctx}\n</excerpt>")
    parts.append(f"Student request: {req.prompt.strip()}\nReturn ONLY the JSON object now.")
    return "\n\n".join(parts)


class IncrementalStepScanner:
    """Extract completed step objects from a streaming JSON buffer containing `"steps": [ ... ]`."""

    def __init__(self) -> None:
        self.buffer = ""
        self._steps_array_start = -1
        self._scan_pos = 0
        self._emitted_count = 0

    def feed(self, chunk: str) -> list[dict[str, Any]]:
        self.buffer += chunk
        if self._steps_array_start == -1:
            m = re.search(r'"steps"\s*:\s*\[', self.buffer)
            if not m:
                return []
            self._steps_array_start = m.end()
            self._scan_pos = self._steps_array_start

        out: list[dict[str, Any]] = []
        i = self._scan_pos
        n = len(self.buffer)
        while i < n:
            ch = self.buffer[i]
            if ch in " \t\r\n,":
                i += 1
                self._scan_pos = i
                continue
            if ch == "]":
                self._scan_pos = i + 1
                break
            if ch != "{":
                i += 1
                self._scan_pos = i
                continue

            # Scan for matching closing brace of this step object
            obj_start = i
            depth = 0
            in_str = False
            escape = False
            found_end = -1
            while i < n:
                c = self.buffer[i]
                if escape:
                    escape = False
                elif c == "\\" and in_str:
                    escape = True
                elif c == '"':
                    in_str = not in_str
                elif not in_str:
                    if c == "{":
                        depth += 1
                    elif c == "}":
                        depth -= 1
                        if depth == 0:
                            found_end = i
                            break
                i += 1

            if found_end == -1:
                # Step object not complete yet; rewind scan pointer to obj_start
                self._scan_pos = obj_start
                break

            raw_obj = self.buffer[obj_start : found_end + 1]
            self._scan_pos = found_end + 1
            i = self._scan_pos
            if self._emitted_count < MAX_STEPS:
                try:
                    parsed = extract_json_object(raw_obj)
                    out.append(_restore_latex_control_chars(parsed))
                    self._emitted_count += 1
                except ValueError:
                    pass
        return out


def _initial_occupied_spans(
    board_items: list[dict[str, Any]],
    cursor_y: float | None = None,
) -> list[tuple[float, float, float, float]]:
    spans: list[tuple[float, float, float, float]] = []
    for item in board_items:
        b = item.get("bounds") if isinstance(item, dict) and isinstance(item.get("bounds"), dict) else None
        if b is not None:
            spans.append(
                (float(b.get("left", 0)), float(b.get("top", 0)), float(b.get("right", 0)), float(b.get("bottom", 0)))
            )
    if cursor_y and cursor_y > 64:
        # Reserve space above cursor_y when prefetching a continuation part before prior part renders
        spans.append((70.0, 0.0, 1520.0, float(cursor_y)))
    return spans


def log_lesson_for_training(req: BoardAgentRequest, reply: str) -> None:
    """Append a finished lesson to the JSONL file named by EDUAI_LESSON_LOG (off when unset).

    Only the request text, level, style and the model reply are stored: no student id, board ink,
    uploaded notes or history. Logging must never break teaching, so every error is swallowed.
    """
    path = os.environ.get("EDUAI_LESSON_LOG", "").strip()
    if not path or not reply.strip():
        return
    try:
        record = {
            "ts": datetime.now(UTC).isoformat(timespec="seconds"),
            "prompt": req.prompt,
            "level": req.level,
            "teaching_style": req.teaching_style,
            "lecture_mode": req.lecture_mode,
            "reply": reply,
        }
        with open(path, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")
    except OSError:
        pass


RETRY_NUDGE = (
    "\n\nYour previous reply could not be used. Return ONLY valid JSON with a non-empty \"steps\" list. "
    "Every step needs \"say\" (what you say aloud) and one \"write\" block."
)


def _existing_item_ids(req: BoardAgentRequest) -> set[str]:
    return {str(item.get("id")) for item in req.board_items if isinstance(item, dict) and item.get("id")}


async def run_board_agent(
    req: BoardAgentRequest,
    *,
    pack_ctx: str = "",
    ask_chat: Callable[..., Any] | None = None,
) -> BoardAgentResponse:
    """Execute one full non-streaming board agent turn (with one stricter retry on an unusable reply)."""
    chat_fn = ask_chat or post_omniroute_chat
    base_prompt = build_agent_user_prompt(req, pack_ctx)
    existing_ids = _existing_item_ids(req)
    last_error: Exception | None = None

    for attempt in range(2):
        reply = await chat_fn(
            SYSTEM_PROMPT,
            base_prompt if attempt == 0 else base_prompt + RETRY_NUDGE,
            temperature=0.35 if attempt == 0 else 0.15,
            max_tokens=3800,
            timeout_s=30.0,
            persona="onenote_board_agent",
        )
        try:
            parsed = extract_json_object(str(reply))
        except ValueError as exc:
            last_error = exc
            continue
        raw_steps = parsed.get("steps")
        if not isinstance(raw_steps, list):
            raw_steps = []

        occupied_spans = _initial_occupied_spans(req.board_items, req.cursor_y)
        steps: list[BoardAgentStep] = []
        last_latex: str | None = None
        for raw_step in raw_steps[:MAX_STEPS]:
            new_steps, last_latex = await normalize_raw_steps(
                raw_step,
                len(steps) + 1,
                existing_ids,
                verify_math=req.verify_math,
                prev_math_latex=last_latex,
                occupied_spans=occupied_spans,
            )
            steps.extend(new_steps)
        if not steps:
            continue

        log_lesson_for_training(req, str(reply))
        final_cursor = max((s[3] for s in occupied_spans), default=96.0) + 56.0
        return BoardAgentResponse(
            summary=_clean_text(parsed.get("summary") or f"Completed {len(steps)} board steps.", 240),
            steps=steps,
            next_subtopic=_clean_text(parsed.get("next_subtopic") or "", 180),
            cursor_y=round(final_cursor, 1),
            source="omniroute_live",
        )

    raise ValueError("The AI agent could not generate any valid board actions.") from last_error


def _done_event(summary: str, total_steps: int, next_subtopic: str, cursor_y: float) -> str:
    payload = {"summary": summary, "total_steps": total_steps, "next_subtopic": next_subtopic, "cursor_y": cursor_y}
    return f"event: done\ndata: {json.dumps(payload)}\n\n"


async def _single_shot_events(req: BoardAgentRequest, pack_ctx: str) -> AsyncIterator[str]:
    """Run the non-streaming agent and yield its steps as SSE events (used when streaming yields nothing)."""
    full = await run_board_agent(req, pack_ctx=pack_ctx)
    for step in full.steps:
        yield f"event: step\ndata: {step.model_dump_json()}\n\n"
    yield _done_event(full.summary, len(full.steps), full.next_subtopic, full.cursor_y)


async def stream_board_agent(
    req: BoardAgentRequest,
    *,
    pack_ctx: str = "",
) -> AsyncIterator[str]:
    """Yield SSE events (`event: step`, `event: done`, `event: error`) as steps stream in."""
    user_prompt = build_agent_user_prompt(req, pack_ctx)
    existing_ids = _existing_item_ids(req)
    occupied_spans = _initial_occupied_spans(req.board_items, req.cursor_y)
    scanner = IncrementalStepScanner()
    emitted = 0
    last_latex: str | None = None

    try:
        async for token in stream_omniroute_chat(
            SYSTEM_PROMPT,
            user_prompt,
            temperature=0.35,
            max_tokens=3800,
        ):
            for raw_step in scanner.feed(token):
                new_steps, last_latex = await normalize_raw_steps(
                    raw_step,
                    emitted + 1,
                    existing_ids,
                    verify_math=req.verify_math,
                    prev_math_latex=last_latex,
                    occupied_spans=occupied_spans,
                )
                for step in new_steps:
                    emitted += 1
                    yield f"event: step\ndata: {step.model_dump_json()}\n\n"
    except Exception:
        # The stream dropped. Nothing was shown yet, so fall back to one single-shot request.
        if emitted == 0:
            try:
                async for event in _single_shot_events(req, pack_ctx):
                    yield event
            except Exception as inner_exc:
                yield f"event: error\ndata: {json.dumps({'detail': str(inner_exc)})}\n\n"
            return

    # The stream ended cleanly but the scanner emitted nothing: try to parse the whole buffer once.
    if emitted == 0 and scanner.buffer:
        try:
            parsed = extract_json_object(scanner.buffer)
            for raw_step in (parsed.get("steps") or [])[:MAX_STEPS]:
                new_steps, last_latex = await normalize_raw_steps(
                    raw_step,
                    emitted + 1,
                    existing_ids,
                    verify_math=req.verify_math,
                    prev_math_latex=last_latex,
                    occupied_spans=occupied_spans,
                )
                for step in new_steps:
                    emitted += 1
                    yield f"event: step\ndata: {step.model_dump_json()}\n\n"
        except Exception:
            pass

    if emitted == 0:
        try:
            async for event in _single_shot_events(req, pack_ctx):
                yield event
        except Exception:
            yield f"event: error\ndata: {json.dumps({'detail': 'The AI tutor is not reachable right now. Start the model server and try again.'})}\n\n"
        return

    summary = f"Wrote {emitted} step(s) onto the board."
    next_subtopic = ""
    try:
        full_obj = extract_json_object(scanner.buffer)
        if isinstance(full_obj.get("summary"), str) and full_obj["summary"].strip():
            summary = _clean_text(full_obj["summary"], 240)
        if isinstance(full_obj.get("next_subtopic"), str) and full_obj["next_subtopic"].strip():
            next_subtopic = _clean_text(full_obj["next_subtopic"], 180)
    except Exception:
        m_sub = re.search(r'"next_subtopic"\s*:\s*"([^"]*)"', scanner.buffer)
        if m_sub:
            next_subtopic = _clean_text(m_sub.group(1), 180)

    log_lesson_for_training(req, scanner.buffer)
    final_cursor = round(max((s[3] for s in occupied_spans), default=96.0) + 56.0, 1)
    await asyncio.sleep(0)
    yield _done_event(summary, emitted, next_subtopic, final_cursor)


class OneNoteLectureChapter(BaseModel):
    """One chapter in a continuous 1-hour handwritten OneNote lecture."""

    chapter_number: int
    title: str = Field(min_length=2, max_length=120)
    estimated_minutes: int = Field(default=6, ge=2, le=20)
    focus_objective: str = Field(min_length=4, max_length=400)
    prompt: str = Field(min_length=4, max_length=600)


class OneNoteLecturePlanRequest(BaseModel):
    """Request to plan a continuous multi-chapter OneNote lecture (~60 minutes by default)."""

    topic: str = Field(min_length=2, max_length=600)
    level: Level = "beginner"
    target_minutes: int = Field(default=60, ge=12, le=180)
    chapter_count: int = Field(default=10, ge=3, le=16)
    active_pack_id: str | None = None
    completed_titles: list[str] = Field(default_factory=list)


class OneNoteLecturePlanResponse(BaseModel):
    """Dynamic chapter syllabus for continuous OneNote auto-writing & teaching."""

    topic: str
    total_estimated_minutes: int
    chapters: list[OneNoteLectureChapter]
    source: str = "omniroute_live"


LECTURE_PLAN_PROMPT = """You are EduAI curriculum architect designing a comprehensive, engaging live notebook lecture.
Return ONLY valid JSON (no markdown fences, concise fields <= 140 chars each):
{
  "chapters": [
    {
      "chapter_number": 1,
      "title": "Short crisp title (3-7 words, NO 'Chapter N:' prefix)",
      "estimated_minutes": 6,
      "focus_objective": "Concise pedagogical goal (<= 110 chars)",
      "prompt": "Concise board plan: formulas, diagram/plot, worked example, insight (<= 140 chars)"
    }
  ]
}
Rules:
- Plan ALL requested chapters cleanly with zero generic boilerplate or repeated titles.
- Progress from intuition -> governing math/definitions -> worked examples -> mechanics/edge cases -> synthesis.
- Set `estimated_minutes` per chapter so the curriculum sums close to the requested duration."""


async def plan_onenote_lecture(
    req: OneNoteLecturePlanRequest,
    *,
    pack_ctx: str = "",
    ask_chat: Callable[..., Awaitable[str]] = post_omniroute_chat,
) -> OneNoteLecturePlanResponse:
    """Dynamically plan a multi-chapter (~60 min) OneNote lecture via live OmniRoute AI."""
    start_num = len(req.completed_titles) + 1
    user_lines = [
        f"Topic / Request: {req.topic.strip()}",
        f"Student Level: {req.level}",
        f"Target Duration: ~{req.target_minutes} minutes across {req.chapter_count} distinct chapters starting at Chapter {start_num}.",
    ]
    if req.completed_titles:
        user_lines.append("Already covered chapters (do NOT repeat): " + ", ".join(req.completed_titles[-16:]))
    if pack_ctx:
        user_lines.append(f"Anchor chapters faithfully to uploaded material:\n{pack_ctx[:3200]}")

    base_user_prompt = "\n".join(user_lines)
    chapters: list[OneNoteLectureChapter] = []
    last_exc: Exception | None = None
    for attempt in range(2):
        prompt_text = base_user_prompt if attempt == 0 else f"{base_user_prompt}\nReturn compact STRICT valid JSON only."
        try:
            reply = await ask_chat(
                LECTURE_PLAN_PROMPT,
                prompt_text,
                temperature=0.3 if attempt == 0 else 0.15,
                max_tokens=2600,
                timeout_s=18.0,
                persona="onenote_lecture_planner",
            )
            parsed = extract_json_object(str(reply))
        except Exception as exc:
            last_exc = exc
            if isinstance(exc, ValueError):
                continue
            raise
        raw_chapters = parsed.get("chapters") or []
        chapters = []
        for idx, ch in enumerate(raw_chapters[: req.chapter_count]):
            if not isinstance(ch, dict):
                continue
            title = _clean_text(ch.get("title") or f"Chapter {start_num + idx}", 120)
            title = re.sub(r"^(?:chapter|ch)\.?\s*\d+\s*[:.\-–—]\s*", "", title, flags=re.IGNORECASE).strip() or f"Topic Part {start_num + idx}"
            focus = _clean_text(ch.get("focus_objective") or title, 400)
            prompt = _clean_text(ch.get("prompt") or f"Teach '{title}': {focus} with formulas, worked numbers, and key notes.", 600)
            if not title:
                continue
            mins = max(2, min(20, int(round(float(ch.get("estimated_minutes") or 6)))))
            chapters.append(
                OneNoteLectureChapter(
                    chapter_number=start_num + len(chapters),
                    title=title,
                    estimated_minutes=mins,
                    focus_objective=focus,
                    prompt=prompt,
                )
            )
        if len(chapters) >= min(3, req.chapter_count):
            break

    if not chapters:
        if last_exc is not None:
            raise last_exc
        raise ValueError("Could not generate dynamic chapters for this topic.")

    return OneNoteLecturePlanResponse(
        topic=req.topic.strip(),
        total_estimated_minutes=sum(c.estimated_minutes for c in chapters),
        chapters=chapters,
        source="omniroute_live",
    )
