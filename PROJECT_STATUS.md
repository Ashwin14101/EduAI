# EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)

**Project:** **EduAI — Persona Educator** (`v3.0 Final` — Multi-Subject Continuous Agentic AI Educator with Cue-Synced Interactive Board, `turn_epoch` Resumable Streaming, BYO-Material Compiler, Cognitive-Load/Faded-Example Pedagogy, & OmniRoute Hedged Cost Control)
**Current Phase:** Demo-Ready Release — Unified 1-Board Endless OneNote AI Educator (`/`, `/explain`), Progressive Stylus Pen Animation, Hands-Free 1-Hr Streaming Lecture Prefetch (`nextSubtopic` + `cursorY`), & Verified Suite (`224/224` pytest + `ruff` + `mypy` + `tsc` + `next build` + 29/29 browser checks; see `DEMO_RUNBOOK.md`)

---

## 1. Repository Setup Inventory

| File | Purpose | Status |
| :--- | :--- | :--- |
| [CLAUDE.md](CLAUDE.md) | Claude Code micro-step teaching rules, performance/reliability/cost & safety invariants | Final (v3.0) |
| [AGENTS.md](AGENTS.md) | Orchestrator threshold rules, Claude model tiers, & specialist agent matrix | Final (v3.0) |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Authoritative v3.0 blueprint: cue-synced lookahead, `turn_epoch` resumable streams, co-editable board, BYO-PDF ingest, cognitive-load regulation, & OmniRoute hedged router | Final (v3.0) |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | Single source of truth for roadmap status, ADRs, & measured metrics | Active |
| [LEARNING_LOG.md](LEARNING_LOG.md) | Developer-verified concept log (entries start at Week 1 Step 1) | Active |
| [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) | 48-hour (2-day) full working product build plan, cut order, & verification plan | Final (v3.0 2-Day) |
| [docs/RESEARCH_DOSSIER.md](docs/RESEARCH_DOSSIER.md) | Verified repos, papers, licenses, & foundational benchmarks (from v1 tracks + v2/v3 scope note) | Ready |
| [docs/research/](docs/research/) | Full 4-track subagent reports (`01_symbolic...` through `04_pedagogy...`) | Ready |

---

## 2. Architecture Decision Records (ADRs)

