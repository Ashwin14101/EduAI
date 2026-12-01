"""
EduAI v3.0 — Personalized Learning Materials Generator.
Dynamically crafts explanations, analogies, Mermaid board diagrams, and faded steps per student.
"""

import json

from pydantic import BaseModel, Field

from backend.app.core.llm_client import post_omniroute_chat
from backend.app.verifier.explainer import StudentPersonalizationProfile


class PersonalizedMaterialRequest(BaseModel):
    """Request to build personalized learning materials for a student."""

    subject: str
    topic: str
    subgoal: str = Field(default="Understand the core concept and solve 1 guided example.")
    profile: StudentPersonalizationProfile


class PersonalizedLessonMaterial(BaseModel):
    """Adaptive learning package tailored to one student's personalization profile."""

    title: str
    personalized_hook: str
    explanation_steps: list[str]
    board_mermaid_diagram: str
    key_formula_latex: str = ""
    faded_practice_prompt: str
    difficulty_level: str


def infer_adaptive_difficulty(mastery: float) -> str:
    """Map BKT mastery score to adaptive scaffolding difficulty."""
    if mastery < 0.35:
        return "foundational_guided"
    if mastery < 0.75:
        return "faded_scaffold"
    return "challenge_extension"


async def generate_personalized_material(
    req: PersonalizedMaterialRequest,
) -> PersonalizedLessonMaterial:
    """Generate personalized study material & whiteboard diagram via OmniRoute."""
    difficulty = infer_adaptive_difficulty(req.profile.mastery_level)
    system_prompt = (
        f"You are EduAI Persona '{req.profile.persona_slug}'. "
        f"Create personalized learning material in '{req.profile.preferred_lang}' "
        f"tailored to '{req.profile.learning_style}' learners using '{req.profile.analogy_domain}' analogies. "
        f"Difficulty='{difficulty}', recent_struggles={req.profile.recent_struggles}. "
        "Respond with valid JSON matching keys: title, personalized_hook, explanation_steps (list of strings), "
        "board_mermaid_diagram (valid Mermaid flowchart TD), key_formula_latex, faded_practice_prompt."
    )
    user_prompt = (
        f"Subject: {req.subject}\nTopic: {req.topic}\nGoal: {req.subgoal}\n"
        "Include clear steps suited to the student's background and a Mermaid visual for Excalidraw."
    )
    raw = await post_omniroute_chat(system_prompt, user_prompt, temperature=0.3, max_tokens=900)
    cleaned = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    parsed = json.loads(cleaned)
    return PersonalizedLessonMaterial(
        title=str(parsed["title"]),
        personalized_hook=str(parsed["personalized_hook"]),
        explanation_steps=[str(s) for s in parsed.get("explanation_steps", [])],
        board_mermaid_diagram=str(parsed.get("board_mermaid_diagram", "flowchart TD\n  A[Start] --> B[Concept]")),
        key_formula_latex=str(parsed.get("key_formula_latex", "")),
        faded_practice_prompt=str(parsed.get("faded_practice_prompt", "")),
        difficulty_level=difficulty,
    )
