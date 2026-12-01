"""Personal mentor API: study planner, streaks, goals, weekly reflection and 'my data'.

Every route takes ``student_id`` as a query parameter, matching the existing memory API.
This is a single-learner identity, not authentication: anyone who knows an id can read
that id's data. Auth is out of scope for this release and is listed as a limitation.
"""

from __future__ import annotations

import datetime
import re
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.api.knowledge import _CUSTOM_ROADMAPS
from backend.app.api.memory import forget_student_state, get_student_state
from backend.app.core.database import get_db
from backend.app.knowledge.seeder import get_cached_roadmap
from backend.app.mentor.logic import (
    MAX_DAILY_MINUTES,
    MIN_DAILY_MINUTES,
    SkillNeed,
    adapt_from_reflection,
    build_study_plan,
    compute_streaks,
    goal_percent,
    week_start,
)
from backend.app.mentor.models import (
    MentorExamPlan,
    MentorGoal,
    MentorProfile,
    MentorReflection,
    MentorStudyDay,
)

router = APIRouter()

DEFAULT_STUDENT = "student-default"
_SUBJECT_RE = re.compile(r"^[a-z0-9_]{1,120}$")

StudentQuery = Annotated[str, Query(max_length=64, description="Learner identifier")]
Db = Annotated[AsyncSession, Depends(get_db)]


# ---------------------------------------------------------------- request models
class ProfileUpdate(BaseModel):
    display_name: str = Field(default="", max_length=120)
    daily_minutes: int = Field(ge=MIN_DAILY_MINUTES, le=MAX_DAILY_MINUTES)


class PlanRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=120)
    exam_date: datetime.date


class GoalCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    unit: str = Field(default="topics", min_length=1, max_length=40)
    target: int = Field(ge=1, le=10000)


class GoalProgressUpdate(BaseModel):
    progress: int = Field(ge=0, le=10000)


class ReflectionCreate(BaseModel):
    understanding: int = Field(ge=1, le=5)
    workload: int = Field(ge=1, le=5)
    confidence: int = Field(ge=1, le=5)
    note: str = Field(default="", max_length=1000)


# ---------------------------------------------------------------- helpers
def _student(student_id: str) -> str:
    clean = student_id.strip() if student_id else ""
    return clean or DEFAULT_STUDENT


def _today() -> datetime.date:
    return datetime.date.today()


async def _get_profile(db: AsyncSession, sid: str) -> MentorProfile:
    profile = await db.get(MentorProfile, sid)
    if profile is None:
        profile = MentorProfile(student_id=sid, display_name="", daily_minutes=45)
        db.add(profile)
        await db.commit()
    return profile


async def _subject_skills(subject: str) -> list[dict[str, Any]] | None:
    """Skills for a subject, from a built-in or user-generated roadmap."""
    if not _SUBJECT_RE.match(subject):
        return None
    roadmap: dict[str, Any] | None = _CUSTOM_ROADMAPS.get(subject) or await get_cached_roadmap(subject)
    if not roadmap:
        return None
    skills = roadmap.get("skills")
    return list(skills) if isinstance(skills, list) else None


def _mastery_needs(sid: str, skills: list[dict[str, Any]]) -> list[SkillNeed]:
    state = get_student_state(sid)
    needs: list[SkillNeed] = []
    for skill in skills:
        skill_id = str(skill.get("id"))
        raw = state.skills.get(skill_id, state.tracker.p_init)
        needs.append(SkillNeed(skill_id=skill_id, name=str(skill.get("name", skill_id)), mastery=float(raw)))
    return needs


