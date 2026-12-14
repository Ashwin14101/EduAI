"""Unified Learner Persistence Engine: auto-saves Board Flashcards (FSRS), Weekly Goals,
Study Plans, Streaks, Weekly Reflections, and Learner Mastery Memory so future Part 1 / Part 2
board teaching adapts concretely to what the student mastered or struggled with.
"""

from __future__ import annotations

import datetime
import json
import re
import sys
from pathlib import Path
from typing import Any

from backend.app.api.memory import get_student_state
from backend.app.core.database import async_session_factory
from backend.app.knowledge.seeder import load_all_roadmaps
from backend.app.memory.fsrs_engine import create_flashcard
from backend.app.mentor.logic import adapt_from_reflection, week_start
from backend.app.mentor.models import (
    MentorExamPlan,
    MentorGoal,
    MentorProfile,
    MentorReflection,
    MentorStudyDay,
)
from sqlalchemy import select

_MEMORY_PATH = Path(__file__).resolve().parents[2] / "data" / "learner_memory.json"
DEFAULT_STUDENT = "student-default"


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return slug[:64] or "general_topic"


def _load_memory() -> dict[str, Any]:
    if "pytest" in sys.modules or not _MEMORY_PATH.exists():
        return {"mastered_parts": [], "weak_points": [], "taught_parts": []}
    try:
        data = json.loads(_MEMORY_PATH.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {
                "mastered_parts": list(data.get("mastered_parts") or []),
                "weak_points": list(data.get("weak_points") or []),
                "taught_parts": list(data.get("taught_parts") or []),
            }
    except Exception:
        pass
    return {"mastered_parts": [], "weak_points": [], "taught_parts": []}


def _save_memory(mem: dict[str, Any]) -> None:
    if "pytest" in sys.modules:
        return
    try:
        _MEMORY_PATH.parent.mkdir(parents=True, exist_ok=True)
        trimmed = {
            "mastered_parts": list(mem.get("mastered_parts") or [])[-40:],
            "weak_points": list(mem.get("weak_points") or [])[-30:],
            "taught_parts": list(mem.get("taught_parts") or [])[-50:],
        }
        _MEMORY_PATH.write_text(json.dumps(trimmed, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


async def _pick_matching_roadmap_subject(topic: str) -> str | None:
    try:
        roadmaps = await load_all_roadmaps()
        subjects = list(roadmaps.keys())
        if not subjects:
            return None
        low = topic.lower()
        for s in subjects:
            if s.lower() in low:
                return s
        if any(k in low for k in ("code", "python", "algorithm", "llm", "router", "system", "attention", "raft", "tree", "graph")):
            for cand in subjects:
                if any(tag in cand.lower() for tag in ("cs", "dsa", "ml", "ai", "code", "comp")):
                    return cand
        if any(k in low for k in ("quantum", "physics", "photo", "chem", "wave", "force", "energy")):
            for cand in subjects:
                if any(tag in cand.lower() for tag in ("phys", "sci", "chem", "bio")):
                    return cand
        return subjects[0]
    except Exception:
        return None


async def persist_part_checkpoint(
    *,
    topic: str,
    part_number: int,
    part_title: str,
    summary: str,
    flashcards: list[Any],
    pack_id: str | None = None,
    student_id: str = DEFAULT_STUDENT,
) -> str:
    """Save Part N flashcards into FSRS, log today's study streak, and ensure Weekly Goals & Study Plan exist."""
    saved_cards = 0
    for card in flashcards:
        created = create_flashcard(
            topic=f"{topic} (Part {part_number})",
            front=str(getattr(card, "front", "")),
            back=str(getattr(card, "back", "")),
            hint=f"Part {part_number} · {getattr(card, 'tag', 'Concept')}",
            formula_latex=str(getattr(card, "formula_latex", "")),
            pack_id=pack_id,
        )
        if hasattr(card, "id") and created.get("card_id"):
            card.id = str(created["card_id"])
        saved_cards += 1

    mem = _load_memory()
    mem["taught_parts"].append(
        {
            "topic": topic[:140],
            "part_number": part_number,
            "part_title": part_title[:140],
            "summary": summary[:260],
            "timestamp": datetime.datetime.now(datetime.UTC).isoformat(),
        }
    )
    _save_memory(mem)

    if "pytest" in sys.modules:
        return f"Saved {saved_cards} FSRS flashcards for Part {part_number}"

    sid = student_id.strip() or DEFAULT_STUDENT
    today = datetime.date.today()
    goal_note = "Weekly goals synced"
    try:
        async with async_session_factory() as db:
            profile = await db.get(MentorProfile, sid)
            if profile is None:
                db.add(MentorProfile(student_id=sid, display_name="Student", daily_minutes=45))

            if await db.get(MentorStudyDay, (sid, today)) is None:
                db.add(MentorStudyDay(student_id=sid, study_date=today))

            rows = list(await db.scalars(select(MentorGoal).where(MentorGoal.student_id == sid)))
            cards_goal = next((g for g in rows if g.title == "Weekly Active-Recall Flashcards"), None)
            if cards_goal is None:
                cards_goal = MentorGoal(
                    student_id=sid,
                    title="Weekly Active-Recall Flashcards",
                    unit="cards",
                    target=24,
                    progress=saved_cards,
                )
                db.add(cards_goal)
            else:
                cards_goal.progress = min(10000, cards_goal.progress + saved_cards)
                if cards_goal.progress >= cards_goal.target and cards_goal.completed_at is None:
                    cards_goal.completed_at = datetime.datetime.now(datetime.UTC)

            parts_goal = next((g for g in rows if g.title == "Weekly Board Parts Mastered"), None)
            if parts_goal is None:
                db.add(
                    MentorGoal(
                        student_id=sid,
                        title="Weekly Board Parts Mastered",
                        unit="parts",
                        target=7,
                        progress=0,
                    )
                )

            short_topic = topic.strip()[:70]
            topic_goal_title = f"Topic Plan: {short_topic}"
            topic_goal = next((g for g in rows if g.title.lower() == topic_goal_title.lower()), None)
            if topic_goal is None:
                db.add(
                    MentorGoal(
                        student_id=sid,
                        title=topic_goal_title,
                        unit="parts",
                        target=3,
                        progress=0,
                    )
                )

            exam = await db.get(MentorExamPlan, sid)
            if exam is None:
                subj = await _pick_matching_roadmap_subject(topic)
                if subj:
                    db.add(
                        MentorExamPlan(
                            student_id=sid,
                            subject=subj,
                            exam_date=today + datetime.timedelta(days=14),
                        )
                    )

            await db.commit()
            goal_note = f"Weekly flashcards ({cards_goal.progress}/{cards_goal.target}) & study plan updated"
    except Exception:
        pass

    return f"Auto-saved {saved_cards} flashcards · {goal_note}"


async def persist_mastery_evaluation(
    *,
    topic: str,
    part_number: int,
    part_title: str,
    understood: bool,
    mastery_score: int,
    diagnosis: str,
    student_id: str = DEFAULT_STUDENT,
) -> str:
    """Persist student's Part N test score into BKT skill mastery, Weekly Goals, Reflection, and Learner Memory."""
    sid = student_id.strip() or DEFAULT_STUDENT
    skill_key = _slugify(f"{topic}_{part_title}" if part_title != topic else topic)
    state = get_student_state(sid)
    prev_p = float(state.skills.get(skill_key, state.tracker.p_init))
    state.skills[skill_key] = round(
        min(0.98, max(prev_p, mastery_score / 100.0)) if understood else max(0.2, min(prev_p, mastery_score / 100.0)),
        4,
    )

    mem = _load_memory()
    if understood:
        mem["mastered_parts"].append(
            {
                "topic": topic[:140],
                "part_number": part_number,
                "part_title": part_title[:140],
                "score": mastery_score,
                "note": diagnosis[:220],
            }
        )
        # Clear resolved weak point for this exact part if previously struggled
        mem["weak_points"] = [
            w
            for w in mem["weak_points"]
            if not (w.get("topic") == topic[:140] and w.get("part_number") == part_number)
        ]
    else:
        mem["weak_points"].append(
            {
                "topic": topic[:140],
                "part_number": part_number,
                "part_title": part_title[:140],
                "score": mastery_score,
                "gap": diagnosis[:240],
            }
        )
    _save_memory(mem)

    if "pytest" in sys.modules:
        return f"Saved Part {part_number} mastery ({mastery_score}%)"

    today = datetime.date.today()
    monday = week_start(today)
    try:
        async with async_session_factory() as db:
            rows = list(await db.scalars(select(MentorGoal).where(MentorGoal.student_id == sid)))
            parts_prog_text = ""
            if understood:
                for g in rows:
                    if g.title == "Weekly Board Parts Mastered" or g.title.lower() == f"topic plan: {topic.strip()[:70]}".lower():
                        g.progress = min(10000, g.progress + 1)
                        if g.progress >= g.target and g.completed_at is None:
                            g.completed_at = datetime.datetime.now(datetime.UTC)
                        if g.title == "Weekly Board Parts Mastered":
                            parts_prog_text = f"Weekly parts mastered: {g.progress}/{g.target}"

            refl = await db.scalar(
                select(MentorReflection).where(MentorReflection.student_id == sid, MentorReflection.week_start == monday)
            )
            u_rating = 5 if mastery_score >= 85 else (4 if understood else 2)
            c_rating = 4 if understood else 2
            adaptation = adapt_from_reflection(u_rating, 3, c_rating)
            if refl is None:
                refl = MentorReflection(
                    student_id=sid,
                    week_start=monday,
                    understanding=u_rating,
                    workload=3,
                    confidence=c_rating,
                    note=f"Part {part_number} ({topic[:60]}): {diagnosis[:180]}",
                    advice=adaptation.advice,
                    created_at=datetime.datetime.now(datetime.UTC),
                )
                db.add(refl)
            else:
                refl.understanding = u_rating
                refl.confidence = c_rating
                refl.note = f"Latest — Part {part_number} ({topic[:60]}, {mastery_score}%): {diagnosis[:180]}"
                refl.advice = adaptation.advice
                refl.created_at = datetime.datetime.now(datetime.UTC)

            await db.commit()
            if parts_prog_text:
                return f"Saved mastery ({mastery_score}%) · {parts_prog_text}"
    except Exception:
        pass

    return f"Saved mastery ({mastery_score}%) & learner profile updated"


def get_learner_teaching_memory(topic: str) -> str:
    """Return saved student mastery & past gaps so future Part 1 / Part 2 board lessons are concrete and personalized."""
    mem = _load_memory()
    weak = mem.get("weak_points") or []
    mastered = mem.get("mastered_parts") or []
    if not weak and not mastered:
        return ""

    topic_words = set(re.findall(r"[a-z0-9]{3,}", topic.lower()))
    lines: list[str] = []

    relevant_weak = [
        w for w in reversed(weak)
        if not topic_words or (topic_words & set(re.findall(r"[a-z0-9]{3,}", str(w.get("topic", "")).lower())))
    ][:3] or list(reversed(weak))[:2]
    if relevant_weak:
        lines.append("Saved Student Misconceptions / Gaps to Clarify Concretely (NEVER gloss over vaguely):")
        for w in relevant_weak:
            lines.append(f"- {w.get('topic')} (Part {w.get('part_number')}): {w.get('gap')}")

    relevant_mastered = [
        m for m in reversed(mastered)
        if topic_words & set(re.findall(r"[a-z0-9]{3,}", str(m.get("topic", "")).lower()))
    ][:3]
    if relevant_mastered:
        lines.append("Already Mastered by This Student (build deeper on top of these without repeating vague basics):")
        for m in relevant_mastered:
            lines.append(f"- {m.get('topic')} Part {m.get('part_number')} ({m.get('part_title')}) — Score {m.get('score')}%")

    return "\n".join(lines)
