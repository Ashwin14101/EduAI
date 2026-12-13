"""Feature-flag system for EduAI backend.

Provides type-safe feature flags loaded from environment variables,
with a centralized `settings` instance and a per-request middleware
that injects flags into the FastAPI request state.

Design principles:
- All flags are opt-in via env vars — default is `OFF` for safety
- Flags are read-only after app startup — no runtime mutation
- Middleware injects `request.state.flags` as a dict for easy template access
- New flags must be added as env vars only — no code changes required
"""

import os
from dataclasses import dataclass, field
from enum import Enum
from typing import Dict

from fastapi import Request
from fastapi.responses import JSONResponse

# ---------------------------------------------------------------------------
# Flag definitions — each flag has a canonical name, env var, and default
# ---------------------------------------------------------------------------

# Flag: enable commercial features (Stripe billing, SendGrid emails)
FLAG_COMMERCIAL_ENABLED = "EDUCOMMERCIAL_ENABLED"
DEFAULT_COMMERCIAL_ENABLED = os.getenv(FLAG_COMMERCIAL_ENABLED, "0") == "1"

# Flag: enable analytics (Hypothesis property-based testing, Redis cache)
FLAG_ANALYTICS_ENABLED = "EDUANALYTICS_ENABLED"
DEFAULT_ANALYTICS_ENABLED = os.getenv(FLAG_ANALYTICS_ENABLED, "0") == "1"

# Flag: enable gamification (streaks, badges, leaderboards)
FLAG_GAMIFICATION_ENABLED = "EDUGAMIFICATION_ENABLED"
DEFAULT_GAMIFICATION_ENABLED = os.getenv(FLAG_GAMIFICATION_ENABLED, "0") == "1"

# Flag: enable developer tools (debug endpoints, verbose logging)
FLAG_DEV_ENABLED = "EDUDEV_ENABLED"
DEFAULT_DEV_ENABLED = os.getenv(FLAG_DEV_ENABLED, "0") == "1"

# Flag: enable Hinglish language support
FLAG_HINGLISH_ENABLED = "EDUHINGLISH_ENABLED"
DEFAULT_HINGLISH_ENABLED = os.getenv(FLAG_HINGLISH_ENABLED, "0") == "1"


# ---------------------------------------------------------------------------
# Flag helper — single source of truth for all feature-flag lookups
# ---------------------------------------------------------------------------


def _flag(name: str, default: bool) -> bool:
    """Internal flag resolver — return env-var value or default."""
    value = os.getenv(name, "")
    if value.lower() in ("1", "true", "yes", "on"):
        return True
    if value.lower() in ("0", "false", "no", "off"):
        return False
    return default


def get_all_flags() -> Dict[str, bool]:
    """Return dict of all flag names → current boolean values.

    Call from middleware or endpoints to populate `request.state.flags`.
    """
    return {
        "commercial_enabled": _flag(FLAG_COMMERCIAL_ENABLED, DEFAULT_COMMERCIAL_ENABLED),
        "analytics_enabled": _flag(FLAG_ANALYTICS_ENABLED, DEFAULT_ANALYTICS_ENABLED),
        "gamification_enabled": _flag(FLAG_GAMIFICATION_ENABLED, DEFAULT_GAMIFICATION_ENABLED),
        "dev_enabled": _flag(FLAG_DEV_ENABLED, DEFAULT_DEV_ENABLED),
        "hinglish_enabled": _flag(FLAG_HINGLISH_ENABLED, DEFAULT_HINGLISH_ENABLED),
    }


# ---------------------------------------------------------------------------
# FastAPI middleware — inject flags into request.state for every response
# ---------------------------------------------------------------------------


async def feature_flags_middleware(request: Request, call_next):
    """Add `request.state.flags` dict for every response.

    Example usage in routes:
        if request.state.flags["dev_enabled"]:
            return {...}
    """
    current_flags = get_all_flags()
    request.state.flags = current_flags
    return await call_next(request)


# ---------------------------------------------------------------------------
# Convenience export for route-level checks (import + use)
# ---------------------------------------------------------------------------

