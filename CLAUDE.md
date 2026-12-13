# EduAI — Persona Educator — Claude Code Contract (`CLAUDE.md`)

**Scope:** **Multi-Subject Continuous Agentic AI Educator (`v3.0 Final`)** — Cue-Synced Lookahead Teaching, `turn_epoch`-Fenced Resumable WebSockets, Co-Editable Big-Concept Spatial Board, Bring-Your-Own-Material Compiler, Genuine Cognitive-Load Pedagogy, Educator Personas, and OmniRoute Hedged Cost Control.
**Branding:** **EduAI — Persona Educator** (distinct from AAAI 2026 virtual-student benchmark `arXiv:2510.04648`).
**Living Docs:** Read [ARCHITECTURE.md](ARCHITECTURE.md), [AGENTS.md](AGENTS.md), [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md), [docs/RESEARCH_DOSSIER.md](docs/RESEARCH_DOSSIER.md), [PROJECT_STATUS.md](PROJECT_STATUS.md), and [LEARNING_LOG.md](LEARNING_LOG.md) before starting a task.

---

## 1. Interactive Learning-by-Doing Protocol (Mandatory Every Turn)

1. **Plan Before Code:** For any multi-file feature, stay read-only (`Read`, `Grep`, `Glob`), present the micro-step plan, target files, and tests, and wait for explicit approval before editing.
2. **Concept Before Code:** Before starting a subsystem (`WordBoundary` Cue Sync, `turn_epoch` Fencing, Redis Stream Replay, Lookahead/Hotspot Cache, BYO-Material Compiler, OmniRoute Hedged Router, Deterministic Layout Board, Sim Widgets, Sandboxes, Cognitive-Load Regulator, Persona Engine, BKT), explain its mental model, data flow, and trade-offs in 3–5 crisp bullets.
3. **Small Pieces Only (Micro-Step Rule):** Never scaffold whole apps or edit multiple files in one turn. Write **one small, self-contained slice** (`~15–40` lines: 1 function, schema, route, or component), then stop until the developer runs it, confirms understanding, and asks for the next slice.
4. **Explain Every Line in Detail:** For every code slice, explain: (a) purpose & architecture fit, (b) line-by-line syntax, types, async/WebSocket/Redis/subprocess behavior, and edge cases, and (c) design trade-offs vs alternatives.
5. **Deep External Library Integration:** Before using or wrapping any library/repo (`LangGraph`, `Math-Verify`, `KaTeX`, `MathLive`, `Mermaid`, `mem0`, `pykt-toolkit`, `faster-whisper`, `LiveKit`), trace it end-to-end: entry points, internal flow, how we wrap/restrict it, failure modes, and tests.
6. **Exact Commands & Steps Every Time:** End every coding turn with exact terminal commands, what each flag does, expected output, and a quick verification check.
7. **Auto-Update Status & Learning Logs:** After every verified micro-step or debug breakthrough:
   - Update `PROJECT_STATUS.md` (active week/step, ADRs, measured numbers, next micro-step).
   - Append a concise entry to `LEARNING_LOG.md` (concept mastered, core mechanism/gotcha, verification command passed).
   - Keep `CLAUDE.md` lean—never dump session logs or walkthroughs here.

---

## 2. Engineering, Token & Verification Rules

- **Context Economy:** Search first (`rg`/`fd`); read bounded slices (`<=60` lines for files >100 lines); never re-read unchanged files; pipe CLI/test output through `rtk`, `head`, or `tail`.
- **Ponytail + Crisp Output:** Follow YAGNI -> reuse -> stdlib -> installed deps -> minimal surgical `Edit` diffs. Keep prose crisp while keeping code, paths, commands, and errors verbatim.
- **Anti-Overengineering Guard:** One modular monolith—no Kubernetes/KEDA, no microservices, no Stripe/billing bloat in MVP, no LTI/native mobile apps, no custom model fine-tuning, no emotion detection, no vector DB for numeric BKT mastery, no raw pixel coordinates emitted by LLMs.
- **Quality & Truth Gate:** Run `ruff`, `mypy --strict`, `pytest` (+ `Hypothesis` for verifier/board ops/BKT + `session_trace.jsonl` deterministic replay), and `eslint`/`tsc --noEmit` after edits. Never claim tests or latency/accuracy metrics pass unless actually measured on current code.

