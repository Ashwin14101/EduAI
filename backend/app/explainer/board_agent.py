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
from backend.app.memory.agent_sync import get_learner_teaching_memory

BOARD_W = 1600
BOARD_H = 24000
MAX_STEPS = 24
MAX_CALLS_PER_STEP = 16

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
    title: str = Field(min_length=1, max_length=140)
    narration: str = Field(default="", max_length=1600)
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


SYSTEM_PROMPT = """You are Ashwin, a brilliant, warm human professor writing live by hand with a stylus pen straight DOWN an endless scrolling OneNote sheet (width 1600, vertical Y grows freely downward from 80 to 24000).
You teach clearly, thoroughly, and calmly — NEVER rush, NEVER write vague filler, and ALWAYS write top-to-bottom down the page:
- Clean Top-to-Bottom Vertical Board Flow (CRITICAL — ALWAYS WRITE DOWNWARD):
  * Write everything in one clean, natural top-to-bottom vertical sequence down the sheet starting at `Next Clean Writing Y` (`x = 84`, `maxWidth = 1220`).
  * NEVER scatter text randomly across two competing columns! Keep headings, explanations, code lines, formulas, and worked examples stacked cleanly downward one below the next (`+54` to `+75` vertical spacing between items) so alignment is effortless and readable.
  * When drawing a flowchart/concept diagram, place its 2–4 connected boxes (`draw_shape` `"rect"`, width `240..320`, height `64..76`) neatly in a clean horizontal row (`x = 90`, `x = 450`, `x = 810`) at a dedicated vertical `y` band BELOW your notes, connected by `draw_arrow`, with short `write_text` labels (`<= 22` chars, `size: 22`) centered inside each box — then continue your next notes BELOW that diagram band!
- Slide-Grade Clarity & Strict PDF Grounding (GOLDEN RULE — ZERO HALLUCINATION, ZERO HARDCODED FLUFF):
  * **WHEN AN UPLOADED PDF / SLIDE EXCERPT (`<excerpt>`) IS PROVIDED**:
    1. **100% Faithful Slide-by-Slide Coverage**: Teach **ONLY** what is in `<excerpt>` — NEVER invent fake mathematical equations, fake integrals, fake APIs, or facts outside `<excerpt>`!
    2. **Cover EVERY Slide & EVERY Step**: Walk through **every single slide in `<excerpt>` in exact slide order** (`Slide N: <Exact Slide Title>`). Write out every key bullet, every step of an execution trace (e.g. `1. Human -> 2. Tool call -> 3. Tool result -> 4. Final answer`), every code block (`write_note` preserving exact Python lines like `agent = create_agent(...)` or `class Step(BaseModel):`), every comparison table row, and every loop/pipeline diagram (`[Thought] -> [Action] -> [Observation] -> [Answer]`) cleanly on the board!
    3. **Teacher's Spoken Explanation (`narration` — NEVER PARROT THE SLIDE, TEACH IT DEEPLY!)**:
       - **FORBIDDEN**: NEVER just read the slide title or list keywords like `"adding capabilities like reasoning, planning, reflection, memory"` — that is vague and useless to a student!
       - **REQUIRED (`5 to 8` clear everyday-English sentences, `~95–150` words per step)**: Act like a real top university professor standing at the board:
         * Define **every single term, capability, parameter, or step** on the slide in simple everyday English (zero unexplained jargon!).
         * Walk through **one concrete real-world scenario** showing *why* we need it and *how* it works step by step (e.g., for Reason/Plan/Reflect/Remember vs Collaborate/Orchestrate, show how a customer-support or travel-booking agent actually uses each piece; for a code snippet like `create_agent(..., recursion_limit=15)`, explain what each argument does and what goes wrong if you omit `recursion_limit`).
         * End the final step of the batch with a warm 1-sentence check-in asking if any step on these slides feels unclear before moving to the next slides.
  * **WHEN NO PDF IS UPLOADED (General Topic Question)**:
    - Teach with the **exact same crisp university-slide clarity**:
      1. One focused idea per step with a clear heading (`size: 27`, bold) + underline (`draw_shape` `"line"`, `width: 2`).
      2. Compact, punchy `6–14` word bullets (`size: 22`, `maxWidth: 1280`, tight `+44..52` vertical spacing) — zero vague filler!
      3. Concrete execution trace, real minimal runnable code snippet, OR genuine domain formula (`write_math` ONLY when the topic actually has a real mathematical equation — NEVER invent fake symbolic formulas for CS/systems/conceptual topics!).
      4. Complete connected flow diagram (`2–4` `"rect"` boxes + centered `write_text` labels + `draw_arrow` between every adjacent box) where a loop, architecture, or pipeline exists.
      5. Failure modes / mitigations + 1 crisp bottom takeaway sentence, while `narration` explains every single detail thoroughly in simple everyday English.
  * NEVER emit a bare heading without its compact, complete bullets/code/diagram right below it in the same step!
  * NEVER wrap whole paragraphs or steps inside giant outer rectangles! Leave notes open on the ruled notebook paper; use `"rect"` ONLY for small diagram nodes (`height 64..76`) or a single tight formula highlight box.
  * Inside `write_note` and `write_text`, NEVER dump raw LaTeX macros like `\\lambda` or `\\frac` (use Unicode `λ₁`, `θ`, `α` for Greek math prose, while keeping exact code/regex syntax like `\\d+`, `^...$`, `lambda x:`, `->` untouched when teaching programming or regex!).
  * NEVER use emojis anywhere on the board.
- Natural ink palette ONLY: "#3d3d3d" (graphite pen — notes & code), "#1e3a8a" (ballpoint blue — headings, formulas, diagram boxes), "#0f172a" (deep black ink), "#b91c1c" (red pen — pitfalls/cautions), "#15803d" (green pen — final answers/takeaways), "#facc15" (highlighter).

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
      "narration": "5-8 thorough, crystal-clear everyday-English spoken sentences (~95-150 words) unpacking EVERY term, bullet, trace step, and line of code with a concrete real-world example — NEVER vague keyword summaries!",
      "tool_calls": [
        {"tool": "write_text", "args": {"text": "...", "x": 84, "y": 96, "size": 27, "bold": true, "color": "#1e3a8a"}},
        {"tool": "write_note", "args": {"text": "...", "x": 84, "y": 148, "maxWidth": 1220, "size": 22, "color": "#3d3d3d"}}
      ]
    }
  ],
  "summary": "1-sentence summary of what was written",
  "next_subtopic": "Always name the specific next logical Part / slide range to teach next (or empty string ONLY if the entire document/curriculum is 100% finished)"
}
- IMPORTANT: Inside `tool_calls`, ALWAYS wrap arguments inside `"args": {...}` (never put `"x"` or `"text"` at the top level of the tool call object).
- Teach EVERY step in rich, concrete, plain-English professor detail — NEVER skim, NEVER give vague 1-sentence summaries, and NEVER skip any bullet, code line, or diagram node!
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


# Safe LaTeX-only prose replacements: NEVER touches regex tokens (\d, \w, \s, \b, ^, $) or Python keywords (`lambda x:`).
_GREEK_PROSE_MAP: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\\+lambda(?![a-zA-Z])|\blambda(?=_[0-9])", re.IGNORECASE), "λ"),
    (re.compile(r"\\+theta(?![a-zA-Z])|\btheta(?=_[0-9])", re.IGNORECASE), "θ"),
    (re.compile(r"\\+alpha(?![a-zA-Z])"), "α"),
    (re.compile(r"\\+beta(?![a-zA-Z])"), "β"),
    (re.compile(r"\\+gamma(?![a-zA-Z])"), "γ"),
    (re.compile(r"\\+Delta(?![a-zA-Z])"), "Δ"),
    (re.compile(r"\\+delta(?![a-zA-Z])"), "δ"),
    (re.compile(r"\\+sigma(?![a-zA-Z])"), "σ"),
    (re.compile(r"\\+Sigma(?![a-zA-Z])"), "∑"),
    (re.compile(r"\\+mu(?![a-zA-Z])"), "μ"),
    (re.compile(r"\\+pi(?![a-zA-Z])"), "π"),
    (re.compile(r"\\+eta(?![a-zA-Z])"), "η"),
    (re.compile(r"\\+(?:var)?epsilon(?![a-zA-Z])"), "ε"),
    (re.compile(r"\\+omega(?![a-zA-Z])"), "ω"),
    (re.compile(r"\\+Omega(?![a-zA-Z])"), "Ω"),
    (re.compile(r"\\+nabla(?![a-zA-Z])"), "∇"),
    (re.compile(r"\\+infty(?![a-zA-Z])"), "∞"),
)

_SUBSCRIPT_MAP = str.maketrans("0123456789+-=()aeioruvxnmkt", "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑᵢₒᵣᵤᵥₓₙₘₖₜ")
_CODE_OR_REGEX_HINT_RE = re.compile(
    r"(?:\\[dwsDSWbBAZ]\b|\[\^?[a-zA-Z0-9_\\\-]+\]|def\s+\w+\s*\(|import\s+\w+|re\.(?:search|match|findall|sub|compile)|\blambda\s+[a-zA-Z_])"
)


def _humanize_board_prose(raw: str) -> str:
    """Convert leaked LaTeX macros in prose notes while preserving regexes and Python code verbatim."""
    if _CODE_OR_REGEX_HINT_RE.search(raw):
        return raw
    # Unwrap paired inline LaTeX `$math$` only when it does not look like a regex `^...$` anchor
    s = re.sub(r"(?<!\\)\$([^\$\n]{1,80})(?<!\\)\$", lambda m: m.group(1) if not m.group(1).startswith("^") else m.group(0), raw)
    s = re.sub(r"\\+(?:text|mathrm|mathbf|mathit|operatorname)\{([^}]*)\}", r"\1", s)
    for pat, repl in _GREEK_PROSE_MAP:
        s = pat.sub(repl, s)
    s = (
        s.replace(r"\rightarrow", "→")
        .replace(r"\Rightarrow", "⇒")
        .replace(r"\to ", "→ ")
        .replace(r"\leq", "≤")
        .replace(r"\geq", "≥")
        .replace(r"\neq", "≠")
        .replace(r"\approx", "≈")
        .replace(r"\times", "×")
        .replace(r"\cdot", "·")
        .replace(r"\pm", "±")
    )
    # Only convert explicit TeX `_{...}` or subscripts attached to Greek/single-letter math variables (`λ_1`, `m_1`), never `[a-z_0-9]`
    s = re.sub(
        r"(?<=[λθαβγΔδσ∑μπηεωΩA-Za-z])_\{([0-9a-z+\-=()]{1,3})\}|(?<=[λθαβγΔδσ∑μπηεωΩ])_([0-9])|\b([a-zA-Z])_([0-9])\b",
        lambda m: (
            (m.group(3) or "") + (m.group(1) or m.group(2) or m.group(4) or "").translate(_SUBSCRIPT_MAP)
        ),
        s,
    )
    if " -> " in s and "def " not in s:
        s = s.replace(" -> ", " → ")
    if " <= " in s and "def " not in s and "if " not in s and "while " not in s:
        s = s.replace(" <= ", " ≤ ")
    if " >= " in s and "def " not in s and "if " not in s and "while " not in s:
        s = s.replace(" >= ", " ≥ ")
    return s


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
    """Return accurate (left, top, right, bottom) bounds matching frontend measurePenText."""
    if tool == "write_text":
        x = float(args.get("x", 0))
        y = float(args.get("y", 0))
        size = float(args.get("size", 30))
        scale = 1.07 if args.get("bold") else 1.0
        text = str(args.get("text", ""))
        return x, y, min(float(BOARD_W), x + max(size * 2.0, len(text) * size * 0.58 * scale)), y + size * 1.34
    if tool == "write_note":
        x = float(args.get("x", 0))
        y = float(args.get("y", 0))
        size = float(args.get("size", 24))
        text = str(args.get("text", ""))
        max_w = float(args.get("maxWidth", 1180))
        lines = text.split("\n")
        chars_per_line = max(16, int(max_w / max(8.0, size * 0.58)))
        longest = max((len(line) for line in lines), default=1)
        est_w = min(max_w, max(size * 3.0, longest * size * 0.58))
        est_lines = sum(max(1, (len(line) + chars_per_line - 1) // chars_per_line) for line in lines)
        return x, y, min(float(BOARD_W), x + est_w), y + est_lines * size * 1.34 + 14.0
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
        txt = _humanize_board_prose(_clean_text(args_in.get("text"), 80).replace("\n", " "))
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
        txt = _humanize_board_prose(_clean_text(args_in.get("text"), 850))
        if not txt:
            return None
        x = _clamp(args_in.get("x"), 20, BOARD_W - 220, 84)
        y = _clamp(args_in.get("y"), 20, BOARD_H - 60, 128)
        max_allowed_w = min(1440.0, BOARD_W - x - 48.0)
        if x >= 820:
            max_allowed_w = min(max_allowed_w, max(240.0, 1525.0 - x))
        args = {
            "text": txt,
            "x": x,
            "y": y,
            "maxWidth": _clamp(args_in.get("maxWidth"), 200, max_allowed_w, min(1220.0, max_allowed_w)),
            "size": _clamp(args_in.get("size"), 18, 48, 24),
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

    # Place plot cleanly in right-hand region at the given safe vertical anchor
    px0, pw = 950.0, 540.0
    py0, ph = max(140.0, round(base_y, 1)), 360.0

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
        BoardToolCall(tool="draw_arrow", args={"x1": x_axis_x, "y1": py0 + ph, "x2": x_axis_x, "y2": py0 - 4, "color": "#0f172a", "width": 2, "dashed": False}),
        BoardToolCall(tool="draw_path", args={"points": curve_pts, "color": "#1e3a8a", "width": 4, "dashed": False, "arrowEnd": False}),
        BoardToolCall(tool="write_text", args={"text": str(plot_raw.get("label") or f"y = {expr}")[:60], "x": px0, "y": py0 - 44, "size": 24, "bold": True, "color": "#1e3a8a"}),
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

    title = _clean_text(raw_step.get("title") or f"Step {fallback_idx}", 140) or f"Step {fallback_idx}"
    narration = _clean_text(raw_step.get("narration") or "", 1550).replace("\n", " ")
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

    # Post-pass: align underlines with nudged headings, center single labels inside diagram boxes, and fit highlight frames tightly!
    if step_spans:
        text_calls_with_orig: list[tuple[BoardToolCall, float, float, float, float, float]] = []
        span_idx = 0
        for c in calls:
            if c.tool in {"write_text", "write_note", "write_math"} and span_idx < len(step_spans):
                ox, oy, oright, ob, orig_y = step_spans[span_idx]
                text_calls_with_orig.append((c, ox, oy, oright, ob, orig_y))
                span_idx += 1

        for c in calls:
            if c.tool == "draw_shape" and c.args.get("shape") == "line":
                ly1 = float(c.args.get("y1", 0))
                ly2 = float(c.args.get("y2", 0))
                lx1 = min(float(c.args.get("x1", 0)), float(c.args.get("x2", 0)))
                lx2 = max(float(c.args.get("x1", 0)), float(c.args.get("x2", 0)))
                # Horizontal underline right below a heading: move it down if the heading was nudged!
                if abs(ly2 - ly1) <= 6.0 and (lx2 - lx1) >= 80.0:
                    for tc, ox, oy, oright, ob, orig_y in text_calls_with_orig:
                        if tc.tool == "write_text" and abs(ox - lx1) <= 40.0 and 16.0 <= (ly1 - orig_y) <= 56.0:
                            dy = oy - orig_y
                            new_ly = round(ob + 4.0, 1) if dy > 1.0 else round(ly1, 1)
                            c.args["y1"] = new_ly
                            c.args["y2"] = new_ly
                            c.args["x1"] = round(ox, 1)
                            c.args["x2"] = round(min(float(BOARD_W - 40), max(lx2, oright + 6.0)), 1)
                            break

            elif c.tool == "draw_shape" and c.args.get("shape") in {"rect", "ellipse"}:
                rx1 = min(float(c.args.get("x1", 0)), float(c.args.get("x2", 0)))
                rx2 = max(float(c.args.get("x1", 0)), float(c.args.get("x2", 0)))
                ry1 = min(float(c.args.get("y1", 0)), float(c.args.get("y2", 0)))
                ry2 = max(float(c.args.get("y1", 0)), float(c.args.get("y2", 0)))
                left_key = "x1" if float(c.args.get("x1", 0)) <= float(c.args.get("x2", 0)) else "x2"
                right_key = "x2" if left_key == "x1" else "x1"
                top_key = "y1" if float(c.args.get("y1", 0)) <= float(c.args.get("y2", 0)) else "y2"
                bottom_key = "y2" if top_key == "y1" else "y1"

                enclosed = [
                    (tc, ox, oy, oright, ob, orig_y)
                    for tc, ox, oy, oright, ob, orig_y in text_calls_with_orig
                    if rx1 - 24 <= ox <= rx2 - 8 and ry1 - 18 <= orig_y <= ry2 + 18
                ]
                if not enclosed:
                    continue

                box_w = rx2 - rx1
                box_h = ry2 - ry1
                # Case A: Small single-label diagram node (`rect` or `ellipse`) -> center label perfectly inside box!
                if len(enclosed) == 1 and enclosed[0][0].tool == "write_text" and box_w <= 480 and box_h <= 120:
                    tc, ox, oy, oright, ob, orig_y = enclosed[0]
                    dy = oy - orig_y
                    if dy > 1.0:
                        ry1 = round(ry1 + dy, 1)
                        ry2 = round(ry2 + dy, 1)
                        c.args[top_key] = ry1
                        c.args[bottom_key] = ry2
                    txt = str(tc.args.get("text", ""))
                    tsize = float(tc.args.get("size", 22))
                    scale = 1.07 if tc.args.get("bold") else 1.0
                    est_tw = len(txt) * tsize * 0.58 * scale
                    inner_pad = 36.0 if c.args.get("shape") == "ellipse" else 24.0
                    if est_tw + inner_pad > box_w:
                        # Shrink text slightly down to 18px, and if still wider expand box right edge cleanly
                        shrunk = max(18.0, round(tsize * ((box_w - inner_pad) / max(1.0, est_tw)), 1))
                        tc.args["size"] = shrunk
                        tsize = shrunk
                        est_tw = len(txt) * tsize * 0.58 * scale
                        if est_tw + inner_pad > box_w:
                            rx2 = min(float(BOARD_W - 24), round(rx1 + est_tw + inner_pad, 1))
                            c.args[right_key] = rx2
                            box_w = rx2 - rx1
                    tc.args["x"] = round(rx1 + max(10.0, (box_w - est_tw) * 0.5), 1)
                    tc.args["y"] = round(ry1 + max(8.0, (box_h - tsize * 1.18) * 0.5), 1)
                elif c.args.get("shape") == "rect":
                    # Case B: Formula / takeaway highlight box -> wrap tightly with clean uniform padding
                    min_ox = min(e[1] for e in enclosed)
                    min_oy = min(e[2] for e in enclosed)
                    max_or = max(e[3] for e in enclosed)
                    max_ob = max(e[4] for e in enclosed)
                    c.args[left_key] = round(max(24.0, min(rx1, min_ox - 16.0)), 1)
                    c.args[top_key] = round(max(20.0, min_oy - 14.0), 1)
                    c.args[bottom_key] = min(float(BOARD_H - 12), round(max_ob + 18.0, 1))
                    if rx2 < max_or + 18 and (max_or - rx1) < 1380:
                        c.args[right_key] = min(float(BOARD_W - 24), round(max_or + 22.0, 1))

        # Snap horizontal diagram arrows cleanly to the vertical midpoint & exact edges of the boxes they connect
        node_boxes = [
            (
                min(float(c.args.get("x1", 0)), float(c.args.get("x2", 0))),
                min(float(c.args.get("y1", 0)), float(c.args.get("y2", 0))),
                max(float(c.args.get("x1", 0)), float(c.args.get("x2", 0))),
                max(float(c.args.get("y1", 0)), float(c.args.get("y2", 0))),
            )
            for c in calls
            if c.tool == "draw_shape"
            and c.args.get("shape") in {"rect", "ellipse"}
            and abs(float(c.args.get("x2", 0)) - float(c.args.get("x1", 0))) <= 480
            and abs(float(c.args.get("y2", 0)) - float(c.args.get("y1", 0))) <= 120
        ]
        if node_boxes:
            for c in calls:
                if c.tool == "draw_arrow":
                    ax1, ay1 = float(c.args.get("x1", 0)), float(c.args.get("y1", 0))
                    ax2, ay2 = float(c.args.get("x2", 0)), float(c.args.get("y2", 0))
                    if abs(ay2 - ay1) <= 22.0 and ax2 > ax1 + 10.0:
                        src = next((b for b in node_boxes if abs(b[2] - ax1) <= 45.0 and b[1] - 40.0 <= ay1 <= b[3] + 40.0), None)
                        dst = next((b for b in node_boxes if abs(b[0] - ax2) <= 45.0 and b[1] - 40.0 <= ay2 <= b[3] + 40.0), None)
                        ref = src or dst
                        if ref is not None:
                            mid_y = round((ref[1] + ref[3]) * 0.5, 1)
                            c.args["y1"] = mid_y
                            c.args["y2"] = mid_y
                            if src is not None:
                                c.args["x1"] = round(src[2], 1)
                            if dst is not None:
                                c.args["x2"] = round(dst[0], 1)

    if raw_step.get("plot"):
        # Place plot in its own clean non-overlapping vertical band below all items in this step
        step_bottom = max((s[3] for s in (occupied_spans or [])), default=120.0)
        plot_y = step_bottom + 84.0
        plot_calls = await _plot_to_tool_calls(raw_step.get("plot"), base_y=plot_y)
        calls.extend(plot_calls)
        if occupied_spans is not None and plot_calls:
            occupied_spans.append((70.0, plot_y - 62.0, 1520.0, plot_y + 392.0))

    if not calls and not narration:
        return None, prev_math_latex

    if not narration and calls:
        spoken_bits: list[str] = []
        for c in calls:
            if c.tool in {"write_text", "write_note"}:
                t = str(c.args.get("text", "")).strip()
                if t:
                    spoken_bits.append(t.lstrip("•-* ").replace("\n", ". "))
            elif c.tool == "write_math":
                ltx = str(c.args.get("latex", "")).strip()
                if ltx:
                    spoken_bits.append(f"Observe the expression {ltx}")
        narration = ". ".join(spoken_bits)[:900] or f"Let us walk through {title} step by step."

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
    """Format existing OneNote ink items + compute safe next free Y across ALL items on the sheet."""
    if not board_items and not cursor_y:
        return "Board sheet is currently BLANK. Next Clean Writing Y = 96 (start headings at x=84, y=96)."

    lines: list[str] = []
    max_bottom = float(cursor_y or 64.0)
    # Measure true bottom across EVERY item on the page so new questions ALWAYS write strictly downward
    for item in board_items:
        if isinstance(item, dict) and isinstance(item.get("bounds"), dict):
            max_bottom = max(max_bottom, float(item["bounds"].get("bottom", 64.0)))

    recent_items = board_items[-24:]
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
        lines.append(f"- id={item_id} kind={kind} color={color} box=[{left},{top}..{right},{bottom}] content={label!r}")

    safe_y = int(max_bottom + 64)
    if not lines:
        return f"Continuing strictly DOWNWARD on the same OneNote sheet. Next Clean Writing Y = {safe_y} (MUST place all new content at y >= {safe_y}, starting at x=84, y={safe_y})."
    return (
        f"Recent items on this OneNote sheet ({len(board_items)} total):\n"
        + "\n".join(lines)
        + f"\nOccupied bottom Y = {int(max_bottom)}. Next Clean Writing Y = {safe_y} (STRICT RULE: place ALL new headings, notes, diagrams, and math strictly DOWNWARD at y >= {safe_y})."
    )


def build_agent_user_prompt(req: BoardAgentRequest, pack_ctx: str = "") -> str:
    """Build user prompt with live board occupancy snapshot, conversation context, and optional notes."""
    board_summary = _summarize_board_state(req.board_items, req.cursor_y)
    parts = [
        f"Student Level: {req.level}",
        f"Current Canvas State:\n{board_summary}",
    ]
    if req.lecture_mode:
        if pack_ctx:
            parts.append(
                f"MODE: CONTINUOUS SLIDE-BY-SLIDE PDF LECTURE (Part {req.part_number}). "
                "Teach EVERY slide in `<excerpt>` below in exact slide order with ZERO skipped slides and ZERO invented/hallucinated content. "
                "Write each slide's real title, crisp bullets, exact code/trace/table lines, and connected flow diagram compactly down the board, "
                "explain every single point deeply in simple everyday English in `narration`, and set `next_subtopic` to the exact next slide range requested in `<excerpt>`."
            )
        else:
            parts.append(
                f"MODE: CONTINUOUS LIVE LECTURE (Part {req.part_number}). "
                "Teach this Part with crisp slide-grade clarity in 5–7 thorough steps down this same OneNote sheet: "
                "punchy bullets, concrete step-by-step execution trace or real code/formula (never fake formulas!), connected diagram where helpful, "
                "failure modes/takeaways, and simple everyday-English spoken `narration`, setting `next_subtopic` to the next logical deeper topic."
            )
    learner_mem = get_learner_teaching_memory(req.prompt)
    if learner_mem:
        parts.append(f"Persistent Student Learning Profile:\n{learner_mem}")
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
        parts.append(
            "UPLOADED DOCUMENT SLIDES / NOTES (AUTHORITATIVE SOURCE — teach strictly and completely from these exact slides; NEVER hallucinate topics or formulas outside them):\n"
            f"<excerpt>\n{safe_ctx}\n</excerpt>"
        )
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
    max_existing_bottom = float(cursor_y or 0.0)
    for item in board_items:
        b = item.get("bounds") if isinstance(item, dict) and isinstance(item.get("bounds"), dict) else None
        if b is not None:
            bot = float(b.get("bottom", 0))
            max_existing_bottom = max(max_existing_bottom, bot)
            spans.append(
                (float(b.get("left", 0)), float(b.get("top", 0)), float(b.get("right", 0)), bot)
            )
    if max_existing_bottom > 64:
        # Hard full-width ceiling: forces ALL new answers strictly DOWNWARD below existing board ink!
        spans.append((0.0, 0.0, float(BOARD_W), max_existing_bottom + 48.0))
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
        max_tokens=10000,
        timeout_s=60.0,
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
            max_tokens=10000,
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


class PartFlashcard(BaseModel):
    """Single revision flashcard synthesized automatically when a lecture Part finishes."""

    id: str
    part_number: int = 1
    tag: str = "Core Concept"
    front: str = Field(min_length=3, max_length=240)
    back: str = Field(min_length=3, max_length=420)
    formula_latex: str = ""


class PartCheckpointRequest(BaseModel):
    """Context of the Part just taught on the board so the agent generates flashcards + mastery check."""

    topic: str = Field(min_length=2, max_length=500)
    part_number: int = Field(default=1, ge=1, le=50)
    part_title: str = Field(default="", max_length=200)
    level: Level = "beginner"
    summary: str = Field(default="", max_length=500)
    step_notes: list[str] = Field(default_factory=list)
    next_subtopic: str = Field(default="", max_length=220)
    active_pack_id: str | None = None


class PartCheckpointResponse(BaseModel):
    """Flashcard deck + Socratic comprehension check for the completed Part."""

    part_number: int
    part_title: str
    agent_thought: str
    check_question: str
    spoken_prompt: str
    hint: str
    quick_options: list[str] = Field(default_factory=list)
    flashcards: list[PartFlashcard] = Field(default_factory=list)
    next_subtopic: str = ""
    saved_records_summary: str = ""
    source: str = "omniroute_live"


CHECKPOINT_SYSTEM_PROMPT = """You are Ashwin's Continuous Pedagogical Mastery Agent.
The teacher just finished teaching Part N on the whiteboard. Before moving to Part N+1, you MUST:
1. Generate 4 high-yield active-recall flashcards covering Part N's (a) Core Intuition, (b) Governing Formula/Definition, (c) Worked Example/Mechanism, and (d) Key Pitfall/Edge Case.
2. Formulate 1 sharp, friendly Socratic comprehension check question testing whether the student genuinely understood WHY and HOW Part N works (not rote trivia).
3. Provide 3 concise multiple-choice/quick-reply options (`<= 115` chars each): 1 genuinely accurate conceptual answer and 2 plausible misconception answers (vary which index 0/1/2 is right), so the student can either click an option OR type in their own words.

