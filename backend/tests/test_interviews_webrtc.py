"""Tests for Tavus WebRTC interviews, dynamic Magic Canvas visual_directive, and WS VAD turns."""

from __future__ import annotations

from typing import Any
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from backend.app.api import interviews as interviews_mod
from backend.app.main import app

client = TestClient(app)


def test_catalog_has_no_copycat_zara_persona() -> None:
    res = client.get("/api/v1/interviews/personas")
    assert res.status_code == 200
    payload = res.json()
    slugs = [p["slug"] for p in payload["personas"]]
    assert "micro1-zara-recruiter" not in slugs
    assert payload["count"] == 45


def test_webrtc_session_local_realtime_fallback_and_turn_directive() -> None:
    interviews_mod._TAVUS_RUNTIME.update({"api_key": "", "replica_id": "", "persona_id": ""})
    with patch.object(interviews_mod, "post_omniroute_chat", new=AsyncMock(side_effect=RuntimeError("offline test"))):
        start_res = client.post(
            "/api/v1/interviews/webrtc/session",
            json={"persona_slug": "conflict-collaboration-interviewer", "candidate_level": "Senior"},
        )
    assert start_res.status_code == 200
    data = start_res.json()
    assert data["mode"] == "local_realtime"
    assert data["ws_url"] == f"/api/v1/ws/interview/{data['session_id']}"
    assert data["visual_directive"]["mode"] == "none"

    mocked_turn_json = (
        '{"interviewer_reply": "Walk me through the write path bottleneck.", '
        '"next_phase": 2, "phase_label": "Phase 2: Architecture", '
        '"signal_note": "Candidate identified queue contention", '
        '"visual_directive": {"mode": "architecture", "title": "Payment Ledger Flow", '
        '"architecture": {"nodes": [{"id": "api", "label": "Ingest API", "role": "gateway", "status": "healthy", "latency_ms": 12, "note": "Stateless"}], '
        '"edges": [{"source": "api", "target": "db", "label": "write", "active": true}], '
        '"highlight_ids": ["api"], "probe_question": "How do you prevent double-spends?"}}}'
    )
    with patch.object(interviews_mod, "post_omniroute_chat", new=AsyncMock(return_value=mocked_turn_json)):
        turn_res = client.post(
            "/api/v1/interviews/turn",
            json={"session_id": data["session_id"], "message": "I would add an idempotency key."},
        )
    assert turn_res.status_code == 200
    tdata = turn_res.json()
    assert tdata["visual_directive"]["mode"] == "architecture"
    assert tdata["visual_directive"]["architecture"]["nodes"][0]["label"] == "Ingest API"


def test_webrtc_session_tavus_live_mock_and_end() -> None:
    class FakeResp:
        def __init__(self, status_code: int, body: dict[str, Any]):
            self.status_code = status_code
            self._body = body
            self.text = str(body)

        def json(self) -> dict[str, Any]:
            return self._body

    interviews_mod._TAVUS_RUNTIME["api_key"] = "tvs_test_secret_1234"
    interviews_mod._TAVUS_RUNTIME["persona_id"] = "p735435f8c36"
    interviews_mod._TAVUS_RUNTIME["replica_id"] = "rfb0463909e3"

    try:
        async def fake_post(self: Any, url: str, **kwargs: Any) -> FakeResp:
            if url.endswith("/v2/conversations"):
                assert kwargs["json"]["properties"]["enable_closed_captions"] is True
                return FakeResp(200, {"conversation_id": "conv_live_99", "conversation_url": "https://tavus.daily.co/conv_live_99"})
            if url.endswith("/end"):
                return FakeResp(200, {"status": "ended"})
            return FakeResp(404, {})

        with (
            patch.object(interviews_mod, "post_omniroute_chat", new=AsyncMock(side_effect=RuntimeError("offline"))),
            patch("httpx.AsyncClient.post", new=fake_post),
        ):
            res = client.post(
                "/api/v1/interviews/webrtc/session",
                json={"persona_slug": "conflict-collaboration-interviewer", "candidate_level": "Staff"},
            )
            assert res.status_code == 200
            body = res.json()
            assert body["mode"] == "tavus_webrtc"
            assert body["conversation_id"] == "conv_live_99"
            assert body["conversation_url"] == "https://tavus.daily.co/conv_live_99"

            end_res = client.post("/api/v1/interviews/webrtc/end", json={"conversation_id": "conv_live_99"})
            assert end_res.status_code == 200
            assert end_res.json()["status"] == "ended"
    finally:
        interviews_mod._TAVUS_RUNTIME.update({"api_key": "", "replica_id": "", "persona_id": ""})


def test_interview_websocket_barge_in_and_turn() -> None:
    with patch.object(interviews_mod, "post_omniroute_chat", new=AsyncMock(side_effect=RuntimeError("offline"))):
        start_res = client.post(
            "/api/v1/interviews/webrtc/session",
            json={"persona_slug": "conflict-collaboration-interviewer", "candidate_level": "Senior"},
        )
    sid = start_res.json()["session_id"]

    with (
        patch.object(interviews_mod, "post_omniroute_chat", new=AsyncMock(side_effect=RuntimeError("offline"))),
        patch("backend.app.api.ws_router.synthesize_speech", new=AsyncMock(return_value={"audio_data_url": None, "word_cues": []})),
        client.websocket_connect(f"/api/v1/ws/interview/{sid}") as ws,
    ):
        connected = ws.receive_json()
        assert connected["type"] == "connected"

        ws.send_json({"action": "interrupt"})
        interrupted = ws.receive_json()
        assert interrupted["type"] == "interrupted"
        assert interrupted["turn_epoch"] >= 1

        ws.send_json({"action": "transcript_turn", "text": "Here is how I resolved the production disagreement."})
        reply = ws.receive_json()
        assert reply["type"] == "interviewer_reply"
        assert "interviewer_reply" in reply["payload"]
        assert "visual_directive" in reply["payload"]