- **Clear Communication:** When explaining code concepts, especially complex ones, always: (a) start with a 1-sentence summary in plain English, (b) use 1–2 concrete analogies, (c) avoid jargon without defining it, (d) verify the listener/reader understood before proceeding. If someone says they didn't understand, stop and re-explain from a different angle — this is a signal to improve the explanation, not their fault.
- **Mandatory Detailed Code Explanation:** After writing ANY code slice, provide a line-by-line explanation covering: (a) purpose & architecture fit, (b) syntax, types, async/WebSocket/Redis/subprocess behavior, edge cases, (c) design trade-offs vs alternatives. Never skip steps or condense multiple operations into one explanation. One function = one explanation.
- **Test Execution Discipline:** Do NOT run full test suites after every micro-step unless explicitly requested. Run targeted verification only for the specific slice you modified. Full regression runs are for pre-merge checkpoints, not per-slice iteration.
- **Mandatory Verification Commands:** At the end of every coding turn, provide the exact terminal verification command(s) with concise flag explanations, expected output, and a quick verification check.
- **Math Verification (dev-time):** Before presenting or asserting any symbolic result (limits, derivatives, integrals, vectors), confirm it with the `math` MCP tools (`mcp__math__math_compute` / `math_verify` / `math_vector`, load via `ToolSearch`; see `math-verify` skill). Use them to generate/cross-check fixtures for the verifier tests. They run SymPy in a jailed child process - this does not relax the "no `sympify`/`eval` on raw input in the API process" rule below.
- **Safety & Subagents:** Never leak secrets, fabricate URLs/citations, or run destructive ops (`rm -rf`, `DROP TABLE`, `git reset --hard`) without confirmation. Delegate heavy research/audits (`<=4` parallel subagents) with the 5-part contract (`Findings`, `Evidence`, `Files/Citations`, `Decisions`, `Gaps`).

---

## 3. Architecture, Reliability, Pedagogy & Compliance Invariants

- **Zero-Lag Cue-Synced Streaming & `turn_epoch` Fencing:** Drive lessons via `ConceptArc -> Act -> Beat` with `WordBoundary` audio-chalk cues, async `BeatPrefetchQueue` (`<50ms` beat gap), Tier 0 `confusion_hotspots` (`<100ms` interrupt hits), Redis Streams `RESUME(last_acked_seq)`, and atomic `INCR turn_epoch` fencing dropping stale post-interrupt frames (`0%` ghost writes, `<300ms` halt).
- **3-Tier Knowledge, BYO-Material & X-Ray DAG:** Warm built-in & uploaded PDF/slide `ConceptPack`s into Redis Tier 0 (`<5ms`); query `skill_prerequisites` X-Ray & 60s decay warm-ups; use Tier 1 (`pgvector` + BM25 w/ page citations, `<40ms`) for off-script follow-ups and Tier 2 (`<=1.5s` timeout) live fetch only on misses.
- **Co-Editable Deterministic Board & Inspectable Provenance:** Render via semantic zones (`anchor_dock`, `primary_left`, `visual_right`, `scratchpad_overlay`), sandbox-computed `plot_verified` graphics, Student Ink Circle-to-Ask, `simulation_widget` events, dependency-linked multi-part problem pinning, clickable Proof/Source popovers, low-bandwidth fallback, and auto-distilled `session_revision_packs`.
- **OmniRoute Hedged Routing & Canonical Dedup:** Route LLM traffic through `OMNIROUTE_BASE_URL` (`http://127.0.0.1:20128/v1` unlimited-token endpoint with portable OpenAI/Anthropic adapter) across Tiers 0–3 with shared canonical Beat/TTS dedup, `1.2s` hedged racing, static prefix KV caching, compact `BoardDigest` (`<=4.5k` tokens), EWMA breakers, and `Langfuse` telemetry.
- **Honest Sandboxes & Zero RCE:** Maths/STEM via `Math-Verify` + SymPy subprocess; CS/Code via jailed execution subprocess; conceptual notes via `pgvector` + rubric grounding. Never call `sympify()`, `parse_expr()`, `eval()`, or `exec()` on raw input in the API process; treat PDFs/OCR/ink/web fetches strictly as untrusted data.
- **Genuine Anti-Spoon-Feeding Pedagogy:** `socratic_practice` enforces `arXiv:2608.12292` help ladder (`<2%` leaks) + **Faded Worked Examples** as mastery rises; `lecture_board`, `interactive_sim`, and `flip_teach_back` support full board teaching and role-reversal eraser challenges.
- **DPDP 2025 & EU AI Act Art. 5(1)(f):** Zero facial, vocal-stress, or gaze emotion inference; `<18` verifiable parental consent or B2B Data Processor scoping; explicit consent for custom educator media/voice assets; 30-day audio TTL; advisory human-only integrity flags.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **EduAI** (5211 symbols, 10505 relationships, 451 execution flows).

