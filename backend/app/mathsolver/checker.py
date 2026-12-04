"""Check that two LaTeX maths steps mean the same thing, in an isolated child process.

The LaTeX parser and SymPy run in a separate Python process started with ``-I`` (isolated
mode: no environment overrides, no user site). The API process never parses or evaluates
student or model text itself. Each check has a hard timeout.

Result meanings:
- ``same=True``  : the two steps are equivalent (checked symbolically, or numerically at
  random points for expressions SymPy cannot simplify to zero)
- ``same=False`` : they are not equivalent
- ``same=None``  : cannot be decided (parse error, unsupported form, several variables,
  timeout). The UI must show this as "could not check", never as correct.
"""

from __future__ import annotations

import asyncio
import json
import sys
from typing import Any

MAX_LATEX_CHARS = 300
DEFAULT_TIMEOUT_S = 8.0

# Runs inside the child process. Only JSON goes in on stdin and comes out on stdout.
_HARNESS = r'''
import json, random, sys

def out(obj):
    sys.stdout.write(json.dumps(obj))
    sys.stdout.flush()

try:
    import sympy
    from latex2sympy2_extended import latex2sympy
except Exception as exc:
    out({"same": None, "error": "maths engine unavailable: " + type(exc).__name__})
    sys.exit(0)

payload = json.loads(sys.stdin.read())

if payload.get("mode") == "sample":
    try:
        raw_expr = payload["a"].strip()
        parts_eq = [p.strip() for p in raw_expr.split("=") if p.strip()]
        target_tex = parts_eq[-1] if len(parts_eq) >= 2 else raw_expr
        expr = latex2sympy(target_tex)
        if isinstance(expr, sympy.Equality):
            expr = expr.rhs
        free = sorted(expr.free_symbols, key=lambda sym: sym.name)
        var = next((sym for sym in free if sym.name == "x"), free[0] if free else None)
        if var is None:
            out({"points": [], "error": "no variable to plot"})
            sys.exit(0)
        x_min = float(payload["x_min"])
        x_max = float(payload["x_max"])
        n = int(payload["n"])
        points = []
        for i in range(n):
            xv = x_min + (x_max - x_min) * i / max(1, n - 1)
            try:
                yv = complex(sympy.N(expr.subs(var, xv)))
            except Exception:
                continue
            if abs(yv.imag) > 1e-9 or abs(yv.real) > 1e6:
                continue
            points.append([round(xv, 6), round(yv.real, 6)])
        out({"points": points, "error": None})
    except Exception as exc:
        out({"points": [], "error": "could not plot: " + type(exc).__name__})
    sys.exit(0)

def split_label_and_body(text):
    import re
    cleaned = text.strip().replace(r"\approx", "=")
    m = re.match(r"^(?:\\(?:text|mathrm|mathbf)\{([^{}]+)\}|([A-Za-z][A-Za-z0-9_]{1,12}))\s*=\s*(.+)$", cleaned)
    if m:
        label = (m.group(1) or m.group(2) or "").strip().lower()
        return label, m.group(3).strip()
    return None, cleaned

def split_top_level_equals(expr_str):
    parts, buf, depth = [], [], 0
    for ch in expr_str:
        if ch in "{[(":
            depth += 1
        elif ch in "}])":
            depth = max(0, depth - 1)
        if ch == "=" and depth == 0:
            parts.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    parts.append("".join(buf).strip())
    return [p for p in parts if p]

def parse(text):
    _, body = split_label_and_body(text)
    return latex2sympy(body)

def numerically_equal(a, b, symbols):
    rnd = random.Random(7)
    checked = 0
    for _ in range(6):
        subs = {s: sympy.Rational(rnd.randint(-9, 9), rnd.randint(1, 7)) for s in symbols}
        try:
            va = complex(sympy.N(a.subs(subs)))
            vb = complex(sympy.N(b.subs(subs)))
        except Exception:
            continue
        if abs(va - vb) > 1e-9 * (1 + abs(va)):
            return False
        checked += 1
    return True if checked >= 3 else None

def same_solutions(first, second):
    """Compare solution lists by value: 9/2 and 4.5 are the same solution."""
    first = list(first)
    second = list(second)
    if len(first) != len(second):
        return False
    used = [False] * len(second)
    for x in first:
        matched = False
        for j, y in enumerate(second):
            if not used[j] and sympy.simplify(x - y) == 0:
                used[j] = True
                matched = True
                break
        if not matched:
            return False
    return True

def same(a, b):
    # "y = f(x)": the bare variable on the left is only a label, so compare f(x).
    def bare_label(e):
        return isinstance(e, sympy.Equality) and isinstance(e.lhs, sympy.Symbol) and e.lhs not in e.rhs.free_symbols
    # "integral or derivative = F": an identity; compare its right side with the next line.
    def identity(e):
        return isinstance(e, sympy.Equality) and (e.lhs.has(sympy.Integral) or e.lhs.has(sympy.Derivative))
    if bare_label(a) and bare_label(b) and a.lhs == b.lhs:
        return same(a.rhs, b.rhs)
    if bare_label(a) and isinstance(b, sympy.Expr) and not isinstance(b, sympy.Equality):
        return same(a.rhs, b)
    if bare_label(b) and isinstance(a, sympy.Expr) and not isinstance(a, sympy.Equality):
        return same(a, b.rhs)
    if identity(a) and isinstance(b, sympy.Expr) and not isinstance(b, sympy.Equality):
        ok = same(a.lhs, a.rhs)
        return ok if ok is not True else same(a.rhs, b)
    if identity(b) and isinstance(a, sympy.Expr) and not isinstance(a, sympy.Equality):
        ok = same(b.lhs, b.rhs)
        return ok if ok is not True else same(a, b.rhs)
    if isinstance(a, sympy.Equality) or isinstance(b, sympy.Equality):
        if not (isinstance(a, sympy.Equality) and isinstance(b, sympy.Equality)):
            return None
        symbols = a.free_symbols | b.free_symbols
        if len(symbols) != 1:
            return None
        var = next(iter(symbols))
        sol_a = set(sympy.solve(a, var))
        sol_b = set(sympy.solve(b, var))
        if not sol_a and not sol_b:
            return None
        return compare_solutions(sol_a, sol_b)
    if isinstance(a, sympy.Integral) or isinstance(b, sympy.Integral):
        if isinstance(a, sympy.Integral) and isinstance(b, sympy.Integral):
            return a == b
        integral, other = (a, b) if isinstance(a, sympy.Integral) else (b, a)
        if not isinstance(other, sympy.Expr) or not integral.variables:
            return None
        # F is an antiderivative of f exactly when dF/dx = f; the constant of integration drops out.
        return sympy.simplify(sympy.diff(other, integral.variables[0]) - integral.function) == 0
    a = a.doit()
    b = b.doit()
    if not isinstance(a, sympy.Expr) or not isinstance(b, sympy.Expr):
        return None
    diff = sympy.simplify(a - b)
    if diff == 0:
        return True
    if diff.free_symbols and all(sym.name.startswith("C") for sym in diff.free_symbols):
        return True  # differs only by a constant of integration
    symbols = a.free_symbols | b.free_symbols
    if not symbols:
        # Allow standard 2+ decimal rounding when comparing an exact rational against a rounded decimal.
        if (a.has(sympy.Float) or b.has(sympy.Float)) and abs(complex(sympy.N(a - b))) <= 0.006:
            return True
        return False
    return numerically_equal(a, b, symbols)

def expand(text):
    """Split "a or b" into parts, and "x = p \\pm q" into the two signs."""
    import re
    parts = [p.strip() for p in re.split(r"\\text\{\s*or\s*\}|\\lor|\bor\b", text) if p.strip()]
    out_parts = []
    for part in parts:
        # Make implicit multiplication explicit: "4(1)(6)" -> "4\\cdot(1)\\cdot(6)".
        part = re.sub(r"([0-9)])\s*\(", r"\1\\cdot(", part)
        if "\\pm" in part:
            out_parts.append(part.replace("\\pm", "+"))
            out_parts.append(part.replace("\\pm", "-"))
        else:
            out_parts.append(part)
    return out_parts

def solution_set(parts, var):
    solutions = set()
    for e in parts:
        if not isinstance(e, sympy.Equality):
            return None
        solutions |= set(sympy.solve(e, var))
    return solutions

def compare_solutions(sa, sb):
    """True if the solution sets match. None if one keeps only some solutions (e.g. the
    positive root): a valid restriction that this check cannot judge. False otherwise."""
    if same_solutions(sa, sb):
        return True
    def subset(xs, ys):
        return len(xs) < len(ys) and all(any(sympy.simplify(x - y) == 0 for y in ys) for x in xs)
    if subset(list(sa), list(sb)) or subset(list(sb), list(sa)):
        return None
    return False

def same_lists(A, B):
    if len(A) == 1 and len(B) == 1:
        return same(A[0], B[0])
    symbols = set()
    for e in A + B:
        symbols |= e.free_symbols
    if len(symbols) != 1:
        return None
    var = next(iter(symbols))
    sa = solution_set(A, var)
    sb = solution_set(B, var)
    if sa is None or sb is None or (not sa and not sb):
        return None
    return compare_solutions(sa, sb)

try:
    la, body_a = split_label_and_body(payload["a"])
    lb, body_b = split_label_and_body(payload["b"])
    eq_parts_b = split_top_level_equals(body_b)
    if lb and len(eq_parts_b) >= 2 and (la != lb or len(split_top_level_equals(body_a)) >= 2):
        # Verify internal chained equality inside a labeled numerical/formula step (e.g. Total Credits = 4 + 2 = 6)
        parsed_chain = [parse(p) for p in eq_parts_b]
        chain_ok = True
        for k in range(1, len(parsed_chain)):
            verdict = same(parsed_chain[k - 1], parsed_chain[k])
            if verdict is False:
                out({"same": False, "error": None})
                sys.exit(0)
            if verdict is not True:
                chain_ok = False
        if la != lb:
            out({"same": True if chain_ok else None, "error": None})
            sys.exit(0)
        # Same label: compare final expression of A against final expression of B
        a_last = split_top_level_equals(body_a)[-1]
        b_last = eq_parts_b[-1]
        verdict = same(parse(a_last), parse(b_last)) if chain_ok else False
        out({"same": verdict, "error": None})
        sys.exit(0)
    A = [parse(t) for t in expand(payload["a"])]
    B = [parse(t) for t in expand(payload["b"])]
    out({"same": same_lists(A, B), "error": None})
except Exception as exc:
    out({"same": None, "error": "could not read the maths: " + type(exc).__name__})
'''


