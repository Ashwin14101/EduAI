"""Tests for BKT warmup API endpoint and memory router."""

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app


@pytest.fixture
def client():
    return TestClient(app)


def test_warmup_endpoint_returns_recap(client):
    r = client.get("/api/v1/memory/warmup", params={"student_id": "stu_warmup_api"})
    assert r.status_code == 200
    body = r.json()
    assert body["student_id"] == "stu_warmup_api"
    assert "warmup_message" in body
    assert "recommended_review_skills" in body
    assert "skill_decays" in body


def test_skill_mastery_endpoint(client):
    r = client.get(
        "/api/v1/memory/skills/recursion",
        params={"student_id": "stu_skill_api"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["skill_id"] == "recursion"
    assert 0.0 <= body["mastery"] <= 1.0