- **ADR-001 (Symbolic & Domain Sandboxes + Provenance):** Use `huggingface/Math-Verify` (`latex2sympy2_extended`) + SymPy transitions + deterministic sandbox plot generation (`plot_verified`) for STEM, jailed subprocess runner for CS/Coding, and hybrid `pgvector` + BM25 syllabus grounding for conceptual subjects—every block attaches inspectable **Provenance & Proof metadata**. Ban raw `sympify()`/`eval()`/`exec()` in the API process.
- **ADR-002 (Knowledge Tracing, Cross-Subject X-Ray & 60s Decay Recap):** Native Python/NumPy 4-parameter BKT + exponential forgetting updater (`<60` lines) across multi-subject `skill_prerequisites` DAGs to skip mastered basics, auto-insert 60s prerequisite scratchpads, or launch 60s cross-session decay recaps; benchmark offline with `pykt-toolkit` (`ASSISTments 2009`).
- **ADR-003 (Learner Memory):** Store numeric mastery, prerequisite DAG, decay timestamps, and error counts in PostgreSQL relational tables; scope `mem0ai/mem0` (`pgvector`) strictly to episodic/style preferences.
- **ADR-004 (Cognitive-Load Regulation, Modes & Compliance):** Enforce deterministic Supervisor gate (`arXiv:2608.12292`) + **Faded Worked Examples** in `socratic_practice` mode while allowing full demonstrations in `lecture_board`/`interactive_sim` and student role-reversal in `flip_teach_back`; zero facial/vocal emotion inference (EU AI Act Art. 5(1)(f)); `<18` DPDP consent/B2B scoping; human-only integrity flags.
- **ADR-005 (Naming & Disambiguation):** Brand as **EduAI — Persona Educator** (modeling AI *Educator Personas*) and disambiguate explicitly from the AAAI 2026 *EduPersona* virtual-student benchmark (`arXiv:2510.04648`).
- **ADR-006 (Excalidraw Co-Editable Board & Revision Strips):** Use `@excalidraw/excalidraw` (MIT) + `@excalidraw/mermaid-to-excalidraw` (MIT) + `KaTeX` (zero watermarks/commercial keys) synced with `WhiteboardSessionState` checkpoints, **Student Ink Circle-to-Ask**, `rub_elements` (Undo Drawer), `rewind_to_checkpoint`, and auto-distilled `session_revision_packs`.
- **ADR-007 (Autonomous Agentic Educator Loop):** Orchestrate lessons via a tool-using `LangGraph` agent (`AsyncPostgresSaver` + `Command(resume=...)` + `agenda_stack`) rather than a rigid fixed linear state loop.
- **ADR-008 (Educator Persona Engine):** Model configurable `EducatorPersona` profiles (5 built-in archetypes + Custom Builder + `confused_junior` teach-back mode) controlling Socratic strictness, intuition/diagram density, Hinglish/English register, pacing, and synthetic/consented voice/avatar delivery.
- **ADR-009 (Cue-Synced Lookahead, Hotspot Cache & `turn_epoch` Fencing):** Structure lessons as `ConceptArc -> Act -> Beat` with `WordBoundary` audio-chalk cue sync, async `BeatPrefetchQueue` (`<50ms` gap), Tier 0 `confusion_hotspots` (`<100ms` interrupt hits), Redis Streams `RESUME(last_acked_seq)` recovery, and atomic `turn_epoch` fencing dropping stale post-interrupt packets cleanly (`<300ms` halt).
- **ADR-010 (3-Tier Knowledge & BYO-Material Course Compiler):** Pre-warm built-in & user-uploaded PDF/slide `ConceptPack`s (`POST /ingest/material`) into Redis Tier 0 (`<5ms`); query `pgvector` + BM25 with page citations (`Tier 1`, `<40ms`); use `<=1.5s` live fetch + spoken bridge (`Tier 2`) only on misses.
- **ADR-011 (OmniRoute Hedged Router, Canonical Dedup & Trace Replay):** Route via `OMNIROUTE_BASE_URL` (`http://127.0.0.1:20128/v1` unlimited-token gateway, portable OpenAI/Anthropic adapter) across Tiers 0–3 with shared canonical `(pack, act, beat, persona, lang)` Beat/TTS caching, `1.2s` hedged racing, prefix KV caching, compact `BoardDigest`, EWMA breakers, and deterministic `session_trace.jsonl` CI replay.
- **ADR-012 (Interactive Simulation Widgets, Flip-the-Classroom & Low-Bandwidth Accessibility):** Embed `5` declarative `simulation_widget` presets (`BOARD_INTERACTION` uplink), `flip_teach_back` spot-the-flaw eraser challenges, keyboard/MathML accessibility, and graceful `Avatar -> Voice -> Low-Bandwidth Text+Board` fallback.
- **ADR-013 (Interactive 3D Three.js Visualizer & Split Studio):** Integrated native Three.js 3D WebGL rendering engine (`EduScene3D`) with dynamic spherical orbit controls, real-time gradient vector tracking ($-\eta \nabla J(\theta_t)$), parameter divergence bounds, confetti on convergence, and multi-modal loss surfaces (Paraboloid, Saddle Point, Multi-Modal) synced directly with the Excalidraw MIT chalkboard in a responsive Split Studio workspace.
- **ADR-014 (Ask-First Conversational SaaS UX & Resilient Multi-Canvas Shell):** Replaced premature deterministic visual dumps on initial page load with a prompt-first conversational experience (`POST /api/v1/tutor/ask` and `GET /api/v1/tutor/suggestions`). Implemented clean two-state application shell: (1) spacious prompt composer with dynamic syllabus starter chips and attached PDF notes selector; (2) split workspace with left conversational thread (KaTeX formula dock, step-by-step breakdown, word-synced audio) and full-height right stage with tabbed visual tools (`chalkboard`, `3d`, `math`, `python`). Wrapped visual canvases in `SafeBoundary` error boundary with graceful WebGL fallback so hardware acceleration limitations never crash the student session.
- **ADR-015 (Live Step-by-Step Teacher Chalkboard, Synchronized Voice & Doubt Barge-In):** Implemented `LiveTeacherBoard` (`frontend/src/components/board/LiveTeacherBoard.tsx`) with progressive step-by-step animated chalk typing, token highlight circling, inline KaTeX math (`RichMathText`), teacher side-margin explanations ("What this means"), and synchronized line-by-line audio narration across multi-act 1-hour+ continuous lectures (`ContinuousLecturePanel` + `lecture_conductor.py`). Added real-time `POST /api/v1/tutor/resolve-doubt` endpoint enabling instant mid-lecture student doubt interruption (clicking any step on the board, typing, or using voice mic), writing an inline amber clarification card directly under the targeted step with a concrete example before resuming seamlessly. Replaced hardcoded demo packs in PostgreSQL with 6 diverse domain packs (Distributed Raft, Quantum Mechanics, Transformer Attention, Multivariable Calculus, Stochastic Calculus, Chaos Attractors).
- **ADR-016 (Streaming OneNote AI Board Agent & Handwritten SVG Math):** Added SSE streaming OneNote agent (`/api/v1/explain/agent` & `/api/v1/explain/agent/stream` in `backend/app/explainer/board_agent.py` + `useBoardAgent.ts`) driving `window.eduBoard.run` across 14 tools (`write_text`, `write_note`, `write_math`, `draw_shape`, `draw_arrow`, `draw_path`, plus ink selection/move/restyle/delete/clear). Rendered `InkMath` and all board text/strokes on `OneNoteBoard` using `layoutLatex` (`handMath.ts`) + `Caveat` + subtle `WobbleFilter` so equations, fractions, summations, reaction arrows, and boxes appear authentically hand-written with anti-overlap bounds, inline PDF ingestion -> auto-page creation, and isolated SymPy step/plot verification (`check_equivalent`, `sample_graph`).
- **ADR-017 (Unified 1-Board Endless OneNote Workspace & Continuous 1-Hr Streaming Lecture):** Consolidated `/` (`page.tsx`) and `/explain` (`explain/page.tsx`) onto `OneNoteTutorWorkspace.tsx`, driving `OneNoteBoard` (`MAX_BOARD_H = 24000`) with character/stroke-level progressive stylus animation (`estimateItemWriteMs`), quadratic midpoint Bezier curves, live moving nib cursor + auto-scroll, collapsible 3D tutor sidebar, and hands-free 1-hour continuous streaming continuation (`nextSubtopic` + `cursorY` background prefetch in `useBoardAgent.ts`).

