"""FastAPI route exposing built-in & custom AI Educator/Host Personas dynamically."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import APIRouter
from pydantic import BaseModel, Field

from backend.app.core.avatar_studio import (
    build_svg_studio_portrait,
    derive_avatar_palette,
    get_or_create_portrait,
    read_cached_portrait,
)
from backend.app.personas.registry import BUILTIN_PERSONAS, list_personas
from backend.app.personas.schemas import EducatorPersona

router = APIRouter()

_CUSTOM_PERSONAS_FILE = Path(__file__).resolve().parents[2] / "data" / "cache" / "custom_personas.json"

_VOICE_CATALOG: list[dict[str, str]] = [
    {"id": "en-IN-NeerjaNeural", "label": "Neerja (Indian English / Hinglish, Warm)"},
    {"id": "en-IN-PrabhatNeural", "label": "Prabhat (Indian English, Clear Technical)"},
    {"id": "en-US-AndrewNeural", "label": "Andrew (US English, Staff Engineer)"},
    {"id": "en-US-AriaNeural", "label": "Aria (US English, Expressive Lecturer)"},
    {"id": "en-GB-SoniaNeural", "label": "Sonia (British English, Academic)"},
]

_DEFAULT_STYLES: dict[str, dict[str, str]] = {
    "intuition_storyteller": {"learning_style": "visual", "voice": "en-US-AriaNeural", "tagline": "Visual first-principles & concrete math"},
    "step_by_step_proctor": {"learning_style": "step_by_step", "voice": "en-US-AndrewNeural", "tagline": "Line-by-line procedural clarity"},
    "formal_proof_mathematician": {"learning_style": "concise", "voice": "en-GB-SoniaNeural", "tagline": "Definitions, theorems & proofs"},
    "socratic_coach": {"learning_style": "intuition_first", "voice": "en-IN-NeerjaNeural", "tagline": "Guides you via targeted questions"},
    "confused_junior": {"learning_style": "intuition_first", "voice": "en-IN-PrabhatNeural", "tagline": "Learn by teaching the AI back"},
}

_CUSTOM_PERSONA_META: dict[str, dict[str, Any]] = {}


def _load_persisted_custom_personas() -> None:
    if not _CUSTOM_PERSONAS_FILE.exists():
        return
    try:
        with open(_CUSTOM_PERSONAS_FILE, encoding="utf-8") as f:
            items = json.load(f)
        if not isinstance(items, dict):
            return
        for slug, item in items.items():
            if not isinstance(item, dict) or slug in BUILTIN_PERSONAS:
                continue
            BUILTIN_PERSONAS[slug] = EducatorPersona(
                slug=slug,
                display_name=str(item.get("display_name", slug)),
                system_prompt_template=str(item.get("teaching_instructions", "")),
                tone=str(item.get("tone", "encouraging")),
                socratic_leaks_allowed=0.05,
            )
            _CUSTOM_PERSONA_META[slug] = {
                "learning_style": str(item.get("learning_style", "visual")),
                "voice": str(item.get("voice", "en-US-AndrewNeural")),
                "tagline": str(item.get("tagline", "Custom Mentor")),
                "portrait_url": str(item.get("portrait_url", "")),
            }
    except Exception:
        pass


def _save_persisted_custom_personas() -> None:
    try:
        _CUSTOM_PERSONAS_FILE.parent.mkdir(parents=True, exist_ok=True)
        payload = {}
        for slug, meta in _CUSTOM_PERSONA_META.items():
            persona = BUILTIN_PERSONAS.get(slug)
            if persona is None:
                continue
            payload[slug] = {
                "display_name": persona.display_name,
                "tone": persona.tone,
                "teaching_instructions": persona.system_prompt_template,
                "learning_style": meta.get("learning_style", "visual"),
                "voice": meta.get("voice", "en-US-AndrewNeural"),
                "tagline": meta.get("tagline", persona.tone.title()),
                "portrait_url": meta.get("portrait_url", ""),
            }
        with open(_CUSTOM_PERSONAS_FILE, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2)
    except Exception:
        pass


_load_persisted_custom_personas()


class CreateEducatorPersonaRequest(BaseModel):
    """Create a custom AI Educator & Agent Host."""

    display_name: str = Field(..., min_length=2, max_length=80)
    tone: str = Field(default="encouraging")
    learning_style: str = Field(default="visual")
    voice: str = Field(default="en-US-AndrewNeural")
    teaching_instructions: str = Field(..., min_length=5, max_length=1200)
    generate_portrait: bool = Field(default=True)


class EducatorPortraitRequest(BaseModel):
    """Request an educator-specific studio host portrait (live generated + cached)."""

    persona_slug: str
    topic: str = Field(default="")
    force_refresh: bool = Field(default=False)


@router.get("")
async def get_all_personas() -> dict[str, Any]:
    """Return built-in + custom educator personas and supported neural voices."""
    _load_persisted_custom_personas()
    out: list[dict[str, Any]] = []
    for p in list_personas():
        meta = _DEFAULT_STYLES.get(p.slug, {})
        custom_meta = _CUSTOM_PERSONA_META.get(p.slug, {})
        tagline = custom_meta.get("tagline") or meta.get("tagline", p.tone.title())
        cached = read_cached_portrait(f"educator_{p.slug}")
        palette = derive_avatar_palette(f"{p.slug}:{p.display_name}:{tagline}")
        portrait_url = (
            custom_meta.get("portrait_url")
            or (cached.get("portrait_url") if cached else "")
            or build_svg_studio_portrait(p.display_name, tagline, palette)
        )
        out.append(
            {
                "slug": p.slug,
                "display_name": p.display_name,
                "tone": p.tone,
                "learning_style": custom_meta.get("learning_style") or meta.get("learning_style", "visual"),
                "voice": custom_meta.get("voice") or meta.get("voice", "en-US-AndrewNeural"),
                "tagline": tagline,
                "portrait_url": portrait_url,
                "avatar_palette": palette,
                "is_custom": p.slug in _CUSTOM_PERSONA_META,
            }
        )
    return {"count": len(out), "personas": out, "voices": _VOICE_CATALOG}


@router.post("/portrait")
async def generate_educator_portrait(body: EducatorPortraitRequest) -> dict[str, Any]:
    """Generate or retrieve a warm academic educator studio portrait."""
    persona = BUILTIN_PERSONAS.get(body.persona_slug)
    display_name = persona.display_name if persona else body.persona_slug.replace("_", " ").title()
    meta = _DEFAULT_STYLES.get(body.persona_slug, {})
    custom_meta = _CUSTOM_PERSONA_META.get(body.persona_slug, {})
    subtitle = body.topic.strip() or custom_meta.get("tagline") or meta.get("tagline") or "AI Educator"

    prompt = (
        f"Photorealistic warm portrait of AI educator '{display_name}' ({subtitle}) "
        "in a modern dark teaching studio with a soft glowing blackboard behind, warm key light, "
        "friendly eye contact, natural attire, crisp photography."
    )
    res = await get_or_create_portrait(
        f"educator_{body.persona_slug}",
        prompt,
        display_name,
        subtitle,
        force_refresh=body.force_refresh,
    )
    if body.persona_slug in _CUSTOM_PERSONA_META and res.get("portrait_url"):
        _CUSTOM_PERSONA_META[body.persona_slug]["portrait_url"] = res["portrait_url"]
        _save_persisted_custom_personas()

    return {"persona_slug": body.persona_slug, **res}


@router.post("")
async def create_custom_educator_persona(body: CreateEducatorPersonaRequest) -> dict[str, Any]:
    """Register a custom AI Educator Persona with persistent studio portrait."""
    slug = f"custom_{''.join(c if c.isalnum() else '_' for c in body.display_name.lower()).strip('_')}_{uuid4().hex[:4]}"
    tagline = body.tone.title()
    palette = derive_avatar_palette(f"{slug}:{body.display_name}:{tagline}")
    portrait_url = build_svg_studio_portrait(body.display_name, tagline, palette)

    if body.generate_portrait:
        prompt = (
            f"Photorealistic warm portrait of AI educator '{body.display_name}' in a modern teaching studio, "
            "subtle glowing golden blackboard behind, crisp studio lighting, natural expression."
        )
        res = await get_or_create_portrait(
            f"educator_{slug}",
            prompt,
            body.display_name,
            tagline,
        )
        portrait_url = str(res.get("portrait_url") or portrait_url)

    persona = EducatorPersona(
        slug=slug,
        display_name=body.display_name,
        system_prompt_template=body.teaching_instructions,
        tone=body.tone,
        socratic_leaks_allowed=0.05,
    )
    BUILTIN_PERSONAS[slug] = persona
    _CUSTOM_PERSONA_META[slug] = {
        "learning_style": body.learning_style,
        "voice": body.voice,
        "tagline": tagline,
        "portrait_url": portrait_url,
    }
    _save_persisted_custom_personas()
    return {
        "persona": {
            "slug": slug,
            "display_name": persona.display_name,
            "tone": persona.tone,
            "learning_style": body.learning_style,
            "voice": body.voice,
            "tagline": tagline,
            "portrait_url": portrait_url,
            "avatar_palette": palette,
            "is_custom": True,
        }
    }
