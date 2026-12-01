"""EduAI v3.0 — Symbolic Transition Verifier & Socratic Help Ladder (arXiv:2608.12292)."""

from __future__ import annotations

from typing import Any

import sympy

from backend.app.verifier.symbolic import SymbolicVerifier

_VERIFIER = SymbolicVerifier()


def _socratic_ladder(error_type: str | None, level: int, mode: str) -> dict[str, Any]:
    """3-level non-leaking Socratic help ladder (arXiv:2608.12292)."""
    clamped = min(max(level, 1), 3)
    if mode == "derivative":
        hints = {
            1: "Check each term's exponent: does the derivative lower every power by 1?",
            2: "Apply the power rule d/dx (c * x^n) = c * n * x^(n-1) one term at a time.",
            3: "Faded Scaffold: Write the coefficient × exponent in front of x^(n-1) before simplifying.",
        }
    elif mode == "integral":
        hints = {
            1: "Differentiate your antiderivative: d/dx of your answer must equal the integrand.",
            2: "Apply the reverse power rule ∫ x^n dx = x^(n+1)/(n+1) + C for n != -1.",
            3: "Faded Scaffold: Increase each exponent by 1, divide by the new exponent, and include + C.",
        }
    elif mode == "vector":
        hints = {
            1: "Compare each unit-vector component (i, j, k) independently.",
            2: "For dot products sum component products; for cross products check determinant signs.",
            3: "Faded Scaffold: Group coefficients of \\hat{i}, \\hat{j}, and \\hat{k} separately.",
        }
    elif error_type == "missing_constant":
        hints = {
            1: "The algebraic shape looks right, but re-check your constant arithmetic.",
            2: "Substitute x back into the original equation to inspect the numerical balance.",
            3: "Faded Scaffold: Compare LHS minus RHS constants side-by-side.",
        }
    elif error_type == "sign_error":
        hints = {
            1: "Watch your +/- signs carefully — a sign flipped across terms.",
            2: "Trace the negative sign when distributing or moving across '='.",
            3: "Faded Scaffold: Re-evaluate the expression with x = 1 to spot the flipped sign.",
        }
    else:
        hints = {
            1: "Compare the structure of your step against the pinned mathematical anchor.",
            2: "Test your expression at a concrete value like x = 2 to check if both sides match.",
            3: "Faded Scaffold: Break the simplification into two smaller intermediate lines.",
        }

    return {
        "level": clamped,
        "max_level": 3,
        "hint": hints[clamped],
        "answer_leaked": False,
    }


def _normalize_vector_basis(latex: str) -> str:
    """Normalize common i/j/k unit vector LaTeX forms into algebraic basis symbols."""
    return (
        latex.replace("\\hat{i}", "i_vec")
        .replace("\\hat{j}", "j_vec")
        .replace("\\hat{k}", "k_vec")
        .replace("\\mathbf{i}", "i_vec")
        .replace("\\mathbf{j}", "j_vec")
        .replace("\\mathbf{k}", "k_vec")
    )


def verify_math_step(
    *,
    student_latex: str,
    expected_latex: str,
    mode: str = "equivalence",
    var: str = "x",
    hint_level: int = 1,
) -> dict[str, Any]:
    """Verify either expression equivalence or symbolic derivative transition."""
    """Verify expression equivalence, symbolic derivative, indefinite integral, or vector basis match."""
    if mode == "derivative":
        base_expr = _VERIFIER.parse_latex_safe(expected_latex)
        student_expr = _VERIFIER.parse_latex_safe(student_latex)
        if base_expr is None or student_expr is None:
            return {
                "is_correct": False,
                "confidence": 0.0,
                "error_type": "parse_error",
                "feedback": "Could not parse LaTeX for derivative check.",
                "provenance": "symbolic_verified",
                "help_ladder": _socratic_ladder("parse_error", hint_level, mode),
            }
        sym_var = sympy.Symbol(var)
        expected_deriv = sympy.diff(base_expr, sym_var)
        is_correct = bool(sympy.simplify(student_expr - expected_deriv) == 0)
        return {
            "is_correct": is_correct,
            "confidence": 1.0 if is_correct else 0.85,
            "error_type": None if is_correct else "derivative_mismatch",
            "feedback": (
                f"Symbolic derivative d/d{var} verified exact match!"
                if is_correct
                else "Derivative does not match d/d" + var + " of the expression."
            ),
            "provenance": "symbolic_verified",
            "help_ladder": None if is_correct else _socratic_ladder("derivative_mismatch", hint_level, mode),
        }

    if mode == "integral":
        integrand = _VERIFIER.parse_latex_safe(expected_latex)
        student_expr = _VERIFIER.parse_latex_safe(student_latex)
        if integrand is None or student_expr is None:
            return {
                "is_correct": False,
                "confidence": 0.0,
                "error_type": "parse_error",
                "feedback": "Could not parse LaTeX for integral check.",
                "provenance": "symbolic_verified",
                "help_ladder": _socratic_ladder("parse_error", hint_level, mode),
            }
        sym_var = sympy.Symbol(var)
        diff_check = sympy.simplify(sympy.diff(student_expr, sym_var) - integrand)
        is_correct = diff_check == 0
        has_constant = sympy.Symbol("C") in student_expr.free_symbols
        fb = (
            "Antiderivative verified exact via d/d" + var + " (including + C)!"
            if is_correct and has_constant
            else "Antiderivative derivative matches! Remember to include + C for indefinite integrals."
            if is_correct
            else "Differentiating your step does not recover the integrand."
        )
        return {
            "is_correct": is_correct,
            "confidence": 1.0 if is_correct else 0.85,
            "error_type": None if is_correct else "integral_mismatch",
            "feedback": fb,
            "provenance": "symbolic_verified",
            "help_ladder": None if is_correct else _socratic_ladder("integral_mismatch", hint_level, mode),
        }

    if mode == "vector":
        res = _VERIFIER.verify_equivalence(
            _normalize_vector_basis(student_latex),
            _normalize_vector_basis(expected_latex),
        )
        return {
            "is_correct": res.is_correct,
            "confidence": res.confidence,
            "error_type": res.error_type,
            "feedback": res.step_feedback or ("Vector components verified!" if res.is_correct else "Check vector components."),
            "provenance": "symbolic_verified",
            "help_ladder": None if res.is_correct else _socratic_ladder(res.error_type, hint_level, mode),
        }

    res = _VERIFIER.verify_equivalence(student_latex, expected_latex)
    return {
        "is_correct": res.is_correct,
        "confidence": res.confidence,
        "error_type": res.error_type,
        "feedback": res.step_feedback or ("Correct!" if res.is_correct else "Check your step."),
        "provenance": "symbolic_verified",
        "help_ladder": None if res.is_correct else _socratic_ladder(res.error_type, hint_level, mode),
    }
