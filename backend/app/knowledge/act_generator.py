"""Generate step-by-step Acts from PDF/text with progressive board beats and narration."""

import re
from typing import Any

from app.concepts.latex_validator import validate_latex_expression


def generate_beats_from_text(
    text: str,
    page_num: int,
    chunk_index: int,
) -> list[dict[str, Any]]:
    """Split text into progressive board beats with operations and narration.

    Returns list of beats: each has {ops, narration, pause_after, math_validated}.
    Beats unfold step-by-step: title → overview → content → formulas → summary.
    """
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    if not lines:
        return []

    beats: list[dict[str, Any]] = []
    y_offset = 100
    op_id = 0

    # Beat 1: Title/Overview
    overview = " ".join(lines[:2]) if len(lines) >= 2 else lines[0]
    beats.append({
        "beat_number": 1,
        "narration": f"Let's explore: {overview}",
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

    # Beat 2+: Content lines with math detection
    for i, line in enumerate(lines[2:], start=2):
        if not line:
            continue

        ops = []
        has_math = "$" in line or "\\(" in line or "\\[" in line

        # Detect and validate math expressions
        if has_math:
            math_exprs = re.findall(r"\$([^\$]+)\$|\\\(([^\)]+)\\\)|\\\[([^\]]+)\\\]", line)
            for expr_match in math_exprs:
                expr_str = expr_match[0] or expr_match[1] or expr_match[2]
                if expr_str:
                    validation = validate_latex_expression(expr_str)
                    if validation["valid"]:
                        # Render as LaTeX on board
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

        # Fallback: write plain text if no math or math validation failed
        if not ops:
            ops.append({
                "op": "write",
                "id": f"p{page_num}_line_{op_id}",
                "x": 100,
                "y": y_offset,
                "text": line[:80],
                "size": 16,
                "color": "#1f2937",
            })
            op_id += 1

        beats.append({
            "beat_number": i,
            "narration": line[:100],
            "ops": ops,
            "pause_after": i % 3 == 0,  # Pause every 3rd line
            "math_validated": has_math,
        })

        y_offset += 50
        if y_offset > 1000:  # Reset if too far down
            y_offset = 100
            ops.append({"op": "clear_board", "id": f"p{page_num}_clear_{op_id}"})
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