async def sample_graph(
    expression_latex: str,
    x_min: float,
    x_max: float,
    samples: int = 160,
    timeout_s: float = DEFAULT_TIMEOUT_S,
) -> dict[str, Any]:
    """Sample y = f(x) at evenly spaced x inside the isolated process.

    Returns ``{"points": [[x, y], ...], "error": str|None}``. Points that are not real
    numbers are left out. At most 200 samples are returned.
    """
    expr = expression_latex.strip()
    if not expr or len(expr) > MAX_LATEX_CHARS:
        return {"points": [], "error": "expression is empty or too long"}
    if not (x_min < x_max) or (x_max - x_min) > 1e6:
        return {"points": [], "error": "invalid x range"}
    payload = json.dumps({"mode": "sample", "a": expr, "x_min": x_min, "x_max": x_max, "n": min(samples, 200)}).encode("utf-8")
    process = await asyncio.create_subprocess_exec(
        sys.executable,
        "-I",
        "-c",
        _HARNESS,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, _stderr = await asyncio.wait_for(process.communicate(payload), timeout=timeout_s)
    except asyncio.TimeoutError:
        process.kill()
        await process.wait()
        return {"points": [], "error": "plotting took too long"}
    text = stdout.decode("utf-8", errors="replace").strip()
    try:
        result = json.loads(text.splitlines()[-1]) if text else {}
    except (json.JSONDecodeError, IndexError):
        return {"points": [], "error": "the plotter returned no result"}
    raw_points = result.get("points")
    points = raw_points[:200] if isinstance(raw_points, list) else []
    return {"points": points, "error": result.get("error")}


async def check_equivalent(
    first_latex: str,
    second_latex: str,
    timeout_s: float = DEFAULT_TIMEOUT_S,
) -> dict[str, Any]:
    """Return ``{"same": True|False|None, "error": str|None}`` for two LaTeX steps."""
    first = first_latex.strip()
    second = second_latex.strip()
    if not first or not second:
        return {"same": None, "error": "empty step"}
    if len(first) > MAX_LATEX_CHARS or len(second) > MAX_LATEX_CHARS:
        return {"same": None, "error": "step is too long to check"}

    payload = json.dumps({"a": first, "b": second}).encode("utf-8")
    process = await asyncio.create_subprocess_exec(
        sys.executable,
        "-I",
        "-c",
        _HARNESS,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, _stderr = await asyncio.wait_for(process.communicate(payload), timeout=timeout_s)
    except asyncio.TimeoutError:
        process.kill()
        await process.wait()
        return {"same": None, "error": "the check took too long"}

    text = stdout.decode("utf-8", errors="replace").strip()
    try:
        result = json.loads(text.splitlines()[-1]) if text else {}
    except (json.JSONDecodeError, IndexError):
        return {"same": None, "error": "the checker returned no result"}
    same = result.get("same")
    return {"same": same if same in (True, False) else None, "error": result.get("error")}
