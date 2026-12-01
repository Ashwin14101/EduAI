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

def parse(text):
    return latex2sympy(text)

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
        return same_solutions(sol_a, sol_b)
    a = a.doit()
    b = b.doit()
    if not isinstance(a, sympy.Expr) or not isinstance(b, sympy.Expr):
        return None
    diff = sympy.simplify(a - b)
    if diff == 0:
        return True
    symbols = a.free_symbols | b.free_symbols
    if not symbols:
        return False
    return numerically_equal(a, b, symbols)

try:
    a = parse(payload["a"])
    b = parse(payload["b"])
    out({"same": same(a, b), "error": None})
except Exception as exc:
    out({"same": None, "error": "could not read the maths: " + type(exc).__name__})
'''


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
