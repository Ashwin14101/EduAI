"""FastAPI routes for personalized learning materials & zero-rule-based feedback."""

from fastapi import APIRouter

from backend.app.personalization.materials import (
    PersonalizedLessonMaterial,
    PersonalizedMaterialRequest,
    generate_personalized_material,
)
from backend.app.verifier.explainer import (
    FeedbackRequest,
    PersonalizedFeedback,
    generate_personalized_feedback,
)

router = APIRouter()


@router.post("/feedback", response_model=PersonalizedFeedback)
async def create_personalized_feedback(body: FeedbackRequest) -> PersonalizedFeedback:
    """Generate personalized, persona-aligned feedback with zero rule-based error templates."""
    return await generate_personalized_feedback(body)


@router.post("/materials", response_model=PersonalizedLessonMaterial)
async def create_personalized_materials(body: PersonalizedMaterialRequest) -> PersonalizedLessonMaterial:
    """Generate personalized lesson explanations, Mermaid board diagrams & faded exercises."""
    return await generate_personalized_material(body)