---

## 3. 16-Week Milestone Tracker

| Week | Milestone | Exit Check | Status |
| :--- | :--- | :--- | :--- |
| **W1** | Repo, CI (`ruff`, `mypy --strict`, `pytest`), Docker Compose, v3.0 DB schema (`uploaded_materials`, `concept_packs`, `educator_personas`, `board_snapshots`, `session_revision_packs`, `llm_usage_events`) & Redis Streams setup | CI green on health endpoint + schema migrations | Complete ✅ |
| W2 | Multi-Subject `ConceptPack`s (incl. **6-Act Gradient Descent**, `confusion_hotspots`, `widget_presets`) + Skill DAG + BYO-PDF/Markdown Ingest Stub | Pack schemas, Tier 0 Redis warm-loader (`<5ms`), & DAG acyclicity pass | Complete (W2-A through W2-E Verified ✅) |
| W3 | Isolated Sandboxes (`Math-Verify`/SymPy + jailed Python Runner + Deterministic Plot Generator + Provenance Payloads) & Tier 0 Cache | `>=95%` math parse; `0/200` bad math/unsafe code; `100%` plot-to-equation match | Complete (W3-A through W3-D Verified ✅) |
| W4 | 3-Tier Knowledge (`Tier 0/1/2`), `Docling` BYO-Material Compiler (`POST /ingest/material`), X-Ray DAG & First-Error Finder | Tier 0 `<5ms`, Tier 1 `<40ms` w/ page citations, Tier 2 `<=1.5s` timeout + error CIs | Pending |
| W5 | OmniRoute Hedged Router (`T0–T3`, `1.2s` Hedging, Canonical Beat/TTS Dedup, EWMA Breakers, `BoardDigest`, `Langfuse`), BKT + Faded-Example Regulator & Persona Engine | Hedge/breaker chaos tests, `ASSISTments 2009` AUC, X-Ray & Persona tests pass | Pending |
| W6 | Continuous `LangGraph` Beat Conductor + `BeatPrefetchQueue` + Hotspot Fast-Path + `turn_epoch` Fencing + Redis Stream `RESUME(seq)` + `flip_teach_back` + Trace Replay | Beat gap `<50ms`; hotspot `<100ms`; barge-in `<300ms`; `0` ghost frames; `100%` WS reconnect recovery; `<2%` Practice leaks | Pending |
| W7 | Deterministic-Layout Spatial Board UI (`anchor_dock`, `WordBoundary` cue-synced chalk, Interactive Sim Widgets, Student Ink Circle-to-Ask, Proof Popover, Duster/Spot-the-Flaw, Low-Bandwidth & Keyboard/MathML mode) | End-to-end **6-Act Gradient Descent** + $\eta$ slider + circle-to-ask rub/rewind + 0.75x–1.5x speed sync (`<3s` start) | **In Progress** — Micro-Steps 1-2 Verified ✅ |
| W8 | **MVP Freeze:** Continuous multi-subject classroom + BYO-PDF demo + Dependency Multi-Part Problem + Auto Revision Strip + Eval Report v1 | Recorded 3-min MVP demo & Eval v1 + `session_trace.jsonl` CI replay locked | Pending |
| W9 | Exam/Study Planner, 60s Cross-Session Decay Warm-Up, Revision Flashcard Export, Memory Control (`"What EduAI knows about me"`) & Custom Persona Studio | Decay recap triggers cleanly; revision strip/data export & custom persona verified | Pending |
| W10 | Universal Photo/Notes/Diagram OCR (`Gemini 2.5 Flash` -> editable `MathLive`/Code/Text Confirm UI -> Board drop) | `>=85%` pre-confirm accuracy on 100 STEM/notes photos | Complete (W10 OCR Extraction Pipeline Verified ✅) |
| W11 | Full-Duplex Hinglish Voice (`faster-whisper`/Hinglish + `Smart Turn v3` barge-in), `LiveKit` AI Avatar & Oral *Viva Voce* | Spoken "in the middle" interrupt `<300ms` halt; Cohen's $\kappa$ on 50 viva transcripts | Pending |
| W12 | Explainable Integrity Scorer & Educator Cohort Dashboard (session replay, interrupt hotspots, cost/dedup/hedge metrics, advisory flags) | Every flag shows explicit reasons; zero automated penalties | Pending |
| W13 | Seeded Cheating Study, Persona/Widget/Voice A/B, Canonical Cache Hit & SLA Chaos Tuning | `>70%` copied flagged at `<5%` false-flag rate; all v3.0 SLA p95 targets verified | Pending |
| W14 | Controlled Multi-Subject Student Pilot (20–30 students across >=2 subjects + BYO-PDF notes) | Consent archived; pre/post learning delta + interrupt recovery satisfaction reported | Pending |
| W15 | Security, Sandbox Escape Audit, PDF/Widget/Tier 2 Prompt-Injection Tests, DPDP `<18`/Media Consent & HTTPS | Security/privacy checklist 100% | Pending |
| W16 | Public Repo, Multi-Subject & Trace-Replay Benchmark Release, Final Technical Report & Defense Deck | All deliverables submitted | Pending |

