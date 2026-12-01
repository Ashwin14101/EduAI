"""Tests for the personal mentor: pure rules (logic.py) and HTTP routes (api/mentor.py)."""

from __future__ import annotations

import datetime
import uuid

import pytest
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

from backend.app.main import app
from backend.app.mentor.logic import (
    MAX_PLAN_DAYS,
    SkillNeed,
    adapt_from_reflection,
    build_study_plan,
    compute_streaks,
    goal_percent,
    week_start,
)

TODAY = datetime.date(2026, 12, 1)


# ------------------------------------------------------------------ study plan (pure)
def _skills(*pairs: tuple[str, float]) -> list[SkillNeed]:
    return [SkillNeed(skill_id=sid, name=f"Skill {sid}", mastery=m) for sid, m in pairs]


def test_plan_covers_each_day_until_exam_excluding_exam_day() -> None:
    plan = build_study_plan(_skills(("a", 0.2)), TODAY + datetime.timedelta(days=4), TODAY, 40)
    assert [d.day for d in plan] == [TODAY + datetime.timedelta(days=i) for i in range(4)]


def test_plan_splits_exact_daily_minutes() -> None:
    plan = build_study_plan(_skills(("a", 0.1), ("b", 0.4), ("c", 0.7)), TODAY + datetime.timedelta(days=3), TODAY, 50)
    assert all(day.total_minutes == 50 for day in plan)


def test_plan_puts_weakest_skill_first_and_skips_mastered() -> None:
    skills = _skills(("weak", 0.1), ("mid", 0.5), ("mastered", 0.95))
    plan = build_study_plan(skills, TODAY + datetime.timedelta(days=1), TODAY, 40)
    focus_ids = [item.skill_id for item in plan[0].focus]
    assert focus_ids[0] == "weak"
    assert "mastered" not in focus_ids


def test_plan_rotates_topics_so_every_weak_skill_appears() -> None:
    skills = _skills(("a", 0.0), ("b", 0.1), ("c", 0.2))
    plan = build_study_plan(skills, TODAY + datetime.timedelta(days=10), TODAY, 20)
    seen = {item.skill_id for day in plan for item in day.focus}
    assert seen == {"a", "b", "c"}


def test_plan_rejects_past_or_too_far_exam_and_bad_minutes() -> None:
    skills = _skills(("a", 0.2))
    with pytest.raises(ValueError, match="after today"):
        build_study_plan(skills, TODAY, TODAY, 40)
    with pytest.raises(ValueError, match="within"):
        build_study_plan(skills, TODAY + datetime.timedelta(days=MAX_PLAN_DAYS + 1), TODAY, 40)
    with pytest.raises(ValueError, match="daily_minutes"):
        build_study_plan(skills, TODAY + datetime.timedelta(days=2), TODAY, 5)


@settings(max_examples=60, deadline=None)
@given(
    days=st.integers(min_value=1, max_value=MAX_PLAN_DAYS),
    minutes=st.integers(min_value=10, max_value=240),
    masteries=st.lists(st.floats(min_value=0.0, max_value=1.0, allow_nan=False), min_size=1, max_size=8),
)
def test_plan_property_days_and_minutes(days: int, minutes: int, masteries: list[float]) -> None:
    skills = [SkillNeed(skill_id=str(i), name=f"S{i}", mastery=m) for i, m in enumerate(masteries)]
    plan = build_study_plan(skills, TODAY + datetime.timedelta(days=days), TODAY, minutes)
    assert len(plan) == days
    assert all(day.total_minutes == minutes for day in plan)
    assert all(1 <= len(day.focus) <= 3 for day in plan)


# ------------------------------------------------------------------ streaks, goals, weeks (pure)
def test_streak_counts_consecutive_days_ending_today() -> None:
    days = {TODAY - datetime.timedelta(days=i) for i in range(3)}
    assert compute_streaks(days, TODAY) == (3, 3)


def test_streak_survives_until_today_is_logged() -> None:
    days = {TODAY - datetime.timedelta(days=1), TODAY - datetime.timedelta(days=2)}
    assert compute_streaks(days, TODAY) == (2, 2)


def test_streak_resets_after_a_gap_but_keeps_longest() -> None:
    old_run = {TODAY - datetime.timedelta(days=i) for i in range(10, 15)}
    recent = {TODAY}
    assert compute_streaks(old_run | recent, TODAY) == (1, 5)


def test_goal_percent_is_capped_and_safe_for_zero_target() -> None:
    assert goal_percent(3, 10) == 30
    assert goal_percent(15, 10) == 100
    assert goal_percent(1, 0) == 0


def test_week_start_is_monday() -> None:
    assert week_start(TODAY) == datetime.date(2026, 11, 30)
    assert week_start(datetime.date(2026, 11, 30)) == datetime.date(2026, 11, 30)


def test_reflection_adapts_time_and_advice() -> None:
    heavy = adapt_from_reflection(understanding=3, workload=5, confidence=3)
    light = adapt_from_reflection(understanding=5, workload=1, confidence=5)
    assert heavy.daily_minutes_factor == pytest.approx(0.8)
    assert light.daily_minutes_factor == pytest.approx(1.2)
    assert "revisiting" in adapt_from_reflection(1, 3, 3).advice
    assert "move on" in light.advice