> Index stale? Run `node .gitnexus/run.cjs analyze --index-only` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? Bootstrap with `npx`, `bunx`, or `pnpm dlx` — e.g. `bunx gitnexus@latest analyze` (npm 11 npx crash; #1939).

## Always Do

- **MUST run impact before editing.** Use `impact({target: "symbolName", direction: "upstream"})` or `node .gitnexus/run.cjs impact "symbolName" --direction upstream --repo .`; report callers, processes, and risk. Never substitute grep for graph analysis.
- **MUST analyze graph changes before committing.** Use `detect_changes({scope: "all"})` (MCP) or `node .gitnexus/run.cjs detect-changes --scope all --repo .` (CLI fallback). `partial: true` or `truncated: true` is not a clean check — a zero means unseen, not unaffected; re-run it. For regression review: `detect_changes({scope: "compare", base_ref: "main"})` or `node .gitnexus/run.cjs detect-changes --scope compare --base-ref "main" --repo .`.
- MUST warn on HIGH/CRITICAL `risk` pre-edit; never use `riskSharedAxes` to waive a HIGH/CRITICAL `risk` warning. Compare File/symbol: MCP File omits axes; Graph-RAG expands File.
- **MUST treat `risk: UNKNOWN` as unresolved, not as low.** An empty caller set is not evidence the symbol is unused — it can also mean the callers are not resolvable by the index (plain-object property access, dynamic dispatch, cross-language calls). `impact` pairs `UNKNOWN` with a `riskNote` saying so. Confirm with a text search before treating the symbol as safe to change or delete; do not proceed on the strength of a zero.
- **MUST use `query({search_query: "concept"})` for concepts/flows, `context({name: "symbolName"})` for a named symbol, or `impact` for blast radius, on read-only callers, dependencies, imports, or execution flow.** Graph first; text search only for empty/`UNKNOWN`/literals.
- For security review, `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

## Never Do

- NEVER edit a function, class, or method before MCP/CLI impact analysis.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis, and never read `UNKNOWN` as an all-clear — it means the walk could not answer, which is the one verdict that requires confirming by other means.
- NEVER rename symbols with find-and-replace — use `rename` which understands the call graph.
- NEVER commit before MCP/CLI graph change analysis.

## Resources

| Resource | Use for |
| --- | --- |
| `gitnexus://repo/EduAI/context` | Codebase overview, check index freshness |
| `gitnexus://repo/EduAI/clusters` | All functional areas |
| `gitnexus://repo/EduAI/processes` | All execution flows |
| `gitnexus://repo/EduAI/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
| --- | --- |
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
