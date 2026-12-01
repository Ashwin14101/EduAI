"""Tests for Block 2 & Dossier Integrations: BKT, Jailed Python Sandbox, Transition Verifier & Bandit API."""

from __future__ import annotations

from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.memory.bkt import apply_forgetting_decay, update_bkt_mastery
from backend.app.sandboxes.python_runner import run_jailed_python
from backend.app.sandboxes.transition_verifier import verify_math_step


def test_bkt_mastery_and_decay() -> None:
    p1 = update_bkt_mastery(0.25, True)
    assert p1 > 0.25
    p2 = update_bkt_mastery(p1, False)
    assert p2 < p1 or p2 <= 0.99
    decayed = apply_forgetting_decay(0.85, hours_elapsed=144.0, half_life_hours=72.0)
    assert 0.15 <= decayed < 0.5


def test_jailed_python_runner_blocks_rce_and_runs_math() -> None:
    ok = run_jailed_python("import math\nprint(round(math.sqrt(144), 1))")
    assert ok["success"] is True
    assert "12.0" in ok["stdout"]
    assert ok["provenance"] == "sandbox_executed"

    blocked_import = run_jailed_python("import os\nprint(os.listdir('.'))")
    assert blocked_import["success"] is False
    assert blocked_import["provenance"] == "sandbox_rejected"

    blocked_open = run_jailed_python("print(open('/etc/passwd').read())")
    assert blocked_open["success"] is False
    assert blocked_open["provenance"] == "sandbox_rejected"

    blocked_alias = run_jailed_python("fn = __import__\nprint(fn('os').getcwd())")
    assert blocked_alias["success"] is False
    assert blocked_alias["provenance"] == "sandbox_rejected"


def test_transition_verifier_derivative_and_help_ladder() -> None:
    ok = verify_math_step(student_latex="6x + 5", expected_latex="3x^2 + 5x", mode="derivative")
    assert ok["is_correct"] is True
    assert ok["help_ladder"] is None

    bad = verify_math_step(student_latex="3x + 5", expected_latex="3x^2 + 5x", mode="derivative", hint_level=2)
    assert bad["is_correct"] is False
    assert bad["help_ladder"]["level"] == 2
    assert bad["help_ladder"]["answer_leaked"] is False

    ok_int = verify_math_step(student_latex="x^3 + C", expected_latex="3x^2", mode="integral")
    assert ok_int["is_correct"] is True
    assert "+ C" in ok_int["feedback"]

    bad_int = verify_math_step(student_latex="x^2", expected_latex="3x^2", mode="integral", hint_level=3)
    assert bad_int["is_correct"] is False
    assert bad_int["help_ladder"]["level"] == 3

    ok_vec = verify_math_step(
        student_latex="3\\hat{i} + 2\\hat{j} - \\hat{k}",
        expected_latex="2\\hat{j} + 3\\hat{i} - \\hat{k}",
        mode="vector",
    )
    assert ok_vec["is_correct"] is True


def test_sandbox_and_bandit_api_routes() -> None:
    with TestClient(app) as client:
        r_math = client.post(
            "/api/v1/sandbox/verify-math",
            json={"student_latex": "2*(x+1)", "expected_latex": "2x+2", "mode": "equivalence"},
        )
        assert r_math.status_code == 200
        assert r_math.json()["is_correct"] is True

        r_py = client.post(
            "/api/v1/sandbox/run-python",
            json={"code": "theta = 4.0\neta = 0.25\nprint(theta - eta * 4.0)"},
        )
        assert r_py.status_code == 200
        assert "3.0" in r_py.json()["stdout"]

        r_next = client.get("/api/v1/sandbox/bandit/next?student_id=stu_42")
        assert r_next.status_code == 200
        tpl_id = r_next.json()["template_id"]

        r_att = client.post(
            "/api/v1/sandbox/bandit/attempt",
            json={"student_id": "stu_42", "template_id": tpl_id, "success": True},
        )
        assert r_att.status_code == 200
        assert r_att.json()["bkt_mastery"] > 0.25
