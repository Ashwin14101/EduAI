"""
Tests for backend/app/core/warm_loader.py — Tier 0 warm-loading & read latency <5ms.
"""

import pytest

from backend.app.core.warm_loader import benchmark_pack_read, warm_load_concept_packs


@pytest.mark.asyncio
async def test_warm_loader_load_and_read_latency():
    sample_packs = [
        {"id": "math_algebra_001", "subject": "math", "skills": [201, 202]},
        {"id": "cs_backend_001", "subject": "cs", "skills": [101, 102, 103]},
    ]

    # Load packs
    result = await warm_load_concept_packs(sample_packs)
    assert result["loaded_count"] == 2

    # Benchmark read latency (should be <5ms from L0 in-memory cache)
    read_result = await benchmark_pack_read("math_algebra_001")
    assert read_result["avg_read_ms"] < 5.0
    assert read_result["sub_5ms_target"] is True
