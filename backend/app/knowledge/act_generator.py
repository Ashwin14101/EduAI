"""Generate step-by-step Acts from PDF/text with progressive board beats and narration."""

import re
from typing import Any

from backend.app.concepts.latex_validator import validate_latex_math as validate_latex_expression


def extract_section_type(text: str) -> str:
    """Classify text as: title, definition, formula, example, proof, or general."""
    text_lower = text.lower()
    if any(x in text_lower for x in ["definition", "is defined as", "means"]):
        return "definition"
    if any(x in text_lower for x in ["formula", "equation", "law of", "theorem"]):
        return "formula"
    if any(x in text_lower for x in ["example", "for instance", "such as"]):
        return "example"
    if any(x in text_lower for x in ["proof", "prove", "derivation"]):
        return "proof"
    if len(text) < 50:
        return "title"
    return "general"


def generate_structured_latex(text: str) -> list[str]:
    """Generate step-by-step LaTeX representations for mathematical concepts.

    Returns display-mode LaTeX strings (without $ delimiters) ready for KaTeX rendering.
    Each string is a complete, self-contained mathematical expression.
    """
    text_lower = text.lower()
    latex_steps = []

    # CGPA Calculation - Comprehensive step-by-step
    if "cgpa" in text_lower or "gpa" in text_lower or "cumulative" in text_lower:
        latex_steps.extend([
            r"\text{CGPA} = \frac{\text{Total Grade Points Earned}}{\text{Total Credits Attempted}}",
            r"\text{CGPA} = \frac{\sum_{i=1}^{n} (G_i \times C_i)}{\sum_{i=1}^{n} C_i}",
            r"\text{Where: } G_i = \text{Grade Points for Course } i,\quad C_i = \text{Credits for Course } i",
            r"\text{Grade Scale: } A=10,\; A^{-}=9,\; B^{+}=8,\; B=7,\; B^{-}=6,\; C^{+}=5,\; C=4,\; F=0",
        ])

    # Matrix/Linear Algebra
    if "matrix" in text_lower or "determinant" in text_lower or "linear" in text_lower:
        latex_steps.extend([
            r"A = \begin{bmatrix} a_{11} & a_{12} \\ a_{21} & a_{22} \end{bmatrix}",
            r"\det(A) = a_{11}a_{22} - a_{12}a_{21}",
            r"A^{-1} = \frac{1}{\det(A)} \begin{bmatrix} a_{22} & -a_{12} \\ -a_{21} & a_{11} \end{bmatrix} \quad (\det(A) \neq 0)",
        ])

    # Calculus/Derivatives
    if "derivative" in text_lower or "differentiate" in text_lower or "slope" in text_lower:
        latex_steps.extend([
            r"\frac{d}{dx}f(x) = \lim_{h \to 0} \frac{f(x+h) - f(x)}{h}",
            r"\frac{d}{dx}x^n = n x^{n-1} \quad (n \in \mathbb{R})",
            r"\frac{d}{dx}(u \cdot v) = u' v + u v' \quad \text{(Product Rule)}",
            r"\frac{d}{dx}\left(\frac{u}{v}\right) = \frac{u'v - uv'}{v^2} \quad \text{(Quotient Rule)}",
        ])

    # Integration
    if "integral" in text_lower or "integrate" in text_lower:
        latex_steps.extend([
            r"\int f(x) \, dx = F(x) + C \quad \text{where } F'(x) = f(x)",
            r"\int x^n \, dx = \frac{x^{n+1}}{n+1} + C \quad (n \neq -1)",
            r"\int_a^b f(x) \, dx = F(b) - F(a) \quad \text{(Fundamental Theorem of Calculus)}",
            r"\int \frac{1}{x} \, dx = \ln|x| + C",
        ])

    # Quadratic Formula
    if "quadratic" in text_lower or "roots" in text_lower:
        latex_steps.extend([
            r"a x^2 + b x + c = 0 \quad (a \neq 0)",
            r"x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}",
            r"\Delta = b^2 - 4ac \quad \text{(Discriminant: } \Delta > 0 \Rightarrow \text{2 real roots)}",
        ])

    # Statistical Concepts
    if "mean" in text_lower or "variance" in text_lower or "standard" in text_lower:
        latex_steps.extend([
            r"\bar{x} = \frac{1}{n} \sum_{i=1}^{n} x_i \quad \text{(Sample Mean)}",
            r"s^2 = \frac{1}{n-1} \sum_{i=1}^{n} (x_i - \bar{x})^2 \quad \text{(Sample Variance)}",
            r"s = \sqrt{s^2} \quad \text{(Sample Standard Deviation)}",
        ])

    # Probability & Bayes
    if "bayes" in text_lower or "probability" in text_lower or "conditional" in text_lower:
        latex_steps.extend([
            r"P(A|B) = \frac{P(B|A) P(A)}{P(B)} \quad \text{(Bayes' Theorem)}",
            r"P(A \cap B) = P(A|B) P(B) = P(B|A) P(A)",
            r"P(A \cup B) = P(A) + P(B) - P(A \cap B)",
        ])

    # Trigonometry
    if "trig" in text_lower or "sine" in text_lower or "cosine" in text_lower or "tangent" in text_lower:
        latex_steps.extend([
            r"\sin^2 \theta + \cos^2 \theta = 1",
            r"\tan \theta = \frac{\sin \theta}{\cos \theta}",
            r"\sin(\alpha \pm \beta) = \sin\alpha\cos\beta \pm \cos\alpha\sin\beta",
        ])

    # Exponential & Logarithmic
    if "exponential" in text_lower or "logarithm" in text_lower or "log " in text_lower:
        latex_steps.extend([
            r"\frac{d}{dx} e^x = e^x, \quad \frac{d}{dx} a^x = a^x \ln a",
            r"\frac{d}{dx} \ln x = \frac{1}{x}, \quad \frac{d}{dx} \log_a x = \frac{1}{x \ln a}",
            r"e^{\ln x} = x, \quad \ln(e^x) = x",
        ])

    return latex_steps

    # Matrix/Linear Algebra
    if "matrix" in text_lower or "determinant" in text_lower or "linear" in text_lower:
        latex_steps.extend([
            r"A = \begin{bmatrix} a & b \\ c & d \end{bmatrix}",
            r"\det(A) = ad - bc",
            r"A^{-1} = \frac{1}{\det(A)} \begin{bmatrix} d & -b \\ -c & a \end{bmatrix}",
        ])

    # Calculus/Derivatives
    if "derivative" in text_lower or "differentiate" in text_lower or "slope" in text_lower:
        latex_steps.extend([
            r"\frac{d}{dx}f(x) = \lim_{h \to 0} \frac{f(x+h) - f(x)}{h}",
            r"\frac{d}{dx}x^n = nx^{n-1}",
            r"\frac{d}{dx}(u \cdot v) = u' v + u v'",
        ])

    # Integration
    if "integral" in text_lower or "integrate" in text_lower:
        latex_steps.extend([
            r"\int f(x) \, dx = F(x) + C",
            r"\int x^n \, dx = \frac{x^{n+1}}{n+1} + C \quad (n \neq -1)",
            r"\int_a^b f(x) \, dx = F(b) - F(a)",
        ])

    # Quadratic Formula
    if "quadratic" in text_lower or "roots" in text_lower:
        latex_steps.extend([
            r"ax^2 + bx + c = 0",
            r"x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}",
            r"\Delta = b^2 - 4ac \quad \text{(discriminant)}",
        ])

    # Statistical Concepts
    if "mean" in text_lower or "variance" in text_lower or "standard" in text_lower:
        latex_steps.extend([
            r"\bar{x} = \frac{1}{n} \sum_{i=1}^{n} x_i",
            r"\sigma^2 = \frac{1}{n} \sum_{i=1}^{n} (x_i - \bar{x})^2",
            r"\sigma = \sqrt{\sigma^2}",
        ])

    return latex_steps


