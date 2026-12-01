"""
Tests for backend/app/concepts/dag_validator.py — Skill DAG acyclicity checks.

Test cases cover:
  - Empty graph
  - Single node
  - Valid linear chain: A → B → C
  - Valid diamond: A→B, A→C, B→D, C→D
  - Simple cycle: A→B→A
  - Longer cycle: A→B→C→A
  - Two disconnected valid subgraphs
  - One valid + one cycle subgraph
  - Self-loop: A requires itself
"""


from backend.app.concepts.dag_validator import validate_dag

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def skill(sid: int, prereqs: list[int]) -> dict:
    return {"id": sid, "prerequisites_json": prereqs}


# ---------------------------------------------------------------------------
# Valid graphs — expect valid=True
# ---------------------------------------------------------------------------

def test_empty_graph():
    result = validate_dag([])
    assert result["valid"] is True
    assert result["cycle_skill_ids"] is None
    assert result["topological_order"] == []
    assert result["total_skills"] == 0


def test_single_node():
    result = validate_dag([skill(1, [])])
    assert result["valid"] is True
    assert result["topological_order"] == [1]


def test_linear_chain():
    """A(1) → B(2) → C(3): valid, must start from A."""
    skills = [
        skill(1, []),
        skill(2, [1]),
        skill(3, [2]),
    ]
    result = validate_dag(skills)
    assert result["valid"] is True
    order = result["topological_order"]
    # A must come before B, B before C
    assert order.index(1) < order.index(2)
    assert order.index(2) < order.index(3)


def test_diamond_graph():
    """
    A(1) → B(2) → D(4)
    A(1) → C(3) → D(4)
    Valid — D requires both B and C, both require A.
    """
    skills = [
        skill(1, []),
        skill(2, [1]),
        skill(3, [1]),
        skill(4, [2, 3]),
    ]
    result = validate_dag(skills)
    assert result["valid"] is True
    order = result["topological_order"]
    assert order.index(1) < order.index(2)
    assert order.index(1) < order.index(3)
    assert order.index(2) < order.index(4)
    assert order.index(3) < order.index(4)


def test_two_disconnected_valid_subgraphs():
    """Two independent chains: (1→2→3) and (4→5). Both valid."""
    skills = [
        skill(1, []),
        skill(2, [1]),
        skill(3, [2]),
        skill(4, []),
        skill(5, [4]),
    ]
    result = validate_dag(skills)
    assert result["valid"] is True
    assert result["total_skills"] == 5


def test_null_prerequisites_treated_as_empty():
    """prerequisites_json=None should be treated same as []."""
    skills = [
        {"id": 1, "prerequisites_json": None},
        {"id": 2, "prerequisites_json": [1]},
    ]
    result = validate_dag(skills)
    assert result["valid"] is True


# ---------------------------------------------------------------------------
# Invalid graphs — expect valid=False with cycle_skill_ids populated
# ---------------------------------------------------------------------------

def test_simple_cycle():
    """A(1) requires B(2) and B requires A — impossible cycle."""
    skills = [
        skill(1, [2]),
        skill(2, [1]),
    ]
    result = validate_dag(skills)
    assert result["valid"] is False
    assert result["cycle_skill_ids"] is not None
    assert set(result["cycle_skill_ids"]) == {1, 2}
    assert result["topological_order"] is None


def test_longer_cycle():
    """A(1)→B(2)→C(3)→A(1): three-node cycle."""
    skills = [
        skill(1, [3]),   # A requires C
        skill(2, [1]),   # B requires A
        skill(3, [2]),   # C requires B → forms cycle
    ]
    result = validate_dag(skills)
    assert result["valid"] is False
    assert set(result["cycle_skill_ids"]) == {1, 2, 3}


def test_self_loop():
    """Skill requires itself — trivially invalid."""
    skills = [skill(1, [1])]
    result = validate_dag(skills)
    assert result["valid"] is False
    assert 1 in result["cycle_skill_ids"]


def test_valid_plus_cycle_subgraph():
    """
    Subgraph 1: 10→11→12 (valid)
    Subgraph 2: 20→21→20 (cycle)
    Result must be invalid — cycle_skill_ids contains {20, 21}.
    """
    skills = [
        skill(10, []),
        skill(11, [10]),
        skill(12, [11]),
        skill(20, [21]),
        skill(21, [20]),
    ]
    result = validate_dag(skills)
    assert result["valid"] is False
    assert set(result["cycle_skill_ids"]) == {20, 21}
    # The valid subgraph's IDs should NOT be in cycle_skill_ids
    assert 10 not in result["cycle_skill_ids"]
    assert 11 not in result["cycle_skill_ids"]
    assert 12 not in result["cycle_skill_ids"]


# ---------------------------------------------------------------------------
# Output shape tests
# ---------------------------------------------------------------------------

def test_result_keys_always_present():
    """Return dict always has all 5 keys regardless of input."""
    for test_input in [[], [skill(1, [])], [skill(1, [2]), skill(2, [1])]]:
        result = validate_dag(test_input)
        assert "valid" in result
        assert "cycle_skill_ids" in result
        assert "topological_order" in result
        assert "total_skills" in result
        assert "processed_skills" in result


def test_processed_equals_total_when_valid():
    result = validate_dag([skill(1, []), skill(2, [1]), skill(3, [2])])
    assert result["processed_skills"] == result["total_skills"] == 3


def test_processed_less_than_total_when_invalid():
    result = validate_dag([skill(1, [2]), skill(2, [1])])
    assert result["processed_skills"] < result["total_skills"]
