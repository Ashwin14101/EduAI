"""
EduAI v3.0 — Symbolic Math Verifier
Safe LaTeX parsing + mathematical equivalence verification using latex2sympy2 + sympy.
ZERO RCE: Never uses eval/sympify/parse_expr on raw input.
"""

from dataclasses import dataclass
from typing import Optional

import sympy
from latex2sympy2_extended import latex2sympy


@dataclass
class VerificationResult:
    """Structured verification outcome."""
    is_correct: bool
    confidence: float  # 0.0 - 1.0
    student_expr: Optional[sympy.Expr]
    expected_expr: Optional[sympy.Expr]
    error_type: Optional[str] = None
    error_message: Optional[str] = None
    step_feedback: Optional[str] = None


class SymbolicVerifier:
    """
    Verifies student LaTeX math against expected answer.

    Safety: Uses latex2sympy2_extended (safe parser) + sympy.equals().
    Never uses eval(), sympify(), or parse_expr() on raw user input.
    """

    def __init__(self, timeout_seconds: float = 2.0):
        self.timeout_seconds = timeout_seconds

    def parse_latex_raw(self, latex: str) -> Optional[sympy.Basic]:
        """Safely parse LaTeX preserving Equality objects (e.g., 'x = 2')."""
        if not latex or len(latex) > 1000:
            return None
        try:
            expr = latex2sympy(latex)
            # Keep Equality objects intact so RHS comparison works
            if isinstance(expr, sympy.Equality):
                return expr
            if expr is not None and isinstance(expr, sympy.Basic):
                return expr
            return None
        except Exception:
            return None

    def parse_latex_safe(self, latex: str) -> Optional[sympy.Expr]:
        """
        Safely parse LaTeX to sympy expression.
        Returns None if parsing fails (malformed LaTeX).
        Extracts rhs (or lhs if rhs is undefined) when an Equality like 'x = 2' is given.
        """
        expr = self.parse_latex_raw(latex)
        if isinstance(expr, sympy.Equality):
            return expr.rhs if isinstance(expr.rhs, sympy.Expr) else None
        if isinstance(expr, sympy.Expr):
            return expr
        return None

    def verify_equivalence(
        self,
        student_latex: str,
        expected_latex: str
    ) -> VerificationResult:
        """
        Verify if student answer is mathematically equivalent to expected.
        Preserves equations ('x = 4' != 'x = 2') while supporting 'x = 4' vs '4'.
        """
        # Parse both expressions safely
        student_raw = self.parse_latex_raw(student_latex)
        expected_raw = self.parse_latex_raw(expected_latex)

        # Handle case where both are Eq objects (e.g., "x = 2" vs "x = 2")
        if isinstance(student_raw, sympy.Equality) and isinstance(expected_raw, sympy.Equality):
            lhs_equiv = bool(student_raw.lhs.equals(expected_raw.lhs))
            rhs_equiv = bool(student_raw.rhs.equals(expected_raw.rhs))
            flipped_equiv = bool(student_raw.lhs.equals(expected_raw.rhs) and student_raw.rhs.equals(expected_raw.lhs))
            is_equiv = (lhs_equiv and rhs_equiv) or flipped_equiv

            if is_equiv:
                return VerificationResult(
                    is_correct=True,
                    confidence=1.0,
                    student_expr=student_raw.rhs if isinstance(student_raw.rhs, sympy.Expr) else None,
                    expected_expr=expected_raw.rhs if isinstance(expected_raw.rhs, sympy.Expr) else None,
                    step_feedback="Correct! Well done.",
                )

            # If LHS matches (e.g. x = ...), but RHS does not match, it is incorrect
            if isinstance(student_raw, sympy.Equality) and isinstance(expected_raw, sympy.Equality):
                lhs_match = student_raw.lhs.equals(expected_raw.lhs)
                rhs_match = student_raw.rhs.equals(expected_raw.rhs)
                if lhs_match and not rhs_match:
                    error_type, feedback = self._classify_error(student_raw.rhs, expected_raw.rhs)
                    return VerificationResult(
                        is_correct=False,
                        confidence=0.95,
                        student_expr=student_raw.rhs,
                        expected_expr=expected_raw.rhs,
                        error_type=error_type,
                        error_message="The equation variable matches, but the solution value on the right-hand side is incorrect.",
                        step_feedback=feedback,
                    )

            error_type, feedback = self._classify_error(student_raw.lhs, expected_raw.lhs)
            return VerificationResult(
                is_correct=False,
                confidence=0.8,
                student_expr=student_raw.lhs if isinstance(student_raw.lhs, sympy.Expr) else None,
                expected_expr=expected_raw.lhs if isinstance(expected_raw.lhs, sympy.Expr) else None,
                error_type=error_type,
                error_message="Equation left-hand sides are not equivalent.",
                step_feedback=feedback,
            )

        # Normal case or mixed 'x = 4' vs '4': unwrap RHS of Eq cleanly
        student_expr = (
            student_raw.rhs if isinstance(student_raw, sympy.Equality) and isinstance(student_raw.rhs, sympy.Expr)
            else student_raw if isinstance(student_raw, sympy.Expr) else None
        )
        expected_expr = (
            expected_raw.rhs if isinstance(expected_raw, sympy.Equality) and isinstance(expected_raw.rhs, sympy.Expr)
            else expected_raw if isinstance(expected_raw, sympy.Expr) else None
        )

        # Handle None cases (parse failures)
        if student_expr is None and expected_expr is None:
            return VerificationResult(
                is_correct=False,
                confidence=0.0,
                student_expr=None,
                expected_expr=None,
                error_type="parse_error",
                error_message="Could not parse either expression.",
                step_feedback="Both answers contain invalid math notation."
            )
        if student_expr is None:
            return VerificationResult(
                is_correct=False,
                confidence=0.0,
                student_expr=None,
                expected_expr=expected_expr,
                error_type="parse_error",
                error_message=f"Could not parse student LaTeX: {student_latex}",
                step_feedback="Your answer contains invalid math notation."
            )
        if expected_expr is None:
            return VerificationResult(
                is_correct=False,
                confidence=0.0,
                student_expr=student_expr,
                expected_expr=None,
                error_type="expected_parse_error",
                error_message=f"Could not parse expected LaTeX: {expected_latex}",
                step_feedback="Internal error: expected answer format invalid."
            )

        # Use sympy's equals for robust equivalence checking
        try:
            is_equiv = student_expr.equals(expected_expr)

            if is_equiv:
                return VerificationResult(
                    is_correct=True,
                    confidence=1.0,
                    student_expr=student_expr,
                    expected_expr=expected_expr,
                    step_feedback="Correct! Well done."
                )

            # Not equivalent - try to classify the error
            error_type, feedback = self._classify_error(student_expr, expected_expr)

            return VerificationResult(
                is_correct=False,
                confidence=0.8,
                student_expr=student_expr,
                expected_expr=expected_expr,
                error_type=error_type,
                error_message=f"Expressions not equivalent: {student_latex} != {expected_latex}",
                step_feedback=feedback

            )

        except Exception as e:
            return VerificationResult(
                is_correct=False,
                confidence=0.5,
                student_expr=student_expr,
                expected_expr=expected_expr,
                error_type="verification_error",
                error_message=str(e),
                step_feedback="Could not verify equivalence. Please simplify your answer."
            )

    def _classify_error(
        self,
        student_expr: sympy.Expr,
        expected_expr: sympy.Expr
    ) -> tuple[str, str]:
        """Classify the type of mathematical error for targeted feedback."""

        # Check for sign error (common in algebra)
        try:
            if student_expr.equals(-expected_expr):
                return "sign_error", "You have a sign error. Check if you flipped a sign when moving terms across the equals sign."
        except Exception:
            pass

        # Check for missing factor (e.g., forgot to distribute)
        try:
            ratio = sympy.simplify(student_expr / expected_expr)
            if ratio.is_constant() and ratio != 1:
                return "missing_factor", f"You're off by a constant factor of {ratio}. Check your multiplication/division."
        except Exception:
            pass

        # Check for missing term (common in expansion)
        try:
            diff = sympy.simplify(student_expr - expected_expr)
            if diff != 0 and diff.is_constant():
                return "missing_constant", f"You're missing a constant term ({diff}). Check your arithmetic."
        except Exception:
            pass

        # Check for variable name mismatch
        student_vars = student_expr.free_symbols
        expected_vars = expected_expr.free_symbols
        if student_vars != expected_vars:
            return "variable_mismatch", f"Variable mismatch. Expected: {expected_vars}, Got: {student_vars}."

        # Default: structural difference
        return "structural_difference", "Your answer has a different structure. Try simplifying or expanding both sides to compare."

    def verify_step_by_step(
        self,
        student_steps: list[str],
        expected_steps: list[str]
    ) -> list[VerificationResult]:
        """
        Verify each step in a multi-step solution.
        Returns list of results, stops at first incorrect step.
        """
        results = []
        for i, (student, expected) in enumerate(zip(student_steps, expected_steps, strict=False)):
            result = self.verify_equivalence(student, expected)
            result.step_feedback = f"Step {i+1}: {result.step_feedback or ''}"
            results.append(result)
            if not result.is_correct:
                # First error found - remaining steps are not checked
                break
        return results


# Global verifier instance
verifier = SymbolicVerifier()


# Convenience function for API endpoints
async def verify_answer(
    student_latex: str,
    expected_latex: str
) -> VerificationResult:
    """Async wrapper for verification (compatible with FastAPI)."""
    return verifier.verify_equivalence(student_latex, expected_latex)