def is_commercial() -> bool:
    """Shortcut: are commercial features enabled?"""
    return _flag(FLAG_COMMERCIAL_ENABLED, DEFAULT_COMMERCIAL_ENABLED)


def is_dev() -> bool:
    """Shortcut: are developer features enabled?"""
    return _flag(FLAG_DEV_ENABLED, DEFAULT_DEV_ENABLED)


def is_hinglish() -> bool:
    """Shortcut: is Hinglish language support enabled?"""
    return _flag(FLAG_HINGLISH_ENABLED, DEFAULT_HINGLISH_ENABLED)


# ---------------------------------------------------------------------------
# Runtime verification — dump flags at /flags endpoint (dev only)
# ---------------------------------------------------------------------------

# NOTE: This endpoint is guarded by `FLAG_DEV_ENABLED` and should
# never be deployed to production. It exists so that CI can inspect
# which flags are active without touching the DB.


async def flags_endpoint(request: Request):
    """Dev-only: return current feature-flag configuration.

    Only available when FLAG_DEV_ENABLED=True. Returns 404 otherwise.
    """
    if not _flag(FLAG_DEV_ENABLED, DEFAULT_DEV_ENABLED):
        return JSONResponse({"error": "flags disabled"}, status_code=404)
    return {"flags": get_all_flags()}


# ---------------------------------------------------------------------------
# Example route usage (uncomment and add to main app if needed):
# ---------------------------------------------------------------------------
#
# @app.get("/check-feature")
# async def check_feature(request: Request):
#     if not request.state.flags.get("dev_enabled", False):
#         return JSONResponse({"error": "feature disabled for your environment"}, status_code=403)
#     return {"message": "feature active", "flag": request.state.flags}


# ---------------------------------------------------------------------------
# Singleton — imported by main app initializer
# ---------------------------------------------------------------------------

flags = get_all_flags()


class FeatureFlag(str, Enum):
    """Typed feature flags across development, staging, and production."""

    STREAKS = "streaks"
    MASTERY_BADGES = "mastery_badges"
    REDIS_CACHING = "redis_caching"
    ADAPTIVE_EXPLANATIONS = "adaptive_explanations"
    HINGLISH_MODE = "hinglish_mode"
    COMMERCIAL_BILLING = "commercial_billing"


DEFAULT_FLAGS: dict[str, set[FeatureFlag]] = {
    "development": {
        FeatureFlag.STREAKS,
        FeatureFlag.MASTERY_BADGES,
        FeatureFlag.REDIS_CACHING,
        FeatureFlag.ADAPTIVE_EXPLANATIONS,
        FeatureFlag.HINGLISH_MODE,
    },
    "staging": {
        FeatureFlag.STREAKS,
        FeatureFlag.MASTERY_BADGES,
        FeatureFlag.REDIS_CACHING,
        FeatureFlag.ADAPTIVE_EXPLANATIONS,
        FeatureFlag.HINGLISH_MODE,
    },
    "production": set(FeatureFlag),
}


@dataclass
class FlagsConfig:
    """Mutable environment-scoped feature flag container."""

    environment: str = "development"
    enabled_flags: set[FeatureFlag] | None = field(default=None)

    def __post_init__(self) -> None:
        if self.enabled_flags is None:
            self.enabled_flags = set(DEFAULT_FLAGS.get(self.environment, set()))
        else:
            self.enabled_flags = set(self.enabled_flags)

    def is_enabled(self, flag: FeatureFlag) -> bool:
        return bool(self.enabled_flags and flag in self.enabled_flags)

    def enable(self, flag: FeatureFlag) -> None:
        if self.enabled_flags is not None:
            self.enabled_flags.add(flag)

    def disable(self, flag: FeatureFlag) -> None:
        if self.enabled_flags is not None:
            self.enabled_flags.discard(flag)

    def get_all_flags(self) -> dict[str, bool]:
        return {f.value: self.is_enabled(f) for f in FeatureFlag}


_DEFAULT_CONFIG = FlagsConfig(environment=os.getenv("ENVIRONMENT", "development"))


def get_flags_config() -> FlagsConfig:
    return _DEFAULT_CONFIG


def is_feature_enabled(flag: FeatureFlag) -> bool:
    return get_flags_config().is_enabled(flag)
