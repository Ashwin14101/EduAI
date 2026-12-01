"""FastAPI routes for Math-Verify, Jailed Python Runner, StudentBandit + BKT Practice, and Deterministic Plot Generation."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from backend.app.memory.bandit import StudentBandit
from backend.app.memory.bkt import apply_forgetting_decay, update_bkt_mastery
from backend.app.problems.template_registry import TemplateRegistry
from backend.app.sandboxes.plot_generator import (
    generate_derivative_plot,
    generate_function_plot,
    generate_vector_field_plot,
)
from backend.app.sandboxes.python_runner import run_jailed_python
from backend.app.sandboxes.transition_verifier import verify_math_step

router = APIRouter()

_REGISTRY = TemplateRegistry()
_BANDITS: dict[str, StudentBandit] = {}
_BKT_SCORES: dict[tuple[str, str], float] = {}


def _get_bandit(student_id: str) -> StudentBandit:
    template_ids = [t.id for t in _REGISTRY.list_all()] or ["linear_equation_1"]
    if student_id not in _BANDITS:
        _BANDITS[student_id] = StudentBandit(student_id=student_id, template_ids=template_ids)
    return _BANDITS[student_id]


class MathVerifyRequest(BaseModel):
    """Payload for isolated symbolic equivalence or derivative check."""

    student_latex: str
    expected_latex: str
    mode: str = Field(default="equivalence", description="equivalence | derivative")
    var: str = Field(default="x")
    hint_level: int = Field(default=1, ge=1, le=3)


class PythonRunRequest(BaseModel):
    """Payload for jailed Python subprocess execution."""

    code: str


class PlotGenerateRequest(BaseModel):
    """Payload for generating verified deterministic STEM plots."""

    equation_latex: str = Field(..., description="LaTeX expression to plot")
    plot_type: str = Field(default="function", description="function | derivative | vector_field")
    x_min: float = -5.0
    x_max: float = 5.0
    y_min: float = -3.0
    y_max: float = 3.0
    var: str = Field(default="x")


class BanditAttemptRequest(BaseModel):
    """Record a student attempt updating both StudentBandit and 4-param BKT."""

    student_id: str = "student-101"
    template_id: str
    success: bool
    hours_since_last: float = Field(default=0.0, ge=0.0)


@router.post("/verify-math")
async def verify_math_endpoint(body: MathVerifyRequest) -> dict[str, Any]:
    """Run Math-Verify / SymPy check + return 3-level Socratic help ladder on mismatch."""
    return verify_math_step(
        student_latex=body.student_latex,
        expected_latex=body.expected_latex,
        mode=body.mode,
        var=body.var,
        hint_level=body.hint_level,
    )


@router.post("/run-python")
async def run_python_endpoint(body: PythonRunRequest) -> dict[str, Any]:
    """Run AST-validated Python code inside an isolated subprocess."""
    return run_jailed_python(body.code)


@router.post("/generate-plot")
async def generate_plot_endpoint(body: PlotGenerateRequest) -> dict[str, Any]:
    """Generate a verified deterministic STEM plot with provenance metadata."""
    if body.plot_type == "derivative":
        return generate_derivative_plot(
            body.equation_latex,
            x_range=(body.x_min, body.x_max),
            var=body.var,
        )
    elif body.plot_type == "vector_field":
        # For vector field, assume equation_latex is comma-separated (e.g. "y, -x")
        parts = body.equation_latex.split(",")
        fx = parts[0].strip() if len(parts) > 0 else "y"
        fy = parts[1].strip() if len(parts) > 1 else "-x"
        return generate_vector_field_plot(
            fx, fy,
            x_range=(body.x_min, body.x_max),
            y_range=(body.y_min, body.y_max),
        )
    else:
        return generate_function_plot(
            body.equation_latex,
            x_range=(body.x_min, body.x_max),
            var=body.var,
        )


@router.get("/templates")
async def list_problem_templates(topic: str | None = Query(default=None)) -> dict[str, Any]:
    """List curated problem templates, optionally filtered by topic tag."""
    all_tpls = _REGISTRY.list_all()
    if topic and topic.lower() != "all":
        t_low = topic.lower()
        all_tpls = [t for t in all_tpls if any(t_low in tag.lower() for tag in t.tags)]
    return {
        "count": len(all_tpls),
        "templates": [
            {"id": t.id, "name": t.name, "difficulty": t.difficulty, "tags": t.tags}
            for t in all_tpls
        ],
    }


@router.get("/bandit/next")
async def get_next_bandit_problem(
    student_id: str = Query(default="student-101"),
    topic: str | None = Query(default=None),
) -> dict[str, Any]:
    """Pick next adaptive problem via Thompson Sampling + Jinja template rendering."""
    bandit = _get_bandit(student_id)
    tpl = None
    if topic and topic.lower() != "all":
        t_low = topic.lower().strip()
        t_norm = t_low.rstrip("s") if len(t_low) > 2 else t_low
        matching = [
            t
            for t in _REGISTRY.list_all()
            if any(t_low in tag.lower() or t_norm in tag.lower() for tag in t.tags)
        ]
        if matching:
            import random
            tpl = random.choice(matching)

    selected = bandit.select_next_problem()
    template_id = tpl.id if tpl else (str(selected["template_id"]) if selected else "linear_equation_1")
    if tpl is None:
        tpl = _REGISTRY.get(template_id)

    if tpl is None:
        return {
            "template_id": template_id,
            "name": "Linear Equation",
            "prompt": "Solve for x: 2x + 3 = 11",
            "difficulty": "easy",
            "answer_latex": "4",
            "verify_mode": "equivalence",
            "bkt_mastery": _BKT_SCORES.get((student_id, template_id), 0.25),
            "mastery_summary": bandit.get_mastery_summary(),
        }

    rendered = _REGISTRY.render(tpl.id)
    tags_low = {tg.lower() for tg in tpl.tags}
    if "derivative" in tags_low:
        verify_mode = "derivative"
        expected = str(tpl.context.get("base_expr", tpl.context.get("answer_latex", "")))
    elif "integral" in tags_low:
        verify_mode = "integral"
        expected = str(tpl.context.get("base_expr", tpl.context.get("answer_latex", "")))
    elif "vector" in tags_low or "vectors" in tags_low:
        verify_mode = "vector"
        expected = str(tpl.context.get("answer_latex", ""))
    else:
        verify_mode = "equivalence"
        expected = str(tpl.context.get("answer_latex", "4"))

    return {
        "template_id": tpl.id,
        "name": tpl.name,
        "prompt": rendered,
        "difficulty": tpl.difficulty,
        "answer_latex": expected,
        "verify_mode": verify_mode,
        "bkt_mastery": _BKT_SCORES.get((student_id, tpl.id), 0.25),
        "mastery_summary": bandit.get_mastery_summary(),
    }


@router.post("/bandit/attempt")
async def record_bandit_attempt(body: BanditAttemptRequest) -> dict[str, Any]:
    """Update Thompson Bandit arm and 4-param BKT mastery with optional decay."""
    bandit = _get_bandit(body.student_id)
    bandit.record_attempt(body.template_id, body.success)

    key = (body.student_id, body.template_id)
    prior = _BKT_SCORES.get(key, 0.25)
    if body.hours_since_last > 0:
        prior = apply_forgetting_decay(prior, body.hours_since_last)
    updated_bkt = update_bkt_mastery(prior, body.success)
    _BKT_SCORES[key] = updated_bkt

    return {
        "template_id": body.template_id,
        "success": body.success,
        "bkt_mastery": updated_bkt,
        "mastery_summary": bandit.get_mastery_summary(),
    }
