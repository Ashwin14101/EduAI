"""Board explainer: turn any topic into a short, step-by-step whiteboard lesson.

Pure logic only (prompt text, parsing and validation). The HTTP route calls the model and
passes its JSON reply through ``parse_explanation``. Anything that does not validate is
dropped, so the board never receives malformed steps.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from backend.app.concepts.latex_validator import validate_latex_math

MIN_STEPS = 3
MAX_STEPS = 5
MAX_WRITES_PER_STEP = 2
MAX_FORMULAS_PER_STEP = 1
MAX_WRITE_CHARS = 90
MAX_NARRATION_CHARS = 200
MAX_TITLE_CHARS = 120

Level = Literal["beginner", "intermediate", "advanced"]

SYSTEM_PROMPT = """You are an expert teacher who explains ANY subject on a whiteboard:
mathematics, physics, chemistry, biology, computer science, history, economics, language,
law, art, or anything else. Teach the way a good teacher draws on a board: one idea per step.

Reply with ONLY a JSON object, no prose before or after it, in exactly this shape:
{
  "title": "short lesson title",
  "steps": [
    {
      "title": "the single idea of this step (under 8 words)",
      "narration": "1-2 plain sentences the teacher says aloud",
      "writes": ["short line to write on the board", "another short line"],
      "formulas": ["LaTeX formula without $ signs, optional"]
    }
  ]
}

Rules:
- Use 3 to 5 steps, in a logical order: definition, key idea, how it works, example, summary.
- Each step has 1 to 2 "writes" lines (under 10 words each) and 0 to 1 "formulas".
- Write in your own words. Never copy the topic name or a sentence from the question.
- The "narration" is one short sentence.
- Use "formulas" only when the subject needs a formula; never for history or language.
- Use plain language for the level requested. Define any term the first time it appears.
- Never invent statistics, dates or quotes. If you are unsure of a fact, say so in narration.
- Keep the JSON valid: double quotes, no trailing commas, escape backslashes in LaTeX."""


class ExplainStep(BaseModel):
    title: str = Field(min_length=1, max_length=MAX_TITLE_CHARS)
    narration: str = Field(default="", max_length=MAX_NARRATION_CHARS)
    writes: list[str] = Field(default_factory=list, max_length=MAX_WRITES_PER_STEP)
    formulas: list[str] = Field(default_factory=list, max_length=MAX_FORMULAS_PER_STEP)


class Explanation(BaseModel):
    title: str = Field(min_length=1, max_length=MAX_TITLE_CHARS)
    level: str
    steps: list[ExplainStep] = Field(min_length=MIN_STEPS, max_length=MAX_STEPS)


def build_user_prompt(topic: str, level: Level) -> str:
    """The user message: the topic and the audience level."""
    return f"Topic: {topic.strip()}\nLevel: {level}\nReturn the JSON object now."


def _clean_text(value: Any, limit: int) -> str:
    text = str(value or "").replace("\r", " ").replace("\n", " ").strip()
    return " ".join(text.split())[:limit]


def _clean_formula(value: Any) -> str | None:
    """Strip $ delimiters, then keep the formula only if the validator accepts it."""
    raw = str(value or "").strip().strip("$").strip()
    if not raw:
        return None
    result = validate_latex_math(raw)
    if not result.get("valid"):
        return None
    sanitized = str(result.get("sanitized") or "").strip()
    return sanitized or None


def parse_steps(raw_steps: Any, min_steps: int, max_steps: int) -> list[ExplainStep]:
    """Validate a ``steps`` list from a model reply and return the usable steps.

    Steps with nothing to show are skipped. Writes are trimmed to a length a board line can
    hold. Formulas the LaTeX validator rejects are dropped. At most ``max_steps`` are kept.
    Raises ValueError if fewer than ``min_steps`` usable steps remain.
    """
    if not isinstance(raw_steps, list):
        raise ValueError("The AI answer had no steps list")

    steps: list[ExplainStep] = []
    for item in raw_steps:
        if not isinstance(item, dict):
            continue
        step_title = _clean_text(item.get("title"), MAX_TITLE_CHARS)
        narration = _clean_text(item.get("narration"), MAX_NARRATION_CHARS)
        writes_value = item.get("writes")
        writes_raw: list[Any] = writes_value if isinstance(writes_value, list) else []
        formulas_value = item.get("formulas")
        formulas_raw: list[Any] = formulas_value if isinstance(formulas_value, list) else []
        writes = [w for w in (_clean_text(x, MAX_WRITE_CHARS) for x in writes_raw) if w][:MAX_WRITES_PER_STEP]
        formulas = [f for f in (_clean_formula(x) for x in formulas_raw) if f][:MAX_FORMULAS_PER_STEP]
        if not step_title or (not narration and not writes and not formulas):
            continue
        steps.append(
            ExplainStep(
                title=step_title,
                narration=narration,
                writes=writes,
                formulas=formulas,
            )
        )
        if len(steps) == max_steps:
            break

    if len(steps) < min_steps:
        raise ValueError(f"The AI answer had only {len(steps)} usable steps; at least {min_steps} are needed")
    return steps


def parse_explanation(raw: dict[str, Any], topic: str, level: Level) -> Explanation:
    """Validate a model reply and return a clean topic lesson of MIN_STEPS to MAX_STEPS steps."""
    title = _clean_text(raw.get("title"), MAX_TITLE_CHARS) or _clean_text(topic, MAX_TITLE_CHARS)
    steps = parse_steps(raw.get("steps"), MIN_STEPS, MAX_STEPS)
    return Explanation(title=title, level=level, steps=steps)
