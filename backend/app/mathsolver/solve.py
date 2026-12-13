"""Maths solver: the model writes the working, the checker verifies each step.

Flow: model JSON -> parse and validate -> check each step against the one before it (and the
last step against the final answer) in an isolated process -> return steps with a check
status. A step is only shown as "verified" when the checker confirms it.
"""

from __future__ import annotations

import asyncio
from typing import Any, Literal

from pydantic import BaseModel, Field

from backend.app.concepts.latex_validator import validate_latex_math
from backend.app.explainer.explain import Level
from backend.app.mathsolver.checker import check_equivalent, sample_graph

MIN_STEPS = 2
MAX_STEPS = 10
MAX_NOTE_CHARS = 120

CheckStatus = Literal["start", "verified", "mismatch", "unverified"]

SYSTEM_PROMPT = """You are a maths teacher writing on a small whiteboard. Solve the problem
yourself, in your own words. Do not copy the question.

Reply with ONLY a JSON object, no prose before or after it:
{
  "title": "2 to 4 words",
  "steps": [
    {
      "latex": "short equation in LaTeX, no $ signs, under 80 characters, wrap words in \\text{}, or empty",
      "text": "your own short reasoning in plain words, under 60 characters, used when latex is empty",
      "op": "the rule used, under 18 characters, e.g. -3 both sides, differentiate",
      "note": "under 10 words"
    }
  ],
  "final_answer_latex": "the answer in LaTeX, or empty",
  "plot": null,
  "figure": null
}

Rules:
- At most 6 steps. Be compact: the whole working must fit on one small board.
- Do not repeat the question. Start from it in your own shorthand, for example "x^2-5x+6=0".
- Each step follows from the previous one by ONE rule, named in "op".
- Always finish with the answer or conclusion.
- For proofs, write each line in "text" and leave "latex" empty.
- Use "figure" ONLY for a geometry question that needs a picture. A triangle:
  {"kind": "triangle", "points": [[0,0],[4,0],[0,3]], "labels": ["A","B","C"], "sides": ["4","3","5"]}
  (sides are the lengths of AB, BC and CA). A circle:
  {"kind": "circle", "center": [0,0], "radius": 3, "labels": ["O"], "sides": ["r=3"]}.
  Otherwise null.
- Use "plot" ONLY when asked to sketch or graph y against x:
  {"expression_latex": "x^{2}-4x", "x_min": -2, "x_max": 6, "label": "y=x^2-4x"}. Otherwise null.
- Escape backslashes in JSON. Keep the JSON valid."""


class MathStep(BaseModel):
    latex: str = Field(default="", max_length=300)
    text: str = Field(default="", max_length=200)
    op: str = Field(default="", max_length=40)
    note: str = Field(default="", max_length=MAX_NOTE_CHARS)
    check: CheckStatus = "start"
    check_detail: str | None = None


class FigureOut(BaseModel):
    kind: Literal["triangle", "circle"]
    points: list[list[float]] = Field(default_factory=list)
    radius: float | None = None
    labels: list[str] = Field(default_factory=list)
    sides: list[str] = Field(default_factory=list)


class PlotOut(BaseModel):
    label: str = ""
    expression_latex: str
    x_min: float
    x_max: float
    y_min: float = 0.0
    y_max: float = 1.0
    points: list[list[float]] = Field(default_factory=list)


class MathSolution(BaseModel):
    title: str
    problem: str
    level: str
    steps: list[MathStep] = Field(min_length=MIN_STEPS, max_length=MAX_STEPS)
    final_answer_latex: str = ""
    final_check: CheckStatus = "unverified"
    verified_count: int = 0
    total_checks: int = 0
    plot: PlotOut | None = None
    figure: FigureOut | None = None


def _clean(value: Any, limit: int) -> str:
    return " ".join(str(value or "").replace("\n", " ").split())[:limit]


def _clean_latex(value: Any) -> str | None:
    raw = str(value or "").strip().strip("$").strip()
    if not raw:
        return None
    result = validate_latex_math(raw)
    if not result.get("valid"):
        return None
    return str(result.get("sanitized") or raw).strip() or None


def parse_solution(raw: dict[str, Any], problem: str, level: Level) -> MathSolution:
    """Validate the model's JSON. Steps whose LaTeX is unreadable are kept but marked."""
    raw_steps = raw.get("steps")
    if not isinstance(raw_steps, list):
        raise ValueError("The AI answer had no steps list")

    steps: list[MathStep] = []
    for item in raw_steps:
        if not isinstance(item, dict):
            continue
        latex = _clean_latex(item.get("latex"))
        text = _clean(item.get("text"), 200)
        note = _clean(item.get("note"), MAX_NOTE_CHARS)
        if latex is None and not text:
            steps.append(MathStep(latex="\\text{(unreadable step)}", note=note, check="unverified", check_detail="this step could not be read"))
            continue
        steps.append(MathStep(latex=latex or "", text=text, op=_clean(item.get("op"), 40), note=note))
        if len(steps) == MAX_STEPS:
            break

    if len(steps) < MIN_STEPS:
        raise ValueError(f"The AI answer had only {len(steps)} steps; at least {MIN_STEPS} are needed")

    final_latex = _clean_latex(raw.get("final_answer_latex")) or ""
    title = _clean(raw.get("title"), 120) or _clean(problem, 120)
    plot = _parse_plot(raw.get("plot"))
    figure = _parse_figure(raw.get("figure"))
    return MathSolution(title=title, problem=problem, level=level, steps=steps, final_answer_latex=final_latex, plot=plot, figure=figure)


