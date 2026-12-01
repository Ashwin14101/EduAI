"""
EduAI v3.0 — Thompson Bandit for adaptive problem selection.
Each arm = a problem template ID. Beta(α, β) tracks success/failure.
"""

import random
from typing import Any, Optional


class ThompsonBandit:
    """Thompson Sampling bandit for selecting problem templates."""

    def __init__(self, alpha: float = 1.0, beta: float = 1.0):
        # Prior: start with 1 success, 1 failure (uniform prior)
        self.alpha = alpha
        self.beta = beta
        self.total_plays = 0

    def sample(self) -> float:
        """Draw a sample from Beta(α, β) for this arm."""
        return random.betavariate(self.alpha, self.beta)

    def update(self, success: bool) -> None:
        """Update parameters after a problem attempt.

        Args:
            success: True if student solved correctly, False otherwise.
        """
        if success:
            self.alpha += 1
        else:
            self.beta += 1
        self.total_plays += 1

    def select_arm(self, available_templates: list[str]) -> Optional[str]:
        """Select the best template using Thompson Sampling.

        Args:
            available_templates: List of template IDs to choose from.

        Returns:
            The selected template ID, or None if list is empty.
        """
        if not available_templates:
            return None

        best_template = None
        best_sample = -1.0

        for template_id in available_templates:
            sample = self.sample()
            if sample > best_sample:
                best_sample = sample
                best_template = template_id

        return best_template


class StudentBandit:
    """Per-student Thompson Bandit that selects problems based on mastery.

    Wraps ThompsonBandit and weights selection by the student's current
    mastery level per template, balancing exploration (new problem types)
    vs exploitation (known-mastery problems).

    Data flow:
    1. BKT engine updates mastery per template after each attempt
    2. StudentBandit.select_next_problem() picks the next template
    3. After verification, record_attempt() updates bandit + mastery
    """

    def __init__(self, student_id: str, template_ids: list[str]):
        self.student_id = student_id
        # All available template IDs for this student
        self.template_ids = template_ids
        # Each template -> (alpha, beta) for ThompsonBandit
        self.arm_stats: dict[str, tuple[float, float]] = {}
        # Current mastery per template (from BKT, 0.0 to 1.0)
        self.mastery_per_template: dict[str, float] = {}

        # Initialize all templates with uniform priors
        for t_id in template_ids:
            self.arm_stats[t_id] = (1.0, 1.0)  # alpha=1, beta=1
            self.mastery_per_template[t_id] = 0.5  # start uncertain

    def update_mastery(self, template_id: str, mastery: float) -> None:
        """Update mastery score for a template (from BKT engine).

        Args:
            template_id: The problem template ID
            mastery: Mastery score in [0.0, 1.0]
        """
        if template_id in self.mastery_per_template:
            self.mastery_per_template[template_id] = round(max(0.0, min(1.0, mastery)), 4)

    def select_next_problem(self) -> Optional[dict]:
        """Select the next problem using Thompson Sampling weighted by mastery.

        Strategy:
        1. For each available template, compute Thompson sample
        2. Weight by mastery: high mastery → trust the sample (exploitation)
           low mastery → add exploration bonus (try new things)
        3. Select template with highest weighted score
        4. Return problem details including template and difficulty

        Returns:
            dict with keys: template_id, template, difficulty, mastery,
            selection_reason — or None if no templates available.
        """
        if not self.template_ids:
            return None

        best_template = None
        best_weighted_score = -1.0

        for template_id in self.template_ids:
            if template_id not in self.arm_stats:
                continue

            alpha, beta = self.arm_stats[template_id]
            # Thompson sample from this arm's Beta distribution
            sample = random.betavariate(alpha, beta)

            # Current mastery for this template
            mastery = self.mastery_per_template.get(template_id, 0.5)

            # Weighted score: mastery drives exploitation,
            # exploration_factor encourages trying uncertain templates
            exploration_factor = 0.5
            weighted_score = sample * mastery + (1 - mastery) * exploration_factor

            if weighted_score > best_weighted_score:
                best_weighted_score = weighted_score
                best_template = template_id

        if best_template is None:
            return None

        # Get template details from registry
        from backend.app.problems.template_registry import registry
        template = registry.get(best_template)
        if template is None:
            return None

        # Infer difficulty from mastery
        difficulty = self._infer_difficulty(mastery)

        return {
            "template_id": best_template,
            "template": template,
            "difficulty": difficulty,
            "mastery": round(mastery, 4),
            "selection_reason": f"Thompson sampling: sample={round(random.betavariate(self.arm_stats[best_template][0], self.arm_stats[best_template][1]), 3)}, mastery={mastery:.2f}",
        }

    def _infer_difficulty(self, mastery: float) -> str:
        """Map mastery level to adaptive difficulty string."""
        if mastery < 0.35:
            return "foundational_guided"
        if mastery < 0.75:
            return "faded_scaffold"
        return "challenge_extension"

    def record_attempt(self, template_id: str, success: bool) -> None:
        """Record a problem attempt and update bandit + mastery.

        Called after the student attempts the problem and verification is done.

        Args:
            template_id: The problem template ID that was attempted
            success: True if student solved correctly, False otherwise
        """
        if template_id not in self.arm_stats:
            return

        # Update bandit parameters
        alpha, beta = self.arm_stats[template_id]
        if success:
            alpha += 1
        else:
            beta += 1
        self.arm_stats[template_id] = (alpha, beta)

        # Update mastery (simple BKT-inspired update)
        current_mastery = self.mastery_per_template.get(template_id, 0.5)
        if success:
            new_mastery = min(current_mastery + 0.1, 1.0)
        else:
            new_mastery = max(current_mastery - 0.1, 0.0)
        self.mastery_per_template[template_id] = round(new_mastery, 4)

    def get_mastery_summary(self) -> dict[str, Any]:
        """Get average mastery across all tracked templates.

        Returns:
            dict with student_id, average_mastery, templates_tracked,
            and per-template mastery breakdown.
        """
        if not self.mastery_per_template:
            return {"student_id": self.student_id, "average_mastery": 0.0, "templates_tracked": 0}

        avg_mastery = sum(self.mastery_per_template.values()) / len(self.mastery_per_template)
        return {
            "student_id": self.student_id,
            "average_mastery": round(avg_mastery, 4),
            "templates_tracked": len(self.mastery_per_template),
            "per_template": {k: round(v, 4) for k, v in self.mastery_per_template.items()},
        }
