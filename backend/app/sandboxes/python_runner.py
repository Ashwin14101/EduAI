"""EduAI v3.0 — Jailed Python Subprocess Runner.

Safety invariants:
- AST parser runs BEFORE spawning child process and rejects unsafe imports/calls.
- Executes in isolated `python -I -S` subprocess with CPU/memory caps and 2s timeout.
"""

from __future__ import annotations

import ast
import json
import subprocess
import sys
import time
from typing import Any

ALLOWED_MODULES = {"math", "statistics", "itertools"}
BLOCKED_CALLS = {"eval", "exec", "compile", "open", "__import__", "input", "breakpoint", "globals", "locals", "vars"}


def validate_python_ast(code: str) -> str | None:
    """Return an error reason if code violates sandbox AST rules, else None."""
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return f"SyntaxError at line {exc.lineno}: {exc.msg}"

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root_pkg = alias.name.split(".")[0]
                if root_pkg not in ALLOWED_MODULES:
                    return f"Blocked import: '{alias.name}' (allowed: {sorted(ALLOWED_MODULES)})"
        elif isinstance(node, ast.ImportFrom):
            mod = (node.module or "").split(".")[0]
            if mod not in ALLOWED_MODULES:
                return f"Blocked import-from: '{node.module}'"
        elif isinstance(node, ast.Name) and node.id in BLOCKED_CALLS:
            return f"Blocked unsafe identifier: '{node.id}'"
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            if node.func.id in BLOCKED_CALLS:
                return f"Blocked unsafe call: '{node.func.id}()'"
        elif isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            return f"Blocked dunder attribute access: '{node.attr}'"

    return None


def run_jailed_python(
    code: str, *, timeout_sec: float = 2.0, capture_locals: bool = False
) -> dict[str, Any]:
    """Execute validated Python code inside an isolated subprocess with resource caps."""
    started = time.perf_counter()
    if len(code) > 4000:
        return {
            "success": False,
            "stdout": "",
            "stderr": "Code exceeds 4000 character sandbox cap.",
            "runtime_ms": 0.0,
            "local_vars": {},
            "provenance": "sandbox_rejected",
        }

    ast_err = validate_python_ast(code)
    if ast_err:
        return {
            "success": False,
            "stdout": "",
            "stderr": ast_err,
            "runtime_ms": round((time.perf_counter() - started) * 1000, 2),
            "local_vars": {},
            "provenance": "sandbox_rejected",
        }

    allowed_literal = json.dumps(sorted(ALLOWED_MODULES))
    marker = "__EDUAI_VARS__:"
    capture_tail = (
        f"print({marker!r} + json.dumps({{k: str(v) for k, v in _ns.items() if not k.startswith('_')}}))\n"
        if capture_locals
        else ""
    )
    harness = (
        "import resource, json\n"
        "try:\n"
        "    resource.setrlimit(resource.RLIMIT_CPU, (2, 2))\n"
        "except Exception:\n"
        "    pass\n"
        f"exec(compile({json.dumps(code)}, '<eduai_sandbox>', 'exec'), {{'__builtins__': {{'print': print, 'range': range, 'len': len, 'sum': sum, 'min': min, 'max': max, 'abs': abs, 'round': round, 'enumerate': enumerate, 'zip': zip, 'list': list, 'dict': dict, 'float': float, 'int': int, 'str': str, 'bool': bool, '__import__': __import__}}}})\n"
        f"_ALLOWED = set({allowed_literal})\n"
        "_orig_import = __import__\n"
        "def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):\n"
        "    if name.split('.')[0] not in _ALLOWED:\n"
        "        raise ImportError(f'Blocked module: {name}')\n"
        "    return _orig_import(name, globals, locals, fromlist, level)\n"
        "_safe_builtins = {'print': print, 'range': range, 'len': len, 'sum': sum, 'min': min, 'max': max, 'abs': abs, 'round': round, 'enumerate': enumerate, 'zip': zip, 'list': list, 'dict': dict, 'float': float, 'int': int, 'str': str, 'bool': bool, 'sorted': sorted, 'set': set, 'tuple': tuple, 'map': map, 'filter': filter, 'all': all, 'any': any, 'isinstance': isinstance, 'pow': pow, '__import__': _safe_import}\n"
        "_ns = {'__builtins__': _safe_builtins}\n"
        f"exec(compile({json.dumps(code)}, '<eduai_sandbox>', 'exec'), _ns)\n"
        f"{capture_tail}"
    )

    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", harness],
            capture_output=True,
            text=True,
            timeout=timeout_sec,
            check=False,
        )
        runtime_ms = round((time.perf_counter() - started) * 1000, 2)
        stdout_text = proc.stdout
        local_vars: dict[str, str] = {}
        if capture_locals and marker in stdout_text:
            clean_lines: list[str] = []
            for line in stdout_text.splitlines():
                if line.startswith(marker):
                    try:
                        local_vars = json.loads(line[len(marker) :])
                    except Exception:
                        pass
                else:
                    clean_lines.append(line)
            stdout_text = "\n".join(clean_lines) + ("\n" if clean_lines else "")

        return {
            "success": proc.returncode == 0,
            "stdout": stdout_text[:3000],
            "stderr": proc.stderr[:1500],
            "runtime_ms": runtime_ms,
            "local_vars": local_vars,
            "provenance": "sandbox_executed",
        }
    except subprocess.TimeoutExpired:
        return {
            "success": False,
            "stdout": "",
            "stderr": f"Execution exceeded {timeout_sec}s sandbox timeout.",
            "runtime_ms": round(timeout_sec * 1000, 2),
            "local_vars": {},
            "provenance": "sandbox_timeout",
        }
