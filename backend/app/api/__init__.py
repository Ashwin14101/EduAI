"""API router aggregating all EduAI v3.0 modules."""

from fastapi import APIRouter

from backend.app.api.auth import router as auth_router
from backend.app.api.board import router as board_router
from backend.app.api.chat import router as chat_router
from backend.app.api.explain import router as explain_router
from backend.app.api.interviews import router as interviews_router
from backend.app.api.knowledge import router as knowledge_router
from backend.app.api.materials_studio import router as materials_studio_router
from backend.app.api.math_solver import router as math_router
from backend.app.api.memory import router as memory_router
from backend.app.api.mentor import router as mentor_router
from backend.app.api.ocr import router as ocr_router
from backend.app.api.personalization import router as personalization_router
from backend.app.api.personas import router as personas_router
from backend.app.api.revision import router as revision_router
from backend.app.api.sandbox import router as sandbox_router
from backend.app.api.tutor import router as tutor_router
from backend.app.api.voice import router as voice_router
from backend.app.api.ws_router import router as ws_router

router = APIRouter()
router.include_router(auth_router, prefix="/auth", tags=["Accounts"])
router.include_router(board_router, prefix="/board", tags=["Whiteboard"])
router.include_router(knowledge_router, prefix="/knowledge", tags=["Knowledge & Roadmaps"])
router.include_router(materials_studio_router, prefix="/materials-studio", tags=["FSRS Flashcards & Study Guides"])
router.include_router(memory_router, prefix="/memory", tags=["Memory & BKT Warmup"])
router.include_router(
    personalization_router,
    prefix="/personalization",
    tags=["Personalization"],
)
router.include_router(personas_router, prefix="/personas", tags=["Educator Personas"])
router.include_router(interviews_router, prefix="/interviews", tags=["Interview Studio & Hiring Personas"])
router.include_router(mentor_router, prefix="/mentor", tags=["Personal Mentor"])
router.include_router(chat_router, prefix="/chat", tags=["Ask Your Materials"])
router.include_router(explain_router, prefix="/explain", tags=["Board Explainer"])
router.include_router(math_router, prefix="/explain", tags=["Maths Solver"])
router.include_router(ocr_router, prefix="/ocr", tags=["OCR Extraction"])
router.include_router(revision_router, prefix="/revision", tags=["Revision Pack"])
router.include_router(sandbox_router, prefix="/sandbox", tags=["Sandboxes & BKT"])
router.include_router(tutor_router, prefix="/tutor", tags=["Conversational Tutor & Live Lectures"])
router.include_router(voice_router, prefix="/voice", tags=["Cue-Synced Voice"])
router.include_router(ws_router, prefix="/ws", tags=["WebSocket Streaming"])
