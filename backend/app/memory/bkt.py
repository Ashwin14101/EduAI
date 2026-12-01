"""
EduAI v3.0 — Bayesian Knowledge Tracing (BKT) with 60-Second Forgetting / Decay Warm-Up.
Tracks student mastery per skill and applies exponential time-decay between login sessions.
"""

import math
from datetime import datetime, timezone
from typing import Any, Dict, Optional


class BKTTracker:
    """Bayesian Knowledge Tracing (Corbett & Anderson, 1995) with time decay.

    Parameters:
        p_init (float): Probability that student already knows skill initially.
        p_transit (float): Probability of learning the skill during an opportunity (transition).
        p_slip (float): Probability that student knows skill but makes an error.
        p_guess (float): Probability that student doesn't know skill but guesses correctly.
        decay_lambda (float): Exponential decay factor for time elapsed between sessions.
    """

    def __init__(
        self,
        p_init: float = 0.2,
        p_transit: float = 0.1,
        p_slip: float = 0.1,
        p_guess: float = 0.2,
        decay_lambda: float = 0.005,  # per minute of inactivity
    ):
        self.p_init = p_init
        self.p_transit = p_transit
        self.p_slip = p_slip
        self.p_guess = p_guess
        self.decay_lambda = decay_lambda

    def update(self, p_known: float, correct: bool) -> float:
        """Update probability of mastery given a correct/incorrect attempt (Bayes' Rule)."""
        if correct:
            p_correct_given_l = 1.0 - self.p_slip
            p_correct_given_not_l = self.p_guess
            p_correct = p_correct_given_l * p_known + p_correct_given_not_l * (1.0 - p_known)

            if p_correct == 0.0:
                p_posterior = p_known
            else:
                p_posterior = (p_correct_given_l * p_known) / p_correct
        else:
            p_incorrect_given_l = self.p_slip
            p_incorrect_given_not_l = 1.0 - self.p_guess
            p_incorrect = p_incorrect_given_l * p_known + p_incorrect_given_not_l * (1.0 - p_known)

            if p_incorrect == 0.0:
                p_posterior = p_known
            else:
                p_posterior = (p_incorrect_given_l * p_known) / p_incorrect

        p_next = p_posterior + (1.0 - p_posterior) * self.p_transit
        return round(max(0.0, min(1.0, p_next)), 4)

    def apply_time_decay(self, p_known: float, hours_elapsed: float = 0.0, half_life_hours: float = 72.0, elapsed_seconds: Optional[float] = None) -> float:
        """Apply exponential decay for time elapsed between sessions (forgetting curve)."""
        if elapsed_seconds is not None:
            hours_elapsed = elapsed_seconds / 3600.0

        if hours_elapsed <= 0:
            return p_known

        # Half-life exponential decay: M(t) = M_0 * (0.5)^(t / half_life)
        decay_factor = math.pow(0.5, hours_elapsed / half_life_hours)
        decayed = p_known * decay_factor

        floor = self.p_init * 0.5
        return round(max(floor, min(1.0, decayed)), 4)


# Global default tracker instance for legacy route compatibility
_GLOBAL_TRACKER = BKTTracker()

def update_bkt_mastery(p_known: float, correct: bool) -> float:
    """Legacy helper function for backend/app/api/sandbox.py."""
    return _GLOBAL_TRACKER.update(p_known, correct)

def apply_forgetting_decay(p_known: float, hours_elapsed: float = 0.0, half_life_hours: float = 72.0) -> float:
    """Legacy helper function for backend/app/api/sandbox.py."""
    return _GLOBAL_TRACKER.apply_time_decay(p_known, hours_elapsed=hours_elapsed, half_life_hours=half_life_hours)


class StudentKnowledgeState:
    """Manages student skill mastery across all enrolled concepts, incorporating 60-second warmup."""

    def __init__(self, student_id: str, skill_states: Optional[Dict[str, float]] = None, last_active: Optional[str] = None):
        self.student_id = student_id
        self.skills: Dict[str, float] = skill_states or {}
        self.last_active = last_active or datetime.now(timezone.utc).isoformat()
        self.tracker = BKTTracker()

    def warm_up_on_login(self, current_time: Optional[datetime] = None) -> Dict[str, Any]:
        """Performs 60-second warmup sequence: computes skill decay since last login."""
        now = current_time or datetime.now(timezone.utc)
        last_active_dt = now
        if isinstance(self.last_active, str) and self.last_active.strip():
            try:
                last_active_dt = datetime.fromisoformat(self.last_active.replace('Z', '+00:00'))
            except (ValueError, TypeError):
                last_active_dt = now
        elif isinstance(self.last_active, datetime):
            last_active_dt = self.last_active

        elapsed_seconds = max(0.0, (now - last_active_dt).total_seconds())
        hours_elapsed = elapsed_seconds / 3600.0

        decayed_summary = {}
        for skill_id, p_known in list(self.skills.items()):
            try:
                val = float(p_known)
            except (ValueError, TypeError):
                val = self.tracker.p_init
            new_p = self.tracker.apply_time_decay(val, hours_elapsed=hours_elapsed)
            decayed_summary[skill_id] = {
                "previous_mastery": val,
                "current_mastery": new_p,
                "delta": round(new_p - val, 4),
            }
            self.skills[skill_id] = new_p

        self.last_active = now.isoformat()

        sorted_skills = sorted(self.skills.items(), key=lambda x: x[1])
        review_targets = [s[0] for s in sorted_skills[:3]]

        return {
            "student_id": self.student_id,
            "elapsed_seconds": round(elapsed_seconds, 1),
            "elapsed_hours": round(hours_elapsed, 2),
            "skill_decays": decayed_summary,
            "recommended_review_skills": review_targets,
            "warmup_message": f"Welcome back! Loaded {len(self.skills)} skills. Applied 60s forgetting curve across {round(hours_elapsed, 2)} hours of absence.",
        }

    def record_attempt(self, skill_id: str, correct: bool) -> float:
        """Record skill attempt, run BKT update, and return new mastery."""
        try:
            current_p = float(self.skills.get(skill_id, self.tracker.p_init))
        except (ValueError, TypeError):
            current_p = self.tracker.p_init
        new_p = self.tracker.update(current_p, correct)
        self.skills[skill_id] = new_p
        return new_p
