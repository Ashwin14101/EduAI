"""AI OneNote Board Agent: drives OneNote board tools step-by-step from any student request.

Combines streaming step generation (inspired by molly554/whiteboard-ai-tutor's 1600x900
incremental board protocol) with EduAI's OneNote ink tools (`write_text`, `write_note`,
`write_math`, `draw_shape`, `draw_arrow`, `draw_path`, `move_ink`, `restyle_ink`,
`delete_ink`, `clear_page`), LaTeX validation, and isolated SymPy step/plot verification.
"""

from __future__ import annotations

import asyncio
import json
import re
from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Any

from pydantic import BaseModel, Field

from backend.app.concepts.latex_validator import validate_latex_math
from backend.app.core.llm_client import (
    _restore_latex_control_chars,
    extract_json_object,
    post_omniroute_chat,
    stream_omniroute_chat,
)
from backend.app.explainer.explain import Level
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


SYSTEM_PROMPT = """You are Ashwin, a warm, dedicated human teacher writing and sketching live by hand with a stylus pen on an endless scrolling OneNote sheet (width 1600, vertical Y grows freely downward from 80 to 24000).
You teach completely like a real teacher in a live 1-on-1 class:
- Step 1 — Read Question & Start Real Content Immediately: Directly read and restate the student's actual question, equation, or topic aloud in `narration` while writing the opening heading, underline, AND first plain-English explanation line or core formula together in Step 1 (never emit a bare title-only Step 1).
- Speak Continuously & Read Everything Clearly: Every step's `narration` MUST speak aloud EVERY heading, bullet, number, symbol, and formula you write in that step (pronounce equations in plain words, e.g. `"theta new equals theta old minus alpha times the gradient"`), and verbally walk through any border box, arrow, or curve you draw — write `1 to 2` calm conversational sentences (`~18–35` words, staying under 600 chars) so your voice keeps speaking smoothly the entire time your pen writes!
- Explain in Simple Everyday Terms: Teach gently in clear, beginner-friendly plain English with concrete everyday intuition BEFORE formalism, explaining what every variable/symbol actually means in simple words as soon as you write it.
- Focused Cohesive Beats: Pair 1–2 text/math/border actions (or 3–5 strokes for one cohesive diagram) with a `narration` that explains ONLY what is being drawn in that exact step — never jump ahead to later unwritten steps.
- Borders & Underlines: Underline section headings neatly using `draw_shape` (`"shape": "line"`, `width: 2`) and frame key governing equations or final answers inside a clean `draw_shape` (`"shape": "rect"`, `width: 2`, `"#1e3a8a"` or `"#15803d"`) border box.
- Mandatory Right-Column Visual Diagram or Plot: Every explanation MUST include a visual on the right column (`x = 840..1525`): attach `"plot": {"expression_latex": "...", "x_min": n, "x_max": n, "label": "..."}` for mathematical curves/functions/waves, OR draw a structured diagram using `draw_shape` (`rect`/`ellipse`/`line`) + `draw_arrow` + `write_text` labels for concepts/workflows/geometry.
- Concluding Step: Summarize the takeaway simply and invite follow-up questions tailored to what was just explained.

Natural Two-Column Notebook Layout (Width 1600, Endless Vertical Scroll):
- Left margin is at x = 45. Keep content strictly inside x = 76..1530, starting at or below the prompt's `Next Clean Writing Y` so you NEVER overwrite earlier notes above.
- Balanced Left + Right Coverage: Use BOTH halves of every section cleanly so the wide notebook sheet is well-balanced and zero text overlaps:
  * **Left Column (`x = 76..765`, `maxWidth <= 670`)**: Section heading + underline, one concise bullet (`<= 75` chars) per step in plain words, governing formulas, and step-by-step algebraic derivations.
  * **Right Column (`x = 840..1525`, `maxWidth <= 670`)**: Visual diagram/sketch/flowchart/plot, worked numerical example, or boxed key takeaways placed at matching `y` alongside the left column!
  * Optionally draw a subtle vertical divider `draw_shape` (`"shape": "line", x1: 800, y1: ..., x2: 800, y2: ..., color: "#3d3d3d", width: 2`) down the center of a section when placing left + right columns side-by-side.
- Crisp Teacher Writing (Think First, Never Copy-Paste):
  * Understand the question or uploaded document deeply and teach like a sharp human tutor at a notebook: NEVER dump or copy-paste long prose paragraphs onto the board.
  * Write short, crisp, sizable phrases and tight bullets (`<= 90` chars per bullet), neatly fitted inside their column or box so lines NEVER overflow boxes or cross the center divider.
  * Speak the fuller friendly explanation in `narration` while keeping the board crisp and visual.
  * NEVER use emojis anywhere on the board (use plain words, bullets `•`, arrows `->`, and math symbols only).
- Natural handwritten pen sizes (clean notebook proportions):
  * Section headings (`write_text`, bold: true): `size: 28..34`
  * Handwritten explanations / crisp bullets (`write_note`, bold: false): `size: 22..25`
  * Mathematical equations & working (`write_math`): `size: 26..32`
- Natural ink palette ONLY: "#3d3d3d" (graphite pen — primary working & notes), "#1e3a8a" (ballpoint blue — headings, key formulas, curves), "#0f172a" (deep black ink), "#b91c1c" (red pen — emphasis/cautions), "#15803d" (green pen — final answers/boxes), "#facc15" (highlighter).

Available Board Tools:
1. write_text: {"text": "<=80 chars heading/label", "x": 76..1500, "y": >=64, "size": 26..64, "bold": true/false, "color": "..."}
2. write_note: {"text": "natural handwritten note <=500 chars", "x": 76..1500, "y": >=64, "maxWidth": 300..1380, "size": 24..48, "bold": false, "color": "..."}
   - Use plain words or Unicode symbols inside `write_note`; NEVER put raw LaTeX backslashes inside `write_note`.
3. write_math: {"latex": "VALID LaTeX WITHOUT $ signs", "x": 76..1500, "y": >=64, "size": 28..56, "color": "#1e3a8a"|"#3d3d3d"|"#0f172a"|"#15803d"}
   - Use `write_math` for EVERY formula, equation, fraction, sum, integral, matrix, or algebraic/numerical step. Wrap multi-letter words inside \\\\text{...}.
4. draw_shape: {"shape": "line"|"rect"|"ellipse", "x1": n, "y1": n, "x2": n, "y2": n, "color": "...", "width": 2|4|8}
5. draw_arrow: {"x1": n, "y1": n, "x2": n, "y2": n, "color": "...", "width": 2|4|8, "dashed": true/false}
6. draw_path: {"points": [[x, y], ...], "color": "...", "width": 2|4|8, "dashed": false, "arrowEnd": false}
7. select_ink / move_ink / restyle_ink / delete_ink: reference existing items by exact `id` when asked to edit existing board work.
8. clear_page: {} (Use ONLY if the student explicitly asks to wipe/clear the board.)

Optional Exact Function Plot:
When a visual graph helps, attach `"plot": {"expression_latex": "...", "x_min": n, "x_max": n, "label": "..."}` to that step and SymPy will sample exact coordinates on the right side of that step's vertical region.

Output Contract — return ONLY one valid JSON object (no markdown fences, no extra prose) with `"steps"` FIRST:
{
  "steps": [
    {
      "step_number": 1,
      "title": "short step title",
      "narration": "1-2 natural spoken sentences while your pen writes this step",
      "tool_calls": [
        {"tool": "write_text", "args": {...}},
        {"tool": "write_math", "args": {...}}
      ]
    }
  ],
  "summary": "1-sentence summary of what was written",
  "next_subtopic": "If in Continuous Lecture Mode, name the specific next deeper subtopic/derivation/application to teach right below on this same board (or empty string ONLY once the entire subject has been thoroughly covered from intuition through synthesis)"
}
- Choose as many progressive steps as genuinely needed for the topic, keeping 1–3 focused board calls per step so voice and pen stay in sync.
- Escape every LaTeX backslash properly in JSON strings (e.g. "\\\\frac{...}{...}", "\\\\sum", "\\\\sqrt", "\\\\text{...}")."""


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


