"""FastAPI routes for BKT mastery warmup recap and skill review targeting."""

from __future__ import annotations

from fastapi import APIRouter, Query

from backend.app.memory.bkt import StudentKnowledgeState

router = APIRouter()

# In-memory store keyed by student_id (production: swap for Redis/pg persistence)
_STATE_STORE: dict[str, StudentKnowledgeState] = {}


def get_student_state(student_id: str) -> StudentKnowledgeState:
    """Return the in-memory mastery state for a student, creating it if needed."""
    state = _STATE_STORE.get(student_id)
    if state is None:
        state = StudentKnowledgeState(student_id=student_id)
        _STATE_STORE[student_id] = state
    return state


def forget_student_state(student_id: str) -> None:
    """Delete a student's in-memory mastery state (used by 'delete my data')."""
    _STATE_STORE.pop(student_id, None)


@router.get("/warmup")
async def get_warmup_recap(student_id: str = Query("student-default", description="The student's unique identifier")):
    """Run the 60-second forgetting-curve warmup and return the mastery recap."""
    clean_id = student_id.strip() if student_id else "student-default"
    state = _STATE_STORE.get(clean_id)
    if state is None:
        state = StudentKnowledgeState(student_id=clean_id)
        _STATE_STORE[clean_id] = state
    try:
        return state.warm_up_on_login()
    except Exception as exc:
        return {
            "student_id": clean_id,
            "elapsed_seconds": 0.0,
            "elapsed_hours": 0.0,
            "skill_decays": {},
            "recommended_review_skills": [],
            "warmup_message": f"Warmup loaded with default state ({str(exc)}).",
        }


@router.get("/skills/{skill_id}")
async def get_skill_mastery(student_id: str = Query("student-default", description="The student's unique identifier"), skill_id: str = ""):
    """Return current mastery for a single skill (no warmup side-effects)."""
    clean_id = student_id.strip() if student_id else "student-default"
    clean_skill = skill_id.strip() if skill_id else "general"
    state = _STATE_STORE.get(clean_id)
    if state is None:
        state = StudentKnowledgeState(student_id=clean_id)
        _STATE_STORE[clean_id] = state
    try:
        mastery_val = float(state.skills.get(clean_skill, state.tracker.p_init))
    except (ValueError, TypeError):
        mastery_val = state.tracker.p_init
    return {
        "student_id": clean_id,
        "skill_id": clean_skill,
        "mastery": round(max(0.0, min(1.0, mastery_val)), 4),
    }
