"""FastAPI conversational Tutor Ask, Continuous 1-Hr Lecture, Live Images & Dynamic 3D endpoints."""

from __future__ import annotations

import asyncio
import json
import random
import re
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from backend.app.core.llm_client import (
    extract_json_object,
    generate_omniroute_image,
    post_omniroute_chat,
    stream_omniroute_chat,
)
from backend.app.engine.lecture_conductor import (
    BoardDiagramRequest,
    BoardDiagramResponse,
    CourseBeatRequest,
    CourseBeatResponse,
    CoursePlanRequest,
    CoursePlanResponse,
    DoubtResolveRequest,
    DoubtResolveResponse,
    LineAnnotation,
    Scene3DCompileRequest,
    SymbolMeaning,
    build_dynamic_scene3d_spec,
    compile_scene3d_spec,
    generate_board_diagram_svg,
    generate_course_beat,
    plan_continuous_course,
    resolve_student_doubt,
)
from backend.app.knowledge.compiler import list_packs, search_pack_chunks
from backend.app.knowledge.seeder import load_all_roadmaps
from backend.app.personas.registry import get_persona

router = APIRouter()

_STOPWORDS = {
    "the", "and", "for", "what", "how", "why", "does", "with", "about", "explain",
    "show", "me", "can", "you", "tell", "work", "works", "use", "from", "into", "this",
    "that", "are", "was", "who", "when", "where", "which", "help", "understand",
}


def _tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", text.lower()) if len(t) > 2 and t not in _STOPWORDS}


