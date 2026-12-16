"""Check my understanding: a short quiz on what was just taught, graded with SymPy for maths answers.

The model writes the questions; it never grades. Maths answers are compared by symbolic equivalence in the
sandboxed checker (so "x = 3", "3 = x" and "6/2" can all count), and choice answers are compared by index.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any, Literal

from pydantic import BaseModel, Field

from backend.app.core.llm_client import extract_json_object, post_omniroute_chat
from backend.app.explainer.board_agent import _clean_text, _sanitize_latex_arg
from backend.app.explainer.explain import Level
from backend.app.mathsolver.checker import check_equivalent

QUIZ_PROMPT = """You are a teacher checking whether a student understood the lesson that is on the board.
Write exactly 3 short questions about THAT lesson only, from easy to slightly harder.
Use a "math" question when the answer is a number, expression or equation; otherwise a "choice" question.
Return ONLY JSON:
{"questions": [
  {"kind": "math", "question": "plain words, at most 160 characters", "answer_latex": "valid LaTeX without $", "why": "one sentence explaining the answer"},
  {"kind": "choice", "question": "...", "choices": ["A", "B", "C"], "answer_index": 0, "why": "..."}
]}
Questions must be answerable from the lesson. Maths must be correct. No emojis."""


class QuizQuestion(BaseModel):
    kind: Literal["math", "choice"]
    question: str
    answer_latex: str = ""
    choices: list[str] = Field(default_factory=list)
    answer_index: int = -1
    why: str = ""


class QuizRequest(BaseModel):
    topic: str = Field(min_length=2, max_length=600)
    board_text: list[str] = Field(default_factory=list, max_length=80)
    level: Level = "beginner"


class QuizResponse(BaseModel):
    questions: list[QuizQuestion]


class GradeRequest(BaseModel):
    question: QuizQuestion
    answer: str = Field(default="", max_length=300)
    choice_index: int = -1


class GradeResponse(BaseModel):
    correct: bool
    expected: str
    why: str
    method: Literal["sympy", "choice", "text"]


def _normalize_question(raw: Any) -> QuizQuestion | None:
    if not isinstance(raw, dict):
        return None
    question = _clean_text(raw.get("question"), 200).replace("\n", " ")
    why = _clean_text(raw.get("why"), 240).replace("\n", " ")
    if not question:
        return None
    if raw.get("kind") == "choice":
        choices = [_clean_text(c, 120) for c in (raw.get("choices") or []) if str(c).strip()][:5]
        try:
            index = int(raw.get("answer_index", -1))
        except (TypeError, ValueError):
            return None
        if len(choices) < 2 or not 0 <= index < len(choices):
            return None
        return QuizQuestion(kind="choice", question=question, choices=choices, answer_index=index, why=why)
    latex = _sanitize_latex_arg(raw.get("answer_latex"))
    if not latex:
        return None
    return QuizQuestion(kind="math", question=question, answer_latex=latex, why=why)


async def make_quiz(req: QuizRequest, ask_chat: Callable[..., Awaitable[str]] = post_omniroute_chat) -> QuizResponse:
    board = "\n".join(f"- {line[:160]}" for line in req.board_text[-40:] if line.strip()) or "- (the board is empty)"
    user = f"Student level: {req.level}\nLesson topic: {req.topic.strip()}\nWhat is on the board:\n{board}\nReturn ONLY the JSON now."
    reply = await ask_chat(QUIZ_PROMPT, user, temperature=0.3, max_tokens=1200, timeout_s=25.0, persona="understanding_check")
    parsed = extract_json_object(str(reply))
    questions = [q for q in (_normalize_question(r) for r in (parsed.get("questions") or [])[:5]) if q is not None][:3]
    if not questions:
        raise ValueError("The tutor could not write questions for this lesson.")
    return QuizResponse(questions=questions)


def _strip_lhs(expr: str) -> str:
    """'x = 3' -> '3' when the expected answer is a bare value, so a student may answer either way."""
    return expr.split("=", 1)[1].strip() if expr.count("=") == 1 else expr


async def grade(req: GradeRequest) -> GradeResponse:
    q = req.question
    if q.kind == "choice":
        ok = 0 <= req.choice_index < len(q.choices) and req.choice_index == q.answer_index
        expected = q.choices[q.answer_index] if 0 <= q.answer_index < len(q.choices) else ""
        return GradeResponse(correct=ok, expected=expected, why=q.why, method="choice")

    answer = req.answer.strip().strip("$").strip()
    if not answer:
        return GradeResponse(correct=False, expected=q.answer_latex, why=q.why, method="text")
    candidates = {(q.answer_latex, answer), (_strip_lhs(q.answer_latex), _strip_lhs(answer))}
    for expected, given in candidates:
        try:
            result = await check_equivalent(expected, given)
        except Exception:  # the sandboxed checker failing must not break grading
            continue
        if result.get("same") is True:
            return GradeResponse(correct=True, expected=q.answer_latex, why=q.why, method="sympy")
    plain = answer.replace(" ", "").lower() == q.answer_latex.replace(" ", "").lower()
    return GradeResponse(correct=plain, expected=q.answer_latex, why=q.why, method="sympy" if not plain else "text")
