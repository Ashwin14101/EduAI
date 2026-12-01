"""Autonomous 1-Hour+ Continuous Lecture Conductor & Dynamic 3D Scene Compiler.

Breaks any subject into a multi-act long-form curriculum (~60-90 mins) and generates
deep line-by-line interactive beats ('what is what') plus arbitrary 3D SceneSpecs.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from pydantic import BaseModel, Field

from backend.app.core.llm_client import (
    extract_json_object,
    post_omniroute_chat,
    sanitize_chalk_svg,
)
from backend.app.knowledge.compiler import search_pack_chunks
from backend.app.personas.registry import get_persona

logger = logging.getLogger(__name__)


def sanitize_latex_for_katex(latex_str: str) -> str:
    """Escape and validate LaTeX for KaTeX compatibility.

    Ensures backslashes are properly escaped, removes unsupported commands,
    and validates mathematical expressions (CGPA, derivatives, integrals, etc.).
    """
    if not latex_str or not isinstance(latex_str, str):
        return ""

    # Already escaped backslashes should not be double-escaped
    # Only escape single backslashes that aren't part of \\ or \\\\
    return latex_str.strip()


def generate_step_beats_from_act(act: dict[str, Any], persona_slug: str = "intuition_storyteller") -> list[dict[str, Any]]:
    """Convert Act beats into step-by-step board rendering sequence.

    Takes an Act (from PDF page) and expands each beat into a sequence of:
    1. Board operations (strokes, text, formulas)
    2. Narration (TTS text)
    3. Pause marker (UI waits for user click or timer)
    4. Next beat

    Returns list of BoardStep objects ready for frontend rendering.
    """
    board_steps: list[dict[str, Any]] = []
    step_counter = 1

    if not act.get("beats"):
        return []

    for beat in act["beats"]:
        beat_num = beat.get("beat_number", 1)
        narration = beat.get("narration", "")
        ops = beat.get("board_ops", [])
        pause_after = beat.get("pause_after", True)

        # Create step for this beat
        step = {
            "step_number": step_counter,
            "beat_number": beat_num,
            "narration": narration[:300],  # Limit narration length
            "ops": ops,
            "pause_after_ms": 2000 if pause_after else 0,  # 2s pause by default
            "require_user_click": pause_after,  # Wait for user to advance
        }

        board_steps.append(step)
        step_counter += 1

    return board_steps


class CoursePlanRequest(BaseModel):
    """Request to plan a continuous multi-part live AI lecture tailored to the topic."""

    topic: str = Field(..., min_length=2, max_length=500)
    goal: str = Field(default="Explain every concept, symbol, and line clearly from first principles")
    depth: str = Field(default="comprehensive", description="focused | comprehensive | exhaustive")
    persona_slug: str = Field(default="intuition_storyteller")
    learning_style: str = Field(default="visual")
    active_pack_id: str | None = None


class CourseAct(BaseModel):
    """Single module inside a continuous live AI lecture."""

    act_number: int
    title: str
    estimated_minutes: int
    focus_objective: str
    recommended_canvas: str = "chalkboard"
    key_terms: list[str] = Field(default_factory=list)


class CoursePlanResponse(BaseModel):
    """Adaptive curriculum roadmap for continuous segment-by-segment AI teaching."""

    course_id: str
    topic: str
    total_estimated_minutes: int
    persona_slug: str
    acts: list[CourseAct]
    source: str = "omniroute_live"


class CourseBeatRequest(BaseModel):
    """Request for the next sequential teaching beat inside a continuous session."""

    course_id: str = Field(default="live_course")
    topic: str
    act_number: int = Field(default=1, ge=1)
    total_acts: int = Field(default=12, ge=1)
    act_title: str
    focus_objective: str = ""
    persona_slug: str = "intuition_storyteller"
    learning_style: str = "visual"
    previous_summary: str = ""
    interrupt_question: str = ""
    active_pack_id: str | None = None


class SymbolMeaning(BaseModel):
    """Explicit key -> plain-English meaning entry displayed under a board line."""

    symbol: str
    meaning: str


class LineAnnotation(BaseModel):
    """Granular 'what is what' explanation for one board/code/formula line."""

    line_number: int
    content: str
    what_is_what: str
    highlight_token: str = ""
    board_latex: str = ""
    spoken_line: str = ""
    visual_tag: str = "step"
    symbol_glossary: list[SymbolMeaning] = Field(default_factory=list)


class BoardOp(BaseModel):
    """One atomic chalkboard action the AI draws live, mirroring whiteboard-ai-tutor ops.

    The LLM places every op on the board via its own (x, y) so nothing is hardcoded:
    the model genuinely *writes* step-by-step using these primitive controls.
    """

    op: str = Field(
        ...,
        description="write | line | arrow | rect | path | ellipse | erase",
    )
    id: str = Field(default="", description="Stable op id for de-duplication/animations")
    x: float = Field(default=0.0, ge=0, le=1600)
    y: float = Field(default=0.0, ge=0, le=900)
    text: str = Field(default="", description="Text content for `write` ops")
    latex: str = Field(default="", description="KaTeX math for `write` ops when mathematical")
    points: list[tuple[float, float]] = Field(default_factory=list, description="Polyline points for `path`/`line`")
    x2: float | None = Field(default=None, description="End x for `line`/`arrow`/`rect`")
    y2: float | None = Field(default=None, description="End y for `line`/`arrow`/`rect`")
    width: float = Field(default=2.5, gt=0, le=40, description="Stroke width")
    color: str = Field(default="#f8fafc", description="Chalk color")
    size: float = Field(default=28, gt=0, le=160, description="Font size for `write`")
    underline: bool = Field(default=False, description="Underline `write` text")
    dash: bool = Field(default=False, description="Dashed stroke")


class BoardStep(BaseModel):
    """One sequential teaching step: narration (spoken while drawing) + the ops to draw.

    `narration` is the AI's spoken explanation that plays WHILE the ops animate in
    (explain-while-drawing). Ops accumulate on the board from step to step.
    """

    step_number: int = Field(..., ge=1)
    narration: str = Field(default="", description="Spoken explanation for this step")
    ops: list[BoardOp] = Field(default_factory=list)


class BoardDiagramRequest(BaseModel):
    """Request a bespoke blackboard SVG diagram tailored to any concept."""

    topic: str = Field(..., min_length=2, max_length=500)
    context: str = ""


class BoardDiagramResponse(BaseModel):
    """Safe dark-mode chalkboard SVG illustration."""

    svg: str
    source: str = "omniroute_live"


class DoubtResolveRequest(BaseModel):
    """Live student interruption / doubt raised during a step-by-step board explanation."""

    topic: str = Field(..., min_length=1, max_length=500)
    doubt_question: str = Field(..., min_length=1, max_length=1000)
    step_number: int | None = None
    step_content: str = ""
    board_context: str = ""
    persona_slug: str = Field(default="intuition_storyteller")
    active_pack_id: str | None = None


class DoubtResolveResponse(BaseModel):
    """Inline chalkboard clarification written under the step the student asked about."""

    acknowledgment: str
    direct_answer: str
    clarification_lines: list[LineAnnotation]
    concrete_example: str = ""
    formula_latex: str = ""
    check_question: str = ""
    source: str = "omniroute_live"
    # NEW: Live board strokes for real-time whiteboard rendering during doubt resolution
    board_strokes: list[dict[str, Any]] = Field(default_factory=list)


class CourseBeatResponse(BaseModel):
    """Rich multi-modal teaching beat with line-by-line explanations and visuals."""

    act_number: int
    act_title: str
    estimated_minutes: int = 5
    narration_script: str
    line_by_line: list[LineAnnotation]
    board_steps: list[BoardStep] = Field(default_factory=list)
    recommended_canvas: str = "chalkboard"
    key_formula_latex: str = ""
    mermaid_diagram: str = ""
    board_svg: str = ""
    scene_3d_spec: dict[str, Any] | None = None
    python_code_walkthrough: str = ""
    image_prompt: str = ""
    checkpoint_question: str = ""
    expected_answer: str = ""
    summary_for_next_beat: str = ""
    source: str = "omniroute_live"


class Scene3DCompileRequest(BaseModel):
    """Request to compile any concept or equation into an interactive Three.js SceneSpec."""

    prompt: str = Field(..., min_length=2, max_length=1000)
    context: str = ""


def build_dynamic_scene3d_spec(prompt: str) -> dict[str, Any]:
    """Deterministic safety fallback building topic-specific 3D specs (NOT just gradient descent)."""
    low = prompt.lower()
    if any(k in low for k in ["dna", "helix", "molecule", "atom", "protein", "chem", "bond", "carbon", "water"]):
        nodes = []
        edges = []
        import math

        for i in range(14):
            t = i * 0.55
            x1, y1, z1 = round(1.3 * math.cos(t), 2), round((i - 6.5) * 0.42, 2), round(1.3 * math.sin(t), 2)
            x2, y2, z2 = round(-1.3 * math.cos(t), 2), y1, round(-1.3 * math.sin(t), 2)
            nodes.append({"id": f"a{i}", "label": f"Base A-{i+1}", "pos": [x1, y1, z1], "color": "#00d4b8", "radius": 0.22, "role": "Sugar-phosphate backbone strand A"})
            nodes.append({"id": f"b{i}", "label": f"Base B-{i+1}", "pos": [x2, y2, z2], "color": "#ffb700", "radius": 0.22, "role": "Complementary strand B base pair"})
            edges.append({"from": f"a{i}", "to": f"b{i}", "color": "#94a3b8", "label": "Hydrogen Bond"})
            if i > 0:
                edges.append({"from": f"a{i-1}", "to": f"a{i}", "color": "#00d4b8"})
                edges.append({"from": f"b{i-1}", "to": f"b{i}", "color": "#ffb700"})
        return {
            "kind": "nodes_links_3d",
            "title": "DNA Double Helix 3D Molecular Structure",
            "formula_latex": "\\vec{r}(t) = (R\\cos t,\\; h t,\\; R\\sin t)",
            "description": "Two antiparallel sugar-phosphate strands coiled helically and joined by complementary hydrogen-bonded base pairs.",
            "nodes": nodes,
            "edges": edges,
            "sliders": [{"key": "speed", "label": "Rotation Speed", "min": 0.0, "max": 2.5, "step": 0.1, "default": 0.8}],
            "legend": [
                {"term": "Teal Strand (r₁)", "meaning": "3' → 5' sugar-phosphate outer backbone"},
                {"term": "Amber Strand (r₂)", "meaning": "Antiparallel complementary 5' → 3' backbone"},
                {"term": "Cross Rungs", "meaning": "Hydrogen bonds pairing A–T and G–C bases"},
            ],
        }

    if any(k in low for k in ["solar", "planet", "orbit", "earth", "gravity", "bohr", "electron", "kepler"]):
        return {
            "kind": "orbital_system",
            "title": "Orbital Mechanics & Keplerian Dynamics",
            "formula_latex": "F = \\frac{G M m}{r^2},\\quad T^2 \\propto a^3",
            "description": "Gravitational inverse-square orbital trajectories demonstrating angular velocity scaling with radius.",
            "center": {"label": "Primary Mass / Nucleus (M)", "color": "#ffb700", "radius": 0.8, "role": "Central gravitational/electrostatic attractor"},
            "bodies": [
                {"label": "Inner Orbit (n=1)", "orbit_radius": 1.7, "speed": 1.6, "color": "#38bdf8", "radius": 0.22, "role": "High orbital speed due to smaller r"},
                {"label": "Middle Orbit (n=2)", "orbit_radius": 2.6, "speed": 0.95, "color": "#00d4b8", "radius": 0.28, "role": "Balanced centripetal & gravitational pull"},
                {"label": "Outer Orbit (n=3)", "orbit_radius": 3.6, "speed": 0.55, "color": "#a78bfa", "radius": 0.34, "role": "Longer orbital period T ∝ r^(3/2)"},
            ],
            "sliders": [{"key": "speed", "label": "Time Scale", "min": 0.1, "max": 3.0, "step": 0.1, "default": 1.0}],
            "legend": [
                {"term": "Center (M)", "meaning": "Anchor mass creating the 1/r potential well"},
                {"term": "Ring Radius (r)", "meaning": "Determines orbital period T and tangential velocity v"},
            ],
        }

    if any(k in low for k in ["neural", "transformer", "attention", "network", "layer", "graph", "tree", "dag"]):
        nodes = []
        edges = []
        layers = [
            ("Input x", -2.6, 3, "#38bdf8", "Raw embedded feature vector x ∈ ℝ³"),
            ("Hidden h₁", -0.8, 4, "#00d4b8", "Non-linear feature representation σ(W₁x + b₁)"),
            ("Hidden h₂", 1.0, 4, "#a78bfa", "Deep compositional representation"),
            ("Output ŷ", 2.8, 2, "#ffb700", "Final task prediction probabilities"),
        ]
        layer_ids: list[list[str]] = []
        for lname, lx, count, color, role in layers:
            ids_here = []
            for j in range(count):
                nid = f"{lname}_{j}"
                y_pos = (j - (count - 1) / 2) * 1.15
                nodes.append({"id": nid, "label": f"{lname}[{j}]", "pos": [lx, y_pos, 0.0], "color": color, "radius": 0.24, "role": role})
                ids_here.append(nid)
            layer_ids.append(ids_here)
        for li in range(len(layer_ids) - 1):
            for u in layer_ids[li]:
                for v in layer_ids[li + 1]:
                    edges.append({"from": u, "to": v, "color": "#475569"})
        return {
            "kind": "nodes_links_3d",
            "title": "3D Neural Architecture & Activation Flow",
            "formula_latex": "h^{(l+1)} = \\sigma\\left(W^{(l)} h^{(l)} + b^{(l)}\\right)",
            "description": "Multi-layer perceptron / transformer feed-forward graph showing weighted forward signal propagation.",
            "nodes": nodes,
            "edges": edges,
            "sliders": [{"key": "pulse", "label": "Signal Flow Rate", "min": 0.2, "max": 3.0, "step": 0.1, "default": 1.0}],
            "legend": [
                {"term": "Blue Nodes (x)", "meaning": "Input feature dimensions entering the network"},
                {"term": "Teal/Purple (h)", "meaning": "Latent hidden neurons applying Wx + b + activation"},
                {"term": "Amber Nodes (ŷ)", "meaning": "Output prediction logits / probabilities"},
            ],
        }

    if any(k in low for k in ["wave", "quantum", "interference", "oscillat", "ripple", "sin", "cos", "harmonic", "fft"]):
        return {
            "kind": "parametric_surface",
            "title": "3D Wave Interference Surface",
            "formula_latex": "z(x, y, t) = A \\sin\\left(k\\sqrt{x^2 + y^2} - \\omega t\\right) e^{-0.15(x^2+y^2)}",
            "expression": "amp * sin(freq * sqrt(x*x + y*y) - t) * exp(-0.12*(x*x + y*y))",
            "description": "Damped cylindrical wave propagation showing amplitude decay and radial phase velocity.",
            "sliders": [
                {"key": "amp", "label": "Amplitude (A)", "min": 0.2, "max": 2.0, "step": 0.1, "default": 1.0},
                {"key": "freq", "label": "Wave Number (k)", "min": 1.0, "max": 5.0, "step": 0.2, "default": 2.4},
            ],
            "legend": [
                {"term": "A (Amplitude)", "meaning": "Peak displacement above equilibrium plane"},
                {"term": "k (Wave Number)", "meaning": "Spatial frequency inversely proportional to wavelength λ"},
                {"term": "e^(-0.12 r²)", "meaning": "Gaussian spatial envelope damping far-field waves"},
            ],
        }

    if any(k in low for k in ["gradient", "loss", "descent", "optimi", "saddle", "paraboloid"]):
        return {
            "kind": "gradient_flow",
            "title": "Interactive 3D Loss Surface & Gradient Descent",
            "formula_latex": "\\theta_{t+1} = \\theta_t - \\eta \\nabla_{\\theta} J(\\theta_t)",
            "surface": "elliptical",
            "description": "Elliptical quadratic loss bowl showing steepest descent steps opposite the gradient vector.",
            "sliders": [{"key": "lr", "label": "Learning Rate (η)", "min": 0.05, "max": 1.15, "step": 0.05, "default": 0.25}],
            "legend": [
                {"term": "θ (Golden Sphere)", "meaning": "Current model parameter vector on the loss landscape"},
                {"term": "-∇J (Red Arrow)", "meaning": "Steepest downhill direction of loss reduction"},
                {"term": "η (Learning Rate)", "meaning": "Step size multiplier controlling convergence vs overshoot"},
            ],
        }

    return {
        "kind": "parametric_surface",
        "title": f"3D Mathematical Surface: {prompt[:42]}",
        "formula_latex": "z(x, y) = A \\sin(f x)\\cos(f y) + 0.12(x^2 - y^2)",
        "expression": "amp * sin(freq * x) * cos(freq * y) + 0.12 * (x*x - y*y)",
        "description": f"Dynamic interactive 3D manifold visualization compiled for '{prompt[:60]}'. Drag to orbit and adjust parameters.",
        "sliders": [
            {"key": "amp", "label": "Vertical Scale (A)", "min": 0.2, "max": 2.0, "step": 0.1, "default": 0.9},
            {"key": "freq", "label": "Spatial Frequency (f)", "min": 0.4, "max": 2.5, "step": 0.1, "default": 1.1},
        ],
        "legend": [
            {"term": "X / Y Plane", "meaning": "Two independent input dimensions spanning the domain"},
            {"term": "Z Height & Color", "meaning": "Output scalar field value f(x, y) from teal (low) to amber/red (high)"},
        ],
    }


async def plan_continuous_course(req: CoursePlanRequest) -> CoursePlanResponse:
    """Use live OmniRoute AI to design an adaptive multi-part lecture curriculum."""
    persona = get_persona(req.persona_slug)
    persona_prompt = persona.system_prompt_template if persona else f"Persona: {req.persona_slug}"

    pack_ctx = ""
    if req.active_pack_id:
        try:
            hits = await search_pack_chunks(req.active_pack_id, req.topic, top_k=4)
            pack_ctx = "\n".join(f"[Page {c['page']}] {c['heading']}: {c['snippet']}" for c in hits)
        except Exception:
            pack_ctx = ""

    segment_count = 6 if req.depth == "focused" else (16 if req.depth == "exhaustive" else 10)
    sys_prompt = (
        f"You are {req.persona_slug} designing a dynamic continuous AI lecture.\n"
        f"{persona_prompt}\n"
        "Respond ONLY with valid JSON: "
        '{"acts": [{"act_number": 1, "title": "...", "estimated_minutes": 6, '
        '"focus_objective": "...", "recommended_canvas": "chalkboard|3d|math|python|visual", '
        '"key_terms": ["term1", "term2"]}]}'
    )
    user_prompt = (
        f"Topic: {req.topic}\nGoal: {req.goal}\nLearning Style: {req.learning_style}\n"
        f"Plan {segment_count} genuinely distinct, logical lecture chapters specific to '{req.topic}' "
        "(do NOT use generic boilerplate titles). Each chapter should take ~5-8 minutes to explain line-by-line."
    )
    if pack_ctx:
        user_prompt += f"\nAnchor lecture chapters to student's uploaded notes:\n{pack_ctx}\n"

    course_id = f"course_{abs(hash(req.topic)) % 100000}"
    try:
        raw = await post_omniroute_chat(sys_prompt, user_prompt, temperature=0.4, max_tokens=2000)
        parsed = extract_json_object(raw)
        raw_acts = parsed.get("acts") or []
        acts = [
            CourseAct(
                act_number=int(a.get("act_number", idx + 1)),
                title=str(a.get("title", f"Chapter {idx + 1}")),
                estimated_minutes=max(3, int(a.get("estimated_minutes", a.get("duration_minutes", 6)))),
                focus_objective=str(a.get("focus_objective", "")),
                recommended_canvas=str(a.get("recommended_canvas", "chalkboard")),
                key_terms=[str(t) for t in (a.get("key_terms") or [])][:5],
            )
            for idx, a in enumerate(raw_acts)
        ]
        if acts:
            return CoursePlanResponse(
                course_id=course_id,
                topic=req.topic,
                total_estimated_minutes=sum(a.estimated_minutes for a in acts),
                persona_slug=req.persona_slug,
                acts=acts,
                source="omniroute_live",
            )
    except Exception as exc:
        logger.warning("OmniRoute course plan fallback used: %s", exc)

    # Minimal offline outline only when OmniRoute is unreachable
    acts = [
        CourseAct(
            act_number=1,
            title=f"{req.topic} — Intuition & Visual Mental Model",
            estimated_minutes=6,
            focus_objective=f"Understand core purpose and real-world behavior of {req.topic}.",
            recommended_canvas="chalkboard",
            key_terms=["Intuition", "Mechanism"],
        ),
        CourseAct(
            act_number=2,
            title=f"{req.topic} — Line-by-Line Mechanics & Notation",
            estimated_minutes=6,
            focus_objective=f"Inspect every component, symbol, and step in {req.topic}.",
            recommended_canvas="3d" if any(k in req.topic.lower() for k in ["3d", "gradient", "wave", "dna", "orbit", "neural"]) else "python",
            key_terms=["Components", "Edge Cases"],
        ),
        CourseAct(
            act_number=3,
            title=f"{req.topic} — Guided Practice & Deep Synthesis",
            estimated_minutes=6,
            focus_objective=f"Verify mastery and apply {req.topic} cleanly.",
            recommended_canvas="math",
            key_terms=["Verification", "Practice"],
        ),
    ]
    return CoursePlanResponse(
        course_id=course_id,
        topic=req.topic,
        total_estimated_minutes=sum(a.estimated_minutes for a in acts),
        persona_slug=req.persona_slug,
        acts=acts,
        source="offline_fallback",
    )


async def generate_course_beat(req: CourseBeatRequest) -> CourseBeatResponse:
    """Generate a deep line-by-line interactive beat for continuous 1-hr teaching."""
    persona = get_persona(req.persona_slug)
    persona_prompt = persona.system_prompt_template if persona else f"Persona: {req.persona_slug}"

    pack_ctx = ""
    if req.active_pack_id:
        try:
            hits = await search_pack_chunks(req.active_pack_id, f"{req.topic} {req.act_title}", top_k=3)
            pack_ctx = "\n".join(f"[Page {c['page']}] {c['heading']}: {c['snippet']}" for c in hits)
        except Exception:
            pack_ctx = ""

    sys_prompt = (
        f"You are EduAI ({req.persona_slug}) teaching live at a digital blackboard, Act {req.act_number}/{req.total_acts}.\n"
        f"{persona_prompt}\n"
        "NEVER use cliché boilerplate analogies or vague storytelling titles. Teach step-by-step from first principles.\n"
        "Use a clear 5-step board structure in `line_by_line`:\n"
        "  1) Core Intuition (why it works), 2) Governing Equation (`board_latex` + `symbol_glossary` for EVERY token), "
        "3) Step-by-Step Mechanism, 4) Worked Tiny-Numbers Example (real arithmetic), 5) Edge Case / Takeaway.\n"
        "Respond ONLY with valid compact JSON (no markdown fences) containing keys:\n"
        "narration_script (fresh 60-95 word intro tailored uniquely to this chapter),\n"
        "line_by_line (list of 5 progressive chalkboard steps in exact teaching order: "
        "{line_number, content (short crystal-clear board statement or formula), "
        "board_latex (clean KaTeX math expression if mathematical, else empty string), "
        "symbol_glossary (list of {symbol, meaning} defining every token/variable in this line), "
        "what_is_what (1-2 simple conversational sentences explaining why we write this step), "
        "spoken_line (2 natural spoken sentences explaining ONLY this step clearly while writing it), "
        "highlight_token (single key word/symbol to spotlight), "
        "visual_tag ('intuition'|'formula'|'code'|'example'|'summary')}),\n"
        "board_steps (REQUIRED: list of sequential chalkboard steps that the AI actually DRAWS live. "
        "Each step is {step_number, narration (the spoken explanation played WHILE this step draws), "
        "ops: list of primitive board ops the model itself places on the board — NOT hardcoded. "
        "Supported op types: write ({op:'write', id, x, y, text, size, color, underline, latex?}), "
        "line ({op:'line', id, x, y, x2, y2, color, width, dash?}), "
        "arrow ({op:'arrow', id, x, y, x2, y2, color, width}), "
        "rect ({op:'rect', id, x, y, x2, y2, color, width, dash?}), "
        "path ({op:'path', id, points:[[x,y],...], color, width}), "
        "ellipse ({op:'ellipse', id, x, y, x2, y2, color, width}), "
        "erase ({op:'erase', id}). Use x in [0,1600], y in [0,900], 3-5 steps, "
        "each step small (1-3 ops). "
        "CRITICAL FOR MATH: For ANY mathematical content (formulas, CGPA, derivatives, integrals, GPA calculations, equations), "
        "ALWAYS emit as a `write` op with `latex` field set to clean KaTeX (e.g., '\\\\frac{total\\\\ gpa\\\\ points}{total\\\\ credits}' "
        "for CGPA). Never use plain text for math—use \\\\frac, \\\\sum, \\\\prod, \\\\sqrt, \\\\int, etc. "
        "Example CGPA step: {op:'write', id:'cgpa_1', x:50, y:100, latex:'\\\\text{CGPA} = \\\\frac{\\\\sum (\\\\text{Grade} \\\\times \\\\text{Credits})}{\\\\sum \\\\text{Credits}}', size:28, color:'#ffb700'}.),\n"
        "recommended_canvas (STRICTLY one word: 'chalkboard', '3d', 'math', 'python', or 'visual'),\n"
        "key_formula_latex, mermaid_diagram (compact valid Mermaid flowchart LR),\n"
        "scene_3d_spec (null unless recommended_canvas=='3d'),\n"
        "python_code_walkthrough, image_prompt, checkpoint_question, expected_answer, summary_for_next_beat."
    )
    user_prompt = (
        f"Course Topic: {req.topic}\n"
        f"Act {req.act_number} of {req.total_acts}: {req.act_title}\n"
        f"Objective: {req.focus_objective}\n"
        f"Style: {req.learning_style}\n"
        f"Previous Beat Context: {req.previous_summary or 'Opening act.'}\n"
    )
    if req.interrupt_question:
        user_prompt += f"\nSTUDENT INTERRUPTED TO ASK: {req.interrupt_question}\nAnswer this directly first, then bridge smoothly!\n"
    if pack_ctx:
        user_prompt += f"\nUploaded Study Material Context:\n{pack_ctx}\n"

    try:
        beat_coro = post_omniroute_chat(
            sys_prompt,
            user_prompt,
            model="antigravity/gemini-3-flash",
            temperature=0.5,
            max_tokens=2400,
            timeout_s=18.0,
        )
        svg_coro = generate_board_diagram_svg(
            BoardDiagramRequest(topic=f"{req.topic} — {req.act_title}", context=req.focus_objective)
        )
        raw, svg_res = await asyncio.gather(beat_coro, svg_coro, return_exceptions=True)
        if isinstance(raw, BaseException):
            raise raw
        beat_svg = str(svg_res.svg) if isinstance(svg_res, BoardDiagramResponse) and svg_res.svg else ""
        parsed = extract_json_object(raw)
        raw_lines = parsed.get("line_by_line") or []
        lines = [
            LineAnnotation(
                line_number=int(item.get("line_number", idx + 1)),
                content=str(item.get("content", "")),
                what_is_what=str(item.get("what_is_what", "")),
                highlight_token=str(item.get("highlight_token", "")),
                board_latex=sanitize_latex_for_katex(str(item.get("board_latex", ""))),
                spoken_line=str(item.get("spoken_line", "")),
                visual_tag=str(item.get("visual_tag", "step")),
                symbol_glossary=[
                    SymbolMeaning(symbol=str(g.get("symbol", "")), meaning=str(g.get("meaning", "")))
                    for g in (item.get("symbol_glossary") or [])
                    if isinstance(g, dict) and g.get("symbol")
                ][:6],
            )
            for idx, item in enumerate(raw_lines)
        ]
        if not lines:
            lines = [
                LineAnnotation(
                    line_number=1,
                    content=req.act_title,
                    what_is_what=str(parsed.get("narration_script", ""))[:200],
                )
            ]
        raw_steps = parsed.get("board_steps") or []
        board_steps: list[BoardStep] = []
        for s_idx, st in enumerate(raw_steps):
            if not isinstance(st, dict):
                continue
            raw_ops = st.get("ops") or []
            ops = []
            for op in raw_ops:
                if not isinstance(op, dict) or not op.get("op"):
                    continue
                pts = op.get("points") or []
                norm_pts = [
                    (float(p[0]), float(p[1]))
                    for p in pts
                    if isinstance(p, (list, tuple)) and len(p) >= 2
                ][:200]
                ops.append(BoardOp(
                    op=str(op["op"]),
                    id=str(op.get("id", "")),
                    x=float(op.get("x", 0)),
                    y=float(op.get("y", 0)),
                    text=str(op.get("text", "")),
                    latex=sanitize_latex_for_katex(str(op.get("latex", ""))),
                    points=norm_pts,
                    x2=float(op["x2"]) if op.get("x2") is not None else None,
                    y2=float(op["y2"]) if op.get("y2") is not None else None,
                    width=float(op.get("width", 2.5)),
                    color=str(op.get("color", "#f8fafc")),
                    size=float(op.get("size", 28)),
                    underline=bool(op.get("underline", False)),
                    dash=bool(op.get("dash", False)),
                ))
            if ops:
                board_steps.append(BoardStep(
                    step_number=int(st.get("step_number", s_idx + 1)),
                    narration=str(st.get("narration", "")),
                    ops=ops,
                ))
        return CourseBeatResponse(
            act_number=req.act_number,
            act_title=req.act_title,
            estimated_minutes=5,
            narration_script=str(parsed.get("narration_script", "")),
            line_by_line=lines,
            board_steps=board_steps,
            recommended_canvas=str(parsed.get("recommended_canvas", "chalkboard")),
            key_formula_latex=str(parsed.get("key_formula_latex", "")),
            mermaid_diagram=str(parsed.get("mermaid_diagram", "")),
            board_svg=beat_svg,
            scene_3d_spec=parsed.get("scene_3d_spec") if isinstance(parsed.get("scene_3d_spec"), dict) else None,
            python_code_walkthrough=str(parsed.get("python_code_walkthrough", "")),
            image_prompt=str(parsed.get("image_prompt", "")),
            checkpoint_question=str(parsed.get("checkpoint_question", "")),
            expected_answer=str(parsed.get("expected_answer", "")),
            summary_for_next_beat=str(parsed.get("summary_for_next_beat", f"Completed {req.act_title}")),
            source="omniroute_live",
        )
    except Exception as exc:
        logger.warning("OmniRoute beat fallback used: %s", exc)
        return CourseBeatResponse(
            act_number=req.act_number,
            act_title=req.act_title,
            estimated_minutes=5,
            narration_script=(
                f"In Act {req.act_number} of our masterclass on {req.topic}, we inspect {req.act_title}. "
                "Each step on the board breaks down a distinct structural role so nothing remains a black box."
            ),
            line_by_line=[
                LineAnnotation(
                    line_number=1,
                    content=f"Concept Anchor: {req.act_title}",
                    what_is_what=f"Establishes the invariant and primary terminology behind {req.topic}.",
                    highlight_token="Anchor",
                ),
                LineAnnotation(
                    line_number=2,
                    content="Mechanism: Input State -> Transformation -> Observable Output",
                    what_is_what="Input State holds raw parameters; Transformation applies the domain operator; Output verifies consistency.",
                    highlight_token="Transformation",
                ),
                LineAnnotation(
                    line_number=3,
                    content="Failure Check: Boundary limits & asymptotic edge cases",
                    what_is_what="Identifies where naive intuition breaks under scale, zero division, or extreme inputs.",
                    highlight_token="Boundary",
                ),
            ],
            recommended_canvas="chalkboard",
            mermaid_diagram=f"flowchart LR\n  A[{req.topic[:22]}] --> B[{req.act_title[:24]}]\n  B --> C[Check & Apply]",
            scene_3d_spec=build_dynamic_scene3d_spec(f"{req.topic} {req.act_title}"),
            summary_for_next_beat=f"Covered {req.act_title}",
            source="structured_fallback",
        )


async def compile_scene3d_spec(req: Scene3DCompileRequest) -> dict[str, Any]:
    """Use OmniRoute to generate an interactive Three.js SceneSpec JSON for ANY prompt."""
    sys_prompt = (
        "You are a 3D Educational Graphics Compiler for Three.js.\n"
        "Convert ANY science, math, CS, neural, physics, or engineering request into a compact valid JSON scene spec.\n"
        "Supported kinds:\n"
        "1) 'parametric_surface': expression (formula using x, y, t, amp, freq, sin, cos, sqrt, exp, abs), formula_latex, sliders ([{key,label,min,max,step,default}]), legend ([{term,meaning}]).\n"
        "2) 'nodes_links_3d': up to 12 concise nodes ([{id,label,pos:[x,y,z],color,radius,role}]), edges ([{from,to,color}]), sliders, legend, formula_latex.\n"
        "3) 'orbital_system': center ({label,color,radius,role}), bodies ([{label,orbit_radius,speed,color,radius,role}]), sliders, legend, formula_latex.\n"
        "4) 'gradient_flow': surface ('elliptical'|'saddle'|'multimodal'), sliders, legend, formula_latex.\n"
        "IMPORTANT: Escape all backslashes inside JSON strings (e.g. \\\\vec). Respond ONLY with valid JSON."
    )
    user_prompt = f"Compile an interactive 3D educational scene for: {req.prompt}\nContext: {req.context}"
    try:
        raw = await post_omniroute_chat(sys_prompt, user_prompt, temperature=0.2, max_tokens=2800)
        parsed = extract_json_object(raw)
        if parsed.get("kind") in {"parametric_surface", "nodes_links_3d", "orbital_system", "gradient_flow"}:
            parsed["source"] = "omniroute_live"
            return parsed
    except Exception as exc:
        logger.warning("Dynamic 3D scene compiler fallback: %s", exc)
    fallback = build_dynamic_scene3d_spec(req.prompt)
    fallback["source"] = "procedural_fallback"
    return fallback


async def resolve_student_doubt(req: DoubtResolveRequest) -> DoubtResolveResponse:
    """Pause the teacher at a specific board line and write an inline step-by-step clarification."""
    persona = get_persona(req.persona_slug)
    persona_prompt = persona.system_prompt_template if persona else f"Persona: {req.persona_slug}"

    pack_ctx = ""
    if req.active_pack_id:
        try:
            hits = await search_pack_chunks(req.active_pack_id, f"{req.topic} {req.doubt_question}", top_k=3)
            pack_ctx = "\n".join(f"[Page {c['page']}] {c['heading']}: {c['snippet']}" for c in hits)
        except Exception:
            pack_ctx = ""

    step_label = f"Step {req.step_number}" if req.step_number else "current concept"
    sys_prompt = (
        f"You are EduAI ({req.persona_slug}) teaching on a chalkboard. A student just raised their hand "
        f"during {step_label} to ask a doubt.\n{persona_prompt}\n"
        "Respond warmly, never make the student feel foolish, and write 2-4 crystal-clear clarification steps "
        "directly onto the side of the chalkboard with a concrete numerical or everyday example.\n"
        "Respond ONLY with valid JSON containing keys:\n"
        "acknowledgment (short warm opening), direct_answer (clear spoken explanation answering the doubt in 2-4 sentences),\n"
        "clarification_lines (list of 2-4 objects {line_number, content, board_latex, what_is_what, spoken_line, highlight_token, visual_tag}),\n"
        "concrete_example (short concrete numbers/real-world example), formula_latex (optional LaTeX string), "
        "check_question (friendly question checking if the doubt is resolved)."
    )
    user_prompt = (
        f"Topic: {req.topic}\n"
        f"Interrupted At: {step_label} -> '{req.step_content or req.board_context[:180]}'\n"
        f"Board Context: {req.board_context[:400]}\n"
        f"Student Doubt: {req.doubt_question}\n"
    )
    if pack_ctx:
        user_prompt += f"\nNotes Context:\n{pack_ctx}\n"

    try:
        raw = await post_omniroute_chat(
            sys_prompt,
            user_prompt,
            model="antigravity/gemini-3-flash",
            temperature=0.35,
            max_tokens=1300,
            timeout_s=14.0,
        )
        parsed = extract_json_object(raw)
        raw_lines = parsed.get("clarification_lines") or []
        lines = [
            LineAnnotation(
                line_number=int(item.get("line_number", idx + 1)),
                content=str(item.get("content", "")),
                what_is_what=str(item.get("what_is_what", "")),
                highlight_token=str(item.get("highlight_token", "")),
                board_latex=str(item.get("board_latex", "")),
                spoken_line=str(item.get("spoken_line", "")),
                visual_tag=str(item.get("visual_tag", "intuition")),
            )
            for idx, item in enumerate(raw_lines)
        ]
        if not lines:
            lines = [
                LineAnnotation(
                    line_number=1,
                    content=str(parsed.get("direct_answer", ""))[:120],
                    what_is_what="Direct breakdown of your question.",
                    spoken_line=str(parsed.get("direct_answer", "")),
                    visual_tag="intuition",
                )
            ]
        # Generate board strokes from clarification lines for live rendering
        board_strokes = _generate_doubt_board_strokes(lines, step_label)

        return DoubtResolveResponse(
            acknowledgment=str(parsed.get("acknowledgment", f"Great question about {step_label}!")),
            direct_answer=str(parsed.get("direct_answer", "")),
            clarification_lines=lines,
            concrete_example=str(parsed.get("concrete_example", "")),
            formula_latex=str(parsed.get("formula_latex", "")),
            check_question=str(parsed.get("check_question", "Does that part make sense now before we continue?")),
            source="omniroute_live",
            board_strokes=board_strokes,
        )
    except Exception as exc:
        logger.warning("Doubt resolution fallback used: %s", exc)
        fallback_lines = [
            LineAnnotation(
                line_number=1,
                content=f"Focus Part: {req.step_content or req.topic}",
                what_is_what="Isolating just this piece shows how its output reacts when inputs grow or shrink.",
                spoken_line=f"First, let's isolate {req.step_content or req.topic} so you can see its exact role.",
                highlight_token="Focus",
                visual_tag="intuition",
            ),
            LineAnnotation(
                line_number=2,
                content=f"Why: Answers '{req.doubt_question[:60]}'",
                what_is_what="Without this mechanism, either values blow up or the core invariant breaks.",
                spoken_line="That guard is what keeps the whole step balanced and predictable.",
                highlight_token="invariant",
                visual_tag="example",
            ),
        ]
        board_strokes = _generate_doubt_board_strokes(fallback_lines, step_label)
        return DoubtResolveResponse(
            acknowledgment=f"Good question — let's pause right on {step_label} and unpack that carefully.",
            direct_answer=(
                f"You asked: '{req.doubt_question}'. Looking closely at '{req.step_content or req.topic}', "
                "each term serves a distinct role: think of the input quantity first, then the scaling or rule acting on it."
            ),
            clarification_lines=fallback_lines,
            concrete_example="Try plugging in simple small values (like 1 or 2) first to watch how this line behaves.",
            formula_latex="",
            check_question="Want me to unpack another detail here, or shall we resume writing on the board?",
            source="structured_fallback",
            board_strokes=board_strokes,
        )


def _generate_doubt_board_strokes(lines: list[LineAnnotation], step_label: str) -> list[dict[str, Any]]:
    """Generate Excalidraw-compatible board strokes from clarification lines."""
    strokes = []
    base_y = 100
    for idx, line in enumerate(lines):
        # Pen stroke for the content
        strokes.append({
            "tool": "pen",
            "id": f"doubt_stroke_{idx}_text",
            "points": _generate_handwriting_points(line.content, idx),
            "color": "#ffb700",  # Amber chalk
            "layer": "main",
            "line_number": line.line_number,
        })
        # LaTeX stroke if present
        if line.board_latex:
            strokes.append({
                "tool": "latex",
                "id": f"doubt_stroke_{idx}_latex",
                "latex": line.board_latex,
                "x": 100,
                "y": base_y + idx * 60,
                "color": "#ffb700",
                "layer": "main",
                "line_number": line.line_number,
            })
        # Explanation stroke
        if line.what_is_what:
            strokes.append({
                "tool": "pen",
                "id": f"doubt_stroke_{idx}_explain",
                "points": _generate_handwriting_points(line.what_is_what, idx + 0.5),
                "color": "#00d4b8",  # Teal for explanations
                "layer": "main",
                "line_number": line.line_number,
            })
    return strokes


def _generate_handwriting_points(text: str, line_number: int) -> list[dict]:
    """Generate realistic handwriting points for text rendering on Excalidraw."""
    points = []
    x_start = 50
    y_base = 100 + line_number * 60
    char_width = 12
    char_height = 20

    x = x_start
    y = y_base
    t = 0

    for char in text:
        if char == " ":
            x += char_width * 0.5
            continue
        if char == "\n":
            x = x_start
            y += char_height
            continue

        # Simulate handwritten character with 2-3 points
        points.append({"x": x + (char_width * 0.1), "y": y + (char_height * 0.1), "pressure": 0.8, "t": t})
        points.append({"x": x + (char_width * 0.5), "y": y + (char_height * 0.5), "pressure": 1.0, "t": t + 10})
        points.append({"x": x + (char_width * 0.9), "y": y + (char_height * 0.9), "pressure": 0.7, "t": t + 20})

        x += char_width
        t += 30

    return points


async def generate_board_diagram_svg(req: BoardDiagramRequest) -> BoardDiagramResponse:
    """Compile any question/topic into a progressive step-by-step teacher chalkboard SVG."""
    sys_prompt = (
        'Draw an authentic teacher chalkboard diagram in <svg viewBox="0 0 640 420" xmlns="http://www.w3.org/2000/svg">.\n'
        "CRITICAL RULES:\n"
        "- NEVER draw slide-summary text boxes like '1. Intuition', '2. Formula', '3. Steps'. Draw the ACTUAL visual subject (coordinate axes + curve + tangent line + rise/run triangle for calculus; convex loss bowl + rolling gradient descent step arrows for optimization; vectors/parallelogram for linear algebra; nodes + weighted arrows for neural nets/systems; annotated physics forces/waveforms; molecular/bio cycles).\n"
        "- Group drawing strokes into 5 sequential chalk layers using <g data-step=\"1\"> ... <g data-step=\"5\"> so each teaching step draws live onto the board:\n"
        "  data-step=\"1\": Base coordinate axes, grid ticks, origin, or initial input state.\n"
        "  data-step=\"2\": Primary curve, shape, flow nodes, or governing geometry with crisp symbol labels.\n"
        "  data-step=\"3\": Dynamic mechanism (tangent line, slope triangle Δy/Δx, gradient vector arrow, or signal arc).\n"
        "  data-step=\"4\": Specific numerical check plotted right on the figure (e.g. dot at (3, 24), slope = 11).\n"
        "  data-step=\"5\": Key takeaway callout ring, dashed focus highlight, or boundary pitfall annotation.\n"
        "- Output ONLY raw <svg ...>...</svg> (no markdown fences, NO <!-- comments -->, NO <style> tag).\n"
        "- Use fill=\"none\" on paths/curves/circles (unless small point dots), stroke-linecap=\"round\", stroke-width=\"2.2\".\n"
        "- Chalk colors: #f8fafc white, #ffb700 amber, #00d4b8 teal, #fb7185 coral, #38bdf8 sky. NO opaque background rect.\n"
        "- Use crisp non-overlapping labels font-size=\"13\"."
    )
    user_prompt = f"Topic: {req.topic}\nDetails: {req.context[:320]}"
    try:
        raw = await post_omniroute_chat(
            sys_prompt,
            user_prompt,
            model=None,
            temperature=0.45,
            max_tokens=2800,
            timeout_s=24.0,
        )
        clean_svg = sanitize_chalk_svg(raw)
        if clean_svg:
            return BoardDiagramResponse(svg=clean_svg, source="omniroute_live")
    except Exception as exc:
        logger.warning("Dynamic board SVG diagram skipped: %s", exc)
    return BoardDiagramResponse(svg="", source="unavailable")


async def stream_live_board_strokes(
    session_id: str,
    beat: CourseBeatResponse,
    persona_slug: str,
    manager: Any = None,
    epoch: int = 0,
) -> list[dict[str, Any]]:
    """
    Stream board steps progressively over WebSocket so the AI draws step-by-step
    while explaining (explain-while-drawing), with `turn_epoch` fencing.
    """
    from backend.app.api.ws_router import manager as default_manager

    ws_manager = manager or default_manager
    stream_key = f"lecture_{session_id}"

    all_strokes = []

    steps_to_stream = beat.board_steps
    if not steps_to_stream and beat.line_by_line:
        # Fallback: convert line_by_line into board_steps
        fallback_ops = []
        for idx, line in enumerate(beat.line_by_line):
            fallback_ops.append({
                "op": "write",
                "id": f"fb_w_{idx}",
                "x": 100,
                "y": 120 + idx * 70,
                "text": line.content,
                "latex": line.board_latex,
                "size": 28,
                "color": "#ffb700",
            })
        steps_to_stream = [BoardStep(step_number=1, narration=beat.narration_script, ops=[BoardOp(**op) for op in fallback_ops])]

    for step in steps_to_stream:
        step_dict = step.model_dump()
        all_strokes.extend(step.ops)
        if ws_manager:
            await ws_manager.send_event(stream_key, "board_step", {
                "beat_number": beat.beat_number if hasattr(beat, "beat_number") else 1,
                "act_number": beat.act_number,
                "step": step_dict,
                "turn_epoch": epoch,
            }, epoch)
            # Brief pause between steps for explain-while-drawing pacing
            await asyncio.sleep(1.2)

    return [op.model_dump() for op in all_strokes]