def generate_beats_from_text(
    text: str,
    page_num: int,
    chunk_index: int,
) -> list[dict[str, Any]]:
    """Split text into progressive board beats with operations and narration.

    Returns list of beats: each has {ops, narration, pause_after, math_validated}.
    Beats unfold step-by-step: title → overview → structured LaTeX → narration.
    """
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    if not lines:
        return []

    beats: list[dict[str, Any]] = []
    beat_num = 0
    op_id = 0
    y_offset = 100

    # Beat 0: Title/Overview
    overview = " ".join(lines[:2]) if len(lines) >= 2 else lines[0]
    section_type = extract_section_type(overview)

    beat_num += 1
    beats.append({
        "beat_number": beat_num,
        "title": overview[:80],
        "section_type": section_type,
        "narration": f"Welcome. Today we're learning: {overview[:100]}",
        "ops": [
            {
                "op": "write",
                "id": f"p{page_num}_title_{chunk_index}",
                "x": 100,
                "y": 60,
                "text": overview[:60] + ("..." if len(overview) > 60 else ""),
                "size": 24,
                "color": "#1e40af",
            }
        ],
        "pause_after": True,
        "math_validated": False,
    })

    # Check if text contains math topics and generate structured LaTeX beats
    structured_latex_steps = generate_structured_latex(text)
    if structured_latex_steps:
        for latex_expr in structured_latex_steps:
            validation = validate_latex_expression(latex_expr)
            if validation["valid"]:
                beat_num += 1
                beats.append({
                    "beat_number": beat_num,
                    "title": f"Formula Step {beat_num - 1}",
                    "section_type": "formula",
                    "narration": "Here's an important formula. Take a moment to understand this.",
                    "ops": [
                        {
                            "op": "latex",
                            "id": f"p{page_num}_structured_math_{op_id}",
                            "x": 100,
                            "y": y_offset,
                            "latex": validation["sanitized"],
                            "size": 20,
                            "color": "#7c3aed",
                        }
                    ],
                    "pause_after": True,
                    "math_validated": True,
                })
                op_id += 1
                y_offset += 60

    # Beat N: Content lines with smart math/text rendering
    color_map = {
        "definition": "#059669",
        "formula": "#7c3aed",
        "example": "#0891b2",
        "proof": "#dc2626",
        "title": "#1e40af",
        "general": "#1f2937",
    }

    for _, line in enumerate(lines[2:], start=2):
        if not line or len(line) < 5:
            continue

        ops = []
        has_math = "$" in line or "\\(" in line or "\\[" in line
        line_section = extract_section_type(line)

        # Try to extract and validate inline math
        if has_math:
            math_exprs = re.findall(r"\$([^\$]+)\$|\\\(([^\)]+)\\\)|\\\[([^\]]+)\\\]", line)
            for expr_match in math_exprs:
                expr_str = expr_match[0] or expr_match[1] or expr_match[2]
                if expr_str:
                    validation = validate_latex_expression(expr_str)
                    if validation["valid"]:
                        ops.append({
                            "op": "latex",
                            "id": f"p{page_num}_math_{op_id}",
                            "x": 100,
                            "y": y_offset,
                            "latex": validation["sanitized"],
                            "size": 18,
                            "color": "#7c3aed",
                        })
                        op_id += 1

        # If no valid math extracted, write as text
        if not ops:
            ops.append({
                "op": "write",
                "id": f"p{page_num}_line_{op_id}",
                "x": 100,
                "y": y_offset,
                "text": line[:80],
                "size": 16,
                "color": color_map.get(line_section, "#1f2937"),
            })
            op_id += 1

        beat_num += 1
        beats.append({
            "beat_number": beat_num,
            "title": f"Step {beat_num}",
            "section_type": line_section,
            "narration": line[:120],
            "ops": ops,
            "pause_after": beat_num % 3 == 0 or line_section in ["definition", "formula"],
            "math_validated": has_math,
        })

        y_offset += 50
        if y_offset > 800:  # Reset canvas if too far
            y_offset = 100
            ops.append({
                "op": "clear_board",
                "id": f"p{page_num}_clear_{op_id}",
                "x": 0,
                "y": 0,
            })
            op_id += 1

    return beats


