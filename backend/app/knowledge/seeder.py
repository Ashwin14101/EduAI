"""EduAI v3.0 — Multi-Subject Skill DAG Seeder & Tier 0 Cache Warmer.

Loads curated roadmap fixtures from backend/data/roadmaps/*.json, validates
acyclicity via Kahn's algorithm, warms Tier 0 Redis cache (<5ms), and upserts
Skill rows into PostgreSQL.
"""

from __future__ import annotations

import asyncio
import datetime
import time
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from backend.app.concepts.ingest_roadmap_sh import ROADMAPS_DIR, ingest_roadmap
from backend.app.core.cache import cache
from backend.app.core.database import async_session_factory
from backend.app.db.models import Skill

ROADMAP_CACHE_KEY = "pack:dag:{subject}"


async def load_all_roadmaps() -> dict[str, dict[str, Any]]:
    """Load and validate all roadmap JSON files, warming Tier 0 cache."""
    roadmaps: dict[str, dict[str, Any]] = {}
    if not ROADMAPS_DIR.exists():
        return roadmaps

    for path in sorted(ROADMAPS_DIR.glob("*.json")):
        started = time.perf_counter()
        parsed = ingest_roadmap(path.name)
        subject = str(parsed["subject"])
        parsed["source_file"] = path.name
        parsed["load_ms"] = round((time.perf_counter() - started) * 1000, 3)
        roadmaps[subject] = parsed
        await cache.set_json(ROADMAP_CACHE_KEY.format(subject=subject), parsed)
    return roadmaps


async def get_cached_roadmap(subject: str) -> dict[str, Any] | None:
    """Return subject DAG from Tier 0 cache (<5ms) or load & warm on miss."""
    cached = await cache.get_json(ROADMAP_CACHE_KEY.format(subject=subject))
    if cached is not None:
        return cached
    all_maps = await load_all_roadmaps()
    return all_maps.get(subject)


async def seed_roadmaps_to_db() -> dict[str, Any]:
    """Validate all subject DAGs and upsert them into PostgreSQL skills table."""
    roadmaps = await load_all_roadmaps()
    total_seeded = 0
    db_synced = False
    now = datetime.datetime.now(datetime.timezone.utc)

    try:
        async with async_session_factory() as session:
            for subject, payload in roadmaps.items():
                for item in payload["skills"]:
                    skill_id = int(item["id"])
                    existing = (
                        await session.execute(select(Skill).where(Skill.id == skill_id))
                    ).scalar_one_or_none()
                    if existing is None:
                        session.add(
                            Skill(
                                id=skill_id,
                                name=str(item["name"]),
                                subject=subject,
                                prerequisites_json=[int(p) for p in item.get("prerequisites_json", [])],
                                created_at=now,
                            )
                        )
                    else:
                        existing.name = str(item["name"])
                        existing.subject = subject
                        existing.prerequisites_json = [
                            int(p) for p in item.get("prerequisites_json", [])
                        ]
                    total_seeded += 1
            await session.commit()
        db_synced = True
    except (SQLAlchemyError, OSError, RuntimeError):
        # Allow offline startup/CI without live PostgreSQL; cache remains warmed
        total_seeded = sum(int(p["total_skills"]) for p in roadmaps.values())

    return {
        "subjects": list(roadmaps.keys()),
        "total_skills": total_seeded,
        "db_synced": db_synced,
        "tier0_warmed": True,
    }


if __name__ == "__main__":
    summary = asyncio.run(seed_roadmaps_to_db())
    print(f"Seeded EduAI Skill DAGs: {summary}")
