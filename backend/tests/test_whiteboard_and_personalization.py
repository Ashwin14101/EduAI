"""Tests for Excalidraw whiteboard state & personalized zero-rule-based materials/feedback."""

import json
from typing import Any

from fastapi.testclient import TestClient

from backend.app.board.whiteboard import StudentInterruptPayload, WhiteboardSessionState
from backend.app.main import app
from backend.app.personalization.materials import infer_adaptive_difficulty
from backend.app.verifier import explainer


def test_no_rule_based_error_table_present() -> None:
    assert not hasattr(explainer, "ERROR_EXPLANATIONS")


def test_whiteboard_checkpoint_rub_rewind_and_interrupt() -> None:
    board = WhiteboardSessionState(session_id="s1")
    board.elements = [
        {"id": "el1", "type": "text", "text": "Step 1", "customData": {"tag": "act1"}},
        {"id": "el2", "type": "text", "text": "Step 2", "customData": {"tag": "act2"}},
    ]
    ckpt1 = board.create_checkpoint("After Step 2")
    board.elements.append({"id": "el3", "type": "text", "text": "Step 3", "customData": {"tag": "act3"}})

    interrupt_res = board.handle_interrupt(
        StudentInterruptPayload(
            question="Why did Step 3 flip sign?",
            selected_element_ids=["el3"],
            preferred_recovery="rub_and_rewrite",
        )
    )
    assert interrupt_res["turn_epoch"] == 2
    assert interrupt_res["erased_count"] == 1
    assert [el["id"] for el in board.elements] == ["el1", "el2"]
    assert len(board.erased_history) == 1

    board.rewind_to_checkpoint(ckpt1.checkpoint_id)
    assert [el["id"] for el in board.elements] == ["el1", "el2"]


def test_adaptive_difficulty_levels() -> None:
    assert infer_adaptive_difficulty(0.2) == "foundational_guided"
    assert infer_adaptive_difficulty(0.55) == "faded_scaffold"
    assert infer_adaptive_difficulty(0.9) == "challenge_extension"


def test_api_board_and_personalized_endpoints(monkeypatch: Any) -> None:
    async def fake_chat(
        system_prompt: str,
        user_prompt: str,
        *,
        model: str = "omni-channel-combo",
        temperature: float = 0.4,
        max_tokens: int = 700,
    ) -> str:
        if "Respond with valid JSON" in system_prompt:
            return json.dumps(
                {
                    "title": "Gradient Descent via Cricket",
                    "personalized_hook": "Think of bowling adjustments down a slope.",
                    "explanation_steps": ["Measure pitch slope", "Step opposite gradient"],
                    "board_mermaid_diagram": "flowchart TD\n  A[Loss] --> B[Grad]",
                    "key_formula_latex": "\\theta_{t+1} = \\theta_t - \\eta \\nabla J",
                    "faded_practice_prompt": "Update theta when grad = 2 and eta = 0.1.",
                }
            )
        return "Look at the slope sign first.\n\nTry substituting eta = 0.1."

    monkeypatch.setattr("backend.app.verifier.explainer.post_omniroute_chat", fake_chat)
    monkeypatch.setattr("backend.app.personalization.materials.post_omniroute_chat", fake_chat)

    client = TestClient(app)
    r_root = client.get("/")
    assert r_root.status_code == 200

    profile = {
        "student_id": "stu-1",
        "preferred_lang": "hinglish",
        "learning_style": "intuition_first",
        "analogy_domain": "cricket",
        "mastery_level": 0.4,
        "recent_struggles": ["sign_direction"],
        "persona_slug": "hinglish_peer_tutor",
    }
    r_mat = client.post(
        "/api/v1/personalization/materials",
        json={"subject": "ml_ai", "topic": "Gradient Descent", "profile": profile},
    )
    assert r_mat.status_code == 200
    assert r_mat.json()["difficulty_level"] == "faded_scaffold"

    r_fb = client.post(
        "/api/v1/personalization/feedback",
        json={
            "subject": "ml_ai",
            "topic": "Gradient Descent",
            "student_work": "theta + eta * grad",
            "verifier_fact": "descent moves opposite gradient",
            "profile": profile,
        },
    )
    assert r_fb.status_code == 200
    assert "slope" in r_fb.json()["explanation"]
