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


class PersonaListItem(BaseModel):
    """Lightweight listing item for browsing available personas."""

    slug: str
    display_name: str
    tone: str
