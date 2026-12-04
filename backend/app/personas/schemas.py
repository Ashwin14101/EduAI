"""
EduAI v3.0 — Educator Persona Schemas.

Defines the 5 built-in teaching personalities and the prompt-versioned persona structure.
Students select a persona in the UI; all AI explanations shift tone and style accordingly.
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class EducatorPersona(BaseModel):
    """
    One teaching personality with a versioned system prompt template.

    Attributes:
        slug: Unique identifier (e.g., "intuition_storyteller", "formal_proof_mathematician")
        display_name: Human-readable name shown in UI
        system_prompt_template: Jinja2 prompt template with persona instructions
        tone: Overall mood/style ("encouraging" | "strict" | "analytical" | "playful")
        socratic_leaks_allowed: Max percentage of direct answer leakage (default 2%)
        youtube_teacher_style: YouTube educator archetype this persona mirrors
        subject_expertise: List of subjects this persona excels at teaching
        video_url: Optional URL to demo video of this teaching style
        difficulty_threshold: Mastery threshold to advance to next skill level teaching
        prerequisite_skills: Skills required before this persona teaches at full capacity
        preferred_learning_style: preferred_lang: visual, textual, kinesthetic, analytical
    """

    slug: str = Field(..., description="Unique slug e.g. 'intuition_storyteller'")
    display_name: str
    system_prompt_template: str = Field(..., description="Jinja2 prompt template with persona instructions")
    tone: str = Field(default="encouraging", description="encouraging | strict | analytical | playful")
    socratic_leaks_allowed: float = Field(
        default=0.02,
        ge=0.0,
        le=0.10,
        description="Max direct answer leakage in Socratic mode (arXiv:2608.12292 help ladder)"
    )
    # YouTube-style teacher metadata
    youtube_teacher_style: str = Field(
        default="clear_explainer",
        description="YouTube educator archetype: clear_explainer, 3blue1purple, khan_academy, crashcourse, steve_mattera, professor_leonard, etc."
    )
    subject_expertise: list[str] = Field(
        default_factory=lambda: ["math", "science", "cs"],
        description="Subjects this persona excels at"
    )
    video_url: str | None = Field(
        default=None,
        description="Optional YouTube video demonstrating teaching style"
    )
    # Adaptive teaching fields
    difficulty_threshold: float = Field(
        default=0.8,
        ge=0.0,
        le=1.0,
        description="Mastery threshold to advance to next skill level teaching"
    )
    prerequisite_skills: list[str] = Field(
        default_factory=list,
        description="Skills required before this persona teaches at full capacity"
    )
    preferred_learning_style: str = Field(
        default="visual",
        description="preferred_lang: visual, textual, kinesthetic, analytical"
    )


class PersonaListItem(BaseModel):
    """Lightweight listing item for browsing available personas."""

    slug: str
    display_name: str
    tone: str
