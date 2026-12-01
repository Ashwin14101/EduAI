"""
Tests for backend/app/concepts/ingest_roadmap_sh.py — Local roadmap JSON ingestion & DAG validation.
"""


from backend.app.concepts.ingest_roadmap_sh import ingest_roadmap, load_roadmap_file


def test_load_cs_backend_roadmap():
    data = load_roadmap_file("cs_backend.json")
    assert data["subject"] == "cs"
    assert len(data["skills"]) == 6


def test_ingest_roadmap_validates_successfully():
    result = ingest_roadmap("cs_backend.json")
    assert result["subject"] == "cs"
    assert result["total_skills"] == 6
    assert len(result["topological_order"]) == 6
    # Internet Fundamentals (101) must come before HTTP (102) and REST (104)
    order = result["topological_order"]
    assert order.index(101) < order.index(102)
    assert order.index(102) < order.index(104)