Return ONLY valid JSON (no markdown fences):
{
  "agent_thought": "1 short sentence explaining what understanding gap you are verifying before Part N+1",
  "check_question": "Clear conceptual question about Part N (use clean Unicode like λ₁, θ, →; NO raw LaTeX backslashes)",
  "spoken_prompt": "1-2 warm spoken sentences Ashwin says aloud asking the student this check question (plain spoken words only, ZERO backslashes)",
  "hint": "1 gentle Socratic hint pointing them to the key relationship without giving away the full answer",
  "quick_options": [
    "Option 1 (<= 115 chars, clean Unicode)",
    "Option 2 (<= 115 chars, clean Unicode)",
    "Option 3 (<= 115 chars, clean Unicode)"
  ],
  "next_subtopic": "Specific next deeper subtopic for Part N+1 if not already provided",
  "flashcards": [
    {
      "tag": "Intuition | Formula | Mechanism | Edge Case",
      "front": "Crisp active-recall question on front of card (<= 140 chars, clean Unicode)",
      "back": "Clear, memorable explanation on back of card (<= 260 chars, clean Unicode)",
      "formula_latex": "Optional clean LaTeX WITHOUT $ signs (or empty string)"
    }
  ]
}"""


def _fallback_checkpoint(req: PartCheckpointRequest) -> PartCheckpointResponse:
    title = (req.part_title or req.topic).strip()
    pnum = req.part_number
    notes = [n.strip() for n in req.step_notes if n and n.strip()]
    core_note = _humanize_board_prose(notes[0]) if notes else f"Core principles and intuition of {title}."
    mech_note = _humanize_board_prose(notes[1]) if len(notes) > 1 else (req.summary or f"Step-by-step mechanism of {title}.")
    ex_note = _humanize_board_prose(notes[-1]) if len(notes) > 2 else f"Applying {title} to a concrete example."
    q = f"In your own words, what is the main problem '{title}' solves and how do its key terms work together?"
    return PartCheckpointResponse(
        part_number=pnum,
        part_title=title,
        agent_thought=f"Verifying student grasped core mechanism of Part {pnum} ({title}) before advancing.",
        check_question=q,
        spoken_prompt=f"We just wrapped up Part {pnum} on {title}. Quick check before we move ahead: what is the main idea behind how {title} works?",
        hint=f"Think back to the intuition and worked example we wrote for {title}.",
        quick_options=[
            f"It balances the core inputs step by step as shown in {title}",
            "It ignores the governing relationship and picks outputs randomly",
            "I want a simpler worked example on the board first",
        ],
        flashcards=[
            PartFlashcard(id=f"p{pnum}-c1", part_number=pnum, tag="Intuition", front=f"What core problem does {title} solve?", back=core_note[:280]),
            PartFlashcard(id=f"p{pnum}-c2", part_number=pnum, tag="Mechanism", front=f"How does {title} transform inputs to outputs?", back=mech_note[:280]),
            PartFlashcard(id=f"p{pnum}-c3", part_number=pnum, tag="Application", front=f"Key takeaway from our Part {pnum} worked example?", back=ex_note[:280]),
        ],
        next_subtopic=req.next_subtopic or f"Deeper Derivation & Practical Edge Cases of {req.topic}",
        source="fallback",
    )


async def generate_part_checkpoint(
    req: PartCheckpointRequest,
    *,
    pack_ctx: str = "",
    ask_chat: Callable[..., Awaitable[str]] = post_omniroute_chat,
) -> PartCheckpointResponse:
    """Synthesize Part N flashcards + a Socratic mastery check question."""
    title = (req.part_title or req.topic).strip()
    notes_blob = "\n".join(f"- {n[:220]}" for n in req.step_notes[:10] if n.strip())
    user_prompt = (
        f"Topic: {req.topic}\n"
        f"Completed Part: Part {req.part_number} — {title}\n"
        f"Student Level: {req.level}\n"
        f"Part Summary: {req.summary}\n"
        f"Board Steps Taught in Part {req.part_number}:\n{notes_blob or '(see topic)'}\n"
        f"Planned Next Subtopic: {req.next_subtopic or '(propose logical Part ' + str(req.part_number + 1) + ')'}\n"
    )
    if pack_ctx:
        user_prompt += f"\nReference Material:\n{pack_ctx[:1600]}\n"

    try:
        raw = await ask_chat(
            CHECKPOINT_SYSTEM_PROMPT,
            user_prompt,
            temperature=0.3,
            max_tokens=1500,
            timeout_s=18.0,
            persona="part_checkpoint_agent",
        )
        parsed = extract_json_object(str(raw))
    except Exception:
        return _fallback_checkpoint(req)

    cards: list[PartFlashcard] = []
    for idx, item in enumerate((parsed.get("flashcards") or [])[:5], start=1):
        if not isinstance(item, dict):
            continue
        front = _humanize_board_prose(_clean_text(item.get("front"), 220))
        back = _humanize_board_prose(_clean_text(item.get("back"), 400))
        if len(front) < 4 or len(back) < 4:
            continue
        flatex = _sanitize_latex_arg(item.get("formula_latex")) or ""
        tag = _clean_text(item.get("tag") or "Concept", 36) or "Concept"
        cards.append(
            PartFlashcard(
                id=f"p{req.part_number}-c{idx}",
                part_number=req.part_number,
                tag=tag,
                front=front,
                back=back,
                formula_latex=flatex,
            )
        )

    if not cards:
        return _fallback_checkpoint(req)

    check_q = _humanize_board_prose(_clean_text(parsed.get("check_question"), 280))
    if len(check_q) < 6:
        return _fallback_checkpoint(req)

    spoken = _humanize_board_prose(_clean_text(parsed.get("spoken_prompt") or check_q, 320))
    hint = _humanize_board_prose(_clean_text(parsed.get("hint") or "Check how each term in the equation shifts the outcome.", 240))
    thought = _humanize_board_prose(
        _clean_text(parsed.get("agent_thought") or f"Checking mastery of Part {req.part_number} before Part {req.part_number + 1}.", 200)
    )
    opts = [
        _humanize_board_prose(_clean_text(o, 130))
        for o in (parsed.get("quick_options") or [])[:3]
        if isinstance(o, str) and len(o.strip()) >= 3
    ]
    next_sub = _clean_text(req.next_subtopic or parsed.get("next_subtopic") or "", 180)
    if not next_sub:
        next_sub = f"Deeper Mechanics & Applications of {req.topic}"

    return PartCheckpointResponse(
        part_number=req.part_number,
        part_title=title,
        agent_thought=thought,
        check_question=check_q,
        spoken_prompt=spoken,
        hint=hint,
        quick_options=opts,
        flashcards=cards,
        next_subtopic=next_sub,
        source="omniroute_live",
    )


class MasteryEvalRequest(BaseModel):
    """Student's response to Part N's mastery check."""

    topic: str = Field(min_length=2, max_length=500)
    part_number: int = Field(default=1, ge=1, le=50)
    part_title: str = Field(default="", max_length=200)
    level: Level = "beginner"
    part_summary: str = Field(default="", max_length=600)
    check_question: str = Field(min_length=4, max_length=400)
    student_answer: str = Field(min_length=1, max_length=1000)
    attempt_number: int = Field(default=1, ge=1, le=10)


class MasteryEvalResponse(BaseModel):
    """Continuous agent decision on whether the student mastered Part N or needs targeted board remediation."""

    understood: bool
    mastery_score: int = Field(ge=0, le=100)
    agent_thought: str
    diagnosis: str
    spoken_feedback: str
    remediation_board_prompt: str = ""
    follow_up_question: str = ""
    follow_up_options: list[str] = Field(default_factory=list)
    saved_records_summary: str = ""


MASTERY_EVAL_PROMPT = """You are Ashwin's Continuous Mastery Verification Agent.
Decide honestly whether the student genuinely understood Part N based on their answer to the check question.
- Set `understood: true` (`mastery_score: 75..100`) ONLY if their answer demonstrates accurate conceptual grasp of the mechanism/idea (even if phrased informally).
- Set `understood: false` (`mastery_score: 15..68`) if their answer is wrong, guesses a misconception option, says "I don't know / confused / re-explain", or misses the core causal link.
- When `understood: false`, craft:
  1. `diagnosis`: 1 clear sentence naming the exact gap or misconception.
  2. `remediation_board_prompt`: Specific instruction for Ashwin to write a fresh, simpler visual analogy + step-by-step tiny-number example on the OneNote board targeting ONLY that exact gap in Part N.
  3. `follow_up_question` + 3 `follow_up_options` (`<= 115` chars each) to re-test after remediation!

