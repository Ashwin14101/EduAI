"""Tests for ask-your-materials chat: retrieval ranking, answer modes and the /chat routes."""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from backend.app.chat import answer as answer_mod
from backend.app.chat.answer import NO_MATCH_TEXT, generate_answer
from backend.app.chat.retrieval import Passage, content_tokens, rank_passages
from backend.app.knowledge import compiler
from backend.app.main import app


def _passage(text: str, heading: str = "Intro", page: int = 1, material: str = "m1") -> Passage:
    return Passage(
        material_id=material,
        material_title=f"Title {material}",
        chunk_id=f"{material}-{page}",
        page=page,
        heading=heading,
        text=text,
    )


# ------------------------------------------------------------------ retrieval (pure)
def test_content_tokens_drop_stopwords_and_single_letters() -> None:
    assert content_tokens("What is the gradient of a function?") == {"gradient", "function"}


def test_heading_match_outranks_body_match() -> None:
    body_only = _passage("the gradient points uphill", heading="Basics", page=1)
    heading_hit = _passage("steps for learning", heading="Gradient descent", page=2)
    ranked = rank_passages("gradient descent", [body_only, heading_hit], top_k=2)
    assert ranked[0].passage.page == 2


def test_no_overlap_returns_nothing() -> None:
    assert rank_passages("quantum chromodynamics", [_passage("cooking pasta")], top_k=3) == []


def test_top_k_is_respected_and_ties_keep_original_order() -> None:
    passages = [_passage("alpha beta", page=i) for i in range(1, 6)]
    ranked = rank_passages("alpha", passages, top_k=2)
    assert [r.passage.page for r in ranked] == [1, 2]


def test_top_k_must_be_positive() -> None:
    with pytest.raises(ValueError):
        rank_passages("alpha", [], top_k=0)


# ------------------------------------------------------------------ answer modes
@pytest.mark.asyncio
async def test_no_match_never_calls_llm(monkeypatch: pytest.MonkeyPatch) -> None:
    async def boom(*_a: Any, **_k: Any) -> str:
        raise AssertionError("LLM must not be called without passages")

    monkeypatch.setattr(answer_mod, "post_omniroute_chat", boom)
    result = await generate_answer("anything", [])
    assert result.mode == "no_match"
    assert result.text == NO_MATCH_TEXT


@pytest.mark.asyncio
async def test_llm_failure_falls_back_to_passages(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fail(*_a: Any, **_k: Any) -> str:
        raise RuntimeError("gateway down")

    monkeypatch.setattr(answer_mod, "post_omniroute_chat", fail)
    ranked = rank_passages("gradient", [_passage("gradient descent step")], top_k=1)
    result = await generate_answer("gradient", ranked)
    assert result.mode == "passages"
    assert "page 1" in result.text


@pytest.mark.asyncio
async def test_llm_answer_is_used_when_available(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, str] = {}

    async def ok(system: str, user: str, **_k: Any) -> str:
        captured["user"] = user
        return "Gradient descent moves downhill [1]."

    monkeypatch.setattr(answer_mod, "post_omniroute_chat", ok)
    ranked = rank_passages("gradient", [_passage("gradient descent step")], top_k=1)
    result = await generate_answer("gradient", ranked)
    assert result.mode == "llm"
    assert result.text.endswith("[1].")
    assert "<passage>" in captured["user"]  # passages are fenced as data


# ------------------------------------------------------------------ HTTP routes
@pytest.fixture()
def test_material() -> Iterator[str]:
    pack_id = f"test-material-{uuid.uuid4().hex[:8]}"
    compiler._IN_MEMORY_PACKS[pack_id] = {
        "pack_id": pack_id,
        "subject": "ml",
        "title": "Lecture notes: gradient descent",
        "source_type": "pdf",
        "total_chunks": 2,
        "chunks": [
            {"chunk_id": "c1", "page": 3, "heading": "Gradient descent", "text": "Update weights by subtracting the learning rate times the gradient."},
            {"chunk_id": "c2", "page": 7, "heading": "Overfitting", "text": "Too many parameters can memorise noise in the data."},
        ],
    }
    yield pack_id
    compiler._IN_MEMORY_PACKS.pop(pack_id, None)


@pytest.fixture()
def client() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def test_materials_list_includes_selected_material(client: TestClient, test_material: str) -> None:
    resp = client.get("/api/v1/chat/materials")
    assert resp.status_code == 200
    ids = [m["material_id"] for m in resp.json()["materials"]]
    assert test_material in ids


def test_ask_returns_cited_passage_when_llm_offline(
    client: TestClient, test_material: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def fail(*_a: Any, **_k: Any) -> str:
        raise RuntimeError("offline")

    monkeypatch.setattr(answer_mod, "post_omniroute_chat", fail)
    resp = client.post(
        "/api/v1/chat/ask",
        json={"material_ids": [test_material], "question": "How does gradient descent update the weights?"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["mode"] == "passages"
    assert body["no_match"] is False
    assert body["citations"][0]["page"] == 3
    assert body["citations"][0]["material_id"] == test_material


def test_ask_only_searches_selected_materials(
    client: TestClient, test_material: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def fail(*_a: Any, **_k: Any) -> str:
        raise RuntimeError("offline")

    monkeypatch.setattr(answer_mod, "post_omniroute_chat", fail)
    other = "missing-material-for-scope-check"
    resp = client.post("/api/v1/chat/ask", json={"material_ids": [other], "question": "gradient descent"})
    assert resp.status_code == 404


def test_ask_reports_no_match_without_inventing(
    client: TestClient, test_material: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def boom(*_a: Any, **_k: Any) -> str:
        raise AssertionError("LLM must not run when nothing matches")

    monkeypatch.setattr(answer_mod, "post_omniroute_chat", boom)
    resp = client.post(
        "/api/v1/chat/ask",
        json={"material_ids": [test_material], "question": "photosynthesis in plant cells"},
    )
    body = resp.json()
    assert body["no_match"] is True
    assert body["mode"] == "no_match"
    assert body["citations"] == []


def test_ask_validates_input(client: TestClient) -> None:
    assert client.post("/api/v1/chat/ask", json={"material_ids": [], "question": "hello"}).status_code == 422
    assert client.post("/api/v1/chat/ask", json={"material_ids": ["x"], "question": "hi"}).status_code == 422


def test_overview_question_on_selected_notes_returns_passages_instead_of_no_match(
    client: TestClient, test_material: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def ok(*_a: Any, **_k: Any) -> str:
        return "These notes cover gradient descent weight updates [1] and overfitting [2]."

    monkeypatch.setattr(answer_mod, "post_omniroute_chat", ok)
    resp = client.post(
        "/api/v1/chat/ask",
        json={"material_ids": [test_material], "question": "Summarize the main key points in my notes"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["no_match"] is False
    assert body["mode"] == "llm"
    assert len(body["citations"]) == 2