def _iso(value: datetime.date | datetime.datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _goal_dict(goal: MentorGoal) -> dict[str, Any]:
    return {
        "id": goal.id,
        "title": goal.title,
        "unit": goal.unit,
        "target": goal.target,
        "progress": goal.progress,
        "percent": goal_percent(goal.progress, goal.target),
        "completed": goal.completed_at is not None,
        "created_at": _iso(goal.created_at),
        "completed_at": _iso(goal.completed_at),
    }


def _reflection_dict(row: MentorReflection) -> dict[str, Any]:
    return {
        "id": row.id,
        "week_start": _iso(row.week_start),
        "understanding": row.understanding,
        "workload": row.workload,
        "confidence": row.confidence,
        "note": row.note,
        "advice": row.advice,
        "created_at": _iso(row.created_at),
    }


async def _study_dates(db: AsyncSession, sid: str) -> set[datetime.date]:
    rows = await db.scalars(select(MentorStudyDay.study_date).where(MentorStudyDay.student_id == sid))
    return set(rows)


# ---------------------------------------------------------------- profile
@router.get("/profile")
async def get_profile(db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    sid = _student(student_id)
    profile = await _get_profile(db, sid)
    return {"student_id": sid, "display_name": profile.display_name, "daily_minutes": profile.daily_minutes}


@router.put("/profile")
async def update_profile(body: ProfileUpdate, db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    sid = _student(student_id)
    profile = await _get_profile(db, sid)
    profile.display_name = body.display_name.strip()
    profile.daily_minutes = body.daily_minutes
    await db.commit()
    return {"student_id": sid, "display_name": profile.display_name, "daily_minutes": profile.daily_minutes}


# ---------------------------------------------------------------- study planner
@router.get("/plan")
async def get_plan(db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    """Return the saved exam plan, rebuilt from the student's current mastery."""
    sid = _student(student_id)
    exam = await db.get(MentorExamPlan, sid)
    if exam is None:
        return {"exam": None, "days": [], "message": "Set an exam date to build your study plan."}

    today = _today()
    days_left = (exam.exam_date - today).days
    exam_info = {"subject": exam.subject, "exam_date": _iso(exam.exam_date), "days_left": days_left}
    skills = await _subject_skills(exam.subject)
    if skills is None:
        return {"exam": exam_info, "days": [], "message": "This subject's roadmap is no longer available."}
    if days_left < 1:
        return {"exam": exam_info, "days": [], "message": "Your exam date has passed. Set a new one to continue."}

    profile = await _get_profile(db, sid)
    plan = build_study_plan(_mastery_needs(sid, skills), exam.exam_date, today, profile.daily_minutes)
    return {
        "exam": exam_info,
        "daily_minutes": profile.daily_minutes,
        "days": [
            {
                "date": _iso(day.day),
                "total_minutes": day.total_minutes,
                "focus": [{"skill_id": f.skill_id, "name": f.name, "minutes": f.minutes} for f in day.focus],
            }
            for day in plan
        ],
        "message": "",
    }


@router.put("/plan")
async def set_plan(body: PlanRequest, db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    """Save the exam target and return the freshly built plan."""
    sid = _student(student_id)
    if not _SUBJECT_RE.match(body.subject):
        raise HTTPException(status_code=422, detail="subject must use lowercase letters, digits and underscores")
    skills = await _subject_skills(body.subject)
    if skills is None:
        raise HTTPException(status_code=404, detail=f"Unknown subject: {body.subject}")

    today = _today()
    profile = await _get_profile(db, sid)
    try:
        build_study_plan(_mastery_needs(sid, skills), body.exam_date, today, profile.daily_minutes)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    exam = await db.get(MentorExamPlan, sid)
    if exam is None:
        db.add(MentorExamPlan(student_id=sid, subject=body.subject, exam_date=body.exam_date))
    else:
        exam.subject = body.subject
        exam.exam_date = body.exam_date
    await db.commit()
    return await get_plan(db, sid)


@router.delete("/plan", status_code=204)
async def clear_plan(db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> Response:
    await db.execute(delete(MentorExamPlan).where(MentorExamPlan.student_id == _student(student_id)))
    await db.commit()
    return Response(status_code=204)


# ---------------------------------------------------------------- streaks
@router.get("/streak")
async def get_streak(db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    sid = _student(student_id)
    dates = await _study_dates(db, sid)
    today = _today()
    current, longest = compute_streaks(dates, today)
    last_30 = [(today - datetime.timedelta(days=i)).isoformat() for i in range(29, -1, -1)]
    return {
        "current_streak": current,
        "longest_streak": longest,
        "studied_today": today in dates,
        "total_study_days": len(dates),
        "last_30_days": [{"date": d, "studied": datetime.date.fromisoformat(d) in dates} for d in last_30],
    }


@router.post("/streak/check-in")
async def check_in(db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    """Log today as a study day. Idempotent: checking in twice counts once."""
    sid = _student(student_id)
    today = _today()
    exists = await db.get(MentorStudyDay, (sid, today))
    if exists is None:
        db.add(MentorStudyDay(student_id=sid, study_date=today))
        await db.commit()
    return await get_streak(db, sid)


# ---------------------------------------------------------------- goals
@router.get("/goals")
async def list_goals(db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    rows = await db.scalars(select(MentorGoal).where(MentorGoal.student_id == _student(student_id)).order_by(MentorGoal.id))
    goals = [_goal_dict(g) for g in rows]
    return {"goals": goals, "completed": sum(1 for g in goals if g["completed"])}


@router.post("/goals", status_code=201)
async def create_goal(body: GoalCreate, db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    goal = MentorGoal(student_id=_student(student_id), title=body.title.strip(), unit=body.unit.strip(), target=body.target, progress=0)
    db.add(goal)
    await db.commit()
    await db.refresh(goal)
    return _goal_dict(goal)


async def _owned_goal(db: AsyncSession, goal_id: int, sid: str) -> MentorGoal:
    goal = await db.get(MentorGoal, goal_id)
    if goal is None or goal.student_id != sid:
        raise HTTPException(status_code=404, detail="Goal not found")
    return goal


@router.patch("/goals/{goal_id}")
async def update_goal_progress(
    goal_id: int, body: GoalProgressUpdate, db: Db, student_id: StudentQuery = DEFAULT_STUDENT
) -> dict[str, Any]:
    sid = _student(student_id)
    goal = await _owned_goal(db, goal_id, sid)
    goal.progress = body.progress
    goal.completed_at = datetime.datetime.now(datetime.UTC) if goal.progress >= goal.target else None
    await db.commit()
    return _goal_dict(goal)


@router.delete("/goals/{goal_id}", status_code=204)
async def delete_goal(goal_id: int, db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> Response:
    sid = _student(student_id)
    goal = await _owned_goal(db, goal_id, sid)
    await db.delete(goal)
    await db.commit()
    return Response(status_code=204)


# ---------------------------------------------------------------- weekly reflection
@router.get("/reflections")
async def list_reflections(db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    rows = await db.scalars(
        select(MentorReflection).where(MentorReflection.student_id == _student(student_id)).order_by(MentorReflection.week_start.desc())
    )
    return {"reflections": [_reflection_dict(r) for r in rows]}


@router.post("/reflections")
async def submit_reflection(body: ReflectionCreate, db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    """Save this week's reflection (one per week; resubmitting replaces it) and adapt daily time."""
    sid = _student(student_id)
    monday = week_start(_today())
    adaptation = adapt_from_reflection(body.understanding, body.workload, body.confidence)

    row = await db.scalar(
        select(MentorReflection).where(MentorReflection.student_id == sid, MentorReflection.week_start == monday)
    )
    if row is None:
        row = MentorReflection(student_id=sid, week_start=monday)
        db.add(row)
    row.understanding = body.understanding
    row.workload = body.workload
    row.confidence = body.confidence
    row.note = body.note.strip()
    row.advice = adaptation.advice
    row.created_at = datetime.datetime.now(datetime.UTC)

    profile = await _get_profile(db, sid)
    previous = profile.daily_minutes
    adjusted = round(previous * adaptation.daily_minutes_factor)
    profile.daily_minutes = max(MIN_DAILY_MINUTES, min(MAX_DAILY_MINUTES, adjusted))
    await db.commit()
    return {
        "reflection": _reflection_dict(row),
        "daily_minutes_before": previous,
        "daily_minutes_after": profile.daily_minutes,
        "advice": adaptation.advice,
    }


# ---------------------------------------------------------------- my data (view / export / delete)
@router.get("/data")
async def export_my_data(db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    """Everything the mentor stores about this student, as JSON (also used for export)."""
    sid = _student(student_id)
    profile = await _get_profile(db, sid)
    exam = await db.get(MentorExamPlan, sid)
    study_dates = sorted(await _study_dates(db, sid))
    goals = [_goal_dict(g) for g in await db.scalars(select(MentorGoal).where(MentorGoal.student_id == sid).order_by(MentorGoal.id))]
    reflections = [
        _reflection_dict(r)
        for r in await db.scalars(select(MentorReflection).where(MentorReflection.student_id == sid).order_by(MentorReflection.week_start))
    ]
    state = get_student_state(sid)
    skill_mastery = {str(k): round(float(v), 4) for k, v in state.skills.items()}
    return {
        "student_id": sid,
        "exported_at": datetime.datetime.now(datetime.UTC).isoformat(),
        "profile": {"display_name": profile.display_name, "daily_minutes": profile.daily_minutes},
        "exam_plan": (
            {"subject": exam.subject, "exam_date": _iso(exam.exam_date)} if exam is not None else None
        ),
        "study_days": [d.isoformat() for d in study_dates],
        "goals": goals,
        "reflections": reflections,
        "skill_mastery": skill_mastery,
    }


@router.delete("/data")
async def delete_my_data(db: Db, student_id: StudentQuery = DEFAULT_STUDENT) -> dict[str, Any]:
    """Erase every mentor record and the in-memory mastery state for this student."""
    sid = _student(student_id)
    deleted: dict[str, int] = {}
    for model in (MentorProfile, MentorExamPlan, MentorStudyDay, MentorGoal, MentorReflection):
        result = await db.execute(delete(model).where(model.student_id == sid))
        deleted[model.__tablename__] = int(result.rowcount or 0)  # type: ignore[attr-defined]
    await db.commit()
    forget_student_state(sid)
    return {"student_id": sid, "deleted_rows": deleted}
