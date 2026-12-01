"""Unit tests for personalized feedback/materials (zero rule-based errors) and Excalidraw whiteboard state."""

import json
from unittest.mock import AsyncMock, patch

import pytest

from backend.app.board.whiteboard import (
    StudentInterruptPayload,
    WhiteboardSessionState,
)
from backend.app.personalization.materials import (
    PersonalizedMaterialRequest,
    generate_personalized_material,
    infer_adaptive_difficulty,
)
from backend.app.verifier import explainer
from backend.app.verifier.explainer import (
    FeedbackRequest,
    StudentPersonalizationProfile,
    generate_personalized_feedback,
)


def test_no_rule_based_error_templates_remain() -> None:
    assert not hasattr(explainer, "ERROR_EXPLANATIONS")


def test_infer_adaptive_difficulty_levels() -> None:
    assert infer_adaptive_difficulty(0.2) == "foundational_guided"
    assert infer_adaptive_difficulty(0.5) == "faded_scaffold"
    assert infer_adaptive_difficulty(0.9) == "challenge_extension"


@pytest.mark.asyncio
async def test_personalized_feedback_uses_student_profile() -> None:
    profile = StudentPersonalizationProfile(
        student_id="stu_1",
        preferred_lang="hinglish",
        learning_style="intuition_first",
        analogy_domain="cricket",
        mastery_level=0.35,
        recent_struggles=["chain rule"],
        persona_slug="hinglish_peer_tutor",
    )
    req = FeedbackRequest(
        subject="ml_ai",
        topic="Gradient Descent",
        student_work="theta_next = theta + lr * grad",
        verifier_fact="sign_mismatch_on_descent_step",
        profile=profile,
    )
    mock_reply = "Dekho, cricket mein ball neeche slope ki taraf jaati hai, isliye minus sign chahiye.\n\nTry flipping + to - in your update."
    with patch(
        "backend.app.verifier.explainer.post_omniroute_chat",
        new=AsyncMock(return_value=mock_reply),
    ):
        fb = await generate_personalized_feedback(req)

    assert fb.language == "hinglish"
    assert fb.persona_used == "hinglish_peer_tutor"
    assert "cricket" in fb.explanation
    assert "flipping" in fb.next_hint


@pytest.mark.asyncio
async def test_personalized_material_generation() -> None:
    profile = StudentPersonalizationProfile(
        student_id="stu_2",
        preferred_lang="en",
        learning_style="visual",
        analogy_domain="hiking downhill",
        mastery_level=0.6,
    )
    req = PersonalizedMaterialRequest(subject="ml_ai", topic="Gradient Descent", profile=profile)
    fake_json = json.dumps(
        {
            "title": "Hiking Down the Loss Valley",
            "personalized_hook": "Imagine finding camp in fog by stepping downhill.",
            "explanation_steps": ["Measure slope", "Step opposite gradient"],
            "board_mermaid_diagram": "flowchart TD\n  A[Slope] --> B[Step Down]",
            "key_formula_latex": r"\theta_{t+1} = \theta_t - \eta \nabla J",
            "faded_practice_prompt": "Fill in the sign: theta_1 = theta_0 ___ 0.1 * 4",
        }
    )
    with patch(
        "backend.app.personalization.materials.post_omniroute_chat",
        new=AsyncMock(return_value=fake_json),
    ):
        mat = await generate_personalized_material(req)

    assert mat.difficulty_level == "faded_scaffold"
    assert "flowchart TD" in mat.board_mermaid_diagram
    assert len(mat.explanation_steps) == 2


def test_whiteboard_checkpoint_rub_rewind_and_interrupt() -> None:
    board = WhiteboardSessionState(session_id="sess_1")
    board.elements = [
        {"id": "el_1", "type": "text", "customData": {"tag": "intro"}},
        {"id": "el_2", "type": "rectangle", "customData": {"tag": "bad_step"}},
    ]
    ckpt1 = board.create_checkpoint("After intro")
    board.elements.append({"id": "el_3", "type": "arrow", "customData": {"tag": "bad_step"}})

    interrupt_res = board.handle_interrupt(
        StudentInterruptPayload(
            question="Why did arrow point up?",
            selected_element_ids=["el_3"],
            preferred_recovery="rub_and_rewrite",
        )
    )
    assert interrupt_res["turn_epoch"] == 2
    assert interrupt_res["erased_count"] == 1
    assert [e["id"] for e in board.elements] == ["el_1", "el_2"]
    assert len(board.erased_history) == 1

    board.rewind_to_checkpoint(ckpt1.checkpoint_id)
    assert [e["id"] for e in board.elements] == ["el_1", "el_2"]
