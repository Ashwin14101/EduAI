"""
EduAI v3.0 — Personalized Feedback Engine (Zero Rule-Based Templates).
Uses student personalization + educator persona + objective verifier facts via OmniRoute.
"""


from pydantic import BaseModel, Field

from backend.app.core.llm_client import post_omniroute_chat


class StudentPersonalizationProfile(BaseModel):
    """Learner profile driving adaptive explanations and materials."""

    student_id: str
    preferred_lang: str = Field(default="en", description="en | hi | hinglish")
    learning_style: str = Field(
        default="intuition_first",
        description="intuition_first | visual | step_by_step | concise",
    )
    analogy_domain: str = Field(default="everyday life", description="e.g., cricket, gaming, coding")
    mastery_level: float = Field(default=0.3, ge=0.0, le=1.0)
    recent_struggles: list[str] = Field(default_factory=list)
    persona_slug: str = Field(default="intuition_storyteller")


class FeedbackRequest(BaseModel):
    """Input for personalized feedback without hardcoded error rules."""

    subject: str
    topic: str
    student_work: str
    verifier_fact: str = Field(
        default="",
        description="Objective symbolic/sandbox outcome (e.g., derivative mismatch or traceback).",
    )
    profile: StudentPersonalizationProfile


class PersonalizedFeedback(BaseModel):
    """Personalized guidance returned by the educator agent."""

    explanation: str
    next_hint: str
    board_suggestion: str
    persona_used: str
    language: str


async def generate_personalized_feedback(req: FeedbackRequest) -> PersonalizedFeedback:
    """Generate personalized explanation & hint via OmniRoute (never rule-based templates)."""
    system_prompt = (
        f"You are EduAI Educator Persona '{req.profile.persona_slug}'. "
        f"Teach in '{req.profile.preferred_lang}' using '{req.profile.learning_style}' style "
        f"with analogies from '{req.profile.analogy_domain}'. Student mastery={req.profile.mastery_level:.2f}. "
        f"Recent struggles={req.profile.recent_struggles}. "
        "Never use generic rule-based error templates; respond personally to what the student wrote."
    )
    user_prompt = (
        f"Subject: {req.subject} | Topic: {req.topic}\n"
        f"Student work: {req.student_work}\n"
        f"Objective check fact: {req.verifier_fact or 'conceptual review'}\n"
        "Return 2 concise paragraphs: (1) warm personalized explanation, (2) a small guiding step."
    )
    text = await post_omniroute_chat(system_prompt, user_prompt, max_tokens=350)
    parts = [p.strip() for p in text.split("\n\n", 1)]
    explanation = parts[0]
    next_hint = parts[1] if len(parts) > 1 else "Try rewriting just the next step on the board."
    return PersonalizedFeedback(
        explanation=explanation,
        next_hint=next_hint,
        board_suggestion=f"Highlight {req.topic} checkpoint and sketch via {req.profile.analogy_domain} analogy.",
        persona_used=req.profile.persona_slug,
        language=req.profile.preferred_lang,
    )


def build_personalized_prompt_preview(req: FeedbackRequest) -> dict[str, str | None]:
    """Pure helper returning prompt metadata for personalized feedback tests."""
    return {
        "persona": req.profile.persona_slug,
        "language": req.profile.preferred_lang,
        "analogy_domain": req.profile.analogy_domain,
        "topic": req.topic,
    }
