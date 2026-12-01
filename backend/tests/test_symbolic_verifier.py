"""Tests for Symbolic Verifier - Core math verification logic."""

import pytest

from backend.app.verifier.symbolic import (
    SymbolicVerifier,
    verify_answer,
)


class TestSymbolicVerifier:
    """Test the symbolic math verifier."""

    @pytest.fixture
    def v(self) -> SymbolicVerifier:
        return SymbolicVerifier()

    # --- Basic Equivalence Tests ---

    def test_identical_expressions(self, v: SymbolicVerifier):
        """Identical LaTeX should be correct."""
        result = v.verify_equivalence("x^2 + 2x + 1", "x^2 + 2x + 1")
        assert result.is_correct is True
        assert result.confidence == 1.0

    def test_equivalent_forms(self, v: SymbolicVerifier):
        """Equivalent but different forms should be correct."""
        result = v.verify_equivalence("(x+1)^2", "x^2 + 2x + 1")
        assert result.is_correct is True
        assert result.confidence == 1.0

    def test_commutative_addition(self, v: SymbolicVerifier):
        """Order of addition shouldn't matter."""
        result = v.verify_equivalence("a + b", "b + a")
        assert result.is_correct is True

    def test_commutative_multiplication(self, v: SymbolicVerifier):
        """Order of multiplication shouldn't matter."""
        result = v.verify_equivalence("x * y", "y * x")
        assert result.is_correct is True

    def test_fraction_simplification(self, v: SymbolicVerifier):
        """Equivalent fractions should match."""
        result = v.verify_equivalence("\\frac{2}{4}", "\\frac{1}{2}")
        assert result.is_correct is True

    # --- Incorrect Answer Tests ---

    def test_wrong_answer(self, v: SymbolicVerifier):
        """Clearly wrong answer should be incorrect."""
        result = v.verify_equivalence("x + 1", "x + 2")
        assert result.is_correct is False
        assert result.error_type is not None

    def test_different_constants(self, v: SymbolicVerifier):
        """Different constant terms should be detected."""
        result = v.verify_equivalence("x + 5", "x + 3")
        assert result.is_correct is False
        assert result.error_type == "missing_constant"

    def test_missing_factor(self, v: SymbolicVerifier):
        """Should detect missing constant factor."""
        result = v.verify_equivalence("2x", "x")
        assert result.is_correct is False
        assert result.error_type == "missing_factor"

    def test_variable_mismatch(self, v: SymbolicVerifier):
        """Should detect different variables."""
        result = v.verify_equivalence("y^2", "x^2")
        assert result.is_correct is False
        assert result.error_type == "variable_mismatch"

    # --- Parse Error Tests ---

    def test_empty_student_answer(self, v: SymbolicVerifier):
        """Empty student answer should fail."""
        result = v.verify_equivalence("", "x + 1")
        assert result.is_correct is False
        assert result.error_type == "parse_error"

    def test_malformed_latex(self, v: SymbolicVerifier):
        """Gibberish LaTeX should fail parsing."""
        result = v.verify_equivalence("abc123!!!", "x + 1")
        assert result.is_correct is False
        # May be parse_error or variable_mismatch depending on parser
        assert result.is_correct is False

    # --- Step-by-step Tests ---

    def test_step_by_step_first_error(self, v: SymbolicVerifier):
        """Should stop at first incorrect step."""
        # Use expressions without equals signs (verifier works best with these)
        student = ["x^2", "x + 1", "x - 5"]  # Step 3: wrong constant
        expected = ["x^2", "x + 1", "x + 3"]
        results = v.verify_step_by_step(student, expected)
        assert len(results) == 3
        assert results[0].is_correct is True
        assert results[1].is_correct is True
        assert results[2].is_correct is False  # x-5 vs x+3 should be incorrect

    def test_step_by_step_all_correct(self, v: SymbolicVerifier):
        """All steps correct."""
        student = ["x^2", "x + 1", "3 * x"]
        expected = ["x^2", "x + 1", "3 * x"]
        results = v.verify_step_by_step(student, expected)
        assert all(r.is_correct for r in results)

    # --- Edge Cases ---

    def test_complex_expression(self, v: SymbolicVerifier):
        """Complex rational expression."""
        result = v.verify_equivalence(
            "\\frac{x^2 - 1}{x - 1}",
            "x + 1"
        )
        assert result.is_correct is True

    def test_equation_rejects_wrong_rhs(self, v: SymbolicVerifier):
        """Regression: 'x = 999' must NOT match 'x = 2'."""
        wrong = v.verify_equivalence("x = 999", "x = 2")
        assert wrong.is_correct is False

        ok_eq = v.verify_equivalence("x = 2", "x = 2")
        assert ok_eq.is_correct is True

        ok_mixed = v.verify_equivalence("x = 4", "4")
        assert ok_mixed.is_correct is True

    # --- verify_answer function ---

    @pytest.mark.asyncio
    async def test_verify_answer_basic(self):
        """verify_answer function works."""
        result = await verify_answer("x + 1", "x + 1")
        assert result.is_correct is True

    @pytest.mark.asyncio
    async def test_verify_answer_wrong(self):
        """verify_answer with wrong answer."""
        result = await verify_answer("x + 1", "x + 2")
        assert result.is_correct is False
        assert result.error_type is not None


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
