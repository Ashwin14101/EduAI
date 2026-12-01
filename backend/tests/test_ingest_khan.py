"""
Tests for backend/app/concepts/ingest_khan_academy.py — KA topic ingestion & DAG validation.
"""


from backend.app.concepts.ingest_khan_academy import ingest_khan_topic, load_khan_topic_file


def test_load_khan_default_topic():
    data = load_khan_topic_file("nonexistent_file.json")
    assert data["subject"] == "math"
    assert data["topic"] == "algebra"
    assert len(data["skills"]) == 3


def test_ingest_khan_validates_successfully():
    result = ingest_khan_topic("nonexistent_file.json")
    assert result["subject"] == "math"
    assert result["total_skills"] == 3
    assert len(result["topological_order"]) == 3
    order = result["topological_order"]
    assert order.index(201) < order.index(202)
    assert order.index(202) < order.index(203)
