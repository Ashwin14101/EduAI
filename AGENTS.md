# EduAI — Persona Educator — Agent & Orchestrator Playbook (`AGENTS.md`)

Primary coding/learning contract: [CLAUDE.md](CLAUDE.md). Global policies: `~/.gemini/AGENTS.md` & `~/.gemini/antigravity/global_policy/`.

---

## 1. Principal Orchestrator Workflow
```
Request ─► Classify Scope & Load Domain Skill ─► Threshold Check
                                                   ├─ Single slice / <30s check ─► Execute directly (1 micro-step, explain + commands)
                                                   └─ Multi-module research/audit ─► Delegate (<=4 parallel, depth=1) ─► 5-Part Contract ─► Synthesize 1 micro-step
```
- **Do NOT Delegate:** Single-file edits, `rg`/`fd` lookups, single `pytest` runs, or trivial edits.
- **Delegate ONLY For:** Heavy literature/codebase exploration, cross-layer WebSocket+`turn_epoch`+Cue-Sync concurrency checks, RCE/sandbox/DPDP security audits, or multi-file debugging.
- **5-Part Return Contract (Mandatory):** `(1) Findings` (<=3 dense bullets), `(2) Evidence` (exact command/test output), `(3) Relevant Files/Citations` (paths + lines / verified URLs), `(4) Decisions`, `(5) Unresolved Issues`.
- **Learning Rule Applies Always:** Even when subagents run in background, deliver **one small verified slice (`~15–40` lines)** with full line-by-line explanation and exact run commands to the developer.

---

## 2. Best-Fit Agent Matrix (Claude Code + Antigravity)

| Phase / Domain | Claude Code Agents (`~/.claude/agents/`) | Antigravity Subagents | Exact EduAI Responsibilities |
| :--- | :--- | :--- | :--- |
| **Orchestration, Fencing, OmniRoute & Personas** (W1, W5–W6, W9, W15) | `planner`, `architect`, `llm-architect`, `database-administrator` | `principal-orchestrator`, `software-architect` | Modular monolith boundaries, `ConceptArc`/`BeatPrefetchQueue` + Hotspot cache, `turn_epoch` fencing + Redis Stream `RESUME(seq)`, OmniRoute `T0–T3` + `1.2s` hedged failover + canonical dedup, `EducatorPersona` + `flip_teach_back` & ADRs. |
| **Knowledge Tiers, BYO-Ingest, Sandboxes & Evals** (W2–W5, W8, W13–W14) | `tdd-guide`, `gap-analyst`, `fact-checker` | `qa-engineer`, `data-scientist`, `experimental-scientist` | Tier 0 `ConceptPack` & BYO-PDF/slide compiler, Cross-Subject X-Ray & Faded-Example regulator, `Math-Verify` + SymPy + deterministic plots + provenance payloads, jailed Python runner, `session_trace.jsonl` CI replay, `pykt-toolkit` AUC. |
| **Build, Co-Editable Board UI, Cue-Sync & Voice** (W6–W12) | `build-error-resolver`, `refactor-cleaner`, `e2e-runner`, `web-performance-auditor` | `implementation-engineer`, `debugging-specialist`, `browser` | Deterministic-layout multi-pane board (`anchor_dock`, `WordBoundary` cue sync, `simulation_widget`, Student Ink Circle-to-Ask, Proof Popover, Duster/Spot-the-Flaw, Low-Bandwidth & Keyboard/MathML mode), Revision Strip export, VAD voice barge-in `<300ms`. |
| **Security, Sandbox, DPDP & DevOps** (W3, W6, W12, W15) | `security-reviewer`, `code-reviewer`, `doc-updater` | `security-auditor`, `code-reviewer`, `devops-engineer` | CAS/Code sandbox RCE audit, PDF/Tier 2/ink/widget prompt-injection checks, `<2%` Practice answer-leak audit, DPDP `<18`/media consent & EU AI Act emotion-ban check, Docker/CI. |
| **Research & Viva Defense** (W1, W11, W16) | `academic-researcher`, `deep-researcher`, `research-librarian`, `source-verifier` | `research-lead`, `literature-scout`, `novelty-auditor` | `VtG`/`PRM800K`/`arXiv:2608.12292` citation checks, `arXiv:2510.04648` *EduPersona* disambiguation, final report & viva defense verification. |

---

## 3. Claude Model Tier Routing & OmniRoute App Alignment
- **Coding Environment (Claude Code -> `:20150` / OmniRoute):**
  - **Tier 1 (`fast:`):** File lookups, `PROJECT_STATUS.md` & `LEARNING_LOG.md` updates, quick summaries.
  - **Tier 2 (`omni-channel-combo` default):** Micro-step code slices (`~15–40` lines), unit tests (`pytest`/`Hypothesis`), deterministic-layout board & simulation widget components, deep line-by-line explanations.
  - **Tier 3 / 4 (`complex:`):** Async `BeatPrefetchQueue` + `turn_epoch` WebSocket fencing, `1.2s` hedged racing, BYO-material compiler, SymPy/code sandbox isolation, RCE/DPDP security audits, ADRs.
- **Runtime Application (`EduAI` Backend -> OmniRoute `OMNIROUTE_BASE_URL`):** Mirrors the same 4-tier discipline in `backend/app/llm/` (`T0 Canonical Cache/Sandbox` -> `T1 fast` -> `T2 omni-channel-combo` -> `T3 complex` async-only) with `1.2s` hedged racing and EWMA circuit breakers.
- **Domain Skills to Read Before Coding:** `api-design` (FastAPI/WebSocket), `database-engineering` (PostgreSQL/`pgvector`/Redis Streams), `ai-engineering` / `llm-engineering` / `multi-agent-systems` (`LangGraph` + Prefetch + Hedging), `vercel-react-best-practices` (Next.js Canvas, Cue Sync & Accessibility), `testing-and-qa` (`pytest`/`Hypothesis`/trace replay), `security-trail-of-bits` (sandboxes/DPDP), `ponytail` & `code-review`.
