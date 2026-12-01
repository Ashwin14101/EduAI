"""
EduAI v3.0 — Skill Prerequisite DAG Validator.

Uses Kahn's algorithm (BFS topological sort) to detect cycles in the
skill prerequisite graph. Called before any ConceptPack or Skill is
written to the database.

No external libraries — only Python built-ins.

Algorithm (Kahn's):
  1. Build in-degree map: how many prerequisites does each skill have?
  2. Enqueue all skills with 0 prerequisites (foundational — nothing blocks them).
  3. Process queue: for each skill, "unlock" its dependents by reducing their
     in-degree. If a dependent hits 0, enqueue it.
  4. If total processed == total skills → no cycle (valid DAG).
     If processed < total skills → some skills were never reachable → cycle.

Example valid graph (linear chain):
    Variables(id=1) → Functions(id=2) → Derivatives(id=3)
    prerequisites_json: 1=[], 2=[1], 3=[2]

Example invalid graph (cycle):
    A(id=1) → B(id=2) → A(id=1)
    prerequisites_json: 1=[2], 2=[1]   ← impossible to start
"""

from __future__ import annotations

from collections import deque
from typing import Any


def validate_dag(skills: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Validate that a list of skills forms a Directed Acyclic Graph (DAG).

    Args:
        skills: List of skill dicts. Each dict must have:
            - "id"   (int): unique skill identifier
            - "prerequisites_json" (list[int] | None): list of prerequisite skill IDs

    Returns:
        {
            "valid": bool,
            "cycle_skill_ids": list[int] | None,  # IDs of skills forming a cycle
            "topological_order": list[int] | None, # valid learning order (if valid)
            "total_skills": int,
            "processed_skills": int,
        }

    Examples:
        >>> validate_dag([{"id": 1, "prerequisites_json": []}])
        {"valid": True, "cycle_skill_ids": None, "topological_order": [1], ...}

        >>> validate_dag([
        ...     {"id": 1, "prerequisites_json": [2]},
        ...     {"id": 2, "prerequisites_json": [1]},
        ... ])
        {"valid": False, "cycle_skill_ids": [1, 2], ...}
    """
    if not skills:
        return {
            "valid": True,
            "cycle_skill_ids": None,
            "topological_order": [],
            "total_skills": 0,
            "processed_skills": 0,
        }

    # --- Step 1: Build adjacency list and in-degree map ---
    # adjacency[X] = list of skills that DEPEND ON X (i.e., X is a prerequisite)
    adjacency: dict[int, list[int]] = {}
    in_degree: dict[int, int] = {}
    all_ids: set[int] = set()

    for skill in skills:
        sid = int(skill["id"])
        prereqs: list[int] = skill.get("prerequisites_json") or []
        all_ids.add(sid)
        if sid not in adjacency:
            adjacency[sid] = []
        if sid not in in_degree:
            in_degree[sid] = 0

    # Wire edges: prerequisite → dependent
    for skill in skills:
        sid = int(skill["id"])
        prereqs = [int(p) for p in (skill.get("prerequisites_json") or [])]
        for prereq_id in prereqs:
            # prereq_id must be known; if it is, add edge prereq → sid
            if prereq_id not in adjacency:
                adjacency[prereq_id] = []
            if prereq_id not in in_degree:
                in_degree[prereq_id] = 0
            adjacency[prereq_id].append(sid)
            in_degree[sid] += 1

    # --- Step 2: Enqueue all skills with in_degree == 0 ---
    queue: deque[int] = deque(sid for sid in all_ids if in_degree[sid] == 0)
    topological_order: list[int] = []

    # --- Step 3: Process queue ---
    while queue:
        sid = queue.popleft()
        topological_order.append(sid)
        for dependent_id in adjacency.get(sid, []):
            in_degree[dependent_id] -= 1
            if in_degree[dependent_id] == 0:
                queue.append(dependent_id)

    # --- Step 4: Verdict ---
    processed = len(topological_order)
    total = len(all_ids)

    if processed == total:
        # All skills processed → no cycle
        return {
            "valid": True,
            "cycle_skill_ids": None,
            "topological_order": topological_order,
            "total_skills": total,
            "processed_skills": processed,
        }
    else:
        # Some skills were never dequeued → they are in a cycle
        cycle_ids = sorted(all_ids - set(topological_order))
        return {
            "valid": False,
            "cycle_skill_ids": cycle_ids,
            "topological_order": None,
            "total_skills": total,
            "processed_skills": processed,
        }
