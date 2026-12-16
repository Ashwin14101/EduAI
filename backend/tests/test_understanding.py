"""Check my understanding: questions from the model, grading by SymPy (maths) or index (choices)."""

from __future__ import annotations

import json
from typing import Any

import pytest

from backend.app.explainer.understanding import GradeRequest, QuizQuestion, QuizRequest, grade, make_quiz

MATH_Q = QuizQuestion(kind="math", question="Solve 2x + 3 = 11", answer_latex="x=4", why="Subtract 3, then divide by 2.")
CHOICE_Q = QuizQuestion(kind="choice", question="Pick the root", choices=["1", "2", "5"], answer_index=1, why="2^2-5*2+6=0")


@pytest.mark.asyncio
@pytest.mark.parametrize("answer", ["x=4", "4", "4=x", "8/2", "x = 4"])
async def test_equivalent_maths_answers_are_accepted(answer: str) -> None:
    res = await grade(GradeRequest(question=MATH_Q, answer=answer))
    assert res.correct, answer


@pytest.mark.asyncio
@pytest.mark.parametrize("answer", ["x=5", "5", "", "four-ish"])
async def test_wrong_maths_answers_are_rejected_with_the_reason(answer: str) -> None:
    res = await grade(GradeRequest(question=MATH_Q, answer=answer))
    assert not res.correct
    assert res.expected == "x=4"
    assert res.why


@pytest.mark.asyncio
async def test_choice_grading_uses_the_index() -> None:
    assert (await grade(GradeRequest(question=CHOICE_Q, choice_index=1))).correct
    wrong = await grade(GradeRequest(question=CHOICE_Q, choice_index=2))
    assert not wrong.correct and wrong.expected == "2"


@pytest.mark.asyncio
async def test_quiz_keeps_only_well_formed_questions() -> None:
    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return json.dumps({"questions": [
            {"kind": "math", "question": "Solve 2x=8", "answer_latex": "x=4", "why": "divide by 2"},
            {"kind": "choice", "question": "Bad index", "choices": ["a", "b"], "answer_index": 7},
            {"kind": "math", "question": "Broken", "answer_latex": "\\frac{"},
            {"kind": "choice", "question": "Which is prime?", "choices": ["4", "7"], "answer_index": 1, "why": "7"},
        ]})

    quiz = await make_quiz(QuizRequest(topic="Linear equations", board_text=["2x + 3 = 11"]), ask_chat=fake_chat)
    assert [q.question for q in quiz.questions] == ["Solve 2x=8", "Which is prime?"]


@pytest.mark.asyncio
async def test_quiz_with_no_usable_questions_raises() -> None:
    async def fake_chat(*_a: Any, **_k: Any) -> str:
        return json.dumps({"questions": []})

    with pytest.raises(ValueError):
        await make_quiz(QuizRequest(topic="anything"), ask_chat=fake_chat)
