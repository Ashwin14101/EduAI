"""
Unit tests for Bayesian Knowledge Tracing (BKT) and 60-second warmup decay.
"""

from datetime import datetime, timedelta, timezone

from backend.app.memory.bkt import BKTTracker, StudentKnowledgeState


def test_bkt_correct_answer_increases_mastery():
    tracker = BKTTracker(p_init=0.2, p_transit=0.1, p_slip=0.1, p_guess=0.2)
    initial_p = 0.2
    posterior = tracker.update(initial_p, correct=True)
    assert posterior > initial_p
    assert 0.0 <= posterior <= 1.0


def test_bkt_incorrect_answer_decreases_or_damps_mastery():
    tracker = BKTTracker(p_init=0.8, p_transit=0.1, p_slip=0.1, p_guess=0.2)
    initial_p = 0.8
    posterior = tracker.update(initial_p, correct=False)
    assert posterior < initial_p
    assert 0.0 <= posterior <= 1.0


def test_time_decay_reduces_mastery_over_absence():
    tracker = BKTTracker()
    initial_p = 0.9
    # 7 days of absence
    elapsed = 7 * 24 * 3600
    decayed = tracker.apply_time_decay(initial_p, elapsed)
    assert decayed < initial_p
    assert decayed >= tracker.p_init * 0.5  # respects floor


def test_student_knowledge_state_warmup():
    now = datetime.now(timezone.utc)
    past = now - timedelta(days=3)

    state = StudentKnowledgeState(
        student_id="student_123",
        skill_states={"recursion": 0.85, "pointers": 0.60},
        last_active=past.isoformat()
    )

    warmup_result = state.warm_up_on_login(now)
    assert warmup_result["student_id"] == "student_123"
    assert warmup_result["elapsed_seconds"] > 0
    assert "recursion" in warmup_result["skill_decays"]
    assert state.skills["recursion"] < 0.85
    assert len(warmup_result["recommended_review_skills"]) <= 3
