"""Pure mentor rules: study planning, streaks, goal progress and reflection adaptation.

Nothing in this module touches the database or the network, so every rule can be
unit-tested directly. Thresholds are heuristics and are named constants so they are
easy to find and tune.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

MAX_PLAN_DAYS = 180
MIN_DAILY_MINUTES = 10
MAX_DAILY_MINUTES = 240
MASTERED_THRESHOLD = 0.85
# Heuristic: one focused session is assumed to close this share of a skill's gap.
REVIEW_GAIN = 0.15
MAX_TOPICS_PER_DAY = 3
MINUTES_PER_TOPIC = 20


@dataclass(frozen=True)
class SkillNeed:
    """A skill the student may need to study, with its current mastery in [0, 1]."""

    skill_id: str
    name: str
    mastery: float


@dataclass(frozen=True)
class FocusItem:
    """One skill scheduled on a given day."""

    skill_id: str
    name: str
    minutes: int


@dataclass(frozen=True)
class PlanDay:
    """A single day of the study plan."""

    day: date
    focus: tuple[FocusItem, ...]

    @property
    def total_minutes(self) -> int:
        return sum(item.minutes for item in self.focus)


@dataclass(frozen=True)
class Adaptation:
    """Changes the mentor makes to the next plan after a weekly reflection."""

    daily_minutes_factor: float
    advice: str


def _clamp01(value: float) -> float:
    return max(0.0, min(1.0, value))


def validate_daily_minutes(minutes: int) -> int:
    """Return ``minutes`` if it is inside the supported study-time range."""
    if not MIN_DAILY_MINUTES <= minutes <= MAX_DAILY_MINUTES:
        raise ValueError(f"daily_minutes must be between {MIN_DAILY_MINUTES} and {MAX_DAILY_MINUTES}")
    return minutes


def build_study_plan(
    skills: list[SkillNeed],
    exam_date: date,
    today: date,
    daily_minutes: int,
) -> list[PlanDay]:
    """Schedule the weakest skills first, day by day, up to the exam date.

    Each day picks the skills with the largest remaining gap (``1 - mastery``), splits
    the daily minutes across them, then lowers those gaps by ``REVIEW_GAIN`` so the
    plan rotates through topics instead of repeating one forever. The exam day itself
    is not scheduled.

    Raises:
        ValueError: if the exam is not in the future, is beyond ``MAX_PLAN_DAYS``, or
            the daily minutes are out of range.
    """
    validate_daily_minutes(daily_minutes)
    days_left = (exam_date - today).days
    if days_left < 1:
        raise ValueError("exam_date must be after today")
    if days_left > MAX_PLAN_DAYS:
        raise ValueError(f"exam_date must be within {MAX_PLAN_DAYS} days")
    if not skills:
        return []

    names = {s.skill_id: s.name for s in skills}
    order = [s.skill_id for s in skills]
    gap = {s.skill_id: 1.0 - _clamp01(s.mastery) for s in skills}
    per_day = max(1, min(MAX_TOPICS_PER_DAY, round(daily_minutes / MINUTES_PER_TOPIC)))

    plan: list[PlanDay] = []
    for offset in range(days_left):
        ranked = sorted(order, key=lambda sid: (-gap[sid], order.index(sid)))
        chosen = ranked[:per_day]
        base, remainder = divmod(daily_minutes, len(chosen))
        focus = tuple(
            FocusItem(skill_id=sid, name=names[sid], minutes=base + (1 if i < remainder else 0))
            for i, sid in enumerate(chosen)
        )
        plan.append(PlanDay(day=today + timedelta(days=offset), focus=focus))
        for sid in chosen:
            gap[sid] = max(0.0, gap[sid] - REVIEW_GAIN)
    return plan


def compute_streaks(active_days: set[date], today: date) -> tuple[int, int]:
    """Return ``(current_streak, longest_streak)`` in consecutive study days.

    The current streak still counts if today is not yet logged but yesterday was, so a
    student is not penalised before they have had a chance to study that day.
    """
    if not active_days:
        return 0, 0

    cursor = today if today in active_days else today - timedelta(days=1)
    current = 0
    while cursor in active_days:
        current += 1
        cursor -= timedelta(days=1)

    longest = 0
    run = 0
    previous: date | None = None
    for day in sorted(active_days):
        run = run + 1 if previous is not None and (day - previous).days == 1 else 1
        longest = max(longest, run)
        previous = day
    return current, longest


def goal_percent(progress: int, target: int) -> int:
    """Progress as a whole percentage, capped at 100."""
    if target <= 0:
        return 0
    return min(100, round(100 * progress / target))


def week_start(day: date) -> date:
    """Monday of the week containing ``day``."""
    return day - timedelta(days=day.weekday())


def adapt_from_reflection(understanding: int, workload: int, confidence: int) -> Adaptation:
    """Turn a 1–5 weekly reflection into a study-time factor and plain advice.

    ``workload`` is 1 (far too light) to 5 (far too heavy). The factor scales the
    student's daily minutes for the next plan.
    """
    for name, value in (("understanding", understanding), ("workload", workload), ("confidence", confidence)):
        if not 1 <= value <= 5:
            raise ValueError(f"{name} must be between 1 and 5")

    if workload >= 4:
        factor = 0.8
        load_note = "Workload felt heavy, so next week's daily time drops by 20%."
    elif workload <= 2:
        factor = 1.2
        load_note = "Workload felt light, so next week's daily time rises by 20%."
    else:
        factor = 1.0
        load_note = "Workload felt right, so daily time stays the same."

    if understanding <= 2 or confidence <= 2:
        topic_note = "Start next week by revisiting your weakest topics before new material."
    elif understanding >= 4 and confidence >= 4:
        topic_note = "You are ready to move on: add one new topic to next week's plan."
    else:
        topic_note = "Keep the current topics and add one review session per week."

    return Adaptation(daily_minutes_factor=factor, advice=f"{topic_note} {load_note}")
