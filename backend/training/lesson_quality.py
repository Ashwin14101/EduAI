"""Score one model reply against the board lesson contract and the requested teaching style.

Used in two places: to filter training examples before fine-tuning, and to compare models
(base vs fine-tuned) on the same prompts. Every check is mechanical and explainable, so a score
can be traced back to the exact rule that failed.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

from backend.app.core.llm_client import extract_json_object
from backend.app.explainer.board_agent import _sanitize_latex_arg
from backend.app.explainer.board_layout import BLOCK_TYPES

MIN_STEPS = 3
MAX_STEPS = 24
MAX_SAY_WORDS = 60


@dataclass
class LessonScore:
    parsed: bool = False
    steps: int = 0
    steps_with_say: int = 0
    valid_blocks: int = 0
    invalid_blocks: int = 0
    math_lines: int = 0
    invalid_math: int = 0
    long_says: int = 0
    mean_say_words: float = 0.0
    has_heading_first: bool = False
    has_answer_or_recap: bool = False
    style_markers_ok: bool = True
    problems: list[str] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return (
            self.parsed
            and MIN_STEPS <= self.steps <= MAX_STEPS
            and self.steps_with_say == self.steps
            and self.invalid_blocks == 0
            and self.invalid_math == 0
            and self.has_heading_first
            and self.style_markers_ok
        )

    @property
    def score(self) -> float:
        """0..1: share of the checks that passed, for ranking models."""
        checks = [
            self.parsed,
            MIN_STEPS <= self.steps <= MAX_STEPS,
            self.steps > 0 and self.steps_with_say == self.steps,
            self.invalid_blocks == 0,
            self.invalid_math == 0,
            self.long_says == 0,
            self.has_heading_first,
            self.has_answer_or_recap,
            self.style_markers_ok,
        ]
        return round(sum(1 for c in checks if c) / len(checks), 3)

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["passed"] = self.passed
        data["score"] = self.score
        return data


def _blocks_of(step: dict[str, Any]) -> list[dict[str, Any]]:
    write = step.get("write")
    if isinstance(write, dict):
        return [write]
    if isinstance(write, list):
        return [b for b in write if isinstance(b, dict)]
    return []


def score_lesson(reply: str | dict[str, Any], teaching_style: str = "patient") -> LessonScore:
    """Check a raw model reply (string or parsed object). Never raises on bad input."""
    result = LessonScore()
    if isinstance(reply, dict):
        parsed = reply
    else:
        try:
            parsed = extract_json_object(str(reply))
        except ValueError:
            result.problems.append("reply is not a JSON object")
            return result
    steps = parsed.get("steps")
    if not isinstance(steps, list):
        result.problems.append("no steps list")
        return result
    result.parsed = True
    result.steps = len(steps)

    word_counts: list[int] = []
    subheadings: list[str] = []
    for i, step in enumerate(steps):
        if not isinstance(step, dict):
            result.invalid_blocks += 1
            continue
        say = str(step.get("say") or "").strip()
        if say:
            result.steps_with_say += 1
            words = len(say.split())
            word_counts.append(words)
            if words > MAX_SAY_WORDS:
                result.long_says += 1
        blocks = _blocks_of(step)
        if not blocks:
            result.invalid_blocks += 1
            result.problems.append(f"step {i + 1} has no write block")
        for block in blocks:
            kind = str(block.get("type") or "")
            if kind not in BLOCK_TYPES:
                result.invalid_blocks += 1
                result.problems.append(f"step {i + 1}: unknown block type {kind!r}")
                continue
            result.valid_blocks += 1
            if i == 0 and kind == "heading":
                result.has_heading_first = True
            if kind == "answer":
                result.has_answer_or_recap = True
            if kind == "subheading":
                subheadings.append(str(block.get("text") or ""))
            if kind in {"math", "answer"} and block.get("latex"):
                result.math_lines += 1
                if _sanitize_latex_arg(block.get("latex")) is None:
                    result.invalid_math += 1
                    result.problems.append(f"step {i + 1}: invalid LaTeX")
    if word_counts:
        result.mean_say_words = round(sum(word_counts) / len(word_counts), 1)
    if not result.has_answer_or_recap and any("recap" in s.lower() or "takeaway" in s.lower() for s in subheadings):
        result.has_answer_or_recap = True

    style = (teaching_style or "").lower()
    if style == "exam":
        result.style_markers_ok = any("practice" in s.lower() for s in subheadings)
        if not result.style_markers_ok:
            result.problems.append("exam style: missing a 'Practice' subheading")
    elif style == "socratic":
        result.style_markers_ok = any(s.strip().lower().startswith("q:") for s in subheadings)
        if not result.style_markers_ok:
            result.problems.append("socratic style: no 'Q:' guiding question")
    return result
