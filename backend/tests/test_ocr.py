"""
Tests for EduAI v3.0 multimodal OCR extraction endpoint.
"""

from fastapi.testclient import TestClient

from backend.app.main import app

client = TestClient(app)

def test_ocr_extraction_math():
    response = client.post(
        "/api/v1/ocr/extract",
        files={"file": ("math_equation.png", b"fake-png-content", "image/png")}
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["content_type"] == "math"
    assert "latex_expression" in data
    assert data["confidence"] > 0.9
