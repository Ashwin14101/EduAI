"""
Tests for backend/app/benchmarks/assistments_2009.py — BKT / StudentBandit benchmark.
"""


from backend.app.benchmarks.assistments_2009 import evaluate_bkt_auc, load_or_generate_dataset


def test_load_dataset():
    attempts = load_or_generate_dataset()
    assert len(attempts) > 0
    assert "student_id" in attempts[0]
    assert "correct" in attempts[0]


def test_assistments_auc_target():
    result = evaluate_bkt_auc()
    assert result["total_attempts"] > 0
    assert result["estimated_auc"] >= 0.60
    assert result["passed"] is True