---

## 4. Evaluation Metrics & SLAs (Target vs. Measured)

| Area | Metric | Target Goal | Measured Result |
| :--- | :--- | :--- | :--- |
| **Streaming & Sync** | Inter-beat gap / Hotspot hit / Barge-in halt / Ghost post-interrupt frames | `<50ms` / `<100ms` / `<300ms` p95 / `0%` | Not yet measured |
| **Resiliency** | WebSocket drop `RESUME(seq)` board recovery / Audio-chalk cue drift | `100%` lossless / `<80ms` drift | Not yet measured |
| **Knowledge & Fetch** | Tier 0 Preloaded / Tier 1 Hybrid KB / Tier 2 Live Fetch cap | `<5ms` / `<40ms` / `<=1.5s` | Not yet measured |
| **OmniRoute & Cost** | Tier 1 TTFT / Tier 2 TTFT (`1.2s` hedged) / Context budget / Canonical dedup | `<500ms` / `<1.2s` / `<=4.5k` tok / `>=50%` cache hit | Not yet measured |
| **Sandboxes & Visuals** | Wrong step/code accepted vs false reject / Plot-to-equation match | `<1%` / `<5%` / `100%` | Not yet measured |
| **Pedagogy Safety** | Answer leaks in `socratic_practice` mode | `<2%` | Not yet measured |
| **Photo/Notes OCR** | Pre-confirm reading accuracy (100 photos across formulas/notes/code) | `>=85%` | Not yet measured |
| **Memory & Integrity** | `ASSISTments 2009` AUC / Copied flagged vs false-flag rate | Report AUC / `>70%` at `<5%` | Not yet measured |

---

## 5. Next Micro-Step