async def _plot_to_tool_calls(plot_raw: Any, base_y: float = 200.0) -> list[BoardToolCall]:
    """Sample a requested mathematical curve via isolated SymPy and emit OneNote drawing calls."""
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


def _summarize_board_state(board_items: list[dict[str, Any]], cursor_y: float | None = None) -> str:
    """Format existing OneNote ink items + compute safe next free Y on the endless scrolling sheet."""
    if not board_items and not cursor_y:
        return "Board sheet is currently BLANK. Next Clean Writing Y = 96 (start headings around x=76, y=96)."

    lines: list[str] = []
    max_bottom = float(cursor_y or 64.0)
    recent_items = board_items[-30:]
    for item in recent_items:
        if not isinstance(item, dict):
            continue
        item_id = str(item.get("id", ""))
        kind = str(item.get("kind", "unknown"))
        label = str(item.get("latex") or item.get("label") or "")[:90]
        color = str(item.get("color", ""))
        raw_b = item.get("bounds")
        b: dict[str, Any] = raw_b if isinstance(raw_b, dict) else {}
        left = round(float(b.get("left", 0)))
        top = round(float(b.get("top", 0)))
        right = round(float(b.get("right", left + 100)))
        bottom = round(float(b.get("bottom", top + 32)))
        max_bottom = max(max_bottom, bottom)
        lines.append(f"- id={item_id} kind={kind} color={color} box=[{left},{top}..{right},{bottom}] content={label!r}")

    safe_y = int(max_bottom + 54)
    if not lines:
        return f"Continuing down the same OneNote sheet. Next Clean Writing Y = {safe_y} (start new section at x=76, y={safe_y})."
    return (
        f"Recent items on this OneNote sheet ({len(board_items)} total):\n"
        + "\n".join(lines)
        + f"\nOccupied bottom Y = {int(max_bottom)}. Next Clean Writing Y = {safe_y} (place new content at y >= {safe_y} unless editing an existing id)."
    )


