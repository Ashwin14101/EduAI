"""Shared async OmniRoute chat, SSE streaming, and live image generation client.
Adds: 1.2s hedged racing, canonical Beat dedup, session_trace.jsonl recorder.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import time
import uuid
from collections.abc import AsyncIterator
from dataclasses import asdict, dataclass
from typing import Any

import httpx

from backend.app.core.config import settings


def resolve_omniroute_api_key() -> str:
    """Resolve gateway key cleanly from Settings or active shell environment."""
    return (
        settings.OMNIROUTE_API_KEY
        or os.environ.get("OMNIROUTE_API_KEY", "")
        or os.environ.get("ANTHROPIC_AUTH_TOKEN", "")
        or os.environ.get("OPENAI_API_KEY", "")
    ).strip()


def _build_headers() -> dict[str, str]:
    headers = {"Content-Type": "application/json"}
    key = resolve_omniroute_api_key()
    if key:
        headers["Authorization"] = f"Bearer {key}"
    return headers


# ─── Hedged Racing & Canonical Dedup ───

HEDGE_DEADLINE_S = 1.2
CANONICAL_CACHE: dict[str, str] = {}
EWMA_LATENCY: dict[str, float] = {}  # model -> EWMA latency (seconds)
EWMA_ALPHA = 0.3
CIRCUIT_OPEN_LATENCY = 25.0  # seconds — trip breaker if EWMA exceeds this


@dataclass
class TraceRecord:
    """Single LLM call trace for session_trace.jsonl deterministic replay."""
    trace_id: str
    timestamp: float
    model: str
    tier: str
    prompt_hash: str
    canonical_key: str | None
    latency_ms: float
    status: str  # "ok" | "hedge_lost" | "error" | "cache_hit"
    tokens_in: int
    tokens_out: int


def _canonical_key(
    pack_id: str | None,
    act_id: str | None,
    beat_id: str | None,
    persona: str,
    lang: str,
    prompt_sig: str = "",
) -> str:
    """Deterministic cache key for Beat/TTS or ad-hoc prompt deduplication."""
    if pack_id is not None or act_id is not None or beat_id is not None:
        return f"beat:{pack_id or 'default'}:{act_id or '0'}:{beat_id or '0'}:{persona}:{lang}"
    return f"prompt:{prompt_sig}:{persona}:{lang}"


def _record_trace(rec: TraceRecord) -> None:
    """Append a trace record to session_trace.jsonl (best-effort, never blocks)."""
    try:
        with open("session_trace.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(asdict(rec)) + "\n")
    except OSError:
        pass  # Never fail a request due to trace IO


def _ewma_update(model: str, latency_s: float) -> float:
    """Update and return EWMA latency for a model."""
    prev = EWMA_LATENCY.get(model, latency_s)
    new = EWMA_ALPHA * latency_s + (1 - EWMA_ALPHA) * prev
    EWMA_LATENCY[model] = new
    return new


def _is_circuit_open(model: str) -> bool:
    """Check if circuit breaker is tripped for a model."""
    return EWMA_LATENCY.get(model, 0.0) > CIRCUIT_OPEN_LATENCY


def _recover_truncated_json(text: str) -> dict[str, Any] | None:
    """Recover top-level keys from a truncated JSON object response."""
    start = text.find("{")
    if start == -1:
        return None
    frag = re.sub(r'(?<!\\)\\(?![\\/"bfnrtu])', r"\\\\", text[start:].strip())
    # Walk string/bracket state to find clean rollback point & unclosed stack
    in_str = False
    escape = False
    stack: list[str] = []
    last_complete_comma = -1
    last_array_item_end = -1
    for i, ch in enumerate(frag):
        if escape:
            escape = False
            continue
        if ch == "\\" and in_str:
            escape = True
            continue
        if ch == '"':
            in_str = not in_str
            continue
        if in_str:
            continue
        if ch in "{[":
            stack.append(ch)
        elif ch == "}" and stack and stack[-1] == "{":
            stack.pop()
            if stack and stack[-1] == "[":
                last_array_item_end = i + 1
            if not stack:
                try:
                    obj = json.loads(frag[: i + 1])
                    if isinstance(obj, dict):
                        return obj
                except json.JSONDecodeError:
                    pass
        elif ch == "]" and stack and stack[-1] == "[":
            stack.pop()
        elif ch == "," and len(stack) >= 1:
            last_complete_comma = i

    for cut in (last_array_item_end, last_complete_comma):
        if cut <= 0:
            continue
        trimmed = frag[:cut].rstrip().rstrip(",")
        # Recompute stack on trimmed prefix
        s2: list[str] = []
        ins = False
        esc = False
        for ch in trimmed:
            if esc:
                esc = False
                continue
            if ch == "\\" and ins:
                esc = True
                continue
            if ch == '"':
                ins = not ins
                continue
            if ins:
                continue
            if ch in "{[":
                s2.append(ch)
            elif ch == "}" and s2 and s2[-1] == "{":
                s2.pop()
            elif ch == "]" and s2 and s2[-1] == "[":
                s2.pop()
        closing = "".join("]" if c == "[" else "}" for c in reversed(s2))
        try:
            obj = json.loads(trimmed + closing)
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            pass
    return None


_LATEX_CTRL_TAB_RE = re.compile(
    r"\t(?=(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|au|anh?|frac|riangle|op|herefore)\b|o(?![a-zA-Z]))"
)
_LATEX_CTRL_NL_RE = re.compile(
    r"\n(?=(?:abla|eq|ot(?:in)?|ewline|atural|less|exists|sim|approx|u)\b)"
)
_LATEX_CTRL_CR_RE = re.compile(r"\r(?=[a-zA-Z])")


def _restore_latex_control_chars(value: Any) -> Any:
    """Restore LaTeX backslash commands mangled into JSON control escapes (e.g. \\f->formfeed)."""
    if isinstance(value, str):
        s = value.replace("\x0c", r"\f").replace("\x08", r"\b")
        s = _LATEX_CTRL_CR_RE.sub(r"\\r", s)
        s = _LATEX_CTRL_TAB_RE.sub(r"\\t", s)
        s = _LATEX_CTRL_NL_RE.sub(r"\\n", s)
        return s
    if isinstance(value, list):
        return [_restore_latex_control_chars(v) for v in value]
    if isinstance(value, dict):
        return {k: _restore_latex_control_chars(v) for k, v in value.items()}
    return value


def extract_json_object(raw: str) -> dict[str, Any]:
    """Parse a JSON object cleanly even if wrapped in markdown fences or slightly unescaped."""
    cleaned = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)(?:```|$)", cleaned)
    if fence and "{" in fence.group(1):
        cleaned = fence.group(1).strip()

    candidates = [cleaned]
    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if match:
        candidates.append(match.group(0))

    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return _restore_latex_control_chars(parsed)
        except json.JSONDecodeError:
            # Repair common single backslash LaTeX escapes inside JSON strings
            repaired = re.sub(r'(?<!\\)\\(?![\\/"bfnrtu])', r"\\\\", candidate)
            try:
                parsed = json.loads(repaired)
                if isinstance(parsed, dict):
                    return _restore_latex_control_chars(parsed)
            except json.JSONDecodeError:
                continue

    recovered = _recover_truncated_json(cleaned)
    if recovered is not None:
        return _restore_latex_control_chars(recovered)
    raise ValueError("LLM response did not contain a valid JSON object")


def sanitize_chalk_svg(raw: str) -> str:
    """Extract and sanitize a safe <svg> blackboard sketch without scripts or handlers."""
    match = re.search(r"<svg[\s\S]*?</svg>", raw, re.IGNORECASE)
    if match:
        svg = match.group(0)
    elif "<svg" in raw.lower():
        start = raw.lower().find("<svg")
        svg = raw[start:]
        svg = re.sub(r"<[^>]*$", "", svg).rstrip() + "\n</svg>"
    else:
        return ""
    # Strip executable/unsafe tags and inline JS event handlers
    svg = re.sub(r"<\s*(?:script|foreignObject|iframe|object|embed)[^>]*>[\s\S]*?<\s*/\s*(?:script|foreignObject|iframe|object|embed)\s*>", "", svg, flags=re.IGNORECASE)
    svg = re.sub(r"\son[a-z]+\s*=\s*(?:\"[^\"]*\"|'[^']*')", "", svg, flags=re.IGNORECASE)
    svg = re.sub(r"javascript:", "", svg, flags=re.IGNORECASE)
    return svg.strip()


_DEAD_MODELS = frozenset({"antigravity/gemini-3.8-flash-low", "auto/best-fast"})


def _select_chat_candidates(model: str | None = None) -> tuple[list[str], list[str]]:
    """Return (active_candidates_ranked, all_unique_candidates) avoiding stalled models."""
    effective_model = None if model in _DEAD_MODELS else model
    orig_candidates = (
        [effective_model]
        if effective_model
        else [
            c
            for c in dict.fromkeys(
                [
                    settings.OMNIROUTE_CHAT_MODEL or "antigravity/gemini-3-flash",
                    "omni-channel-combo",
                    "antigravity/gemini-3.5-flash-lite",
                    "antigravity/gemini-3.1-flash-lite",
                    settings.OMNIROUTE_REASONING_MODEL or "antigravity/gemini-3-flash",
                ]
            )
            if c and c not in _DEAD_MODELS
        ]
    )
    healthy = [m for m in orig_candidates if not _is_circuit_open(m)] or orig_candidates[:1]
    # Prefer candidates with better observed EWMA latency while keeping unmeasured contenders ahead of >4s ones
    ranked = sorted(healthy, key=lambda m: EWMA_LATENCY.get(m, 3.0))
    return ranked, orig_candidates


async def post_omniroute_chat(
    system_prompt: str,
    user_prompt: str,
    *,
    model: str | None = None,
    temperature: float = 0.55,
    max_tokens: int = 1800,
    timeout_s: float = 28.0,
    pack_id: str | None = None,
    act_id: str | None = None,
    beat_id: str | None = None,
    persona: str = "mentor",
    lang: str = "en",
) -> str:
    """
    Send chat request with 1.2s hedged racing + canonical dedup.
    Returns first valid response within deadline; caches by canonical key.
    """
    url = f"{settings.OMNIROUTE_BASE_URL.rstrip('/')}/chat/completions"
    candidates, orig_candidates = _select_chat_candidates(model)

    # Canonical cache key for Beat dedup (or exact prompt digest for ad-hoc calls)
    prompt_sig = hashlib.sha256(
        f"{','.join(orig_candidates)}\0{system_prompt}\0{user_prompt}".encode("utf-8")
    ).hexdigest()[:24]
    ckey = _canonical_key(pack_id, act_id, beat_id, persona, lang, prompt_sig=prompt_sig)
    if ckey in CANONICAL_CACHE:
        _record_trace(TraceRecord(
            trace_id=str(uuid.uuid4()),
            timestamp=time.time(),
            model="cache",
            tier="T0",
            prompt_hash=prompt_sig[:16],
            canonical_key=ckey,
            latency_ms=0.0,
            status="cache_hit",
            tokens_in=0,
            tokens_out=0,
        ))
        return CANONICAL_CACHE[ckey]

    trace_id = str(uuid.uuid4())
    prompt_hash = prompt_sig[:16]
    start_time = time.perf_counter()

    async def _race_one(candidate_model: str) -> str | None:
        """Single model attempt; returns text or None on failure."""
        payload: dict[str, Any] = {
            "model": candidate_model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        try:
            per_attempt = min(timeout_s, max(HEDGE_DEADLINE_S + 2.5, 4.5))
            async with httpx.AsyncClient(timeout=httpx.Timeout(per_attempt, connect=3.0)) as client:
                resp = await client.post(url, headers=_build_headers(), json=payload)
                resp.raise_for_status()
                data: dict[str, Any] = resp.json()
                text = str(data["choices"][0]["message"]["content"]).strip()
                if text:
                    return text
        except Exception:
            return None
        return None

    # Fire candidates concurrently only when multiple models are eligible for racing
    if len(candidates) > 1:
        import asyncio
        tasks = [asyncio.create_task(_race_one(m)) for m in candidates]
        done, pending = await asyncio.wait(
            tasks, timeout=min(timeout_s, max(HEDGE_DEADLINE_S + 2.3, 4.0)), return_when=asyncio.FIRST_COMPLETED
        )
        for p in pending:
            p.cancel()
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)

        latency_ms = (time.perf_counter() - start_time) * 1000
        latency_s = latency_ms / 1000.0

        winner_text = None
        winner_model = "none"
        for task in done:
            try:
                result = task.result()
                if result:
                    winner_text = result
                    for m in candidates:
                        if not _is_circuit_open(m):
                            winner_model = m
                            break
                    break
            except Exception:
                pass

        if winner_text:
            _ewma_update(winner_model, latency_s)
            CANONICAL_CACHE[ckey] = winner_text
            _record_trace(TraceRecord(
                trace_id=trace_id,
                timestamp=time.time(),
                model=winner_model,
                tier="T1",
                prompt_hash=prompt_hash,
                canonical_key=ckey,
                latency_ms=latency_ms,
                status="ok",
                tokens_in=len(system_prompt + user_prompt) // 4,
                tokens_out=len(winner_text) // 4,
            ))
            return winner_text

        _record_trace(TraceRecord(
            trace_id=trace_id,
            timestamp=time.time(),
            model="fallback",
            tier="T2",
            prompt_hash=prompt_hash,
            canonical_key=ckey,
            latency_ms=latency_ms,
            status="hedge_lost",
            tokens_in=len(system_prompt + user_prompt) // 4,
            tokens_out=0,
        ))

    last_exc: Exception | None = None
    per_attempt = min(timeout_s, 14.0)
    async with httpx.AsyncClient(timeout=httpx.Timeout(per_attempt, connect=3.0)) as client:
        for candidate_model in candidates:
            payload: dict[str, Any] = {
                "model": candidate_model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": temperature,
                "max_tokens": max_tokens,
            }
            attempt_start = time.perf_counter()
            try:
                resp = await client.post(url, headers=_build_headers(), json=payload)
                resp.raise_for_status()
                data: dict[str, Any] = resp.json()
                text = str(data["choices"][0]["message"]["content"]).strip()
                if text:
                    _ewma_update(candidate_model, time.perf_counter() - attempt_start)
                    CANONICAL_CACHE[ckey] = text
                    return text
            except Exception as exc:
                last_exc = exc
                _ewma_update(candidate_model, CIRCUIT_OPEN_LATENCY + 5.0)
                continue
    if last_exc is not None:
        raise last_exc
    raise RuntimeError("OmniRoute chat returned empty output")


async def stream_omniroute_chat(
    system_prompt: str,
    user_prompt: str,
    *,
    model: str | None = None,
    temperature: float = 0.55,
    max_tokens: int = 1800,
) -> AsyncIterator[str]:
    """Stream text deltas from OmniRoute SSE chat completions with 1.5s hedged racing."""
    url = f"{settings.OMNIROUTE_BASE_URL.rstrip('/')}/chat/completions"
    candidates, _ = _select_chat_candidates(model)
    hedge_delay_s = 1.0
    max_wait_s = 22.0
    out_q: asyncio.Queue[tuple[str, int, Any]] = asyncio.Queue()
    tasks: dict[int, asyncio.Task[None]] = {}
    headers = _build_headers()

    async with httpx.AsyncClient(timeout=httpx.Timeout(28.0, connect=4.0)) as client:
        async def _stream_candidate(idx: int, candidate_model: str) -> None:
            payload: dict[str, Any] = {
                "model": candidate_model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": temperature,
                "max_tokens": max_tokens,
                "stream": True,
            }
            yielded_any = False
            started_at = time.monotonic()
            try:
                async with client.stream("POST", url, headers=headers, json=payload) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        body = line[5:].strip()
                        if not body or body == "[DONE]":
                            continue
                        try:
                            chunk = json.loads(body)
                        except json.JSONDecodeError:
                            continue
                        if chunk.get("model") == "keepalive":
                            continue
                        choices = chunk.get("choices") or []
                        if not choices:
                            continue
                        delta = choices[0].get("delta") or {}
                        content = delta.get("content")
                        if content:
                            if not yielded_any:
                                _ewma_update(candidate_model, time.monotonic() - started_at)
                            yielded_any = True
                            await out_q.put(("token", idx, str(content)))
                if yielded_any:
                    await out_q.put(("done", idx, None))
                else:
                    _ewma_update(candidate_model, CIRCUIT_OPEN_LATENCY + 5.0)
                    await out_q.put(("err", idx, RuntimeError(f"{candidate_model} yielded no tokens")))
            except asyncio.CancelledError:
                if not yielded_any:
                    _ewma_update(candidate_model, max(CIRCUIT_OPEN_LATENCY + 2.0, time.monotonic() - started_at + 15.0))
                raise
            except Exception as exc:
                if not yielded_any:
                    _ewma_update(candidate_model, CIRCUIT_OPEN_LATENCY + 5.0)
                await out_q.put(("err", idx, exc))

        next_idx = 0

        def _launch_next() -> bool:
            nonlocal next_idx
            if next_idx >= len(candidates):
                return False
            idx = next_idx
            next_idx += 1
            tasks[idx] = asyncio.create_task(_stream_candidate(idx, candidates[idx]))
            return True

        winner: int | None = None
        last_exc: Exception | None = None
        _launch_next()

        try:
            while winner is None:
                if not tasks and not _launch_next():
                    break
                step_wait = hedge_delay_s if next_idx < len(candidates) else max_wait_s
                try:
                    kind, idx, val = await asyncio.wait_for(out_q.get(), timeout=step_wait)
                except asyncio.TimeoutError:
                    if next_idx < len(candidates):
                        _launch_next()
                        continue
                    break

                if kind == "token":
                    winner = idx
                    for other_idx, task in list(tasks.items()):
                        if other_idx != winner and not task.done():
                            task.cancel()
                    yield str(val)
                    break

                tasks.pop(idx, None)
                if kind == "err" and isinstance(val, Exception):
                    last_exc = val
                if next_idx < len(candidates):
                    _launch_next()

            if winner is not None:
                while winner in tasks:
                    kind, idx, val = await asyncio.wait_for(out_q.get(), timeout=25.0)
                    if idx != winner:
                        continue
                    if kind == "token":
                        yield str(val)
                    elif kind == "done":
                        return
                    elif kind == "err":
                        if isinstance(val, Exception):
                            last_exc = val
                        break
        finally:
            for task in list(tasks.values()):
                if not task.done():
                    task.cancel()
            if tasks:
                await asyncio.gather(*tasks.values(), return_exceptions=True)

    if last_exc is not None:
        raise last_exc
    raise RuntimeError("OmniRoute stream yielded no content tokens")


async def generate_omniroute_image(
    prompt: str,
    *,
    model: str | None = None,
    size: str = "512x512",
) -> dict[str, Any]:
    """Generate a live educational illustration or persona studio portrait via OmniRoute."""
    url = f"{settings.OMNIROUTE_BASE_URL.rstrip('/')}/images/generations"
    target_model = model or settings.OMNIROUTE_IMAGE_MODEL or "antigravity/gemini-3.1-flash-image"

    payload: dict[str, Any] = {
        "model": target_model,
        "prompt": prompt,
        "n": 1,
        "size": size,
    }
    async with httpx.AsyncClient(timeout=httpx.Timeout(22.0, connect=3.0)) as client:
        resp = await client.post(url, headers=_build_headers(), json=payload)
        resp.raise_for_status()
        data: dict[str, Any] = resp.json()

    items = data.get("data") or []
    if not items:
        raise ValueError("Image generation returned no images")
    first = items[0]
    if first.get("b64_json"):
        return {
            "image_data_url": f"data:image/jpeg;base64,{first['b64_json']}",
            "model": target_model,
            "source": "omniroute_live",
        }
    if first.get("url"):
        return {
            "image_data_url": str(first["url"]),
            "model": target_model,
            "source": "omniroute_live",
        }
    raise ValueError("Image item contained neither b64_json nor url")