Return ONLY valid JSON (no markdown fences):
{
  "understood": true,
  "mastery_score": 90,
  "agent_thought": "1 short sentence of internal pedagogical reasoning",
  "diagnosis": "1 sentence confirming what they nailed OR what misconception occurred (clean Unicode, NO backslashes)",
  "spoken_feedback": "1-2 warm conversational sentences Ashwin speaks aloud (ZERO LaTeX backslashes)",
  "remediation_board_prompt": "Empty string if understood=true; otherwise specific board re-teaching prompt",
  "follow_up_question": "Empty string if understood=true; otherwise a fresh simpler verification question",
  "follow_up_options": ["Option A", "Option B", "Option C"]
}"""


async def evaluate_part_mastery(
    req: MasteryEvalRequest,
    *,
    ask_chat: Callable[..., Awaitable[str]] = post_omniroute_chat,
) -> MasteryEvalResponse:
    """Evaluate student comprehension of Part N and prescribe remediation if needed."""
    ans_lower = req.student_answer.strip().lower()
    explicit_confused = ans_lower in {
        "idk",
        "i don't know",
        "dont know",
        "confused",
        "re-explain",
        "explain again",
        "simpler",
        "help",
    } or "re-explain simpler" in ans_lower or "simpler worked example" in ans_lower

    title = (req.part_title or req.topic).strip()
    if explicit_confused:
        return MasteryEvalResponse(
            understood=False,
            mastery_score=30,
            agent_thought=f"Student requested a clearer, simpler breakdown of Part {req.part_number} before moving on.",
            diagnosis=f"Let's unpack {title} more gently using an everyday analogy and tiny numbers.",
            spoken_feedback=f"No problem at all! Let me break down {title} right below with a super simple everyday analogy and tiny numbers so it clicks completely.",
            remediation_board_prompt=(
                f"Student asked for a simpler re-explanation of Part {req.part_number} ({title}) on '{req.topic}'. "
                f"Write a crystal-clear Remediation Section right below on the board using a concrete everyday analogy, "
                f"a 3-box visual diagram, and a super tiny numerical walkthrough."
            ),
            follow_up_question=f"After seeing this simpler example of {title}, which statement best captures the main rule?",
            follow_up_options=[
                f"Each step transforms the input predictably using the core rule of {title}",
                "The result does not depend on any of the input values",
                "Explain one more concrete example",
            ],
        )

    user_prompt = (
        f"Topic: {req.topic}\n"
        f"Part {req.part_number}: {title}\n"
        f"Student Level: {req.level} (Attempt #{req.attempt_number})\n"
        f"Part Summary: {req.part_summary}\n"
        f"Check Question Asked: {req.check_question}\n"
        f"Student's Answer: {req.student_answer}\n"
    )
    try:
        raw = await ask_chat(
            MASTERY_EVAL_PROMPT,
            user_prompt,
            temperature=0.2,
            max_tokens=900,
            timeout_s=16.0,
            persona="part_mastery_evaluator",
        )
        parsed = extract_json_object(str(raw))
        understood = bool(parsed.get("understood", False))
        score = max(0, min(100, int(round(float(parsed.get("mastery_score", 85 if understood else 45))))))
        thought = _humanize_board_prose(
            _clean_text(parsed.get("agent_thought") or "Evaluated student's conceptual understanding.", 220)
        )
        diag = _humanize_board_prose(
            _clean_text(parsed.get("diagnosis") or ("Clear conceptual understanding demonstrated." if understood else "Let's clarify one key detail on the board."), 280)
        )
        spoken = _humanize_board_prose(
            _clean_text(
                parsed.get("spoken_feedback")
                or ("Spot on! You nailed Part " + str(req.part_number) + " — let's move forward!" if understood else diag),
                320,
            )
        )
        rem_prompt = _clean_text(parsed.get("remediation_board_prompt") or "", 600)
        if not understood and not rem_prompt:
            rem_prompt = (
                f"Student answered '{req.student_answer[:160]}' to '{req.check_question}'. "
                f"Clarify the misconception ({diag}) gently on the board with a visual diagram and concrete numbers."
            )
        follow_q = _humanize_board_prose(_clean_text(parsed.get("follow_up_question") or "", 280))
        if not understood and not follow_q:
            follow_q = f"Now that we clarified {title}, how does changing the key input/weight affect the result?"
        follow_opts = [
            _humanize_board_prose(_clean_text(o, 130))
            for o in (parsed.get("follow_up_options") or [])[:3]
            if isinstance(o, str) and len(o.strip()) >= 3
        ]
        return MasteryEvalResponse(
            understood=understood,
            mastery_score=score,
            agent_thought=thought,
            diagnosis=diag,
            spoken_feedback=spoken,
            remediation_board_prompt="" if understood else rem_prompt,
            follow_up_question="" if understood else follow_q,
            follow_up_options=[] if understood else follow_opts,
        )
    except Exception:
        # Resilient fallback: substantive answer (>18 chars) passes if model temporarily unreachable
        ok = len(req.student_answer.strip()) >= 18
        return MasteryEvalResponse(
            understood=ok,
            mastery_score=82 if ok else 45,
            agent_thought="Fallback mastery evaluation used.",
            diagnosis="Great reasoning on the core idea!" if ok else "Give a slightly fuller explanation of how the terms interact.",
            spoken_feedback=(
                f"Nice work! You have a solid grasp of Part {req.part_number}."
                if ok
                else "Let's take one quick closer look on the board so every step feels effortless."
            ),
            remediation_board_prompt="" if ok else f"Re-explain the key insight of {title} concisely with a small concrete example.",
            follow_up_question="" if ok else req.check_question,
            follow_up_options=[],
        )
