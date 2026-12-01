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
from backend.app.mathsolver.checker import check_equivalent

MIN_STEPS = 2
MAX_STEPS = 10
MAX_NOTE_CHARS = 220

CheckStatus = Literal["start", "verified", "mismatch", "unverified"]

SYSTEM_PROMPT = """You are a maths teacher solving a problem step by step on a whiteboard.

Reply with ONLY a JSON object, no prose before or after it:
{
  "title": "short title of the problem",
  "steps": [
    {"latex": "one equation or expression in LaTeX, no $ signs", "note": "what this step does, in plain words"}
  ],
  "final_answer_latex": "the final answer in LaTeX, e.g. x=4"
}

Rules:
- The first step is the problem exactly as written.
- Each step is ONE equation or expression, written in LaTeX only (no words inside latex).
- Each step follows from the step before it by one algebra or calculus rule.
- Use 3 to 10 steps. Keep notes short (under 20 words).
- Escape backslashes in JSON. Keep the JSON valid."""


class MathStep(BaseModel):
    latex: str = Field(min_length=1, max_length=300)
    note: str = Field(default="", max_length=MAX_NOTE_CHARS)
    check: CheckStatus = "start"
    check_detail: str | None = None


class MathSolution(BaseModel):
    title: str
    problem: str
    level: str
    steps: list[MathStep] = Field(min_length=MIN_STEPS, max_length=MAX_STEPS)
    final_answer_latex: str = ""
    final_check: CheckStatus = "unverified"
    verified_count: int = 0
    total_checks: int = 0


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
        if latex is None:
            steps.append(MathStep(latex="\\text{(unreadable step)}", note=_clean(item.get("note"), MAX_NOTE_CHARS), check="unverified", check_detail="this step could not be read"))
            continue
        steps.append(MathStep(latex=latex, note=_clean(item.get("note"), MAX_NOTE_CHARS)))
        if len(steps) == MAX_STEPS:
            break

    if len(steps) < MIN_STEPS:
        raise ValueError(f"The AI answer had only {len(steps)} steps; at least {MIN_STEPS} are needed")

    final_latex = _clean_latex(raw.get("final_answer_latex")) or ""
    title = _clean(raw.get("title"), 120) or _clean(problem, 120)
    return MathSolution(title=title, problem=problem, level=level, steps=steps, final_answer_latex=final_latex)


def _status(result: dict[str, Any]) -> tuple[CheckStatus, str | None]:
    if result.get("same") is True:
        return "verified", None
    if result.get("same") is False:
        return "mismatch", "this step does not follow from the one before"
    return "unverified", result.get("error") or "could not be checked"


async def verify_chain(solution: MathSolution) -> MathSolution:
    """Check each step against the previous one, and the last step against the final answer."""
    steps = solution.steps
    pair_results = await asyncio.gather(
        *[check_equivalent(steps[i - 1].latex, steps[i].latex) for i in range(1, len(steps))]
    )
    total = 0
    verified = 0
    for i, result in enumerate(pair_results, start=1):
        status, detail = _status(result)
        steps[i].check = status
        steps[i].check_detail = detail
        total += 1
        verified += 1 if status == "verified" else 0

    if solution.final_answer_latex:
        final_result = await check_equivalent(steps[-1].latex, solution.final_answer_latex)
        solution.final_check, _ = _status(final_result)
        total += 1
        verified += 1 if solution.final_check == "verified" else 0
    else:
        solution.final_check = "unverified"

    solution.verified_count = verified
    solution.total_checks = total
    return solution


def build_user_prompt(problem: str, level: Level) -> str:
    return f"Problem: {problem.strip()}\nLevel: {level}\nReturn the JSON object now."
