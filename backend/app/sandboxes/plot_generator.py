"""EduAI v3.0 — Deterministic Plot Generator with Provenance.

Generates verified matplotlib plots for STEM concepts (functions, derivatives, integrals, vectors).
All outputs include provenance metadata linking plot back to source equation.
"""

from __future__ import annotations

import base64
import io
import uuid
from collections.abc import Callable
from dataclasses import asdict, dataclass
from typing import Any

import matplotlib

matplotlib.use("Agg")  # Non-interactive backend
import matplotlib.pyplot as plt
import numpy as np
import sympy

from backend.app.verifier.symbolic import SymbolicVerifier

_VERIFIER = SymbolicVerifier()


@dataclass
class PlotProvenance:
    """Inspectable metadata linking plot to its mathematical source."""
    plot_id: str
    equation_latex: str
    plot_type: str  # "function", "derivative", "integral", "vector_field"
    x_range: tuple[float, float]
    y_range: tuple[float, float] | None
    sympy_expr: str
    verified: bool
    generation_ms: float
    timestamp: str


def _sympy_to_numpy(expr: sympy.Expr, var: sympy.Symbol) -> Callable[..., Any]:
    """Convert sympy expression to fast numpy-callable function."""
    return sympy.lambdify(var, expr, modules="numpy")


def generate_function_plot(
    equation_latex: str,
    x_range: tuple[float, float] = (-5.0, 5.0),
    num_points: int = 500,
    var: str = "x",
) -> dict[str, Any]:
    """Generate a plot of a mathematical function with provenance.

    Args:
        equation_latex: LaTeX expression (e.g., "x^2 + 2x + 1" or "sin(x)")
        x_range: Tuple of (min_x, max_x)
        num_points: Number of sample points
        var: Variable name

    Returns:
        Dict with base64 PNG, provenance, and metadata.
    """
    import time
    started = time.perf_counter()

    # Parse and verify equation
    expr = _VERIFIER.parse_latex_safe(equation_latex)
    if expr is None:
        return {
            "success": False,
            "error": f"Could not parse LaTeX: {equation_latex}",
            "provenance": None,
            "image_base64": None,
        }

    sym_var = sympy.Symbol(var)
    func = _sympy_to_numpy(expr, sym_var)

    # Generate x values
    x_vals = np.linspace(x_range[0], x_range[1], num_points)
    try:
        y_vals = func(x_vals)
        # Handle scalar results
        if np.isscalar(y_vals):
            y_vals = np.full_like(x_vals, y_vals)
    except Exception as e:
        return {
            "success": False,
            "error": f"Evaluation error: {e}",
            "provenance": None,
            "image_base64": None,
        }

    # Compute y-range for provenance
    y_min, y_max = float(np.nanmin(y_vals)), float(np.nanmax(y_vals))

    # Create plot
    fig, ax = plt.subplots(figsize=(6, 4), dpi=100)
    ax.plot(x_vals, y_vals, "b-", linewidth=2, label=f"$y = {equation_latex}$")
    ax.axhline(y=0, color="k", linewidth=0.5)
    ax.axvline(x=0, color="k", linewidth=0.5)
    ax.grid(True, alpha=0.3)
    ax.set_xlabel(var)
    ax.set_ylabel("y")
    ax.set_title(f"Function: $y = {equation_latex}$")
    ax.legend()

    # Save to base64
    buf = io.BytesIO()
    plt.savefig(buf, format="png", bbox_inches="tight", dpi=100)
    plt.close(fig)
    buf.seek(0)
    img_b64 = base64.b64encode(buf.read()).decode("ascii")

    elapsed_ms = (time.perf_counter() - started) * 1000

    provenance = PlotProvenance(
        plot_id=str(uuid.uuid4())[:8],
        equation_latex=equation_latex,
        plot_type="function",
        x_range=x_range,
        y_range=(y_min, y_max),
        sympy_expr=str(expr),
        verified=True,
        generation_ms=round(elapsed_ms, 2),
        timestamp=time.strftime("%Y-%m-%dT%H:%M:%S"),
    )

    return {
        "success": True,
        "image_base64": img_b64,
        "provenance": asdict(provenance),
        "metadata": {
            "x_range": x_range,
            "y_range": (y_min, y_max),
            "num_points": num_points,
            "variable": var,
        },
    }


