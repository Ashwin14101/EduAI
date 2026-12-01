"""Persistent studio avatar portrait generation, trait palette derivation, and SVG fallback."""

from __future__ import annotations

import hashlib
import html
import json
import re
from pathlib import Path
from typing import Any
from urllib.parse import quote

from backend.app.core.llm_client import generate_omniroute_image

PORTRAIT_CACHE_DIR = Path(__file__).resolve().parents[2] / "data" / "cache" / "portraits"

_SKIN_TONES = ["#f2cbb0", "#e3b38f", "#c9906b", "#a66c4b", "#7a4a31"]
_HAIR_COLORS = ["#171923", "#2d211b", "#4a3323", "#1e293b", "#3b2f2f"]
_ATTIRE_COLORS = ["#182235", "#1f2937", "#1e1b2e", "#162a2a", "#261c2c"]
_ACCENT_PAIRS = [
    ("#ffb700", "#00d4b8", "#0b111c"),
    ("#00d4b8", "#38bdf8", "#09131a"),
    ("#fb7185", "#ffb700", "#140d15"),
    ("#38bdf8", "#a78bfa", "#0a101d"),
]


def _safe_slug(slug: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "_", slug).strip("_") or "avatar"


def derive_avatar_palette(seed_text: str) -> dict[str, str]:
    """Deterministically hash persona attributes into distinct studio palette traits."""
    digest = hashlib.sha256((seed_text or "EduAI").encode("utf-8")).digest()
    accent_hex, rim_hex, backdrop_hex = _ACCENT_PAIRS[digest[3] % len(_ACCENT_PAIRS)]
    return {
        "skin_hex": _SKIN_TONES[digest[0] % len(_SKIN_TONES)],
        "hair_hex": _HAIR_COLORS[digest[1] % len(_HAIR_COLORS)],
        "attire_hex": _ATTIRE_COLORS[digest[2] % len(_ATTIRE_COLORS)],
        "accent_hex": accent_hex,
        "rim_hex": rim_hex,
        "backdrop_hex": backdrop_hex,
    }


def build_svg_studio_portrait(
    name: str,
    subtitle: str,
    palette: dict[str, str] | None = None,
) -> str:
    """Build a crisp vector studio portrait data URL when live image generation is unavailable."""
    pal = palette or derive_avatar_palette(f"{name}:{subtitle}")
    clean_name = html.escape((name or "AI Host").strip()[:32])
    initials = html.escape("".join(w[0].upper() for w in clean_name.split()[:2]) or "AI")
    clean_sub = html.escape((subtitle or "Studio Host").strip()[:42])

    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">'
        f'<defs>'
        f'<radialGradient id="bg" cx="50%" cy="34%" r="72%">'
        f'<stop offset="0%" stop-color="{pal["rim_hex"]}" stop-opacity="0.28"/>'
        f'<stop offset="55%" stop-color="{pal["backdrop_hex"]}" stop-opacity="1"/>'
        f'<stop offset="100%" stop-color="#05070c" stop-opacity="1"/>'
        f'</radialGradient>'
        f'<linearGradient id="rim" x1="0%" y1="0%" x2="100%" y2="100%">'
        f'<stop offset="0%" stop-color="{pal["rim_hex"]}"/>'
        f'<stop offset="100%" stop-color="{pal["accent_hex"]}"/>'
        f'</linearGradient>'
        f'</defs>'
        f'<rect width="400" height="400" fill="url(#bg)"/>'
        f'<circle cx="200" cy="175" r="122" fill="none" stroke="url(#rim)" stroke-width="2" stroke-opacity="0.45"/>'
        f'<path d="M88 400 C92 315 138 282 200 282 C262 282 308 315 312 400 Z" fill="{pal["attire_hex"]}"/>'
        f'<path d="M168 282 L200 326 L232 282 Z" fill="#e2e8f0" fill-opacity="0.9"/>'
        f'<rect x="176" y="236" width="48" height="54" rx="20" fill="{pal["skin_hex"]}"/>'
        f'<ellipse cx="200" cy="176" rx="64" ry="76" fill="{pal["skin_hex"]}"/>'
        f'<path d="M134 168 C134 108 164 88 200 88 C236 88 266 108 266 168 C254 134 226 124 200 124 C174 124 146 134 134 168 Z" fill="{pal["hair_hex"]}"/>'
        f'<ellipse cx="176" cy="174" rx="7" ry="5" fill="#0f172a"/>'
        f'<ellipse cx="224" cy="174" rx="7" ry="5" fill="#0f172a"/>'
        f'<path d="M180 212 Q200 223 220 212" fill="none" stroke="#7c3f38" stroke-width="3.5" stroke-linecap="round"/>'
        f'<rect x="24" y="344" width="352" height="36" rx="10" fill="#070a11" fill-opacity="0.72" stroke="{pal["rim_hex"]}" stroke-opacity="0.35"/>'
        f'<text x="40" y="367" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="13" font-weight="600">{initials} · {clean_sub}</text>'
        f'</svg>'
    )
    return f"data:image/svg+xml;utf8,{quote(svg)}"


def read_cached_portrait(slug: str) -> dict[str, Any] | None:
    """Load an existing live portrait entry from disk cache if present."""
    path = PORTRAIT_CACHE_DIR / f"{_safe_slug(slug)}.json"
    if not path.exists():
        return None
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict) and data.get("portrait_url"):
            return data
    except Exception:
        return None
    return None


async def get_or_create_portrait(
    slug: str,
    prompt: str,
    display_name: str,
    subtitle: str,
    *,
    force_refresh: bool = False,
) -> dict[str, Any]:
    """Generate and disk-cache a live OmniRoute studio portrait, falling back to distinct vector portrait."""
    palette = derive_avatar_palette(f"{slug}:{display_name}:{subtitle}")
    if not force_refresh:
        cached = read_cached_portrait(slug)
        if cached is not None:
            return {
                "portrait_url": str(cached["portrait_url"]),
                "source": "disk_cache",
                "cached": True,
                "avatar_palette": cached.get("avatar_palette") or palette,
            }

    try:
        res = await generate_omniroute_image(prompt, size="512x512")
        url = str(res.get("image_data_url", ""))
        if url:
            PORTRAIT_CACHE_DIR.mkdir(parents=True, exist_ok=True)
            cache_path = PORTRAIT_CACHE_DIR / f"{_safe_slug(slug)}.json"
            with open(cache_path, "w", encoding="utf-8") as f:
                json.dump(
                    {
                        "slug": slug,
                        "portrait_url": url,
                        "source": "omniroute_live",
                        "avatar_palette": palette,
                    },
                    f,
                )
            return {
                "portrait_url": url,
                "source": "omniroute_live",
                "cached": False,
                "avatar_palette": palette,
            }
    except Exception:
        pass

    return {
        "portrait_url": build_svg_studio_portrait(display_name, subtitle, palette),
        "source": "svg_studio_fallback",
        "cached": False,
        "avatar_palette": palette,
    }