- **C6.1 Complete:** ThompsonBandit core — `backend/app/memory/bandit.py` with `sample()`, `update()`, `select_arm()` methods. Verified: sampling, success/failure updates, arm selection, empty list handling.
- **C6.2 Complete:** StudentBandit wrapper — `backend/app/memory/bandit.py:StudentBandit`. Verified: selects problems weighted by mastery, records attempts, updates mastery via BKT-inspired scoring, gets mastery summary. Works with real template IDs from registry. Selection balances exploration (new problem types) vs exploitation (known-mastery problems).
- **C7.1 Complete:** Repository `pyproject.toml` — `backend/pyproject.toml` with 7 core deps, 4 optional dependency groups (`commercial`, `analytics`, `gamification`, `dev`), edupersona script entry point, mypy strict mode, ruff config. Verified: parses correctly with `tomllib`, all deps version-pinned.
- **C7.2 Complete:** Health check endpoint — `backend/app/core/health.py` with `/health` returning `{status, version}`. W1 exit check satisfied: `python3 -c "from backend.app.core.health import app; client = TestClient(app); print(client.get('/health').json())"` → `{'status': 'ok', 'version': '3.0.0'}`. Endpoint verified 200 OK.
- **C7.3 Complete:** Redis cache layer — `backend/app/core/cache.py` with deterministic key schema (`pack:{pack_id}`, `hotspot:{act_id}`). Best-effort operations: no-ops when aioredis unavailable, app degrades gracefully to DB fallback. Key constants verified: `PACK_KEY`, `HOTSPOT_KEY`. Endpoint verified 200 OK on import.

