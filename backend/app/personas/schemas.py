"""
EduAI v3.0 — Educator Persona Schemas.

Defines the 5 built-in teaching personalities and the prompt-versioned persona structure.
Students select a persona in the UI; all AI explanations shift tone and style accordingly.
"""

from __future__ import annotations

from typing import Literal, Optional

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
    # 3D Avatar Configuration
    avatar_config: "AvatarConfig" = Field(
        default_factory=lambda: AvatarConfig(),
        description="3D avatar visual and animation configuration"
    )
    # YouTube creator reference for board corner display
    youtube_creator: Optional["YouTubeCreatorRef"] = Field(
        default=None,
        description="YouTube creator reference for visual display in board corner"
    )


class AvatarConfig(BaseModel):
    """3D avatar visual and animation configuration."""

    # Visual appearance
    model_type: Literal["primitive", "gltf", "readyplayerme"] = Field(
        default="primitive",
        description="Avatar model type: primitive (Three.js), gltf (custom), readyplayerme"
    )
    model_url: Optional[str] = Field(
        default=None,
        description="Optional GLTF model URL for custom avatars"
    )
    skin_tone: str = Field(
        default="#f0b48f",
        description="Skin color hex"
    )
    hair_color: str = Field(
        default="#2b1d16",
        description="Hair color hex"
    )
    hair_style: str = Field(
        default="short_professional",
        description="Hair style: short_professional, long_tied, bun, ponytail, short_casual"
    )
    attire: str = Field(
        default="formal_shirt_tie",
        description="Attire: formal_shirt_tie, casual_hoodie, lab_coat, sweater, casual_tshirt"
    )
    glasses: bool = Field(
        default=True,
        description="Whether avatar wears glasses"
    )
    glasses_style: str = Field(
        default="rectangular",
        description="Glasses style: rectangular, round, none"
    )

    # Animation configuration
    idle_animations: list[str] = Field(
        default_factory=lambda: ["breathing", "head_sway", "blinking"],
        description="Idle animation sequence"
    )
    speaking_animations: list[str] = Field(
        default_factory=lambda: ["mouth_open", "brow_lift", "head_nod"],
        description="Animations while speaking"
    )
    gesture_animations: list[str] = Field(
        default_factory=lambda: ["open_palm", "point", "emphasize", "count"],
        description="Hand gesture animations"
    )
    listening_animations: list[str] = Field(
        default_factory=lambda: ["head_tilt"],
        description="Animations while listening"
    )


class YouTubeCreatorRef(BaseModel):
    """YouTube creator reference for board corner display."""

    channel_name: str = Field(
        description="YouTube channel name (e.g., 'Swaroop Telugu', '3Blue1Brown')"
    )
    channel_handle: str = Field(
        description="YouTube handle (e.g., '@swarooptelugu', '@3blue1brown')"
    )
    channel_url: str = Field(
        description="Full YouTube channel URL"
    )
    avatar_url: Optional[str] = Field(
        default=None,
        description="Creator's profile photo URL for corner display"
    )
    description: Optional[str] = Field(
        default=None,
        description="Brief description of creator's teaching style"
    )


class PersonaListItem(BaseModel):
    """Lightweight listing item for browsing available personas."""

    slug: str
    display_name: str
    tone: str