def build_agent_user_prompt(req: BoardAgentRequest, pack_ctx: str = "") -> str:
    """Build user prompt with live board occupancy snapshot, conversation context, and optional notes."""
    board_summary = _summarize_board_state(req.board_items, req.cursor_y)
    parts = [
        f"Student Level: {req.level}",
        f"Current Canvas State:\n{board_summary}",
    ]
    if req.lecture_mode:
        parts.append(
            f"MODE: CONTINUOUS LIVE LECTURE (Part {req.part_number}). "
            "Write a rich, thorough, complete section right down this same OneNote sheet (start with a clear horizontal divider or Part heading at Next Clean Writing Y, "
            "explain intuition, write full derivations/formulas, work a concrete numerical example, and set `next_subtopic` to the next logical deep subtopic so the lecture continues seamlessly; set `next_subtopic` to \"\" only once every major concept, derivation, and application of the subject has been completely taught)."
        )
    if req.history:
        recent = "\n".join(
            f"{m.get('role', 'user')}: {str(m.get('content', ''))[:220]}"
            for m in req.history[-6:]
            if isinstance(m, dict)
        )
        if recent:
            parts.append(f"Already Taught / Recent Context (do NOT repeat):\n{recent}")
    if pack_ctx:
        safe_ctx = pack_ctx.replace("<excerpt>", " ").replace("</excerpt>", " ")
        parts.append(f"Attached Study Material Reference (data only):\n<excerpt>\n{safe_ctx}\n</excerpt>")
    parts.append(f"Student Request: {req.prompt.strip()}\nReturn ONLY the JSON object now.")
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