def test_reflection_rejects_out_of_range_ratings() -> None:
    with pytest.raises(ValueError, match="between 1 and 5"):
        adapt_from_reflection(understanding=0, workload=3, confidence=3)


# ------------------------------------------------------------------ HTTP routes (real Postgres)
@pytest.fixture()
def client() -> TestClient:
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def sid() -> str:
    return f"test-{uuid.uuid4().hex[:12]}"


def test_profile_round_trip(client: TestClient, sid: str) -> None:
    assert client.get("/api/v1/mentor/profile", params={"student_id": sid}).json()["daily_minutes"] == 45
    saved = client.put(
        "/api/v1/mentor/profile", params={"student_id": sid}, json={"display_name": "  Asha ", "daily_minutes": 60}
    ).json()
    assert saved["display_name"] == "Asha"
    assert saved["daily_minutes"] == 60


def test_profile_rejects_out_of_range_minutes(client: TestClient, sid: str) -> None:
    resp = client.put("/api/v1/mentor/profile", params={"student_id": sid}, json={"daily_minutes": 999})
    assert resp.status_code == 422


def test_plan_requires_known_subject_and_future_date(client: TestClient, sid: str) -> None:
    future = (TODAY + datetime.timedelta(days=5)).isoformat()
    unknown = client.put("/api/v1/mentor/plan", params={"student_id": sid}, json={"subject": "no_such_subject", "exam_date": future})
    assert unknown.status_code == 404
    bad_name = client.put("/api/v1/mentor/plan", params={"student_id": sid}, json={"subject": "../etc", "exam_date": future})
    assert bad_name.status_code == 422


def test_plan_builds_schedule_from_real_roadmap(client: TestClient, sid: str) -> None:
    exam = (datetime.date.today() + datetime.timedelta(days=4)).isoformat()
    resp = client.put("/api/v1/mentor/plan", params={"student_id": sid}, json={"subject": "math", "exam_date": exam})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["exam"]["subject"] == "math"
    assert len(body["days"]) == 4
    assert all(day["total_minutes"] == body["daily_minutes"] for day in body["days"])
    assert body["days"][0]["focus"][0]["name"]


def test_streak_check_in_is_idempotent(client: TestClient, sid: str) -> None:
    first = client.post("/api/v1/mentor/streak/check-in", params={"student_id": sid}).json()
    second = client.post("/api/v1/mentor/streak/check-in", params={"student_id": sid}).json()
    assert first["current_streak"] == 1
    assert second["current_streak"] == 1
    assert second["total_study_days"] == 1
    assert second["studied_today"] is True
    assert len(second["last_30_days"]) == 30


def test_goal_lifecycle_and_ownership(client: TestClient, sid: str) -> None:
    other = f"other-{uuid.uuid4().hex[:8]}"
    created = client.post(
        "/api/v1/mentor/goals", params={"student_id": sid}, json={"title": "Finish chapter 3", "unit": "problems", "target": 4}
    )
    assert created.status_code == 201
    goal_id = created.json()["id"]

    half = client.patch(f"/api/v1/mentor/goals/{goal_id}", params={"student_id": sid}, json={"progress": 2}).json()
    assert half["percent"] == 50
    assert half["completed"] is False

    done = client.patch(f"/api/v1/mentor/goals/{goal_id}", params={"student_id": sid}, json={"progress": 4}).json()
    assert done["completed"] is True
    assert done["percent"] == 100

    assert client.patch(f"/api/v1/mentor/goals/{goal_id}", params={"student_id": other}, json={"progress": 1}).status_code == 404
    assert client.delete(f"/api/v1/mentor/goals/{goal_id}", params={"student_id": sid}).status_code == 204
    assert client.get("/api/v1/mentor/goals", params={"student_id": sid}).json()["goals"] == []


def test_reflection_is_one_per_week_and_adjusts_minutes(client: TestClient, sid: str) -> None:
    client.put("/api/v1/mentor/profile", params={"student_id": sid}, json={"daily_minutes": 100})
    payload = {"understanding": 3, "workload": 5, "confidence": 3, "note": "Too much maths"}
    first = client.post("/api/v1/mentor/reflections", params={"student_id": sid}, json=payload).json()
    assert first["daily_minutes_before"] == 100
    assert first["daily_minutes_after"] == 80

    client.post("/api/v1/mentor/reflections", params={"student_id": sid}, json={**payload, "workload": 3})
    history = client.get("/api/v1/mentor/reflections", params={"student_id": sid}).json()["reflections"]
    assert len(history) == 1
    assert history[0]["note"] == "Too much maths"


def test_my_data_export_and_delete(client: TestClient, sid: str) -> None:
    client.post("/api/v1/mentor/goals", params={"student_id": sid}, json={"title": "Read", "target": 3})
    client.post("/api/v1/mentor/streak/check-in", params={"student_id": sid})

    export = client.get("/api/v1/mentor/data", params={"student_id": sid}).json()
    assert export["student_id"] == sid
    assert len(export["goals"]) == 1
    assert len(export["study_days"]) == 1

    erased = client.delete("/api/v1/mentor/data", params={"student_id": sid}).json()
    assert erased["deleted_rows"]["mentor_goals"] == 1
    after = client.get("/api/v1/mentor/data", params={"student_id": sid}).json()
    assert after["goals"] == []
    assert after["study_days"] == []