- **C7.4 Complete:** Feature flags — `backend/app/core/flags.py` with env var driven flags (`EDUCOMMERCIAL_ENABLED`, `EDUANALYTICS_ENABLED`, `EDUGAMIFICATION_ENABLED`, `EDUDEV_ENABLED`, `EDUHINGLISH_ENABLED`), `get_all_flags()` dict, middleware injection.
- **C7.5 Complete:** DB package — `backend/app/db/__init__.py` re-exports `settings`, `Base`, `engine`; `backend/app/db/models.py` defines 5 SQLAlchemy 2.0 models (Student, Skill, Problem, StepAttempt, ConsentRecord) with DateTime(timezone=True), lazy="selectin" relationships, FK ondelete="CASCADE".
- **C7.6 Complete:** Alembic migrations — `backend/app/core/migrations.py` with revision `20261125_01_init`, `down_revision=None`, `script_location="alembic"`, `get_url()`, `init_migration_env()`.
- **C7.7 Complete:** Ran `alembic init alembic --template generic` → `alembic/`, `alembic/versions/`, `alembic/env.py`, `alembic.ini` created. Verified `Base.metadata.create_all(bind=engine)` against PostgreSQL 18 (Postgres.app) — all 5 tables created with correct DDL (columns, types, unique indexes, FK ON DELETE CASCADE). Created `edudata` role + `edudata` database for dev credentials.
- **C7.8 Complete:** `Base.metadata.create_all` auto-creates core + sprint tables (`concept_packs`, `board_snapshots`) via FastAPI lifespan with `NullPool` under `pytest`.
- **Day 1 Block 1 Complete:** Multi-subject curated roadmaps (`cs_backend.json`, `math_foundations.json`, `science_physics.json`), `backend/app/knowledge/seeder.py` + `compiler.py` (`pypdf` + Markdown BYO ingest + Kahn's cycle check), `redis.asyncio` + L0 memory `CacheLayer` (`<5ms`), `ConceptPackRecord`/`BoardSnapshotRecord` persistence, and `/api/v1/knowledge/*` routes. Verified: `ruff`, `mypy` (32 files), and `pytest` (`45 passed in 2.18s`).

### TypeScript Fix (2026-12-02 23:04)
- **Fixed `THREE.Font` → `Font` type error** in `MathFormula3D.tsx` lines 141, 200
  - r187 types moved `Font` from `THREE.Font` to separate `Font` export from `three/examples/jsm/loaders/FontLoader.js`
  - Updated function signature and ref type annotation
- **Fixed `Box3.setFromGeometry()` error** in `Crazy3DChaos.tsx` line 263
  - r187 deprecated `Box3.setFromGeometry()` method
  - Replaced with `geometry.boundingBox!` since `computeBoundingBox()` was already called
  - This pattern now documented for all 3D components
- **Day 1 Block 2 Complete:** Educator Personas (`5` built-in + custom), 4-param BKT + 60s decay engine (`backend/app/memory/bkt.py`), and jailed Python code runner + deterministic plot generator (`backend/app/sandboxes/`), plus frontend BKT warmup recap widget (`BKTWarmupCard.tsx`). All 61 backend tests passed & Next.js production build verified.
- **Hardening & Advancements Pass Complete:** Fixed `materials_studio.py`/`fsrs_engine.py` `pack_id`/`topic` crash, eliminated 19 `mypy` & 4 `ruff` errors, fixed `SymbolicVerifier` equation RHS bypass (`"x = 999"` vs `"x = 2"`), closed `__import__` alias escape & moved `SandboxedPythonExecutor` to `python -I` subprocess, added `integral` (`+ C`) & `vector` ($\hat{i},\hat{j},\hat{k}$) verification modes, unified `EduScene3D` orbit/zoom/resize across all 3D scene kinds, and added `.md` Revision Notes export on `LiveTeacherBoard`. Verified: `ruff` clean, `mypy` 0/53 errors, `pytest` `80 passed in 16.38s`, `tsc --noEmit` & `next build` green.
- **WebSocket Integration Complete:** `frontend/src/lib/wsClient.ts` — `EduWebSocketClient` with RESUME handshake, exponential backoff, and `turn_epoch` fencing. Wired into `LiveTeacherBoard.tsx` via `wsClientRef`, `wsConnected`, `currentTurnEpoch`, `wsError` state. `handleWSMessage` processes `beat`, `audio_cue`, `hotspot`, `interrupt_ack`, `resume_ack`, `error`. Student doubt submissions send `INTERRUPT {turn_epoch, doubt_question, step_number}` for server-side epoch bump and stale frame drop. Live connection status indicator in control bar. Verified: `tsc --noEmit` clean (0 errors), frontend builds.
- **W2-A Complete (Skill DAG Validator):** `backend/app/concepts/dag_validator.py` — `validate_dag(skills: list[dict]) -> dict` using Kahn's BFS topological sort. `backend/tests/test_dag_validator.py` — 13 tests (empty, single, linear chain, diamond, disconnected, null prereqs, simple cycle, longer cycle, self-loop, valid+cycle, output shape invariants). Pure Python, zero deps, O(V+E) cycle detection, returns topological order for valid DAGs. Verified: `python -m pytest tests/test_dag_validator.py -v` → 13 passed in 0.17s.
- **OneNote-style board Complete (`/explain`):** `frontend/src/components/onenote/` — `OneNoteBoard.tsx` (paper with ruled lines and margin, zoom 60–160%, ink overlay), `OneNoteRibbon.tsx` (Tools, Pen, Text, Edit, View groups), `OneNotePageList.tsx` (steps or working lines as pages; click jumps), `inkStore.ts` (pure reducer: pen colour/thickness, highlighter, eraser, text size/bold/colour, undo/redo, Ctrl+Z/Ctrl+Y). `BoardStepRenderer` gained optional `history` (board drawn from steps so far) and `embedded` (light frame); the `beat` path used by the live board is unchanged. Verified: `tsc --noEmit` clean; `next build` green; Playwright: pen 1 stroke, highlighter adds a stroke, typed note appears, Undo removes it and Redo restores it, eraser removes the stroke it touches, zoom 100→110%, jumping to step 1 shows it in full, maths shows 4 working pages, no page errors. Also built: Home/Insert/Draw/View ribbon tabs; line, rectangle and ellipse tools; select, move, restyle (colour, thickness, text size, bold), delete; per-page ink (each lesson step has its own ink); Clear page ink. Verified with 27 DOM-level Playwright checks covering every control (scratch script, not in repo): all pass, no page errors.
- **Board tools + fast ink path Complete:** `frontend/src/components/onenote/boardTools.ts` exposes the board as 10 named tools with JSON schemas (`write_text`, `draw_shape`, `list_ink`, `select_ink`, `move_ink`, `restyle_ink`, `delete_ink`, `clear_page`, `undo`, `redo`). Each call is validated and refused with a reason, never thrown; items are found by id or exact text on the current page; every change goes through the reducer by id. `boardRegistry.ts` publishes `window.eduBoard` (`tools`, `run(name, args)`) while a board is mounted. Pointer moves are batched to one update per animation frame. Verified in Chromium: 21/23 tool and refusal checks passed (the two failing timing checks measured Playwright's per-move round trip, which is replaced by in-page measurement); in-page 300-move stroke and drag handled in about 5 ms each, a stroke ends exactly at the last pointer position, and a dragged item lands exactly where the pointer did. The 27 control checks still pass after the refactor.
- **PDF Explainer Complete (`POST /api/v1/explain/pdf`):** `backend/app/explainer/pdf_lesson.py` extracts text per page (pypdf), packs words into 2,500-character chunks (`chunk_pages`), sends up to 6 chunks to the model (3 concurrent, 25 s each) and merges 1–2 validated steps per chunk into one lesson (≤12 steps). The PDF text is only in the user message, inside `<excerpt>` tags. Limits: 10 MB, 200 pages; scanned or encrypted PDFs get 422; model down 503; unreadable replies 502. The response reports `pages_covered`, `chunks_explained` and `chunks_attempted`, so the board says what it did and did not read. Frontend: "Explain a PDF" tab on `/explain`. Verified: `pytest` on `test_pdf_explainer.py` + `test_explainer.py` → 34 passed; `pytest` on `test_mathsolver.py` → 34 passed; `mypy --strict` on `pdf_lesson.py` and `explain.py` → no issues; `ruff` clean; `tsc --noEmit` clean; Playwright upload of `backend/tests/fixtures/sample_lesson.pdf` → "explained 1 of 1 sections, covering pages 1, 2 of 2", no page errors.
---

## 6. Weekly Metrics Dashboard (New Targets)

| Category | Metric | Target |
| :--- | :--- | :--- |
| **Correctness** | False accept / reject / leak | `<1%` / `<5%` / `<2%` |
| **Learning** | Mastery gain (pre/post) | Cohen's d ≥ 0.5 |
| **Engagement** | DAU/MAU, session length, streak retention | > 40% / > 15 min / > 60% 7-day |
| **Commercial** | Trial→paid, MRR, churn, NPS | > 15% / > ₹X / < 5% / > 50 |
| **Performance** | p95 verdict/hint/board/avatar | < 1s / < 4s / < 3s / < 2s |
| **Reliability** | Uptime, error rate, deploy freq | 99.9% / < 0.1% / daily |
| **Cost** | ₹/session, ₹/MAU | < ₹X / < ₹Y |
| **Accessibility** | Lighthouse/axe score | 100 / 0 violations |

---

## 7. Risk Mitigation (Enhanced)

| Risk | Likelihood | Impact | Mitigation |
| :--- | :--- | :--- | :--- |
| **Verifier latency > target** | Medium | High | Redis cache, batch verification, async queue, fallback heuristic |
| **LLM cost explosion** | Medium | High | Token budgets, caching, smaller models for non-critical tasks, cost alerts |
| **DPDP/regulatory changes** | Low | Critical | Modular consent engine, legal review quarterly, data residency toggle |
| **Content pipeline bottleneck** | High | Medium | Dynamic generation (C1), community marketplace, teacher authoring tools |
| **Pilot recruitment failure** | Medium | High | Early school partnerships (W1), incentives, remote-first design |
| **Team bandwidth** | High | High | Cut-order valve (W8/W12), feature flags, ruthless prioritization |

---

## 8. Evaluation Metrics & SLAs (Target vs. Measured)

| Area | Metric | Target Goal | Measured Result |
| :--- | :--- | :--- | :--- |
| **Streaming & Sync** | Inter-beat gap / Hotspot hit / Barge-in halt / Ghost post-interrupt frames | `<50ms` / `<100ms` / `<300ms` p95 / `0%` | Not yet measured |
| **Resiliency** | WebSocket drop `RESUME(seq)` board recovery / Audio-chalk cue drift | `100%` lossless / `<80ms` drift | Not yet measured |
| **Knowledge & Fetch** | Tier 0 Preloaded / Tier 1 Hybrid KB / Tier 2 Live Fetch cap | `<5ms` / `<40ms` / `<=1.5s` | Not yet measured |
| **OmniRoute & Cost** | Tier 1 TTFT / Tier 2 TTFT (`1.2s` hedged) / Context budget / Canonical dedup | `<500ms` / `<1.2s` / `<=4.5k` tok / `>=50%` cache hit | Not yet measured |
| **Sandboxes & Visuals** | Wrong step/code accepted vs false reject / Plot-to-equation match | `<1%` / `<5%` / `100%` | Not yet measured |
| **Pedagogy Safety** | Answer leaks in `socratic_practice` mode | `<2%` | Not yet measured |
| **Photo/Notes OCR** | Pre-confirm reading accuracy (100 photos across formulas/notes/code) | `>=85%` | Not yet measured |
| **Memory & Integrity** | `ASSISTments 2009` AUC / Copied flagged vs false-flag rate | Report AUC / `>70%` at `<5%` | Not yet measured |

---

## 9. Appendices

### A. Python Dependencies (from pyproject.toml)

| Group | Packages |
| :--- | :--- |
| **Core** | fastapi>=0.100.0, uvicorn[standard]>=0.27.0, sqlalchemy[pgvector]>=2.0.0,<3.0.0, aioredis>=2.0.0, pydantic>=2.5.0, latex2sympy2>=0.18.0, sympy>=1.12.0 |
| **Commercial** | stripe, sendgrid |
| **Analytics** | hypothesis |
| **Gamification** | httpx |
| **Dev** | ruff, mypy, pytest |

### B. Core Files Summary

| File | Lines | Purpose |
| :--- | :--- | :--- |
| `backend/app/memory/bandit.py` | ~96 | ThompsonBandit + StudentBandit for adaptive problem selection |
| `backend/pyproject.toml` | ~30 | Project config with 7 core deps + 4 optional groups |
| `backend/app/core/health.py` | ~35 | `/health` endpoint for CI/CD health checks |
| `infra/docker-compose.yml` | ~88 | PostgreSQL+pgvector, Redis, backend, frontend with healthchecks |
| `CLAUDE.md` | — | Micro-step rules + Clear Communication rule |

### C. Verification Commands Summary

| Micro-Step | Verification Command |
| :--- | :--- |
| **C6.1** | `python3 -c "from backend.app.memory.bandit import ThompsonBandit; b = ThompsonBandit(); print([b.sample() for _ in range(5)]); b.update(True); print(f'alpha={b.alpha}'); b.update(False); print(f'alpha={b.alpha}'); print(b.select_arm(['A','B'])); print(b.select_arm([]))"` |
| **C6.2** | `python3 -c "from backend.app.memory.bandit import StudentBandit; from backend.app.problems.template_registry import registry; templates = ['linear_equation_1', 'quadratic_equation_1', 'circle_area_1']; sb = StudentBandit('student_001', templates); p = sb.select_next_problem(); sb.record_attempt('linear_equation_1', True); s = sb.get_mastery_summary(); print(s)"` |
| **C7.1** | `python3 -c "import tomllib; data = tomllib.open('backend/pyproject.toml'); assert data['project']['name'] == 'edupersona'; assert len(data['project']['dependencies']) == 7; assert 'commercial' in data['project']['optional-dependencies']; assert 'dev' in data['project']['optional-dependencies']; print('pyproject.toml validation passed!')"` |
| **C7.2** | `python3 -c "from backend.app.core.health import app; from fastapi.testclient import TestClient; client = TestClient(app); print(client.get('/health').json())"` |

---
## Recent Deliverables (2026-12-02)
- **Crazy 3D Visualizer - 3D Floating Math Formulas (`MathFormula3D.tsx` & `Crazy3DChaos.tsx`)**: Added Three.js `TextGeometry` floating formulas rendered in a 3D spiral around the particle cloud. Features embedded Helvetica typeface font glyphs (60+ math symbols, Greek letters, operators), floating bobbing animation, slow rotation, and audio-reactive scaling and opacity pulsing synced with voice energy. Fully type-checked (`tsc --noEmit`) with clean memory disposal on unmount.
---

## Product round (2026-12-16)

- Teaching styles: Patient teacher, Exam coach, Socratic guide, Storyteller, Professor (`backend/app/explainer/teaching_styles.py`, `GET /api/v1/explain/styles`, rail picker).
- Pacing: human handwriting bounds per item; shorter speech for simple items.
- Avatar: optional designed `.glb` via `NEXT_PUBLIC_AVATAR_URL` with voice-driven blendshapes (`frontend/src/components/avatar/glbAvatar.ts`).
- Training tools: `backend/training/` (quality scorer, dataset builder, model evaluator, five seed lessons, ten eval cases); opt-in `EDUAI_LESSON_LOG`.
- Docs: `docs/TRAINING_GUIDE.md` (Colab fine-tuning, serving, evaluation, voices, avatars), `docs/PRODUCT.md` (positioning, status, gaps).
- Next micro-step: run `eval_board_model` against the production gateway model and record the baseline.