def _short_labels(value: Any, count: int) -> list[str]:
    if not isinstance(value, list):
        return []
    return [_clean(v, 8) for v in value[:count] if _clean(v, 8)]


def _parse_figure(value: Any) -> FigureOut | None:
    """Keep a figure only if its shape is complete and its numbers are real."""
    if not isinstance(value, dict):
        return None
    kind = value.get("kind")
    try:
        if kind == "triangle":
            pts = [[float(x), float(y)] for x, y in value.get("points", [])]
            if len(pts) != 3:
                return None
            if abs((pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[1][1] - pts[0][1]) * (pts[2][0] - pts[0][0])) < 1e-9:
                return None  # collinear points are not a triangle
            return FigureOut(kind="triangle", points=pts, labels=_short_labels(value.get("labels"), 3), sides=_short_labels(value.get("sides"), 3))
        if kind == "circle":
            cx, cy = value.get("center", [0, 0])
            raw_radius = value.get("radius")
            if raw_radius is None:
                return None
            radius = float(raw_radius)
            if not (0 < radius < 1000):
                return None
            return FigureOut(kind="circle", points=[[float(cx), float(cy)]], radius=radius, labels=_short_labels(value.get("labels"), 1), sides=_short_labels(value.get("sides"), 1))
    except (TypeError, ValueError):
        return None
    return None


def _parse_plot(value: Any) -> PlotOut | None:
    """Keep a plot request only if its expression and x range are usable."""
    if not isinstance(value, dict):
        return None
    expression = _clean_latex(value.get("expression_latex"))
    raw_min, raw_max = value.get("x_min"), value.get("x_max")
    if raw_min is None or raw_max is None:
        return None
    try:
        x_min = float(raw_min)
        x_max = float(raw_max)
    except (TypeError, ValueError):
        return None
    if expression is None or not (x_min < x_max) or (x_max - x_min) > 1000:
        return None
    return PlotOut(label=_clean(value.get("label"), 60), expression_latex=expression, x_min=x_min, x_max=x_max)


def _status(result: dict[str, Any]) -> tuple[CheckStatus, str | None]:
    if result.get("same") is True:
        return "verified", None
    if result.get("same") is False:
        return "mismatch", "this step does not follow from the one before"
    return "unverified", result.get("error") or "could not be checked"


async def _check_pair(first: MathStep, second: MathStep) -> dict[str, Any]:
    """Machine-check two lines only when both are equations; written reasoning is not checked."""
    if not first.latex or not second.latex:
        return {"same": None, "error": "a written reasoning step: not machine-checked"}
    return await check_equivalent(first.latex, second.latex)


async def verify_chain(solution: MathSolution) -> MathSolution:
    """Check each step against the previous one, and the last step against the final answer."""
    steps = solution.steps
    pair_results = await asyncio.gather(*[_check_pair(steps[i - 1], steps[i]) for i in range(1, len(steps))])
    total = 0
    verified = 0
    for i, result in enumerate(pair_results, start=1):
        status, detail = _status(result)
        steps[i].check = status
        steps[i].check_detail = detail
        total += 1
        verified += 1 if status == "verified" else 0

    if solution.final_answer_latex and steps[-1].latex:
        final_result = await check_equivalent(steps[-1].latex, solution.final_answer_latex)
        solution.final_check, _ = _status(final_result)
        total += 1
        verified += 1 if solution.final_check == "verified" else 0
    else:
        solution.final_check = "unverified"

    solution.verified_count = verified
    solution.total_checks = total

    if solution.plot is not None:
        sampled = await sample_graph(solution.plot.expression_latex, solution.plot.x_min, solution.plot.x_max)
        points = sampled["points"]
        if points:
            solution.plot.points = points
            ys = [p[1] for p in points]
            low, high = min(ys), max(ys)
            pad = max(1.0, (high - low) * 0.12)
            solution.plot.y_min = round(low - pad, 3)
            solution.plot.y_max = round(high + pad, 3)
        else:
            solution.plot = None
    return solution


def build_user_prompt(problem: str, level: Level) -> str:
    return f"Problem: {problem.strip()}\nLevel: {level}\nReturn the JSON object now."
