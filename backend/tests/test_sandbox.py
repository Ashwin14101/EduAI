"""
Unit tests for safe verifier and sandboxed Python executor.
"""

from backend.app.verifier.sandbox import SafeVerifier, SandboxedPythonExecutor


def test_safe_verifier_latex_equivalence():
    # x^2 + 2x + 1 vs (x+1)^2
    res = SafeVerifier.verify_equivalence("x^2 + 2x + 1", "(x+1)^2")
    assert res["success"] is True
    assert res["equivalent"] is True


def test_safe_verifier_latex_inequivalence():
    res = SafeVerifier.verify_equivalence("x^2 + 5", "x^2 + 1")
    assert res["success"] is True
    assert res["equivalent"] is False


def test_sandboxed_python_execution_success():
    code = """
total = sum([1, 2, 3, 4, 5])
print(f"Sum is {total}")
"""
    res = SandboxedPythonExecutor.execute(code)
    assert res["success"] is True
    assert "Sum is 15" in res["stdout"]
    assert res["local_vars"]["total"] == "15"


def test_sandboxed_python_execution_blocks_unsafe_imports():
    # Trying to import os should fail because __builtins__ is restricted and import is removed
    code = """
import os
os.system("echo hacked")
"""
    res = SandboxedPythonExecutor.execute(code)
    assert res["success"] is False
    assert "ImportError" in res["error"] or "NameError" in res["error"]


def test_sandboxed_python_blocks_import_alias_bypass():
    code = """
f = __import__
print(f("os").getcwd())
"""
    res = SandboxedPythonExecutor.execute(code)
    assert res["success"] is False
