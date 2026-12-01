"""
EduAI v3.0 — Tier 0 Redis Warm-Loader.
Pre-loads active ConceptPacks and skill DAGs into Redis on startup
to guarantee <5ms lesson-start latency.
"""

from __future__ import annotations

import time
from typing import Any

from backend.app.core.cache import cache


async def warm_load_concept_packs(packs: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Pre-warm a list of ConceptPacks into Redis Tier 0 cache.
    Measures and returns loading performance metrics.
    """
    start_time = time.perf_counter()
    loaded_count = 0

    for pack in packs:
        pack_id = pack.get("id") or pack.get("subject", "general")
        key = f"pack:{pack_id}"

        # Best-effort cache set
        await cache.set_json(key, pack, ttl=3600)
        loaded_count += 1

    elapsed_ms = (time.perf_counter() - start_time) * 1000
    avg_per_pack_ms = elapsed_ms / loaded_count if loaded_count > 0 else 0.0

    return {
        "loaded_count": loaded_count,
        "total_elapsed_ms": round(elapsed_ms, 2),
        "avg_per_pack_ms": round(avg_per_pack_ms, 2),
        "sub_5ms_target": avg_per_pack_ms < 5.0,
    }


async def benchmark_pack_read(pack_id: str, iterations: int = 10) -> dict[str, Any]:
    """
    Benchmark read latency for a cached pack.
    Returns average read time in ms (should be <5ms).
    """
    key = f"pack:{pack_id}"

    # Warm up
    await cache.get_json(key)

    # Measure
    total_ms = 0.0
    for _ in range(iterations):
        start = time.perf_counter()
        await cache.get_json(key)
        total_ms += (time.perf_counter() - start) * 1000

    avg_ms = total_ms / iterations
    return {
        "pack_id": pack_id,
        "iterations": iterations,
        "avg_read_ms": round(avg_ms, 2),
        "sub_5ms_target": avg_ms < 5.0,
    }
