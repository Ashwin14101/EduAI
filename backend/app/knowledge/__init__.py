"""EduAI v3.0 Knowledge, DAG Seeding & BYO-Material Course Compiler package."""

from backend.app.knowledge.compiler import (
    compile_uploaded_material,
    get_pack_by_id,
    list_packs,
    search_pack_chunks,
)
from backend.app.knowledge.seeder import load_all_roadmaps, seed_roadmaps_to_db

__all__ = [
    "compile_uploaded_material",
    "get_pack_by_id",
    "list_packs",
    "load_all_roadmaps",
    "search_pack_chunks",
    "seed_roadmaps_to_db",
]
