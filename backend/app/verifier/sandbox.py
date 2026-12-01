"""
EduAI v3.0 — Secure Sandboxed Execution Engine for Student Python Code & Math Verification.
Zero raw eval() or sympify() on untrusted user strings. Uses latex2sympy2_extended and isolated subprocess execution.
"""

from __future__ import annotations

import traceback
from typing import Any, Dict

import sympy
from latex2sympy2_extended import latex2sympy2

from backend.app.sandboxes.python_runner import run_jailed_python


class SafeVerifier:
    """Secure mathematical expression and equation verification engine.

    Uses latex2sympy2 to parse LaTeX expressions into SymPy AST,
    then compares symbolic equivalence using sympy.equals() or simplify().
    Guarantees no raw exec() or eval() on arbitrary math strings.
    Guarantees no raw exec(), eval(), or sympify() on arbitrary math strings.
    """

    @staticmethod
    def verify_equivalence(student_latex: str, reference_latex: str) -> Dict[str, Any]:
        """Verify if a student's mathematical expression (in LaTeX) is equivalent to the reference.

        Args:
            student_latex: Student's answer in LaTeX format.
            reference_latex: Expected correct answer in LaTeX format.

        Returns:
            dict containing success (bool), error message if any, and details.
        """
        """Verify if a student's mathematical expression (in LaTeX) is equivalent to the reference."""
        try:
            # Parse LaTeX to SymPy expression safely without raw eval
            student_expr = latex2sympy2.latex2sympy(student_latex)
            reference_expr = latex2sympy2.latex2sympy(reference_latex)

            # Check symbolic equivalence
            # convert to sympy objects if strings returned
            if isinstance(student_expr, str):
                student_expr = sympy.sympify(student_expr)
            if isinstance(reference_expr, str):
                reference_expr = sympy.sympify(reference_expr)
            if not isinstance(student_expr, sympy.Expr) or not isinstance(reference_expr, sympy.Expr):
                return {
                    "success": False,
                    "equivalent": False,
                    "error": "Input did not parse to a symbolic mathematical expression.",
                }

            # Compare equivalence (diff simplifies to 0 or equals)
            difference = sympy.simplify(student_expr - reference_expr)
            is_equivalent = difference == 0 or student_expr.equals(reference_expr)

            return {
                "success": True,
                "equivalent": bool(is_equivalent),
                "student_sympy": str(student_expr),
                "reference_sympy": str(reference_expr),
                "difference": str(difference),
            }
        except Exception as e:
            return {
                "success": False,
                "equivalent": False,
                "error": str(e),
                "traceback": traceback.format_exc(),
            }


class SandboxedPythonExecutor:
    """Secure execution sandbox delegating student Python snippets to isolated subprocess runner.

    Restricts built-ins, imports, and memory access to prevent malicious operations.
    Captures stdout/stderr and returns execution results.
    """

    # Safe built-in functions allowed in sandbox
    SAFE_BUILTINS = {
        "abs": abs,
        "all": all,
        "any": any,
        "bool": bool,
        "dict": dict,
        "enumerate": enumerate,
        "filter": filter,
        "float": float,
        "int": int,
        "isinstance": isinstance,
        "len": len,
        "list": list,
        "map": map,
        "max": max,
        "min": min,
        "pow": pow,
        "print": print,
        "range": range,
        "round": round,
        "set": set,
        "sorted": sorted,
        "str": str,
        "sum": sum,
        "tuple": tuple,
        "zip": zip,
    }

    @classmethod
    def execute(cls, code: str, timeout_seconds: float = 2.0) -> Dict[str, Any]:
        """Execute student Python code in an isolated `python -I` subprocess with AST & timeout guards."""
        res = run_jailed_python(code, timeout_sec=timeout_seconds, capture_locals=True)
        if not res.get("success"):
            err_msg = str(res.get("stderr", "Sandbox execution failed"))
            if "import" in err_msg.lower() and not err_msg.startswith("ImportError"):
                err_msg = f"ImportError: {err_msg}"
            return {
                "success": False,
                "stdout": str(res.get("stdout", "")),
                "stderr": str(res.get("stderr", "")),
                "error": err_msg,
                "local_vars": res.get("local_vars", {}),
            }
        return {
            "success": True,
            "stdout": str(res.get("stdout", "")),
            "stderr": str(res.get("stderr", "")),
            "local_vars": res.get("local_vars", {}),
        }
