"""FastAPI Interview Prep, WebRTC Digital Human (Tavus CVI) & Dynamic Magic Canvas API."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.app.core.avatar_studio import (
    build_svg_studio_portrait,
    derive_avatar_palette,
    get_or_create_portrait,
)
from backend.app.core.config import settings
from backend.app.core.llm_client import (
    extract_json_object,
    post_omniroute_chat,
)

router = APIRouter()

TAVUS_API_BASE = "https://tavusapi.com"
_CATALOG_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "interview_personas" / "catalog.json"
_CUSTOM_HIRING_PERSONAS: dict[str, dict[str, Any]] = {}
_INTERVIEW_SESSIONS: dict[str, dict[str, Any]] = {}
_PORTRAIT_CACHE: dict[str, str] = {}
_TAVUS_RUNTIME: dict[str, str] = {"api_key": "", "replica_id": "", "persona_id": ""}

_VOICE_DEFAULTS: dict[str, str] = {
    "systems-design": "en-US-AndrewNeural",
    "ml-engineer": "en-US-AriaNeural",
    "ai-pm": "en-GB-SoniaNeural",
    "behavioral": "en-US-JennyNeural",
    "swe-i": "en-IN-PrabhatNeural",
    "swe-ii": "en-US-GuyNeural",
    "devops-sre": "en-GB-RyanNeural",
    "data-engineer": "en-IN-NeerjaNeural",
    "debugging": "en-US-DavisNeural",
    "frontend": "en-US-EmmaNeural",
}


def resolve_tavus_config() -> dict[str, str]:
    """Resolve Tavus CVI credentials from runtime overrides, settings, or env."""
    api_key = (_TAVUS_RUNTIME["api_key"] or settings.TAVUS_API_KEY or os.environ.get("TAVUS_API_KEY", "")).strip()
    replica_id = (_TAVUS_RUNTIME["replica_id"] or settings.TAVUS_REPLICA_ID or os.environ.get("TAVUS_REPLICA_ID", "")).strip()
    persona_id = (_TAVUS_RUNTIME["persona_id"] or settings.TAVUS_PERSONA_ID or os.environ.get("TAVUS_PERSONA_ID", "")).strip()
    return {"api_key": api_key, "replica_id": replica_id, "persona_id": persona_id}


def _load_catalog() -> list[dict[str, Any]]:
    if not _CATALOG_PATH.exists():
        return []
    with open(_CATALOG_PATH, encoding="utf-8") as f:
        data = json.load(f)
    return list(data.get("agents", []))


def _find_persona(slug: str) -> dict[str, Any] | None:
    if slug in _CUSTOM_HIRING_PERSONAS:
        return _CUSTOM_HIRING_PERSONAS[slug]
    for item in _load_catalog():
        if item["slug"] == slug:
            return item
    return None


class CustomHiringPersonaRequest(BaseModel):
    """Create a realistic custom AI Hiring Interviewer tailored to a company & job description."""

    display_name: str = Field(..., min_length=2, max_length=120)
    company: str = Field(default="Top Tech / Startup")
    role: str = Field(..., min_length=2, max_length=120)
    category: str = Field(default="systems-design")
    strictness: str = Field(default="high_bar", description="supportive | standard | high_bar")
    job_description: str = Field(default="")
    voice: str = Field(default="en-US-AndrewNeural")
    generate_portrait: bool = Field(default=True)


class PortraitRequest(BaseModel):
    """Request an AI-generated photorealistic studio host portrait for an agent persona."""

    persona_slug: str
    visual_cue: str = Field(default="")
    force_refresh: bool = Field(default=False)


class StartInterviewRequest(BaseModel):
    """Begin a realistic multi-stage mock interview with an AI Hiring Persona."""

    persona_slug: str
    candidate_level: str = Field(default="Senior", description="Junior | Mid-Level | Senior | Staff")
    focus_topic: str = Field(default="")


class InterviewTurnRequest(BaseModel):
    """Submit candidate answer, live Python code + stdout, or whiteboard summary."""

    session_id: str
    message: str = Field(default="")
    code_submission: str = Field(default="")
    code_output: str = Field(default="")
    whiteboard_summary: str = Field(default="")
    request_hint: bool = Field(default=False)


class FinishInterviewRequest(BaseModel):
    """Request final 4-pillar Hiring Committee Scorecard & Speech Delivery Report."""

    session_id: str
    delivery_metrics: dict[str, Any] = Field(default_factory=dict)


class TavusConfigUpdateRequest(BaseModel):
    """Update runtime Tavus CVI credentials from Settings UI and optionally verify connection."""

    api_key: str = Field(default="")
    replica_id: str = Field(default="")
    persona_id: str = Field(default="")
    test_connection: bool = Field(default=False)


class WebRtcSessionRequest(BaseModel):
    """Start a real-time WebRTC digital human interview (Tavus CVI or local WebSocket VAD fallback)."""

    persona_slug: str
    candidate_level: str = Field(default="Senior", description="Junior | Mid-Level | Senior | Staff")
    focus_topic: str = Field(default="")
    force_local: bool = Field(default=False)


class WebRtcEndRequest(BaseModel):
    """End an active Tavus WebRTC conversation cleanly."""

    conversation_id: str = Field(..., min_length=1)


@router.get("/personas")
async def list_hiring_personas(category: str | None = None) -> dict[str, Any]:
    """List all 45 MIT InterviewMentor agents plus user-created custom hiring personas."""
    items = list(_CUSTOM_HIRING_PERSONAS.values()) + _load_catalog()
    categories = sorted({str(p.get("category", "general")) for p in items})
    if category and category != "all":
        items = [p for p in items if p.get("category") == category]

    lightweight = [
        {
            "slug": p["slug"],
            "category": p.get("category", "general"),
            "title": p.get("title", p["slug"]),
            "description": p.get("description", ""),
            "target_role": p.get("target_role", ""),
            "difficulty": p.get("difficulty", "Medium"),
            "voice": p.get("voice") or _VOICE_DEFAULTS.get(str(p.get("category", "")), "en-US-AndrewNeural"),
            "portrait_url": p.get("portrait_url") or _PORTRAIT_CACHE.get(str(p["slug"]), ""),
            "is_custom": bool(p.get("is_custom", False)),
            "source_license": p.get("source_license", "MIT (PrepLabsAI/InterviewMentor)"),
        }
        for p in items
    ]
    return {"count": len(lightweight), "categories": categories, "personas": lightweight}


@router.post("/personas/portrait")
async def generate_persona_portrait(body: PortraitRequest) -> dict[str, Any]:
    """Generate or load disk-cached studio portrait for a hiring interviewer persona."""
    persona = _find_persona(body.persona_slug)
    title = persona.get("title", body.persona_slug) if persona else body.persona_slug
    role = persona.get("target_role", "Engineering Leader") if persona else "Engineering Leader"
    prompt = (
        f"Photorealistic studio webcam portrait of a calm, intelligent tech interviewer hosting a live session for {title} ({role}). "
        f"{body.visual_cue} Warm key lighting, dark obsidian slate studio backdrop, subtle cyan/amber rim light, direct eye contact, natural attire, ultra crisp photography."
    )
    res = await get_or_create_portrait(
        f"hiring_{body.persona_slug}",
        prompt,
        str(title),
        str(role),
        force_refresh=body.force_refresh,
    )
    if res.get("portrait_url"):
        _PORTRAIT_CACHE[body.persona_slug] = str(res["portrait_url"])
    return {"persona_slug": body.persona_slug, **res}


@router.post("/personas/custom")
async def create_custom_hiring_persona(body: CustomHiringPersonaRequest) -> dict[str, Any]:
    """Build a tailored hiring manager / interviewer persona from any company or JD."""
    slug = f"custom_{''.join(c if c.isalnum() else '_' for c in body.display_name.lower()).strip('_')}_{uuid4().hex[:4]}"
    palette = derive_avatar_palette(f"{slug}:{body.display_name}:{body.role}")
    portrait_url = build_svg_studio_portrait(body.display_name, f"{body.role} · {body.company}", palette)
    if body.generate_portrait:
        res = await get_or_create_portrait(
            f"hiring_{slug}",
            (
                f"Photorealistic webcam portrait of {body.display_name}, a {body.role} hiring interviewer at {body.company}. "
                "Dark modern studio office, soft warm key light, confident welcoming expression, sharp photography."
            ),
            body.display_name,
            f"{body.role} · {body.company}",
        )
        portrait_url = str(res.get("portrait_url") or portrait_url)

    persona_obj: dict[str, Any] = {
        "slug": slug,
        "category": body.category,
        "title": f"{body.display_name} ({body.company})",
        "description": f"{body.role} interviewer calibrated at {body.strictness} hiring bar.",
        "target_role": body.role,
        "difficulty": "Hard" if body.strictness == "high_bar" else "Medium",
        "voice": body.voice,
        "portrait_url": portrait_url,
        "is_custom": True,
        "persona_prompt": (
            f"You are {body.display_name}, {body.role} at {body.company}. Strictness: {body.strictness}. "
            f"Evaluate candidates realistically against this role spec: {body.job_description or body.role}."
        ),
        "core_mission": f"Assess practical depth, clarity, trade-offs, and ownership for {body.role} at {body.company}.",
        "evaluation_rubric": "Problem Navigation | Solution Design | Technical Excellence | Communication",
        "problems_reference": body.job_description[:1500],
        "source_license": "Custom Hiring Persona",
    }
    _CUSTOM_HIRING_PERSONAS[slug] = persona_obj
    if portrait_url:
        _PORTRAIT_CACHE[slug] = portrait_url
    return {"persona": persona_obj}


def _normalize_visual_directive(
    raw_directive: Any,
    *,
    problem_title: str,
    problem_statement: str,
    category: str,
    starter_code: str = "",
) -> dict[str, Any]:
    """Validate and normalize AI-controlled Magic Canvas directives."""
    if not isinstance(raw_directive, dict):
        return {"mode": "none", "title": ""}

    mode = str(raw_directive.get("mode", "none")).strip().lower()
    if mode not in {"none", "architecture", "coding", "scenario_card"}:
        mode = "none"

    title = str(raw_directive.get("title") or problem_title or "").strip()
    if mode == "none":
        return {"mode": "none", "title": ""}

    if mode == "coding":
        raw_c = raw_directive.get("coding")
        coding_raw: dict[str, Any] = raw_c if isinstance(raw_c, dict) else {}
        raw_tc = coding_raw.get("test_cases")
        test_cases = []
        for tc in raw_tc if isinstance(raw_tc, list) else []:
            if isinstance(tc, dict):
                test_cases.append(
                    {
                        "input": str(tc.get("input", "")),
                        "expected": str(tc.get("expected", "")),
                        "note": str(tc.get("note", "")),
                    }
                )
        return {
            "mode": "coding",
            "title": str(coding_raw.get("title") or title),
            "coding": {
                "title": str(coding_raw.get("title") or title),
                "prompt": str(coding_raw.get("prompt") or problem_statement),
                "starter_code": str(coding_raw.get("starter_code") or starter_code or "def solve():\n    pass\n"),
                "test_cases": test_cases,
                "data_structure_hint": str(coding_raw.get("data_structure_hint", "")),
            },
        }

    if mode == "architecture":
        raw_a = raw_directive.get("architecture")
        arch_raw: dict[str, Any] = raw_a if isinstance(raw_a, dict) else {}
        raw_nodes = arch_raw.get("nodes")
        nodes = []
        for idx, n in enumerate(raw_nodes if isinstance(raw_nodes, list) else []):
            if isinstance(n, dict) and n.get("label"):
                status = str(n.get("status", "healthy")).lower()
                if status not in {"healthy", "warning", "bottleneck"}:
                    status = "healthy"
                nodes.append(
                    {
                        "id": str(n.get("id") or f"node_{idx}"),
                        "label": str(n.get("label")),
                        "role": str(n.get("role", "component")),
                        "status": status,
                        "latency_ms": int(n.get("latency_ms", 15)) if str(n.get("latency_ms", "")).isdigit() else 15,
                        "note": str(n.get("note", "")),
                    }
                )
        raw_edges = arch_raw.get("edges")
        edges = []
        for e in raw_edges if isinstance(raw_edges, list) else []:
            if isinstance(e, dict) and e.get("source") and e.get("target"):
                edges.append(
                    {
                        "source": str(e["source"]),
                        "target": str(e["target"]),
                        "label": str(e.get("label", "")),
                        "active": bool(e.get("active", True)),
                    }
                )
        raw_hl = arch_raw.get("highlight_ids")
        highlights = [str(x) for x in raw_hl] if isinstance(raw_hl, list) else []
        if not nodes:
            return {"mode": "none", "title": ""}
        return {
            "mode": "architecture",
            "title": title,
            "architecture": {
                "nodes": nodes,
                "edges": edges,
                "highlight_ids": highlights,
                "probe_question": str(arch_raw.get("probe_question", "")),
            },
        }

    # scenario_card
    raw_sc = raw_directive.get("scenario_card")
    card_raw: dict[str, Any] = raw_sc if isinstance(raw_sc, dict) else {}
    raw_items = card_raw.get("items")
    items = []
    for item in raw_items if isinstance(raw_items, list) else []:
        if isinstance(item, dict) and item.get("label"):
            items.append(
                {
                    "label": str(item["label"]),
                    "value": str(item.get("value", "")),
                    "status": str(item.get("status", "info")),
                }
            )
    return {
        "mode": "scenario_card",
        "title": str(card_raw.get("title") or title),
        "scenario_card": {
            "title": str(card_raw.get("title") or title),
            "summary": str(card_raw.get("summary") or problem_statement),
            "items": items,
        },
    }


async def create_interview_session_data(
    persona_slug: str,
    candidate_level: str = "Senior",
    focus_topic: str = "",
) -> dict[str, Any]:
    """Create a realistic mock interview session with AI-driven opening & visual_directive."""
    persona = _find_persona(persona_slug)
    if persona is None:
        raise HTTPException(status_code=404, detail=f"Hiring persona not found: {persona_slug}")

    sid = f"int_{uuid4().hex[:10]}"
    category = str(persona.get("category", "general"))
    sys_prompt = (
        f"You are conducting a live realistic {candidate_level} video interview.\n"
        f"PERSONA:\n{persona.get('persona_prompt', '')}\n"
        f"CORE MISSION:\n{persona.get('core_mission', '')}\n"
        f"PROBLEMS REFERENCE:\n{str(persona.get('problems_reference', ''))[:1400]}\n\n"
        "Respond strictly with valid JSON containing natural spoken greeting + opening question AND an adaptive `visual_directive`.\n"
        "Use visual_directive.mode='none' for conversational intros/behavioral prompts, 'coding' for coding challenges (with problem & test_cases), "
        "'architecture' for system design problems (emit nodes/edges tailored ONLY to this exact problem), or 'scenario_card' for SQL/PM/debugging cases.\n"
        'JSON schema: {"opening_message": "...", "problem_title": "...", "problem_statement": "...", '
        '"phase_label": "Phase 1: Framing & Discovery", '
        '"visual_directive": {"mode": "none|architecture|coding|scenario_card", "title": "...", '
        '"coding": {"title": "...", "prompt": "...", "starter_code": "...", "test_cases": [{"input": "...", "expected": "...", "note": "..."}], "data_structure_hint": "..."}, '
        '"architecture": {"nodes": [{"id": "n1", "label": "...", "role": "...", "status": "healthy|warning|bottleneck", "latency_ms": 15, "note": "..."}], "edges": [{"source": "n1", "target": "n2", "label": "...", "active": true}], "highlight_ids": [], "probe_question": "..."}, '
        '"scenario_card": {"title": "...", "summary": "...", "items": [{"label": "...", "value": "...", "status": "info|warning|ok"}]}}}'
    )
    user_prompt = (
        f"Start Phase 1 immediately in character for candidate level {candidate_level}. "
        f"{'Specific focus requested: ' + focus_topic if focus_topic else ''}"
    )

    try:
        raw = await post_omniroute_chat(
            sys_prompt,
            user_prompt,
            model="antigravity/gemini-3-flash",
            temperature=0.4,
            max_tokens=1100,
            timeout_s=7.5,
        )
        parsed = extract_json_object(raw)
        source = "omniroute_live"
    except Exception:
        source = "offline_fallback"
        is_code = category in {"swe-i", "swe-ii", "debugging"}
        is_arch = category in {"systems-design", "devops-sre"}
        problem_title = str(focus_topic or persona.get("title", "Technical Interview"))
        problem_stmt = str(persona.get("description", "Walk me through your approach step by step."))
        starter = "def solve(nums: list[int], target: int) -> list[int]:\n    pass\n" if is_code else ""
        if is_code:
            fallback_vd: dict[str, Any] = {
                "mode": "coding",
                "title": problem_title,
                "coding": {
                    "title": problem_title,
                    "prompt": problem_stmt,
                    "starter_code": starter,
                    "test_cases": [{"input": "nums=[2,7,11,15], target=9", "expected": "[0, 1]", "note": "Baseline case"}],
                    "data_structure_hint": "Explain time/space complexity before coding.",
                },
            }
        elif is_arch:
            fallback_vd = {
                "mode": "architecture",
                "title": f"{problem_title} — Baseline Scope",
                "architecture": {
                    "nodes": [
                        {"id": "clients", "label": "Clients", "role": "ingress", "status": "healthy", "latency_ms": 5, "note": "Initial scope"},
                        {"id": "service", "label": f"{focus_topic or 'Core'} Service", "role": "compute", "status": "warning", "latency_ms": 35, "note": "To be designed"},
                    ],
                    "edges": [{"source": "clients", "target": "service", "label": "HTTPS / gRPC", "active": True}],
                    "highlight_ids": ["service"],
                    "probe_question": "What throughput, storage, and consistency guarantees do we need first?",
                },
            }
        else:
            fallback_vd = {"mode": "none", "title": ""}

        parsed = {
            "opening_message": (
                f"Hi, glad we could connect. I'm leading your {candidate_level} {persona.get('target_role') or persona.get('title')} conversation today. "
                "To kick off, tell me briefly about a high-stakes technical challenge you owned end to end, and then we'll dive right in."
            ),
            "problem_title": problem_title,
            "problem_statement": problem_stmt,
            "phase_label": "Phase 1: Framing & Discovery",
            "visual_directive": fallback_vd,
        }

    visual_directive = _normalize_visual_directive(
        parsed.get("visual_directive"),
        problem_title=str(parsed.get("problem_title") or persona.get("title", "")),
        problem_statement=str(parsed.get("problem_statement") or ""),
        category=category,
        starter_code=str(parsed.get("starter_code", "")),
    )

    voice = persona.get("voice") or _VOICE_DEFAULTS.get(category, "en-US-AndrewNeural")
    session = {
        "session_id": sid,
        "persona": persona,
        "candidate_level": candidate_level,
        "phase": 1,
        "phase_label": str(parsed.get("phase_label", "Phase 1: Framing & Discovery")),
        "problem_title": str(parsed.get("problem_title", persona.get("title"))),
        "problem_statement": str(parsed.get("problem_statement", "")),
        "visual_directive": visual_directive,
        "history": [{"role": "interviewer", "content": str(parsed.get("opening_message", ""))}],
        "voice": voice,
    }
    _INTERVIEW_SESSIONS[sid] = session
    return {
        "session_id": sid,
        "persona_slug": persona["slug"],
        "persona_title": persona.get("title"),
        "target_role": persona.get("target_role", ""),
        "voice": voice,
        "portrait_url": persona.get("portrait_url") or _PORTRAIT_CACHE.get(persona["slug"], ""),
        "phase": 1,
        "phase_label": session["phase_label"],
        "opening_message": str(parsed.get("opening_message", "")),
        "problem_title": session["problem_title"],
        "problem_statement": session["problem_statement"],
        "visual_directive": visual_directive,
        "starter_code": visual_directive.get("coding", {}).get("starter_code", "") if visual_directive.get("mode") == "coding" else "",
        "source": source,
    }


async def process_interview_turn_data(
    *,
    session_id: str,
    message: str,
    code_submission: str = "",
    code_output: str = "",
    whiteboard_summary: str = "",
    request_hint: bool = False,
) -> dict[str, Any]:
    """Process one candidate speech/code turn and emit natural reply + updated visual_directive."""
    session = _INTERVIEW_SESSIONS.get(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail=f"Interview session not found: {session_id}")

    persona = session["persona"]
    category = str(persona.get("category", "general"))
    candidate_entry = message.strip()
    if code_submission.strip():
        candidate_entry += f"\n\n[Submitted Code]:\n```python\n{code_submission[:1800]}\n```"
    if code_output.strip():
        candidate_entry += f"\n[Sandbox Execution Output]: {code_output[:600]}"
    if whiteboard_summary.strip():
        candidate_entry += f"\n[Visual Canvas Interaction]: {whiteboard_summary[:1000]}"

    session["history"].append({"role": "candidate", "content": candidate_entry})
    transcript = "\n\n".join(f"{h['role'].upper()}: {h['content']}" for h in session["history"][-8:])

    sys_prompt = (
        f"You are {persona.get('title')} conducting a live spoken {session['candidate_level']} video interview.\n"
        f"PERSONA:\n{persona.get('persona_prompt', '')}\n"
        f"HINTS REFERENCE:\n{str(persona.get('hints_reference', ''))[:1000]}\n"
        f"RUBRIC:\n{str(persona.get('evaluation_rubric', ''))[:800]}\n"
        "Respond naturally like a sharp human interviewer on a video call (concise spoken phrasing, 2-4 sentences). "
        "Probe weak assumptions, challenge complexity/edge-cases, and adapt `visual_directive` ONLY when helpful:\n"
        "- Keep `mode: 'none'` for pure conversational / behavioral turns.\n"
        "- Use `mode: 'architecture'` to dynamically build/update nodes/edges reflecting what the candidate actually proposed (highlight bottlenecks!).\n"
        "- Use `mode: 'coding'` with test_cases/starter_code when transitioning to implementation.\n"
        "- Use `mode: 'scenario_card'` for metrics, schema tables, or log inspection.\n"
        "Respond ONLY with valid JSON: "
        '{"interviewer_reply": "...", "next_phase": 1..4, "phase_label": "...", '
        '"signal_note": "brief private assessment note", '
        '"visual_directive": {"mode": "none|architecture|coding|scenario_card", "title": "..."}}'
    )
    user_prompt = (
        f"Current Phase: {session['phase']} ({session['phase_label']})\n"
        f"Current Visual Mode: {session.get('visual_directive', {}).get('mode', 'none')}\n"
        f"Hint Explicitly Requested: {request_hint}\n\n"
        f"TRANSCRIPT SO FAR:\n{transcript}"
    )

    try:
        raw = await post_omniroute_chat(
            sys_prompt,
            user_prompt,
            model="antigravity/gemini-3-flash",
            temperature=0.4,
            max_tokens=1000,
            timeout_s=7.5,
        )
        parsed = extract_json_object(raw)
        reply = str(parsed.get("interviewer_reply", ""))
        next_phase = min(4, max(1, int(parsed.get("next_phase", session["phase"]))))
        phase_label = str(parsed.get("phase_label", session["phase_label"]))
        signal_note = str(parsed.get("signal_note", ""))
        visual_directive = _normalize_visual_directive(
            parsed.get("visual_directive"),
            problem_title=str(session.get("problem_title", "")),
            problem_statement=str(session.get("problem_statement", "")),
            category=category,
            starter_code=code_submission,
        )
        source = "omniroute_live"
    except Exception:
        source = "offline_fallback"
        next_phase = min(4, session["phase"] + 1)
        phase_labels = {
            1: "Phase 1: Framing & Discovery",
            2: "Phase 2: Core Algorithm / Architecture",
            3: "Phase 3: Implementation & Trade-offs",
            4: "Phase 4: Scaling & Edge-Case Deep Dive",
        }
        phase_label = phase_labels[next_phase]
        reply = (
            "That makes sense. Let's pressure-test that decision — what happens to tail latency and correctness if traffic spikes 10x or a dependency stalls?"
        )
        signal_note = "Probing failure handling and worst-case trade-offs."
        visual_directive = session.get("visual_directive", {"mode": "none", "title": ""})

    session["phase"] = next_phase
    session["phase_label"] = phase_label
    session["visual_directive"] = visual_directive
    session["history"].append({"role": "interviewer", "content": reply})

    return {
        "session_id": session_id,
        "interviewer_reply": reply,
        "phase": next_phase,
        "phase_label": phase_label,
        "signal_note": signal_note,
        "visual_directive": visual_directive,
        "voice": session["voice"],
        "source": source,
    }


@router.get("/webrtc/config")
async def get_webrtc_config() -> dict[str, Any]:
    """Inspect whether Tavus real-time WebRTC CVI credentials are configured."""
    cfg = resolve_tavus_config()
    key = cfg["api_key"]
    return {
        "configured": bool(key),
        "key_hint": f"...{key[-4:]}" if len(key) >= 4 else "",
        "replica_id": cfg["replica_id"],
        "persona_id": cfg["persona_id"],
    }


@router.post("/webrtc/config")
async def update_webrtc_config(body: TavusConfigUpdateRequest) -> dict[str, Any]:
    """Save runtime Tavus CVI credentials and optionally verify live API connectivity."""
    if body.api_key.strip():
        _TAVUS_RUNTIME["api_key"] = body.api_key.strip()
    if body.replica_id.strip():
        _TAVUS_RUNTIME["replica_id"] = body.replica_id.strip()
    if body.persona_id.strip():
        _TAVUS_RUNTIME["persona_id"] = body.persona_id.strip()

    cfg = resolve_tavus_config()
    verification: dict[str, Any] = {"tested": False}

    if body.test_connection:
        if not cfg["api_key"]:
            verification = {"tested": True, "ok": False, "detail": "TAVUS_API_KEY is empty."}
        else:
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    probe_url = (
                        f"{TAVUS_API_BASE}/v2/personas/{cfg['persona_id']}"
                        if cfg["persona_id"]
                        else f"{TAVUS_API_BASE}/v2/replicas"
                    )
                    res = await client.get(
                        probe_url,
                        headers={"x-api-key": cfg["api_key"]},
                    )
                verification = {
                    "tested": True,
                    "ok": res.status_code < 400,
                    "status_code": res.status_code,
                    "detail": "Tavus CVI verified." if res.status_code < 400 else res.text[:240],
                }
            except Exception as exc:
                verification = {"tested": True, "ok": False, "detail": str(exc)}

    return {
        "configured": bool(cfg["api_key"]),
        "key_hint": f"...{cfg['api_key'][-4:]}" if len(cfg["api_key"]) >= 4 else "",
        "replica_id": cfg["replica_id"],
        "persona_id": cfg["persona_id"],
        "verification": verification,
    }


@router.post("/webrtc/session")
async def start_webrtc_interview_session(body: WebRtcSessionRequest) -> dict[str, Any]:
    """Create a live WebRTC Tavus CVI room or fall back seamlessly to local real-time WebSocket VAD."""
    session_data = await create_interview_session_data(
        persona_slug=body.persona_slug,
        candidate_level=body.candidate_level,
        focus_topic=body.focus_topic,
    )
    sid = session_data["session_id"]
    session = _INTERVIEW_SESSIONS[sid]
    cfg = resolve_tavus_config()

    mode = "local_realtime"
    conversation_id = ""
    conversation_url = ""
    fallback_reason = "TAVUS_API_KEY not set — running local hands-free WebSocket + VAD + 3D avatar."

    if cfg["api_key"] and not body.force_local:
        persona = session["persona"]
        persona_id = cfg["persona_id"]
        replica_id = cfg["replica_id"]
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                if not replica_id:
                    rep_resp = await client.get(
                        f"{TAVUS_API_BASE}/v2/replicas",
                        headers={"x-api-key": cfg["api_key"]},
                    )
                    if rep_resp.status_code < 400:
                        reps = rep_resp.json().get("data") or []
                        ready = [r for r in reps if r.get("status") in {"completed", "ready", None} and r.get("replica_id")]
                        if ready:
                            replica_id = str(ready[0]["replica_id"])

                if not persona_id:
                    p_resp = await client.post(
                        f"{TAVUS_API_BASE}/v2/personas",
                        headers={"x-api-key": cfg["api_key"], "Content-Type": "application/json"},
                        json={
                            "persona_name": str(persona.get("title", "EduAI Interviewer"))[:80],
                            "system_prompt": str(persona.get("persona_prompt", ""))[:1800],
                            "pipeline_mode": "full",
                            **({"default_replica_id": replica_id} if replica_id else {}),
                        },
                    )
                    if p_resp.status_code < 400:
                        persona_id = str(p_resp.json().get("persona_id", ""))

                if persona_id:
                    payload: dict[str, Any] = {
                        "persona_id": persona_id,
                        "conversation_name": f"Interview — {persona.get('title', 'Candidate')} ({body.candidate_level})",
                        "conversational_context": (
                            f"Role: {persona.get('target_role') or persona.get('title')}. Candidate Level: {body.candidate_level}. "
                            f"Persona: {persona.get('persona_prompt', '')[:900]} "
                            f"Opening Goal: {session_data['problem_statement'][:400]}"
                        ),
                        "properties": {
                            "enable_closed_captions": True,
                            "max_call_duration": 900,
                        },
                    }
                    if replica_id:
                        payload["replica_id"] = replica_id

                    resp = await client.post(
                        f"{TAVUS_API_BASE}/v2/conversations",
                        headers={"x-api-key": cfg["api_key"], "Content-Type": "application/json"},
                        json=payload,
                    )
                    if resp.status_code < 400:
                        tavus_data = resp.json()
                        conversation_url = str(tavus_data.get("conversation_url", ""))
                        conversation_id = str(tavus_data.get("conversation_id", ""))
                        if conversation_url:
                            mode = "tavus_webrtc"
                            fallback_reason = ""
                            session["tavus_conversation_id"] = conversation_id
                    else:
                        fallback_reason = f"Tavus API HTTP {resp.status_code}: {resp.text[:160]}"
                else:
                    fallback_reason = "Could not resolve or create a Tavus persona_id from TAVUS_API_KEY."
        except Exception as exc:
            fallback_reason = f"Tavus request error: {exc}"

    return {
        **session_data,
        "mode": mode,
        "conversation_id": conversation_id,
        "conversation_url": conversation_url,
        "ws_url": f"/api/v1/ws/interview/{sid}",
        "fallback_reason": fallback_reason,
    }


@router.post("/webrtc/end")
async def end_webrtc_conversation(body: WebRtcEndRequest) -> dict[str, Any]:
    """Terminate an active Tavus CVI WebRTC room cleanly."""
    cfg = resolve_tavus_config()
    if not cfg["api_key"]:
        return {"status": "ended_local", "conversation_id": body.conversation_id}

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"{TAVUS_API_BASE}/v2/conversations/{body.conversation_id}/end",
                headers={"x-api-key": cfg["api_key"], "Content-Type": "application/json"},
            )
        return {"status": "ended", "http_status": resp.status_code, "conversation_id": body.conversation_id}
    except Exception as exc:
        return {"status": "ended_with_warning", "detail": str(exc), "conversation_id": body.conversation_id}


@router.post("/start")
async def start_mock_interview(body: StartInterviewRequest) -> dict[str, Any]:
    """Launch a structured realistic mock interview session in character."""
    return await create_interview_session_data(
        persona_slug=body.persona_slug,
        candidate_level=body.candidate_level,
        focus_topic=body.focus_topic,
    )


@router.post("/turn")
async def interview_turn(body: InterviewTurnRequest) -> dict[str, Any]:
    """Process candidate answer, code run, or visual interaction and emit sharp follow-up."""
    return await process_interview_turn_data(
        session_id=body.session_id,
        message=body.message,
        code_submission=body.code_submission,
        code_output=body.code_output,
        whiteboard_summary=body.whiteboard_summary,
        request_hint=body.request_hint,
    )


@router.post("/finish")
async def finish_interview(body: FinishInterviewRequest) -> dict[str, Any]:
    """Generate final 4-pillar Hiring Committee Scorecard + Speech Delivery Report."""
    session = _INTERVIEW_SESSIONS.get(body.session_id)
    if session is None:
        raise HTTPException(status_code=404, detail=f"Interview session not found: {body.session_id}")

    persona = session["persona"]
    transcript = "\n\n".join(f"{h['role'].upper()}: {h['content']}" for h in session["history"])
    metrics_summary = json.dumps(body.delivery_metrics or {})

    sys_prompt = (
        "You are a senior Hiring Committee Chair scoring a live technical video interview.\n"
        "Respond ONLY with valid JSON:\n"
        '{"verdict": "Strong Hire|Hire|Lean Hire|No Hire", "overall_score": 1..100, '
        '"pillars": [{"name": "Problem Navigation", "score": 1..4, "evidence": "..."}, '
        '{"name": "Solution Design", "score": 1..4, "evidence": "..."}, '
        '{"name": "Technical Excellence", "score": 1..4, "evidence": "..."}, '
        '{"name": "Communication", "score": 1..4, "evidence": "..."}], '
        '"strengths": ["..."], '
        '"communication_coaching": [{"quote": "...", "issue": "...", "suggested_rephrase": "..."}], '
        '"gaps_to_study": [{"topic": "...", "why": "..."}]}'
    )
    user_prompt = (
        f"Role/Persona: {persona.get('title')} ({session['candidate_level']})\n"
        f"Measured Voice Delivery Metrics: {metrics_summary}\n\n"
        f"FULL TRANSCRIPT:\n{transcript[:5000]}"
    )

    try:
        raw = await post_omniroute_chat(sys_prompt, user_prompt, temperature=0.25, max_tokens=1500)
        parsed = extract_json_object(raw)
        parsed["source"] = "omniroute_live"
        return parsed
    except Exception:
        return {
            "verdict": "Lean Hire",
            "overall_score": 76,
            "pillars": [
                {"name": "Problem Navigation", "score": 3, "evidence": "Clarified problem boundaries cleanly."},
                {"name": "Solution Design", "score": 3, "evidence": "Proposed functional baseline approach."},
                {"name": "Technical Excellence", "score": 3, "evidence": "Demonstrated core engineering reasoning under probing."},
                {"name": "Communication", "score": 3, "evidence": "Communicated reasoning concisely across turns."},
            ],
            "strengths": ["Structured reasoning", "Responsiveness to follow-up probes"],
            "communication_coaching": [
                {
                    "quote": "Baseline spoken turn",
                    "issue": "Pause briefly before deep-dives to eliminate filler transitions.",
                    "suggested_rephrase": "Lead with the headline constraint first, then break down two concrete trade-offs.",
                }
            ],
            "gaps_to_study": [{"topic": str(session["problem_title"]), "why": "Review edge cases and failure recovery trade-offs."}],
            "source": "offline_fallback",
        }
