"""Material management: delete one pack, clear only uploads, and the board-stream endpoint.

Curated (featured) packs are identified by source_type, not by hardcoded ids, so the tests
simulate a featured pack by inserting one into the in-memory registry with source_type "curated".
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from backend.app.core.cache import CacheLayer
from backend.app.knowledge import compiler
from backend.app.main import app

API = "/api/v1/knowledge"


def _curated_pack(pack_id: str) -> dict[str, Any]:
    return {
        "pack_id": pack_id,
        "subject": "math",
        "title": "Featured test pack",
        "source_type": "curated",
        "total_chunks": 1,
        "chunks": [],
        "board_steps": [{"step_number": 1, "narration": "Hello", "ops": []}],
    }


@pytest.fixture
def isolated_registry() -> Iterator[None]:
    """Keep the in-memory registry clean for each test."""
    compiler._IN_MEMORY_PACKS.clear()
    yield
    compiler._IN_MEMORY_PACKS.clear()


def _upload_markdown(client: TestClient, title: str) -> str:
    body = f"# {title}\nA short note about {title}.\n".encode()
    r = client.post(
        f"{API}/materials/ingest",
        files={"file": (f"{title}.md", body, "text/markdown")},
        data={"subject": "math", "title": title},
    )
    assert r.status_code == 200, r.text
    pack_id: str = r.json()["pack_id"]
    return pack_id


def test_delete_one_uploaded_pack_then_404(isolated_registry: None) -> None:
    with TestClient(app) as client:
        pack_id = _upload_markdown(client, "Delete me")

        first = client.delete(f"{API}/materials/{pack_id}")
        assert first.status_code == 200
        assert first.json() == {"status": "deleted", "pack_id": pack_id}

        again = client.delete(f"{API}/materials/{pack_id}")
        assert again.status_code == 404


def test_single_delete_refuses_curated_pack(isolated_registry: None) -> None:
    compiler._IN_MEMORY_PACKS["pack_featured_fixture"] = _curated_pack("pack_featured_fixture")
    with TestClient(app) as client:
        r = client.delete(f"{API}/materials/pack_featured_fixture")
        assert r.status_code == 404
        assert "curated packs cannot be deleted" in r.json()["detail"]
    assert "pack_featured_fixture" in compiler._IN_MEMORY_PACKS


def test_clear_uploads_keeps_curated_packs(isolated_registry: None) -> None:
    compiler._IN_MEMORY_PACKS["pack_featured_fixture"] = _curated_pack("pack_featured_fixture")
    with TestClient(app) as client:
        uploaded_id = _upload_markdown(client, "Upload junk")

        cleared = client.delete(f"{API}/materials/uploads")
        assert cleared.status_code == 200
        payload = cleared.json()
        assert uploaded_id in payload["deleted_pack_ids"]
        assert "pack_featured_fixture" not in payload["deleted_pack_ids"]

        # The featured pack survives and is still fetchable.
        assert client.get(f"{API}/materials/pack_featured_fixture").status_code == 200
        assert client.get(f"{API}/materials/{uploaded_id}").status_code == 404


def test_stream_board_steps_endpoint_runs_without_socket(isolated_registry: None) -> None:
    """Regression: the endpoint used to fail on a missing `manager` import."""
    compiler._IN_MEMORY_PACKS["pack_stream_fixture"] = _curated_pack("pack_stream_fixture")
    with TestClient(app) as client:
        r = client.post(
            f"{API}/materials/pack_stream_fixture/stream-board-steps",
            json={"pack_id": "pack_stream_fixture", "session_id": "no-such-socket", "delay_ms": 100},
        )
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "streaming"
        assert r.json()["board_steps_queued"] == 1


def test_cache_forget_and_clear_are_local_and_idempotent() -> None:
    cache = CacheLayer(redis_url="")
    cache._l0_memory["pack:a"] = {"x": 1}
    cache._l0_memory["pack:b"] = {"x": 2}

    cache.forget("pack:a")
    cache.forget("pack:a")  # second call must not raise
    assert "pack:a" not in cache._l0_memory
    assert "pack:b" in cache._l0_memory

    cache.clear()
    assert cache._l0_memory == {}


def test_clear_all_is_hidden_unless_dev_mode(isolated_registry: None, monkeypatch: pytest.MonkeyPatch) -> None:
    compiler._IN_MEMORY_PACKS["pack_featured_fixture"] = _curated_pack("pack_featured_fixture")
    monkeypatch.setenv("EDUDEV_ENABLED", "0")
    with TestClient(app) as client:
        assert client.delete(f"{API}/materials/clear").status_code == 404
    assert "pack_featured_fixture" in compiler._IN_MEMORY_PACKS
    monkeypatch.setenv("EDUDEV_ENABLED", "1")
    with TestClient(app) as client:
        assert client.delete(f"{API}/materials/clear").status_code == 200