def generate_act_from_chunk(
    chunk: dict[str, Any],
    chunk_index: int,
) -> dict[str, Any]:
    """Convert a single document chunk into an Act with beats.

    Args:
        chunk: {heading, text, page, source_file}
        chunk_index: Position in document

    Returns:
        Act: {act_number, title, beats, page, source_file}
    """
    heading = chunk.get("heading", f"Section {chunk_index}")
    text = chunk.get("text", "")
    page_num = chunk.get("page", chunk_index + 1)
    source = chunk.get("source_file", "unknown")

    beats = generate_beats_from_text(text, page_num, chunk_index)

    return {
        "act_number": chunk_index + 1,
        "title": heading,
        "beats": beats,
        "page": page_num,
        "source_file": source,
        "total_beats": len(beats),
    }


def generate_acts_from_chunks(
    chunks: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Convert document chunks into a sequence of Acts.

    Returns list of Acts, each ready for board streaming.
    """
    return [generate_act_from_chunk(chunk, idx) for idx, chunk in enumerate(chunks)]


def generate_default_curriculum_acts() -> list[dict[str, Any]]:
    """Generate gorgeous default curriculum acts for Calculus & Linear Algebra.

    Used as fallback when no PDF is uploaded—provides immediate, engaging
    whiteboard content with step-by-step LaTeX formulas and board operations.
    """
    acts = []

    # Act 1: Derivatives Introduction
    acts.append({
        "act_number": 1,
        "title": "Derivative Fundamentals",
        "page": 1,
        "source_file": "default_curriculum",
        "beats": [
            {
                "beat_number": 1,
                "title": "What is a Derivative?",
                "section_type": "definition",
                "narration": "A derivative measures the rate of change of a function at any point. It's the slope of the tangent line.",
                "ops": [
                    {
                        "op": "write",
                        "id": "default_deriv_title_1",
                        "x": 150,
                        "y": 80,
                        "text": "Derivative = Rate of Change",
                        "size": 24,
                        "color": "#1e40af",
                    }
                ],
                "pause_after": True,
                "math_validated": False,
            },
            {
                "beat_number": 2,
                "title": "Limit Definition",
                "section_type": "formula",
                "narration": "The formal definition uses a limit. Here's the core formula.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_deriv_limit_def",
                        "x": 150,
                        "y": 150,
                        "latex": r"\frac{d}{dx}f(x) = \lim_{h \to 0} \frac{f(x+h) - f(x)}{h}",
                        "size": 22,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
            {
                "beat_number": 3,
                "title": "Power Rule",
                "section_type": "formula",
                "narration": "For polynomial functions, use the power rule—it's much faster.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_deriv_power_rule",
                        "x": 150,
                        "y": 220,
                        "latex": r"\frac{d}{dx}x^n = nx^{n-1}",
                        "size": 22,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
            {
                "beat_number": 4,
                "title": "Product Rule",
                "section_type": "formula",
                "narration": "When differentiating a product of two functions, use this rule.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_deriv_product_rule",
                        "x": 150,
                        "y": 290,
                        "latex": r"\frac{d}{dx}(u \cdot v) = u'v + uv'",
                        "size": 22,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
        ],
        "total_beats": 4,
    })

    # Act 2: Integration Basics
    acts.append({
        "act_number": 2,
        "title": "Integration & Antiderivatives",
        "page": 1,
        "source_file": "default_curriculum",
        "beats": [
            {
                "beat_number": 1,
                "title": "What is Integration?",
                "section_type": "definition",
                "narration": "Integration is the reverse of differentiation. It finds the area under a curve.",
                "ops": [
                    {
                        "op": "write",
                        "id": "default_int_title_1",
                        "x": 150,
                        "y": 80,
                        "text": "Integration = Antiderivative + Area",
                        "size": 24,
                        "color": "#059669",
                    }
                ],
                "pause_after": True,
                "math_validated": False,
            },
            {
                "beat_number": 2,
                "title": "Indefinite Integral",
                "section_type": "formula",
                "narration": "The indefinite integral adds a constant C (the constant of integration).",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_int_indefinite",
                        "x": 150,
                        "y": 150,
                        "latex": r"\int f(x) \, dx = F(x) + C",
                        "size": 22,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
            {
                "beat_number": 3,
                "title": "Power Rule for Integration",
                "section_type": "formula",
                "narration": "Similar to differentiation, but add 1 to the exponent and divide.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_int_power_rule",
                        "x": 150,
                        "y": 220,
                        "latex": r"\int x^n \, dx = \frac{x^{n+1}}{n+1} + C \quad (n \neq -1)",
                        "size": 20,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
            {
                "beat_number": 4,
                "title": "Fundamental Theorem",
                "section_type": "formula",
                "narration": "The Fundamental Theorem of Calculus connects definite integrals to antiderivatives.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_int_ftc",
                        "x": 150,
                        "y": 290,
                        "latex": r"\int_a^b f(x) \, dx = F(b) - F(a)",
                        "size": 22,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
        ],
        "total_beats": 4,
    })

    # Act 3: Linear Algebra - Matrices
    acts.append({
        "act_number": 3,
        "title": "Matrices & Determinants",
        "page": 1,
        "source_file": "default_curriculum",
        "beats": [
            {
                "beat_number": 1,
                "title": "Introduction to Matrices",
                "section_type": "definition",
                "narration": "A matrix is a rectangular array of numbers. Matrices are fundamental to linear algebra.",
                "ops": [
                    {
                        "op": "write",
                        "id": "default_matrix_title_1",
                        "x": 150,
                        "y": 80,
                        "text": "Matrix = Array of Numbers",
                        "size": 24,
                        "color": "#0891b2",
                    }
                ],
                "pause_after": True,
                "math_validated": False,
            },
            {
                "beat_number": 2,
                "title": "2x2 Matrix Example",
                "section_type": "formula",
                "narration": "Here's a simple 2-by-2 matrix with variables a, b, c, d.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_matrix_2x2",
                        "x": 150,
                        "y": 150,
                        "latex": r"A = \begin{bmatrix} a & b \\ c & d \end{bmatrix}",
                        "size": 22,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
            {
                "beat_number": 3,
                "title": "Determinant",
                "section_type": "formula",
                "narration": "The determinant of a 2x2 matrix is computed as ad minus bc.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_matrix_det",
                        "x": 150,
                        "y": 220,
                        "latex": r"\det(A) = ad - bc",
                        "size": 22,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
            {
                "beat_number": 4,
                "title": "Matrix Inverse",
                "section_type": "formula",
                "narration": "If the determinant is nonzero, we can find the inverse matrix.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_matrix_inverse",
                        "x": 150,
                        "y": 290,
                        "latex": r"A^{-1} = \frac{1}{\det(A)} \begin{bmatrix} d & -b \\ -c & a \end{bmatrix}",
                        "size": 20,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
        ],
        "total_beats": 4,
    })

    # Act 4: CGPA & Academic Calculations
    acts.append({
        "act_number": 4,
        "title": "CGPA & Academic Performance",
        "page": 1,
        "source_file": "default_curriculum",
        "beats": [
            {
                "beat_number": 1,
                "title": "What is CGPA?",
                "section_type": "definition",
                "narration": "Cumulative Grade Point Average (CGPA) measures your overall academic performance across all semesters.",
                "ops": [
                    {
                        "op": "write",
                        "id": "default_cgpa_title_1",
                        "x": 150,
                        "y": 80,
                        "text": "CGPA = Weighted Average of Grade Points",
                        "size": 24,
                        "color": "#f59e0b",
                    }
                ],
                "pause_after": True,
                "math_validated": False,
            },
            {
                "beat_number": 2,
                "title": "CGPA Formula",
                "section_type": "formula",
                "narration": "Here is the exact mathematical formula for calculating CGPA using credits and grade points.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_cgpa_formula",
                        "x": 150,
                        "y": 150,
                        "latex": r"\text{CGPA} = \frac{\sum_{i=1}^{n} (G_i \cdot C_i)}{\sum_{i=1}^{n} C_i}",
                        "size": 22,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
            {
                "beat_number": 3,
                "title": "Grade Point Scale",
                "section_type": "table",
                "narration": "Each letter grade corresponds to specific grade points (e.g., A = 10, B = 9, C = 8).",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_cgpa_scale",
                        "x": 150,
                        "y": 220,
                        "latex": r"\text{Scale:} \quad \text{A} = 10, \; \text{B} = 9, \; \text{C} = 8, \; \text{D} = 7, \; \text{F} = 0",
                        "size": 18,
                        "color": "#06b6d4",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
            {
                "beat_number": 4,
                "title": "Semester GPA vs CGPA",
                "section_type": "formula",
                "narration": "Semester GPA is calculated for a single term, whereas CGPA combines all completed semesters.",
                "ops": [
                    {
                        "op": "latex",
                        "id": "default_sgpa_vs_cgpa",
                        "x": 150,
                        "y": 290,
                        "latex": r"\text{SGPA} = \frac{\sum \text{Earned Points}}{\sum \text{Semester Credits}}, \quad \text{CGPA} = \frac{\sum \text{All SGPA} \cdot \text{Credits}}{\sum \text{Total Credits}}",
                        "size": 16,
                        "color": "#7c3aed",
                    }
                ],
                "pause_after": True,
                "math_validated": True,
            },
        ],
        "total_beats": 4,
    })

    return acts

