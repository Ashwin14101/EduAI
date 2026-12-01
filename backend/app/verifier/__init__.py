"""EduAI v3.0 — Verifier Module"""

from backend.app.verifier.explainer import (
    FeedbackRequest,
    PersonalizedFeedback,
    StudentPersonalizationProfile,
    build_personalized_prompt_preview,
    generate_personalized_feedback,
)
from backend.app.verifier.symbolic import (
    SymbolicVerifier,
    VerificationResult,
    verifier,
    verify_answer,
)

__all__ = [
    # Symbolic verifier
    "SymbolicVerifier",
    "VerificationResult",
    "verify_answer",
    "verifier",
    # Personalized feedback
    "StudentPersonalizationProfile",
    "FeedbackRequest",
    "PersonalizedFeedback",
    "generate_personalized_feedback",
    "build_personalized_prompt_preview",
]
