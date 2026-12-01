"""
EduAI v3.0 — Khan Academy Curriculum Ingester.
Parses math and science skill trees, extracts prerequisite edges,
and validates them using validate_dag().
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from backend.app.concepts.dag_validator import validate_dag

DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "roadmaps"


def load_khan_topic_file(filename: str = "math_algebra.json") -> dict[str, Any]:
    """Load a KA-style math/science topic fixture from backend/data/roadmaps/."""
    filepath = DATA_DIR / filename
    if not filepath.exists():
        # Fallback default algebra structure if file not found
        return {
            "subject": "math",
            "topic": "algebra",
            "skills": [
                {"id": 201, "name": "Linear Equations Intro", "prerequisites_json": []},
                {"id": 202, "name": "Solving Two-Step Equations", "prerequisites_json": [201]},
                {"id": 203, "name": "Graphing Linear Functions", "prerequisites_json": [202]},
            ],
        }

    with open(filepath, "r", encoding="utf-8") as f:
        return json.load(f)


def ingest_khan_topic(filename: str = "math_algebra.json") -> dict[str, Any]:
    """
    Load KA curriculum topic, validate its prerequisite DAG, and return skills.
    """
    data = load_khan_topic_file(filename)
    skills = data.get("skills", [])

    validation = validate_dag(skills)
    if not validation["valid"]:
        raise ValueError(
            f"Khan Academy topic DAG validation failed for {filename}: "
            f"{validation['cycle_skill_ids']}"
        )

    return {
        "subject": data.get("subject", "math"),
        "topic": data.get("topic", "algebra"),
        "total_skills": len(skills),
        "skills": skills,
        "topological_order": validation["topological_order"],
    }
