"""Deterministic board layout: turns teaching blocks into placed board tool calls.

The model decides WHAT to teach (a block type plus its text); this module decides WHERE it goes.
Blocks flow top to bottom in one readable column, so nothing overlaps and the model never has to
guess pixel coordinates. Output is plain `{"tool", "args"}` dicts that the frontend already runs
through `window.eduBoard.run(tool, args)`.

Block types: heading, subheading, point, note, math, answer, flow, plot, divider, clear.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

BOARD_W = 1600
LEFT = 76.0  # section headings and dividers
TEXT_X = 100.0  # bullets and notes
MATH_X = 150.0  # formulas are indented a little, like a teacher centring working
TEXT_W = 1040.0  # readable line length: about 80 characters at the note size
RIGHT_LIMIT = 1500.0
GAP = 34.0  # vertical space between blocks
START_Y = 96.0

INK_GRAPHITE = "#3d3d3d"
INK_BLUE = "#1e3a8a"
INK_RED = "#b91c1c"
INK_GREEN = "#15803d"

HEADING_SIZE = 44.0
SUBHEADING_SIZE = 36.0
POINT_SIZE = 33.0
NOTE_SIZE = 31.0
MATH_SIZE = 42.0
FLOW_LABEL_SIZE = 28.0

PLOT_X0 = 160.0
PLOT_W = 720.0
PLOT_H = 400.0
PLOT_LABEL_ROOM = 70.0  # space above the plot frame for its caption

BLOCK_TYPES = frozenset(
    {"heading", "subheading", "point", "note", "math", "answer", "flow", "plot", "divider", "clear"}
)

_EMOJI = re.compile("[\U0001f000-\U0001faff\u2600-\u27bf\ufe0f\u200d]")


def strip_decoration(text: str) -> str:
    """Remove emojis and collapse whitespace; the handwriting font cannot draw emojis."""
    return " ".join(_EMOJI.sub("", text).split())


def estimate_note_lines(text: str, size: float, max_width: float) -> int:
    chars_per_line = max(18, int(max_width / max(8.0, size * 0.52)))
    return max(1, -(-len(text) // chars_per_line))


def estimate_text_width(text: str, size: float) -> float:
    return len(text) * size * 0.52


def estimate_math_box(latex: str, size: float) -> tuple[float, float]:
    """Approximate (width, height) of a rendered formula, generous so the next block never overlaps it."""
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
    width = max(size * 3.0, min(1100.0, len(visible) * size * 0.48 + size * 1.2))
    return width, rows * size * mult


@dataclass
class PlacedBlock:
    """Result of placing one block: tool calls plus the vertical band the block now occupies."""

    calls: list[dict[str, Any]] = field(default_factory=list)
    top: float = 0.0
    bottom: float = 0.0
    right: float = LEFT
    plot: dict[str, Any] | None = None  # plot request; the caller samples it with SymPy
    plot_box: tuple[float, float, float, float] | None = None  # x0, y0, width, height
    clears_page: bool = False


def _call(tool: str, **args: Any) -> dict[str, Any]:
    return {"tool": tool, "args": args}


def _line(x1: float, y: float, x2: float, color: str = INK_BLUE, width: int = 2) -> dict[str, Any]:
    return _call("draw_shape", shape="line", x1=round(x1, 1), y1=round(y, 1), x2=round(x2, 1), y2=round(y, 1), color=color, width=width)


def _top_gap(y: float) -> float:
    """Extra air above a block unless it is the very first thing on the sheet."""
    return y if y <= START_Y + 1 else y + GAP


def place_block(block: dict[str, Any], cursor_y: float, *, sanitize_latex: Any = None) -> PlacedBlock | None:
    """Place one block at `cursor_y` (the first free y). Returns None when the block has nothing to draw.

    `sanitize_latex` is an optional callable (latex -> cleaned latex or None) so the caller can
    validate formulas; invalid formulas fall back to a plain-text note.
    """
    kind = str(block.get("type") or "").strip().lower()
    if kind == "clear":
        return PlacedBlock(calls=[_call("clear_page")], top=START_Y, bottom=START_Y, clears_page=True)
    if kind == "divider":
        y = max(START_Y, _top_gap(cursor_y) - 6)
        return PlacedBlock(calls=[_line(LEFT, y + 8, RIGHT_LIMIT - 60, "#3d3d3d")], top=y, bottom=y + 16, right=RIGHT_LIMIT - 60)

    text = strip_decoration(str(block.get("text") or ""))
    if kind in {"heading", "subheading"}:
        if not text:
            return None
        limit = 64 if kind == "heading" else 70
        text = text[:limit]
        size = HEADING_SIZE if kind == "heading" else SUBHEADING_SIZE
        color = INK_BLUE if kind == "heading" else INK_RED
        y = _top_gap(cursor_y)
        height = size * 1.32
        right = min(RIGHT_LIMIT, LEFT + estimate_text_width(text, size))
        calls = [_call("write_text", text=text, x=LEFT, y=round(y, 1), size=size, bold=True, color=color)]
        bottom = y + height
        if kind == "heading":
            calls.append(_line(LEFT, y + height + 4, min(RIGHT_LIMIT, right + 24)))
            bottom += 12
        return PlacedBlock(calls=calls, top=y, bottom=bottom, right=right)

    if kind in {"point", "note"}:
        if not text:
            return None
        text = text[:240]
        size = POINT_SIZE if kind == "point" else NOTE_SIZE
        shown = f"• {text}" if kind == "point" else text
        y = cursor_y if cursor_y <= START_Y + 1 else cursor_y + (GAP * 0.45)
        lines = estimate_note_lines(shown, size, TEXT_W)
        bottom = y + lines * size * 1.4 + 8
        right = min(RIGHT_LIMIT, TEXT_X + min(TEXT_W, estimate_text_width(shown, size)))
        return PlacedBlock(
            calls=[_call("write_note", text=shown, x=TEXT_X, y=round(y, 1), maxWidth=TEXT_W, size=size, bold=False, color=INK_GRAPHITE)],
            top=y,
            bottom=bottom,
            right=right,
        )

    if kind in {"math", "answer"}:
        latex_raw = str(block.get("latex") or "").strip().strip("$").strip()
        latex = None
        if latex_raw:
            latex = sanitize_latex(latex_raw) if sanitize_latex else latex_raw
        if not latex:
            fallback = text or (re.sub(r"\\[a-zA-Z]+|[{}$]", " ", latex_raw).strip() if latex_raw else "")
            fallback = strip_decoration(fallback)
            if not fallback:
                return None
            if kind == "answer":
                # A plain-words answer is still boxed in green so the student sees the result.
                fallback = fallback[:90]
                size_t = 38.0
                y = _top_gap(cursor_y)
                width_t = min(RIGHT_LIMIT - MATH_X - 30, estimate_text_width(fallback, size_t))
                height_t = size_t * 1.32
                return PlacedBlock(
                    calls=[
                        _call("write_text", text=fallback, x=MATH_X, y=round(y, 1), size=size_t, bold=True, color=INK_GREEN),
                        _call("draw_shape", shape="rect", x1=round(MATH_X - 24, 1), y1=round(y - 12, 1), x2=round(MATH_X + width_t + 28, 1), y2=round(y + height_t + 12, 1), color=INK_GREEN, width=2),
                    ],
                    top=y,
                    bottom=y + height_t + 28,
                    right=MATH_X + width_t,
                )
            return place_block({"type": "note", "text": fallback}, cursor_y)
        is_answer = kind == "answer"
        size = MATH_SIZE
        width, height = estimate_math_box(latex, size)
        y = _top_gap(cursor_y) - (GAP * 0.4 if cursor_y > START_Y + 1 else 0)
        color = INK_GREEN if is_answer else INK_BLUE
        calls = [_call("write_math", latex=latex, x=MATH_X, y=round(y, 1), size=size, color=color)]
        bottom = y + height
        if is_answer:
            calls.append(
                _call(
                    "draw_shape",
                    shape="rect",
                    x1=round(MATH_X - 24, 1),
                    y1=round(y - 12, 1),
                    x2=round(min(RIGHT_LIMIT, MATH_X + width + 28), 1),
                    y2=round(y + height + 12, 1),
                    color=INK_GREEN,
                    width=2,
                )
            )
            bottom += 16
        return PlacedBlock(calls=calls, top=y, bottom=bottom, right=min(RIGHT_LIMIT, MATH_X + width))

    if kind == "flow":
        labels = [strip_decoration(str(x))[:22] for x in (block.get("labels") or []) if str(x).strip()][:5]
        if len(labels) < 2:
            return None
        n = len(labels)
        arrow_room = 80.0
        usable = RIGHT_LIMIT - TEXT_X
        box_w = min(240.0, (usable - (n - 1) * arrow_room) / n)
        box_h = 92.0
        y = _top_gap(cursor_y)
        flow_calls: list[dict[str, Any]] = []
        for i, label in enumerate(labels):
            x1 = TEXT_X + i * (box_w + arrow_room)
            size = FLOW_LABEL_SIZE if estimate_text_width(label, FLOW_LABEL_SIZE) <= box_w - 20 else 22.0
            tx = x1 + max(10.0, (box_w - estimate_text_width(label, size)) / 2)
            flow_calls.append(_call("draw_shape", shape="rect", x1=round(x1, 1), y1=round(y, 1), x2=round(x1 + box_w, 1), y2=round(y + box_h, 1), color=INK_BLUE, width=2))
            flow_calls.append(_call("write_text", text=label, x=round(tx, 1), y=round(y + box_h / 2 - size * 0.66, 1), size=size, bold=False, color=INK_GRAPHITE))
            if i < n - 1:
                flow_calls.append(_call("draw_arrow", x1=round(x1 + box_w + 8, 1), y1=round(y + box_h / 2, 1), x2=round(x1 + box_w + arrow_room - 8, 1), y2=round(y + box_h / 2, 1), color=INK_GRAPHITE, width=2, dashed=False))
        return PlacedBlock(calls=flow_calls, top=y, bottom=y + box_h + 12, right=TEXT_X + n * box_w + (n - 1) * arrow_room)

    if kind == "plot":
        expr = block.get("expression_latex") or block.get("latex")
        if not expr:
            return None
        y = _top_gap(cursor_y)
        py0 = y + PLOT_LABEL_ROOM
        request = {
            "expression_latex": expr,
            "x_min": block.get("x_min", -4),
            "x_max": block.get("x_max", 4),
            "label": block.get("label") or "",
        }
        return PlacedBlock(
            calls=[],
            top=y,
            bottom=py0 + PLOT_H + 40,
            right=PLOT_X0 + PLOT_W + 28,
            plot=request,
            plot_box=(PLOT_X0, py0, PLOT_W, PLOT_H),
        )

    # Unknown block type: keep any text rather than silently dropping what the teacher meant to write.
    if text:
        return place_block({"type": "note", "text": text}, cursor_y)
    return None
