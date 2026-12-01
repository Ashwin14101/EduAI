"""
EduAI v3.0 — ConceptPack Schemas (Multi-Subject).

A ConceptPack is one teachable topic inside one subject. It holds Acts → Beats → Concepts,
plus known confusion hotspots and interactive board widget presets.

Multi-subject: the same schema works for math (LaTeX), CS (code snippets),
and science (descriptive text). Each Concept has optional latex/code/description
fields so the pack renderer picks what fits the subject.
"""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------


class Subject(str, Enum):
    """Subject areas EduAI teaches across."""

    MATH = "math"
    CS = "cs"
    SCIENCE = "science"


# ---------------------------------------------------------------------------
# Concept — a single knowledge item
# ---------------------------------------------------------------------------


class ConceptBase(BaseModel):
    """One knowledge item inside a beat.

    Fields are optional per-subject:
    - math:  latex (formula), description (plain text)
    - cs:    code (snippet), description (explanation)
    - science: description (text), latex (formula if any)
    """

    id: str = Field(..., description="Unique concept ID within the pack (e.g. 'add_equals_sign')")

    model_config = ConfigDict(from_attributes=True)
    title: str = Field(..., description="Human-readable concept title")
    description: str | None = Field(
        None, description="Plain-language explanation of the concept"
    )
    latex: str | None = Field(None, description="LaTeX formula (math/science)")
    code: str | None = Field(None, description="Code snippet (CS)")
    difficulty: str = Field(default="easy", description="easy | medium | hard")
    prerequisites: list[str] = Field(
        default_factory=list,
        description="Concept IDs that must be understood first",
    )


class ConceptCreate(ConceptBase):
    """Input for creating a concept."""


class ConceptRead(ConceptBase):
    """Output when reading a concept (includes DB timestamps)."""

    created_at: datetime
    updated_at: datetime | None = None


# ---------------------------------------------------------------------------
# Beat — one teaching moment inside an act
# ---------------------------------------------------------------------------


class BeatBase(BaseModel):
    """One teaching moment within an act."""

    id: str = Field(..., description="Unique beat ID within the act")

    model_config = ConfigDict(from_attributes=True)
    title: str = Field(..., description="Beat title")
    concepts: list[ConceptBase] = Field(
        default_factory=list, description="Concepts taught in this beat"
    )
    order: int = Field(default=0, description="Display order within the act")


class BeatCreate(BeatBase):
    """Input for creating a beat."""


class BeatRead(BeatBase):
    """Output when reading a beat."""

    created_at: datetime
    updated_at: datetime | None = None


# ---------------------------------------------------------------------------
# Act — a chapter within a ConceptPack
# ---------------------------------------------------------------------------


class ActBase(BaseModel):
    """A chapter within a ConceptPack (ConceptArc -> Act -> Beat)."""

    id: str = Field(..., description="Unique act ID within the pack")

    model_config = ConfigDict(from_attributes=True)
    title: str = Field(..., description="Act title")
    beats: list[BeatBase] = Field(
        default_factory=list, description="Beats in this act"
    )
    order: int = Field(default=0, description="Display order within the pack")


class ActCreate(ActBase):
    """Input for creating an act."""


class ActRead(ActBase):
    """Output when reading an act."""

    created_at: datetime
    updated_at: datetime | None = None


# ---------------------------------------------------------------------------
# Hotspot — a known confusion point
# ---------------------------------------------------------------------------


class HotspotBase(BaseModel):
    """A known student confusion point that EduAI watches for."""

    id: str = Field(..., description="Unique hotspot ID")

    model_config = ConfigDict(from_attributes=True)
    act_id: str = Field(..., description="Act this hotspot belongs to")
    beat_id: str | None = Field(
        None, description="Beat this hotspot is tied to (optional)"
    )
    description: str = Field(
        ..., description="What students typically get wrong here"
    )
    trigger_condition: str | None = Field(
        None, description="Condition that flags this hotspot (e.g. wrong sign)"
    )
    severity: str = Field(
        default="medium", description="low | medium | high — how disruptive the confusion is"
    )


class HotspotCreate(HotspotBase):
    """Input for creating a hotspot."""


class HotspotRead(HotspotBase):
    """Output when reading a hotspot."""

    created_at: datetime
    updated_at: datetime | None = None


# ---------------------------------------------------------------------------
# WidgetPreset — an interactive board widget
# ---------------------------------------------------------------------------


class WidgetPresetBase(BaseModel):
    """A declarative interactive widget for a beat's board."""

    id: str = Field(..., description="Unique widget preset ID")

    model_config = ConfigDict(from_attributes=True)
    beat_id: str = Field(..., description="Beat this widget renders on")
    widget_type: str = Field(
        ..., description="Type: equation_balancer | code_trace | diagram | sim"
    )
    config: dict[str, Any] = Field(
        default_factory=dict, description="Widget-specific configuration JSON"
    )
    order: int = Field(default=0, description="Display order on the board")


class WidgetPresetCreate(WidgetPresetBase):
    """Input for creating a widget preset."""


class WidgetPresetRead(WidgetPresetBase):
    """Output when reading a widget preset."""

    created_at: datetime
    updated_at: datetime | None = None


# ---------------------------------------------------------------------------
# ConceptPack — the full lesson pack (top-level aggregate)
# ---------------------------------------------------------------------------


class ConceptPackBase(BaseModel):
    """One teachable topic in one subject — the full lesson pack."""

    id: str = Field(
        default_factory=lambda: str(uuid4()),
        description="Unique pack ID",
    )

    model_config = ConfigDict(from_attributes=True)
    title: str = Field(..., description="Pack title (e.g. 'Linear Equations')")
    subject: Subject = Field(..., description="math | cs | science")
    description: str | None = Field(
        None, description="Plain-language pack description"
    )
    acts: list[ActBase] = Field(
        default_factory=list, description="Acts (chapters) in this pack"
    )
    hotspots: list[HotspotBase] = Field(
        default_factory=list, description="Known confusion hotspots"
    )
    widget_presets: list[WidgetPresetBase] = Field(
        default_factory=list, description="Interactive board widgets"
    )
    is_active: bool = Field(
        default=True, description="Whether this pack is available to teach"
    )


class ConceptPackCreate(ConceptPackBase):
    """Input for creating a ConceptPack."""

    pass


class ConceptPackUpdate(BaseModel):
    """Input for updating a ConceptPack (partial)."""

    title: str | None = None
    description: str | None = None
    is_active: bool | None = None


class ConceptPackRead(ConceptPackBase):
    """Output when reading a ConceptPack (includes DB timestamps)."""

    created_at: datetime
    updated_at: datetime | None = None


# ---------------------------------------------------------------------------
# Pack load / query responses
# ---------------------------------------------------------------------------


class ConceptPackListItem(BaseModel):
    """Lightweight listing item for browsing available packs."""

    id: str
    title: str
    subject: Subject
    description: str | None = None
    act_count: int = 0
    is_active: bool = True

    model_config = ConfigDict(from_attributes=True)


class PackLoadResponse(BaseModel):
    """Response when a pack is loaded for teaching."""

    pack: ConceptPackRead
    first_act_id: str | None = None
    first_beat_id: str | None = None

    model_config = ConfigDict(from_attributes=True)
