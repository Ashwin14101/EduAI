"""LaTeX Math Expression Validator & Sanitizer.

Validates TeX syntax before sending to frontend KaTeX renderer.
Prevents injection, detects common formatting errors, suggests fixes.
"""

from __future__ import annotations

import re
from typing import Any

# Dangerous TeX commands that could break rendering or introduce security issues
DANGEROUS_COMMANDS = {
    r"\immediate",
    r"\write",
    r"\special",
    r"\input",
    r"\openout",
    r"\message",
}

# Common TeX environments
SAFE_ENVIRONMENTS = {
    "equation", "equation*", "align", "align*", "gather", "gather*",
    "split", "multline", "multline*", "array", "matrix", "pmatrix",
    "bmatrix", "vmatrix", "Vmatrix", "smallmatrix", "cases",
}


def sanitize_latex(expression: str) -> str:
    """Remove dangerous commands and normalize whitespace."""
    result = expression
    for cmd in DANGEROUS_COMMANDS:
        result = result.replace(cmd, "")
    return result.strip()


def validate_braces(expression: str) -> tuple[bool, str]:
    """Check balanced braces, brackets, parentheses."""
    stack: list[tuple[str, int]] = []
    pairs = {"(": ")", "[": "]", "{": "}"}

    for idx, char in enumerate(expression):
        if char in pairs:
            stack.append((char, idx))
        elif char in pairs.values():
            if not stack or pairs[stack[-1][0]] != char:
                return False, f"Unmatched '{char}' at position {idx}"
            stack.pop()

    if stack:
        char, pos = stack[0]
        return False, f"Unclosed '{char}' at position {pos}"

    return True, ""


def validate_latex_math(expression: str) -> dict[str, Any]:
    """Validate a LaTeX math expression.

    Returns:
        {
            "valid": bool,
            "sanitized": str,
            "error": str or None,
            "warnings": [str],
        }
    """
    if not expression or not isinstance(expression, str):
        return {
            "valid": False,
            "sanitized": "",
            "error": "Expression must be non-empty string",
            "warnings": [],
        }

    warnings: list[str] = []

    # Sanitize dangerous commands
    sanitized = sanitize_latex(expression)

    # Check for balanced braces
    valid, error_msg = validate_braces(sanitized)
    if not valid:
        return {
            "valid": False,
            "sanitized": sanitized,
            "error": error_msg,
            "warnings": warnings,
        }

    # Warn if using raw $ delimiters (should use \( \) for inline or $...$ is OK too)
    if "$" in sanitized and sanitized.count("$") % 2 != 0:
        warnings.append("Odd number of $ delimiters detected; may cause parsing issues")

    # Warn if missing closing $
    if sanitized.startswith("$") and not sanitized.endswith("$"):
        warnings.append("Expression starts with $ but doesn't end with $")

    # Detect unescaped special characters that might break KaTeX
    unescaped_special = re.findall(r"[\\&%#_~^](?![\\{}])", sanitized)
    if unescaped_special:
        warnings.append(f"Found potentially unescaped special characters: {set(unescaped_special)}")

    return {
        "valid": True,
        "sanitized": sanitized,
        "error": None,
        "warnings": warnings,
    }


def extract_math_expressions(text: str) -> list[dict[str, Any]]:
    r"""Extract all LaTeX math expressions from text.

    Finds inline (\(...\), $...$) and display (\\[...\\], $$...$$) math.
    """
    expressions: list[dict[str, Any]] = []

    # Match inline: \(...\)
    for match in re.finditer(r"\\\((.+?)\\\)", text):
        expr = match.group(1).strip()
        if expr:
            expressions.append({
                "type": "inline",
                "original": match.group(0),
                "content": expr,
                "start": match.start(),
                "end": match.end(),
            })

    # Match inline: $...$
    for match in re.finditer(r"\$([^\$]+)\$", text):
        expr = match.group(1).strip()
        if expr:
            expressions.append({
                "type": "inline",
                "original": match.group(0),
                "content": expr,
                "start": match.start(),
                "end": match.end(),
            })

    # Match display: \[...\]
    for match in re.finditer(r"\\\[(.*?)\\\]", text, re.DOTALL):
        expr = match.group(1).strip()
        if expr:
            expressions.append({
                "type": "display",
                "original": match.group(0),
                "content": expr,
                "start": match.start(),
                "end": match.end(),
            })

    # Match display: $$...$$
    for match in re.finditer(r"\$\$(.*?)\$\$", text, re.DOTALL):
        expr = match.group(1).strip()
        if expr:
            expressions.append({
                "type": "display",
                "original": match.group(0),
                "content": expr,
                "start": match.start(),
                "end": match.end(),
            })

    return expressions


def validate_and_sanitize_text(text: str) -> dict[str, Any]:
    """Extract, validate, and sanitize all math in text.

    Returns cleaned text with validated LaTeX + list of validation results.
    """
    expressions = extract_math_expressions(text)
    validation_results: list[dict[str, Any]] = []
    cleaned_text = text
    offset = 0

    for expr_obj in expressions:
        result = validate_latex_math(expr_obj["content"])
        validation_results.append({
            "expression": expr_obj["content"],
            **result,
        })

        # Replace with sanitized version
        if not result["valid"]:
            # If invalid, replace with [MATH ERROR] placeholder
            new_text = "[MATH ERROR]"
        else:
            # Replace with sanitized expression
            sanitized = result["sanitized"]
            if expr_obj["type"] == "inline":
                new_text = f"\\({sanitized}\\)"
            else:
                new_text = f"\\[{sanitized}\\]"

        # Update text with offset tracking
        start = expr_obj["start"] + offset
        end = expr_obj["end"] + offset
        cleaned_text = cleaned_text[:start] + new_text + cleaned_text[end:]
        offset += len(new_text) - (end - start)

    return {
        "cleaned_text": cleaned_text,
        "expressions": validation_results,
        "has_errors": any(not v["valid"] for v in validation_results),
    }
