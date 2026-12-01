"""
EduAI v3.0 — Local Roadmap JSON Ingester.

Loads curated roadmap/curriculum JSON files from backend/data/roadmaps/,
validates them using validate_dag(), and prepares them for database insertion.
Follows the hybrid edtech pattern: offline curated JSON → cycle check → fast DB/Redis load.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from backend.app.concepts.dag_validator import validate_dag

ROADMAPS_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "roadmaps"


def load_roadmap_file(filename: str = "cs_backend.json") -> dict[str, Any]:
    """Load a roadmap JSON file from backend/data/roadmaps/."""
    filepath = ROADMAPS_DIR / filename
    if not filepath.exists():
        raise FileNotFoundError(f"Roadmap file not found at: {filepath}")

    with open(filepath, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data


def ingest_roadmap(filename: str = "cs_backend.json") -> dict[str, Any]:
    """
    Load roadmap data, validate its prerequisite DAG, and return the skills.

    Raises:
        ValueError: If the roadmap skill DAG contains cycles.
    """
    data = load_roadmap_file(filename)
    skills = data.get("skills", [])

    # Validate DAG before any downstream use
    validation = validate_dag(skills)
    if not validation["valid"]:
        raise ValueError(
            f"Roadmap DAG validation failed! Cycles detected in {filename}: "
            f"{validation['cycle_skill_ids']}"
        )

    return {
        "subject": data.get("subject", "general"),
        "total_skills": len(skills),
        "skills": skills,
        "topological_order": validation["topological_order"],
    }