def _match_skill(question: str, roadmaps: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    """Find the roadmap skill whose name overlaps the question most; attach its prerequisite path."""
    q_tokens = _tokens(question)
    if not q_tokens:
        return None
    best: tuple[int, str, dict[str, Any]] | None = None
    for subject, payload in roadmaps.items():
        for skill in payload.get("skills", []):
            overlap = len(q_tokens & _tokens(str(skill["name"])))
            if overlap > 0 and (best is None or overlap > best[0]):
                best = (overlap, subject, skill)
    if best is None:
        return None

    _, subject, skill = best
    by_id = {int(s["id"]): s for s in roadmaps[subject]["skills"]}
    needed: set[int] = set()
    stack = [int(p) for p in skill.get("prerequisites_json", [])]
    while stack:
        pid = stack.pop()
        if pid in needed or pid not in by_id:
            continue
        needed.add(pid)
        stack.extend(int(p) for p in by_id[pid].get("prerequisites_json", []))
    order = [i for i in roadmaps[subject].get("topological_order", []) if i in needed]
    return {
        "subject": subject,
        "skill": skill,
        "path": [by_id[i] for i in order],
        "by_id": by_id,
    }


def _clean_label(name: str) -> str:
    return re.sub(r'["\[\]{}()|<>]', "", name).strip() or "Topic"


class TutorAskRequest(BaseModel):
    """User-initiated prompt requesting explanation, diagram, 3D scene, math check, or code."""

    question: str = Field(..., min_length=1, max_length=2000)
    persona_slug: str = Field(default="intuition_storyteller")
    learning_style: str = Field(default="visual")
    active_pack_id: str | None = Field(default=None)
    include_generated_image: bool = Field(default=False)


class TutorAskResponse(BaseModel):
    """Structured educator response choosing the best interactive canvas tool on demand."""

    answer_title: str
    explanation: str
    steps: list[str]
    line_by_line: list[LineAnnotation] = Field(default_factory=list)
    key_formula_latex: str = ""
    mermaid_diagram: str = ""
    board_svg: str = ""
    recommended_canvas: str = Field(
        default="chalkboard",
        description="chalkboard | 3d | math | python | visual",
    )
    scene_3d_spec: dict[str, Any] | None = None
    image_prompt: str = ""
    generated_image_url: str = ""
    python_starter_code: str = ""
    practice_prompt: str = ""
    expected_latex: str = ""
    verify_mode: str = "equivalence"
    citations: list[dict[str, Any]] = Field(default_factory=list)
    source: str = "omniroute_live"


class VisualImageRequest(BaseModel):
    """Prompt for generating a real educational diagram or concept illustration."""

    prompt: str = Field(..., min_length=3, max_length=1000)
    style: str = Field(default="clean dark-mode scientific textbook illustration, labeled clearly, high contrast")


def _smart_local_response(
    req: TutorAskRequest,
    citations: list[dict[str, Any]],
    roadmaps: dict[str, dict[str, Any]] | None = None,
) -> TutorAskResponse:
    """Offline fallback ONLY used if OmniRoute gateway is unreachable."""
    q = req.question.strip()
    lower = q.lower()

    if any(k in lower for k in ["3d", "gradient", "loss", "saddle", "dna", "helix", "solar", "orbit", "wave", "neural", "molecule"]):
        scene = build_dynamic_scene3d_spec(q)
        return TutorAskResponse(
            answer_title=str(scene.get("title", "Interactive 3D Visualization")),
            explanation=str(scene.get("description", "Interactive 3D scene compiled dynamically for your question.")),
            steps=[
                "Inspect each labeled component in the 3D scene explorer ('What is What').",
                "Adjust the real-time parameter sliders at the bottom to observe behavior.",
                "Switch to Live Masterclass to walk through every equation line-by-line.",
            ],
            line_by_line=[
                LineAnnotation(
                    line_number=idx + 1,
                    content=item["term"],
                    what_is_what=item["meaning"],
                    highlight_token=item["term"],
                )
                for idx, item in enumerate(scene.get("legend", []))
            ],
            key_formula_latex=str(scene.get("formula_latex", "")),
            mermaid_diagram="flowchart LR\n  A[Parameters] --> B[3D State Manifold]\n  B --> C[Dynamic Output]",
            recommended_canvas="3d",
            scene_3d_spec=scene,
            citations=citations,
            source="offline_fallback",
        )

    if any(k in lower for k in ["python", "code", "algorithm", "function", "sort", "loop", "program"]):
        return TutorAskResponse(
            answer_title="Interactive Python Walkthrough",
            explanation=(
                f"Here is an interactive Python breakdown for '{q}'. "
                "Edit and execute it safely in the sandbox on the right."
            ),
            steps=[
                "Define clear inputs and base variables.",
                "Trace each iteration step-by-step using print diagnostics.",
                "Modify parameters and click Run to verify output immediately.",
            ],
            line_by_line=[
                LineAnnotation(line_number=1, content="nums = [5, 2, 9, 1, 7]", what_is_what="Initializes an unsorted Python list of integers in memory.", highlight_token="nums"),
                LineAnnotation(line_number=2, content="print('Sorted:', sorted(nums))", what_is_what="Calls Timsort O(n log n) returning a new sorted list without mutating nums.", highlight_token="sorted"),
                LineAnnotation(line_number=3, content="print('Mean:', sum(nums) / len(nums))", what_is_what="Computes arithmetic average by dividing total sum by list length.", highlight_token="sum / len"),
            ],
            key_formula_latex="",
            mermaid_diagram="flowchart TD\n  A[Input Data] --> B[Process Loop]\n  B --> C[Verify Output]",
            recommended_canvas="python",
            python_starter_code=(
                f"# Interactive Sandbox for: {q[:50]}\n"
                "nums = [5, 2, 9, 1, 7]\n"
                "print('Sorted:', sorted(nums))\n"
                "print('Mean:', sum(nums) / len(nums))"
            ),
            citations=citations,
            source="offline_fallback",
        )

    if any(k in lower for k in ["solve", "derivative", "integral", "equation", "calculus", "algebra", "quiz"]):
        is_deriv = "deriv" in lower or "d/dx" in lower or "diff" in lower
        return TutorAskResponse(
            answer_title="Guided Math Practice & Verification",
            explanation=(
                "Work through your step in the interactive Equation Checker on the right — SymPy will verify "
                "algebraic equivalence and guide you without spoiling the answer."
            ),
            steps=[
                "Read the equation structure carefully.",
                "Apply the inverse operation or differentiation rule term by term.",
                "Enter your answer in the Math Checker to verify immediately.",
            ],
            line_by_line=[
                LineAnnotation(line_number=1, content="f(x) = 3x^2 + 5x" if is_deriv else "2x + 3 = 11", what_is_what="Original target expression given for transformation.", highlight_token="f(x)"),
                LineAnnotation(line_number=2, content="d/dx(c*x^n) = c*n*x^(n-1)" if is_deriv else "2x = 11 - 3 = 8", what_is_what="Core symbolic rule applied uniformly to each term.", highlight_token="Rule"),
            ],
            key_formula_latex="\\frac{d}{dx}(cx^n) = c\\cdot n x^{n-1}" if is_deriv else "ax + b = c \\implies x = \\frac{c - b}{a}",
            mermaid_diagram="flowchart LR\n  A[Given Expression] --> B[Apply Rule]\n  B --> C[Verify Equivalent Form]",
            recommended_canvas="math",
            practice_prompt="Find d/dx of f(x) = 3x² + 5x" if is_deriv else "Solve for x: 2x + 3 = 11",
            expected_latex="3x^2 + 5x" if is_deriv else "4",
            verify_mode="derivative" if is_deriv else "equivalence",
            citations=citations,
            source="offline_fallback",
        )

    matched = _match_skill(q, roadmaps or {})
    if matched is not None:
        skill = matched["skill"]
        path = matched["path"]
        by_id = matched["by_id"]
        skill_name = str(skill["name"])
        path_names = [str(p["name"]) for p in path]
        note = f" Referenced from page {citations[0]['page']} of your uploaded notes." if citations else ""

        if path_names:
            explanation = (
                f"**{skill_name}** sits in your {matched['subject']} learning path. "
                f"It builds on {', '.join(path_names)} — so we'll walk the prerequisites in order "
                f"and map them on the board.{note}"
            )
            steps = [f"Review: {n}" for n in path_names[:3]] + [f"Then tackle: {skill_name}"]
        else:
            explanation = f"**{skill_name}** is a foundation topic in {matched['subject']}.{note}"
            steps = [f"Learn the core definition of {skill_name}.", "Work one concrete example on the board."]

        chain = [*path, skill]
        chain_ids = {int(n["id"]) for n in chain}
        edges = [
            f'  n{pid}["{_clean_label(str(by_id[int(pid)]["name"]))}"] --> '
            f'n{node["id"]}["{_clean_label(str(node["name"]))}"]'
            for node in chain
            for pid in node.get("prerequisites_json", [])
            if int(pid) in chain_ids
        ]
        diagram = (
            "flowchart LR\n" + "\n".join(edges)
            if edges
            else f'flowchart LR\n  n{skill["id"]}["{_clean_label(skill_name)}"]'
        )
        return TutorAskResponse(
            answer_title=skill_name,
            explanation=explanation,
            steps=steps,
            line_by_line=[
                LineAnnotation(
                    line_number=idx + 1,
                    content=st,
                    what_is_what=f"Builds intuition step {idx + 1} toward mastering {skill_name}.",
                    spoken_line=st,
                    highlight_token=st.split()[0] if st.split() else "",
                    visual_tag="step",
                )
                for idx, st in enumerate(steps)
            ],
            mermaid_diagram=diagram,
            recommended_canvas="chalkboard",
            citations=citations,
            source="offline_fallback",
        )

    clean_topic = re.sub(r"[^a-zA-Z0-9\s\-]", "", q)[:40].strip() or "Subject Breakdown"
    default_steps = [
        f"1. Core Intuition: Why {clean_topic} exists and what problem it solves.",
        f"2. Key Components: Break {clean_topic} into Inputs -> Rules -> Outputs.",
        "3. Worked Walkthrough: Trace a concrete example step by step.",
        f"4. Common Edge Cases & Sanity Checks in {clean_topic}.",
    ]
    return TutorAskResponse(
        answer_title=clean_topic.title(),
        explanation=f"Let's write out **{q}** step-by-step on the chalkboard and explain each part clearly.",
        steps=default_steps,
        line_by_line=[
            LineAnnotation(
                line_number=idx + 1,
                content=st,
                what_is_what=f"Breaks down part {idx + 1} of {clean_topic} so nothing feels hidden or abstract.",
                spoken_line=st,
                highlight_token=clean_topic.split()[0] if clean_topic.split() else "",
                visual_tag="step",
            )
            for idx, st in enumerate(default_steps)
        ],
        mermaid_diagram=f"flowchart LR\n  A[{clean_topic}] --> B[Core Principles]\n  B --> C[Application]",
        recommended_canvas="chalkboard",
        citations=citations,
        source="offline_fallback",
    )


@router.post("/ask", response_model=TutorAskResponse)
async def ask_tutor(body: TutorAskRequest) -> TutorAskResponse:
    """Answer any student question via live OmniRoute AI and select optimal canvas tools."""
    citations: list[dict[str, Any]] = []
    if body.active_pack_id:
        try:
            citations = await search_pack_chunks(body.active_pack_id, body.question, top_k=3)
        except Exception:
            citations = []

    persona = get_persona(body.persona_slug)
    persona_instr = persona.system_prompt_template if persona else f"Persona: {body.persona_slug}"

    context_snippets = "\n".join(
        f"[Page {c['page']}] {c['heading']}: {c['snippet']}" for c in citations
    )
    system_prompt = (
        f"You are EduAI Persona '{body.persona_slug}' using '{body.learning_style}' style.\n"
        f"{persona_instr}\n"
        "NEVER use cliché boilerplate or vague fairy-tale fluff. Teach like a master professor writing neatly on a blackboard.\n"
        "Follow this exact 5-part `line_by_line` progression so every student immediately understands:\n"
        "  Step 1: Core Intuition — what problem this solves in 1 crisp sentence.\n"
        "  Step 2: Governing Equation / Rule — exact formula in `board_latex` + EVERY symbol defined in `symbol_glossary`.\n"
        "  Step 3: Step-by-Step Mechanism — how inputs transform into outputs.\n"
        "  Step 4: Worked Tiny-Numbers Example — plug actual small numbers (e.g., x=[2,5], lr=0.1) and show exact arithmetic result.\n"
        "  Step 5: Key Takeaway / Edge Case — critical boundary check or pitfall.\n"
        "Respond ONLY with valid JSON containing keys:\n"
        "answer_title, explanation (rich clear summary paragraph), steps (list of 4-5 clear strings),\n"
        "line_by_line (list of 5 progressive board lines {line_number, content, board_latex, "
        "symbol_glossary: [{symbol, meaning}], what_is_what, spoken_line, highlight_token, visual_tag}),\n"
        "key_formula_latex, mermaid_diagram (valid Mermaid flowchart LR),\n"
        "recommended_canvas ('chalkboard'|'3d'|'math'|'python'|'visual'),\n"
        "scene_3d_spec (null unless recommended_canvas=='3d' or spatial/math surface helps, using kinds 'parametric_surface'|'nodes_links_3d'|'orbital_system'|'gradient_flow'),\n"
        "image_prompt (descriptive scientific/educational diagram prompt for image model),\n"
        "python_starter_code, practice_prompt, expected_latex, verify_mode ('equivalence'|'derivative')."
    )
    user_prompt = f"Student Question: {body.question}\n"
    if context_snippets:
        user_prompt += f"\nUploaded Notes Context:\n{context_snippets}\n"

    try:
        raw = await post_omniroute_chat(
            system_prompt,
            user_prompt,
            model=None,
            temperature=0.5,
            max_tokens=2200,
            timeout_s=24.0,
        )
        parsed = extract_json_object(raw)

        raw_lines = parsed.get("line_by_line") or []
        lines = [
            LineAnnotation(
                line_number=int(item.get("line_number", idx + 1)),
                content=str(item.get("content", "")),
                what_is_what=str(item.get("what_is_what", "")),
                highlight_token=str(item.get("highlight_token", "")),
                board_latex=str(item.get("board_latex", "")),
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

        step_summary = "; ".join(f"Step {ln.line_number}: {ln.content[:60]}" for ln in lines[:5])
        board_svg = ""
        try:
            svg_res = await asyncio.wait_for(
                generate_board_diagram_svg(
                    BoardDiagramRequest(
                        topic=str(parsed.get("answer_title") or body.question),
                        context=step_summary or f"Style: {body.learning_style}",
                    )
                ),
                timeout=10.0,
            )
            if isinstance(svg_res, BoardDiagramResponse) and svg_res.svg:
                board_svg = str(svg_res.svg)
        except Exception:
            board_svg = ""

        rec_canvas = str(parsed.get("recommended_canvas", "chalkboard"))
        scene_3d = parsed.get("scene_3d_spec") if isinstance(parsed.get("scene_3d_spec"), dict) else None
        if rec_canvas == "3d" and not scene_3d:
            scene_3d = build_dynamic_scene3d_spec(body.question)

        gen_img_url = ""
        img_prompt = str(parsed.get("image_prompt", ""))
        if body.include_generated_image and img_prompt:
            try:
                img_res = await generate_omniroute_image(img_prompt)
                gen_img_url = str(img_res.get("image_data_url", ""))
            except Exception:
                gen_img_url = ""

        return TutorAskResponse(
            answer_title=str(parsed.get("answer_title", body.question[:55])),
            explanation=str(parsed.get("explanation", "")),
            steps=[str(s) for s in (parsed.get("steps") or [])][:5],
            line_by_line=lines,
            key_formula_latex=str(parsed.get("key_formula_latex", "")),
            mermaid_diagram=str(parsed.get("mermaid_diagram", "")),
            board_svg=board_svg,
            recommended_canvas=rec_canvas,
            scene_3d_spec=scene_3d,
            image_prompt=img_prompt,
            generated_image_url=gen_img_url,
            python_starter_code=str(parsed.get("python_starter_code", "")),
            practice_prompt=str(parsed.get("practice_prompt", "")),
            expected_latex=str(parsed.get("expected_latex", "")),
            verify_mode=str(parsed.get("verify_mode", "equivalence")),
            citations=citations,
            source="omniroute_live",
        )
    except Exception:
        try:
            roadmaps = await load_all_roadmaps()
        except Exception:
            roadmaps = {}
        return _smart_local_response(body, citations, roadmaps)


@router.post("/ask/stream")
async def ask_tutor_stream(body: TutorAskRequest) -> StreamingResponse:
    """Real token-by-token SSE explanation stream from OmniRoute."""

    async def event_generator() -> AsyncIterator[str]:
        persona = get_persona(body.persona_slug)
        sys_prompt = (
            f"You are EduAI Persona '{body.persona_slug}' using '{body.learning_style}' style. "
            f"{persona.system_prompt_template if persona else ''} "
            "Teach clearly line-by-line, explaining what every symbol, term, and step means."
        )
        try:
            async for delta in stream_omniroute_chat(sys_prompt, body.question, temperature=0.4, max_tokens=1600):
                yield f"data: {json.dumps({'type': 'token', 'text': delta})}\n\n"
            yield f"data: {json.dumps({'type': 'done'})}\n\n"
        except Exception as exc:
            yield f"data: {json.dumps({'type': 'error', 'message': str(exc)})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.post("/course/plan", response_model=CoursePlanResponse)
async def create_course_plan(body: CoursePlanRequest) -> CoursePlanResponse:
    """Generate a full 60+ minute continuous multi-act masterclass plan."""
    return await plan_continuous_course(body)


@router.post("/course/beat", response_model=CourseBeatResponse)
async def create_course_beat(body: CourseBeatRequest) -> CourseBeatResponse:
    """Generate the next deep line-by-line beat in an active continuous masterclass."""
    return await generate_course_beat(body)


@router.post("/resolve-doubt", response_model=DoubtResolveResponse)
async def resolve_doubt_endpoint(body: DoubtResolveRequest) -> DoubtResolveResponse:
    """Pause the teacher mid-board and generate a step-by-step clarification for a student's doubt."""
    return await resolve_student_doubt(body)


@router.post("/board-diagram", response_model=BoardDiagramResponse)
async def compile_board_diagram(body: BoardDiagramRequest) -> BoardDiagramResponse:
    """Synthesize a custom topic-specific dark-chalkboard SVG schematic."""
    return await generate_board_diagram_svg(body)


@router.post("/scene3d")
async def generate_dynamic_scene3d(body: Scene3DCompileRequest) -> dict[str, Any]:
    """Dynamically compile ANY math, physics, CS, or biology concept into Three.js SceneSpec."""
    return await compile_scene3d_spec(body)


@router.post("/visual-image")
async def generate_educational_visual(body: VisualImageRequest) -> dict[str, Any]:
    """Generate a live educational illustration/diagram via OmniRoute Gemini Flash Image."""
    full_prompt = f"{body.prompt}. Style: {body.style}. Clean educational diagram, crisp readable labels."
    try:
        return await generate_omniroute_image(full_prompt)
    except Exception as exc:
        return {"image_data_url": "", "error": str(exc), "source": "unavailable"}


@router.get("/suggestions")
async def tutor_suggestions() -> dict[str, Any]:
    """Return dynamic starter prompts from curated/generated roadmaps & uploaded study notes."""
    prompts: list[dict[str, Any]] = []
    try:
        roadmaps = await load_all_roadmaps()
    except Exception:
        roadmaps = {}
    for subject, payload in roadmaps.items():
        skills = payload.get("skills", [])
        if skills:
            pick = random.choice(skills)
            prompts.append(
                {"text": f"Teach me {pick['name']} clearly line by line", "subject": subject}
            )
    try:
        packs = await list_packs()
    except Exception:
        packs = []
    for pack in packs[:2]:
        prompts.append(
            {
                "text": f"Explain key concepts from '{pack['title']}' line by line",
                "subject": pack["subject"],
                "pack_id": pack["pack_id"],
            }
        )
    random.shuffle(prompts)
    return {"suggestions": prompts[:6]}