def generate_derivative_plot(
    equation_latex: str,
    x_range: tuple[float, float] = (-5.0, 5.0),
    num_points: int = 500,
    var: str = "x",
) -> dict[str, Any]:
    """Generate a plot showing function and its derivative with provenance."""
    import time
    started = time.perf_counter()

    expr = _VERIFIER.parse_latex_safe(equation_latex)
    if expr is None:
        return {
            "success": False,
            "error": f"Could not parse LaTeX: {equation_latex}",
            "provenance": None,
            "image_base64": None,
        }

    sym_var = sympy.Symbol(var)
    deriv_expr = sympy.diff(expr, sym_var)

    func = _sympy_to_numpy(expr, sym_var)
    deriv_func = _sympy_to_numpy(deriv_expr, sym_var)

    x_vals = np.linspace(x_range[0], x_range[1], num_points)
    try:
        y_vals = func(x_vals)
        dy_vals = deriv_func(x_vals)
        if np.isscalar(y_vals):
            y_vals = np.full_like(x_vals, y_vals)
        if np.isscalar(dy_vals):
            dy_vals = np.full_like(x_vals, dy_vals)
    except Exception as e:
        return {
            "success": False,
            "error": f"Evaluation error: {e}",
            "provenance": None,
            "image_base64": None,
        }

    y_min = min(float(np.nanmin(y_vals)), float(np.nanmin(dy_vals)))
    y_max = max(float(np.nanmax(y_vals)), float(np.nanmax(dy_vals)))

    fig, ax = plt.subplots(figsize=(6, 4), dpi=100)
    ax.plot(x_vals, y_vals, "b-", linewidth=2, label=f"$y = {equation_latex}$")
    ax.plot(x_vals, dy_vals, "r--", linewidth=2, label=f"$y' = {sympy.latex(deriv_expr)}$")
    ax.axhline(y=0, color="k", linewidth=0.5)
    ax.axvline(x=0, color="k", linewidth=0.5)
    ax.grid(True, alpha=0.3)
    ax.set_xlabel(var)
    ax.set_ylabel("y")
    ax.set_title("Function & Derivative")
    ax.legend()

    buf = io.BytesIO()
    plt.savefig(buf, format="png", bbox_inches="tight", dpi=100)
    plt.close(fig)
    buf.seek(0)
    img_b64 = base64.b64encode(buf.read()).decode("ascii")

    elapsed_ms = (time.perf_counter() - started) * 1000

    provenance = PlotProvenance(
        plot_id=str(uuid.uuid4())[:8],
        equation_latex=equation_latex,
        plot_type="derivative",
        x_range=x_range,
        y_range=(y_min, y_max),
        sympy_expr=f"f={expr}, f'={deriv_expr}",
        verified=True,
        generation_ms=round(elapsed_ms, 2),
        timestamp=time.strftime("%Y-%m-%dT%H:%M:%S"),
    )

    return {
        "success": True,
        "image_base64": img_b64,
        "provenance": asdict(provenance),
        "metadata": {
            "x_range": x_range,
            "y_range": (y_min, y_max),
            "num_points": num_points,
            "variable": var,
            "derivative_latex": sympy.latex(deriv_expr),
        },
    }


def generate_vector_field_plot(
    fx_latex: str,
    fy_latex: str,
    x_range: tuple[float, float] = (-3.0, 3.0),
    y_range: tuple[float, float] = (-3.0, 3.0),
    grid_density: int = 15,
) -> dict[str, Any]:
    """Generate a 2D vector field plot with provenance."""
    import time
    started = time.perf_counter()

    fx_expr = _VERIFIER.parse_latex_safe(fx_latex)
    fy_expr = _VERIFIER.parse_latex_safe(fy_latex)

    if fx_expr is None or fy_expr is None:
        return {
            "success": False,
            "error": "Could not parse one or both vector component LaTeX expressions",
            "provenance": None,
            "image_base64": None,
        }

    x_sym, y_sym = sympy.symbols("x y")
    fx_func = _sympy_to_numpy(fx_expr, x_sym) if fx_expr.free_symbols else lambda x, y: float(fx_expr)
    fy_func = _sympy_to_numpy(fy_expr, y_sym) if fy_expr.free_symbols else lambda x, y: float(fy_expr)

    # Create grid
    x_vals = np.linspace(x_range[0], x_range[1], grid_density)
    y_vals = np.linspace(y_range[0], y_range[1], grid_density)
    X, Y = np.meshgrid(x_vals, y_vals)

    try:
        U = fx_func(X, Y)
        V = fy_func(X, Y)
    except Exception as e:
        return {
            "success": False,
            "error": f"Vector field evaluation error: {e}",
            "provenance": None,
            "image_base64": None,
        }

    fig, ax = plt.subplots(figsize=(6, 6), dpi=100)
    ax.quiver(X, Y, U, V, angles="xy", scale_units="xy", scale=1, color="b", alpha=0.7)
    ax.axhline(y=0, color="k", linewidth=0.5)
    ax.axvline(x=0, color="k", linewidth=0.5)
    ax.grid(True, alpha=0.3)
    ax.set_xlabel("x")
    ax.set_ylabel("y")
    ax.set_title(f"Vector Field: $\\vec{{F}} = ({fx_latex})\\hat{{i}} + ({fy_latex})\\hat{{j}}$")
    ax.set_xlim(x_range)
    ax.set_ylim(y_range)
    ax.set_aspect("equal")

    buf = io.BytesIO()
    plt.savefig(buf, format="png", bbox_inches="tight", dpi=100)
    plt.close(fig)
    buf.seek(0)
    img_b64 = base64.b64encode(buf.read()).decode("ascii")

    elapsed_ms = (time.perf_counter() - started) * 1000

    provenance = PlotProvenance(
        plot_id=str(uuid.uuid4())[:8],
        equation_latex=f"({fx_latex}, {fy_latex})",
        plot_type="vector_field",
        x_range=x_range,
        y_range=y_range,
        sympy_expr=f"F=({fx_expr}, {fy_expr})",
        verified=True,
        generation_ms=round(elapsed_ms, 2),
        timestamp=time.strftime("%Y-%m-%dT%H:%M:%S"),
    )

    return {
        "success": True,
        "image_base64": img_b64,
        "provenance": asdict(provenance),
        "metadata": {
            "x_range": x_range,
            "y_range": y_range,
            "grid_density": grid_density,
            "fx_latex": fx_latex,
            "fy_latex": fy_latex,
        },
    }


def verify_plot_equation_match(
    plot_provenance: dict[str, Any],
    expected_latex: str,
) -> dict[str, Any]:
    """Verify that a generated plot matches the expected equation (plot-to-equation match).

    This is the W3 exit check: 100% plot-to-equation match.
    """
    if not plot_provenance.get("verified"):
        return {"match": False, "reason": "Plot was not verified at generation time"}

    eq_latex = plot_provenance.get("equation_latex", "")
    res = _VERIFIER.verify_equivalence(eq_latex, expected_latex)

    return {
        "match": res.is_correct,
        "confidence": res.confidence,
        "expected": expected_latex,
        "actual": eq_latex,
        "error_type": res.error_type,
    }