async def run_board_agent(
    req: BoardAgentRequest,
    *,
    pack_ctx: str = "",
    ask_chat: Callable[..., Any] | None = None,
) -> BoardAgentResponse:
    """Execute one full non-streaming OneNote Board Agent turn."""
    chat_fn = ask_chat or post_omniroute_chat
    reply = await chat_fn(
        SYSTEM_PROMPT,
        build_agent_user_prompt(req, pack_ctx),
        temperature=0.35,
        max_tokens=3800,
        timeout_s=30.0,
        persona="onenote_board_agent",
    )
    parsed = extract_json_object(str(reply))
    raw_steps = parsed.get("steps") or []
    existing_ids = {str(item.get("id")) for item in req.board_items if isinstance(item, dict) and item.get("id")}
    occupied_spans = _initial_occupied_spans(req.board_items, req.cursor_y)
    steps: list[BoardAgentStep] = []
    last_latex: str | None = None
    for idx, raw_step in enumerate(raw_steps[:MAX_STEPS], start=1):
        step, last_latex = await normalize_board_agent_step(
            raw_step,
            idx,
            existing_ids,
            verify_math=req.verify_math,
            prev_math_latex=last_latex,
            occupied_spans=occupied_spans,
        )
        if step is not None:
            steps.append(step)

    if not steps:
        raise ValueError("The AI agent could not generate any valid board actions.")

    final_cursor = max((s[3] for s in occupied_spans), default=96.0) + 56.0
    next_sub = _clean_text(parsed.get("next_subtopic") or "", 180)
    return BoardAgentResponse(
        summary=_clean_text(parsed.get("summary") or f"Completed {len(steps)} board steps.", 240),
        steps=steps,
        next_subtopic=next_sub,
        cursor_y=round(final_cursor, 1),
        source="omniroute_live",
    )


async def stream_board_agent(
    req: BoardAgentRequest,
    *,
    pack_ctx: str = "",
) -> AsyncIterator[str]:
    """Yield SSE events (`event: step`, `event: done`, `event: error`) as steps stream in."""
    user_prompt = build_agent_user_prompt(req, pack_ctx)
    existing_ids = {str(item.get("id")) for item in req.board_items if isinstance(item, dict) and item.get("id")}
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
            completed_steps = scanner.feed(token)
            for raw_step in completed_steps:
                step, last_latex = await normalize_board_agent_step(
                    raw_step,
                    emitted + 1,
                    existing_ids,
                    verify_math=req.verify_math,
                    prev_math_latex=last_latex,
                    occupied_spans=occupied_spans,
                )
                if step is not None:
                    emitted += 1
                    yield f"event: step\ndata: {step.model_dump_json()}\n\n"
    except Exception:
        # Fall back to single-shot chat if streaming drops before yielding steps
        if emitted == 0:
            try:
                full = await run_board_agent(req, pack_ctx=pack_ctx)
                for step in full.steps:
                    yield f"event: step\ndata: {step.model_dump_json()}\n\n"
                done_payload = {
                    "summary": full.summary,
                    "total_steps": len(full.steps),
                    "next_subtopic": full.next_subtopic,
                    "cursor_y": full.cursor_y,
                }
                yield f"event: done\ndata: {json.dumps(done_payload)}\n\n"
                return
            except Exception as inner_exc:
                yield f"event: error\ndata: {json.dumps({'detail': str(inner_exc)})}\n\n"
                return

    # Recover any remaining steps if stream finished without IncrementalStepScanner emitting
    if emitted == 0 and scanner.buffer:
        try:
            parsed = extract_json_object(scanner.buffer)
            for idx, raw_step in enumerate((parsed.get("steps") or [])[:MAX_STEPS], start=1):
                step, last_latex = await normalize_board_agent_step(
                    raw_step,
                    idx,
                    existing_ids,
                    verify_math=req.verify_math,
                    prev_math_latex=last_latex,
                    occupied_spans=occupied_spans,
                )
                if step is not None:
                    emitted += 1
                    yield f"event: step\ndata: {step.model_dump_json()}\n\n"
        except Exception:
            pass

    if emitted == 0:
        try:
            full = await run_board_agent(req, pack_ctx=pack_ctx)
            for step in full.steps:
                yield f"event: step\ndata: {step.model_dump_json()}\n\n"
            done_payload = {
                "summary": full.summary,
                "total_steps": len(full.steps),
                "next_subtopic": full.next_subtopic,
                "cursor_y": full.cursor_y,
            }
            yield f"event: done\ndata: {json.dumps(done_payload)}\n\n"
            return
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

    final_cursor = round(max((s[3] for s in occupied_spans), default=96.0) + 56.0, 1)
    await asyncio.sleep(0)
    yield f"event: done\ndata: {json.dumps({'summary': summary, 'total_steps': emitted, 'next_subtopic': next_subtopic, 'cursor_y': final_cursor})}\n\n"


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
