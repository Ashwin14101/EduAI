# EduAI — Persona Educator — System Architecture (`ARCHITECTURE.md`)

**Version:** v3.0 Final (Production-Grade Modular Monolith Blueprint)
**Purpose:** Authoritative technical specification for Claude Code and the developer. Unifies zero-lag continuous teaching, cue-synced interactive chalkboard UX, `turn_epoch`-fenced real-time reliability, bring-your-own-material knowledge tiers, genuine cognitive-load pedagogy, deterministic sandboxes, and OmniRoute hedged cost/reliability control.

---

## 1. Core Design Philosophy

**EduAI — Persona Educator** is **one deployable modular monolith** (not microservices) built around **six testable engineering pillars**:
1. **Multi-Subject Mastery & Transparent Provenance (Not Maths-Only):** Declarative Subject Packs + **Bring-Your-Own-Material Ingestion** (PDFs, slides, notes, code) let the educator teach **any subject** while stamping every equation, plot, and fact with a clickable **Provenance & Proof Badge** (`symbolic_verified`, `sandbox_executed`, `plot_verified`, `source_grounded`, `live_web_grounded`, `conceptual_intuition`).
2. **Zero-Lag Cue-Synced Continuous Teaching:** A **Continuous Beat Conductor** drives multi-act visual + spoken lessons (`ConceptArc -> Act -> Beat`) with an async **Lookahead Prefetch Worker** (`<50ms` inter-beat gap), **Word-Boundary Audio-Chalk Cue Sync** (chalk highlights fire on the exact spoken word and scrub with playback speed), and **Tier 0 Confusion-Hotspot Caching** (`<100ms` instant rub/scratchpad hits).
3. **Fault-Tolerant Real-Time Sync (`turn_epoch` Fencing + Resumable Streams):** Every WebSocket frame carries a monotonic `seq_id` (buffered in Redis Streams for lossless `RESUME(last_acked_seq)` on Wi-Fi drops) and an atomic **`turn_epoch`** guard that mathematically drops stale/in-flight chalk or audio frames the instant a student interrupts (`<300ms` barge-in halt).
4. **Co-Editable Big-Concept Spatial Board ("Circle, Touch, Rub, Go Back & Teach Back"):** Complex topics (e.g., **6-Act Gradient Descent**, **Backpropagation**, multi-part STEM exams) run across a deterministic collision-free layout (`anchor_dock | primary_left | visual_right | scratchpad_overlay`) with **Student Ink Circle-to-Ask**, **Interactive Simulation Widgets**, **Deterministic Sandbox Plots**, **Stage Archive Pills**, animated **Duster/Rewind**, **Flip-the-Classroom Spot-the-Flaw**, **Dependency-Linked Multi-Part Problems**, and an **Auto Revision Strip**.
5. **Genuine Learning Science (Anti-Spoon-Feeding + Cross-Subject X-Ray):** Combines non-biometric **Cognitive Load & Faded Worked Examples** regulation (countering the `-17%` unassisted exam drop documented by Bastani et al., 2025), **Cross-Subject Skill DAG X-Ray**, **60s Cross-Session Decay Warm-Ups**, and advisory-only oral *viva voce* integrity without biometric emotion surveillance.
6. **Educator Personas + OmniRoute Hedged Cost Governance:** Configurable **Educator Personas** powered by an **OmniRoute Tiered Router** (`http://127.0.0.1:20128/v1` unlimited-token gateway + portable fallback) featuring **`1.2s` hedged request racing**, shared canonical beat/TTS deduplication, static prefix KV caching, rolling `BoardDigest` compaction, EWMA breakers, and deterministic session trace replay (`session_trace.jsonl`).

*(Academic Disambiguation: Distinct from the AAAI 2026 `EduPersona` benchmark `arXiv:2510.04648`, which evaluates simulated student agents; EduAI models real-time **AI Educator Personas** teaching human students.)*

---

## 2. End-to-End Streaming, Fencing & Multi-Tier Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│ Frontend: Next.js (App Router, Strict TypeScript, Keyboard + MathML/ARIA Accessibility)     │
│  • Deterministic Layout Spatial Board (`BoardSceneState` + `turn_epoch` frame filter):      │
│    [Pinned Anchor Dock] + [Derivation/Code Pane] + [Deterministic SVG Plots & Interactive   │
│    Sim Widgets] + [Student Ink Circle-to-Ask Overlay] + [Corner Scratchpad & Stage Pills]   │
│  • Cue-Synced Audio/Chalk Player (0.75x–1.5x scrub) • Click-to-Inspect Proof/Source Popover │
│  • Graceful Bandwidth Ladder: Avatar+Board -> Voice+Board -> Low-Bandwidth Text+Board       │
│  • Uplink: `RESUME(seq)`, `INTERRUPT`, `BOARD_INTERACTION` (sliders/ink), OCR Confirm       │
└────────────────────────────────────┬───────────────────────────────┬────────────────────────┘
                                     │ Resumable WebSocket           │ HTTPS REST + SSE
                                     │ (`seq_id` + `turn_epoch`)     │ (PDF ingest, auth, CRUD)
                                     ▼                               ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│ Backend: FastAPI (Python 3.12, Pydantic v2)                                                 │
│  • Session Coordinator (Redis `INCR turn_epoch`, `XADD` Replay Stream, `asyncio` Cancel)    │
│  • Continuous Beat Conductor + Lookahead Prefetch (N+1) + Speculative Hotspot Hit (<100ms)  │
│  • LangGraph Agent (`AsyncPostgresSaver`, `thread_id` <-> `board_snapshots`, `agenda_stack`)│
└───┬──────────────────┬───────────────────┬───────────────────┬──────────────────┬───────────┘
    │                  │                   │                   │                  │
    ▼                  ▼                   ▼                   ▼                  ▼
┌──────────┐  ┌─────────────────┐  ┌────────────────┐  ┌──────────────┐  ┌────────────────────┐
│ OmniRoute│  │ 3-Tier Knowledge│  │ Board, Widgets │  │ Sandboxes &  │  │ Memory, Personas   │
│ Hedged   │  │ & BYO-Material  │  │ & Cue Sync     │  │ Visual Proof │  │ & Voice/Viva       │
│ Router   │  │                 │  │                │  │              │  │                    │
│ • `:20128│  │ • T0: Preloaded │  │ • Semantic-Zone│  │ • `Math-     │  │ • Multi-Subj BKT   │
│   /v1`   │  │   `ConceptPack` │  │   Scene Graph  │  │   Verify` +  │  │   + Decay + X-Ray  │
│ • T0–T3  │  │   + Hotspots    │  │ • WordBoundary │  │   SymPy +    │  │ • Faded Worked     │
│ • 1.2s   │  │ • T1: `pgvector`│  │   Cue Map      │  │   Exact Plot │  │   Examples Guard   │
│   Hedging│  │   + BM25 + PDF/ │  │ • Student Ink  │  │ • Jailed Code│  │ • 5+Custom Personas│
│ • Beat/  │  │   Slides Ingest │  │   Circle-to-Ask│  │   Runner     │  │   + Flip Teach-Back│
│   TTS    │  │ • T2: Bounded   │  │ • Rub/Rewind/  │  │ • Provenance │  │ • Whisper/Hinglish │
│   Dedup  │  │   1.5s Fetch    │  │   Revision Pack│  │   Payloads   │  │ • LiveKit + Viva   │
└──────────┘  └─────────────────┘  └────────────────┘  └──────────────┘  └────────────────────┘
    │                  │                   │                   │                  │
    └──────────────────┴───────────────────┴─────────┬─────────┴──────────────────┘
                                                     ▼
   PostgreSQL (+ pgvector HNSW)   │   Redis (Streams, Epoch, Caches)   │   Langfuse + Trace Replay
```

---

## 3. Subsystem Deep Dive

### 3.1 Continuous Beat Conductor, `turn_epoch` Fencing & Cue-Synced Playback (`backend/app/agent/`)

1. **Hierarchical Lesson Structure (`ConceptArc -> Act -> Beat`):**
   - Complex concepts decompose into structured Acts and `8–15s` Beats (`narration_text`, `word_cues[]`, `board_ops[]`, `verification_spec`, `widget_preset`). Example (**6-Act Gradient Descent**):
     - *Act 1:* Optimization Intuition & Live Loss Contour Explorer
     - *Act 2:* Partial Derivatives, Gradient Vector $\nabla_\theta J(\theta)$ & Steepest Descent Geometry
     - *Act 3:* Update Rule $\theta_{t+1} = \theta_t - \eta \nabla_\theta J(\theta_t)$ (pinned to `anchor_dock`) & Learning Rate Sliders
     - *Act 4:* Hand-Worked Iteration Table ($t=0 \to 1 \to 2$) + Faded Step 3 Fill-In
     - *Act 5:* Executable Python Vectorized Simulation + Deterministic Loss Curve Plot
     - *Act 6:* Divergence, Local Minima/Saddle Points & Spot-the-Flaw Eraser Challenge
2. **Word-Boundary Audio-Chalk Cue Sync:**
   - TTS synthesis extracts exact word/phrase timestamps (`edge-tts` `WordBoundary` events or `Indic Parler-TTS` segment offsets) binding each `WRITE_BLOCK` / `HIGHLIGHT_BLOCK` / `POINTER_FOCUS` op to a `cue_ms` offset.
   - Frontend renders chalk animations strictly on audio playback clock ticks—so `0.75x–1.5x` speed changes, pauses, and timeline scrubs keep voice and handwriting in 100% lockstep.
3. **Asynchronous Lookahead + Speculative Confusion-Hotspot Cache:**
   - `BeatPrefetchQueue` (depth `1–2` beats) prepares, verifies, computes plot points, and pre-synthesizes Beat `N+1` while Beat `N` plays (`<50ms` inter-beat transition).
   - Pre-tagged `confusion_hotspots` per Act cache top `2–3` likely *"Why?"* `RUB`/`OPEN_SCRATCHPAD` branches in Redis Tier 0 (`<100ms` zero-LLM response when matched at similarity `>=0.88`).
4. **Zero-Ghost-State Interrupt Protocol (`turn_epoch` + Resumable Redis Streams):**
   - Every WebSocket message includes `(seq_id, turn_epoch)` written to a short-lived Redis Stream (`session:{id}:ops`, TTL 2h).
   - **On Wi-Fi drop/reconnect:** Client sends `RESUME(last_acked_seq)` -> server replays missed frames cleanly with zero lost chalk steps or duplicate writes.
   - **On mid-lesson `INTERRUPT`:** Server atomically executes `INCR session:{id}:epoch`, cancels active LLM/TTS tasks, flushes `BeatPrefetchQueue`, commits a `PRE_INTERRUPT` checkpoint + `lesson_agenda_stack`, and transitions `LangGraph` via `Command(resume=...)`. Both server and client drop any delayed packet with `frame.turn_epoch < active_epoch`—eliminating ghost writes or stale audio bleed.
5. **Four Agentic Pedagogical Modes (`pedagogical_mode`):**
   - `lecture_board`: Continuous multi-act explanation + board demonstrations.
   - `interactive_sim`: Educator spawns live simulation widgets and responds to real-time student parameter drags (`BOARD_INTERACTION`).
   - `socratic_practice`: Guided solving enforced by the deterministic **Socratic Supervisor (`arXiv:2608.12292`)** (3-level help ladder + `<2%` answer-leak filter) + **Faded Worked Examples**.
   - `flip_teach_back`: Role-reversal chalkboard where students teach a *"Junior Learner"* persona or grab the **Eraser/Duster** to rub out and repair subtle seeded mistakes on the board.

### 3.2 Co-Editable Spatial Board, Deterministic Layout, Widgets & Provenance (`backend/app/board/` & `frontend/src/components/board/`)

- **Real Open-Source Whiteboard Engine (`@excalidraw/excalidraw` MIT + `@excalidraw/mermaid-to-excalidraw` MIT + `KaTeX`):**
  - Chosen over `tldraw` because `Excalidraw` is strictly **MIT-licensed** with zero production watermarks or commercial license keys.
  - LLM emits semantic zone ops + Mermaid diagrams (`parseMermaidToExcalidraw` -> `convertToExcalidrawElements`) and `KaTeX` math blocks—never raw coordinates; backend `WhiteboardSessionState` syncs Excalidraw elements, named checkpoints, `rub_elements` (Undo Drawer), and `rewind_to_checkpoint`.
- **Co-Editable Student Ink ("Circle-to-Ask"):**
  - Students draw or select elements directly on the Excalidraw canvas mid-lesson and click **"Interrupt, Rub & Explain"** -> attaches `{selected_element_ids, question, turn_epoch}` to the `INTERRUPT` payload so the educator targets those exact elements!
- **Interactive Simulation Micro-Widgets (`simulation_widget`):**
  - `5` declarative JSON-driven widgets (`gradient_descent_explorer`, `function_tangent_slider`, `code_execution_stepper`, `bayes_bar_updater`, `array_graph_animator`) streaming live `BOARD_INTERACTION` state back to the agent.
- **Deterministic Math-to-Visual Grounding (`plot_verified`) & Clickable Proof Popover:**
  - Quantitative plots, contour levels, tangents, and optimization paths are computed deterministically inside the Python/SymPy sandbox—never LLM-guessed coordinates.
  - Every block carries structured provenance (`trust_badge`, SymPy residual proof / sandbox stdout / PDF page citation / live-fetch URL + timestamp) inspectable in a one-click **"Verify Proof / Source"** popover.
- **Dependency-Linked Multi-Part Exam Workspace:**
  - Multi-part problems (`Part (a) -> (b) -> (c)`) automatically pin verified intermediate values/symbolic bindings from `Part (a)` into `anchor_dock` and carry them into `Part (b)`'s verifier & Python state.
- **Invertible `BoardOp`s, Undo Drawer & Auto Revision Strip:**
  - `WRITE_BLOCK`, `APPEND_STREAM`, `HIGHLIGHT_BLOCK`, `POINTER_FOCUS`, `SPAWN_WIDGET`, `UPDATE_WIDGET_STATE`, `RUB_ERASE_REGION` (animated duster + undo drawer), `ARCHIVE_STAGE` (clickable Stage Pills), `CREATE_CHECKPOINT`, `REWIND_TO_CHECKPOINT`, `OPEN_SCRATCHPAD`.
  - Session end distills `board_snapshots` + `board_interrupts` into an exportable **Markdown/`KaTeX` Revision Strip + Spaced-Repetition Flashcards** (`session_revision_packs`) focused solely on the steps the student struggled with.
- **Accessibility & Low-Bandwidth Ladder:**
  - Seamless downgrade `Avatar + Board` -> `Voice + Board` -> `Text-Synced Board (<15 KB/s)` with keyboard shortcuts (`Space` interrupt, `←/→` checkpoint scrub, `R` rewind, `E` eraser) and `MathML`/ARIA math narration.

### 3.3 3-Tier Knowledge, Bring-Your-Own-Material Ingestion & Cross-Subject X-Ray (`backend/app/knowledge/`)

| Tier | Backing Store | What Lives Here | Latency Budget | Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 0: Preloaded Beforehand Knowledge** | Redis Hash + In-Memory Session Cache + Static Prompt Prefix | Built-in & user-compiled `ConceptPack`s (`preloaded_brief_json`, canonical Acts, widget presets, `confusion_hotspots`). | **`<5ms`** | Warmed via `POST /sessions/warm`; drives continuous Beat streaming & `<100ms` hotspot interrupt hits. |
| **Tier 1: Fast Local Hybrid KB** | PostgreSQL (`pgvector` HNSW + `tsvector` BM25) + Redis Query Cache | Syllabi, textbooks, uploaded teacher PDFs/slides/notes (`syllabus_chunks`), past session Q&A. | **`<40ms` p95** | Async retrieval for unscripted questions with exact page/section provenance citations. |
| **Tier 2: Bounded Fast Live Fetch** | Async `httpx` allowlisted search/docs pool + Redis 24h TTL | Facts/APIs absent from Tier 0 & Tier 1 (`retrieval_score < τ`). | **`<=1.5s` hard timeout** | Fires in parallel while Tier 1 speaks a natural bridge; tagged `live_web_grounded`, strictly sanitized (`data != instructions`). |

- **Bring-Your-Own-Material Course Compiler (`POST /ingest/material`):**
  - Students/teachers upload PDFs, slides, lab sheets, or Markdown notes -> async background worker (`Docling` MIT layout + LaTeX/table extractor) extracts text/formulas/headings, indexes `syllabus_chunks` (Tier 1), and compiles a **Custom `ConceptPack`** (`ConceptArc -> Acts -> Beats` with page citations) so the Persona Educator teaches *their exact course material* on the live board!
- **Cross-Subject Conceptual X-Ray Auto-Bridge:**
  - Before starting a prerequisite-heavy Act, inspects `student_skill_states` across linked `skill_prerequisites` (spanning subjects like Maths & Python -> ML): skips mastered prerequisites (`>=0.85`) or opens a 60s Corner Scratchpad warm-up for decayed prerequisites (`<0.5`).

### 3.4 OmniRoute Hedged Router, Canonical Deduplication & Reliability Engine (`backend/app/llm/`)

- **Primary Unlimited Endpoint:** Routes via `OMNIROUTE_BASE_URL` (default `http://127.0.0.1:20128/v1`, or Unified Gateway `:20150/v1`, portable OpenAI/Anthropic client) across **4 Tiers**:
  - **Tier 0 (`\$0`, `<5ms–150ms`):** Shared Canonical Beat & TTS Cache keyed by `(concept_pack_id, act_id, beat_id, persona_slug, language_mode)`, Redis semantic/hotspot caches, SymPy & Python sandboxes.
  - **Tier 1 (`omniroute/fast`, `<500ms` TTFT):** Interrupt intent router, KB query rewrite, bridge speech, rubric checks, JSON schema repair.
  - **Tier 2 (`omniroute/omni-channel-combo`, `<1.2s` TTFT):** Live personalized Beat streaming, rub/rewind clarifications, `interactive_sim` reactions, BYO-material explanations.
  - **Tier 3 (`omniroute/complex`, async-only):** Big-Concept `ConceptArc` & BYO-PDF compilation, tricky proof lookahead, `flip_teach_back` evaluation & *viva* grading—never blocking synchronous interrupts.
- **Reliability & Cost Governance Mechanisms:**
  1. **`1.2s` Hedged Request Racing:** If primary Tier 1/2 stream emits zero tokens by `1.2s`, fires a healthy backup candidate in parallel, streams the winner, and cancels the slower socket.
  2. **Invariant Prefix KV Caching + Rolling `BoardDigest` Compaction:** Keeps `[System + EducatorPersona + Pack Summary]` static at prefix and replaces verbose scene history with a compact `BoardDigest` (`<=4.5k` dynamic tokens/turn).
  3. **EWMA Circuit Breakers + Schema Repair + Deterministic Trace Replay:** Trips slow/failing models (`45s` cooldown), repairs malformed JSON chunks before UI emit, logs versioned prompts + tokens/TTFT/hedge wins in `llm_usage_events` + `Langfuse >=3.3.3`, and records **`session_trace.jsonl`** for deterministic CI replay & offline-safe demo fallback.

### 3.5 Genuine Cognitive-Load Pedagogy, Personas, Memory, OCR & Viva (`backend/app/personas/`, `memory/`, `sandboxes/`, `voice_vision/`)

- **Cognitive Load & Faded Worked Examples Regulator:** Monitors non-biometric process signals (`interrupt_rate`, `rewind_count`, `hint_depth`, `repeat_errors`) to either decompose steps & slow TTS cadence (`0.9x`) under overload, or fade worked examples into partial fill-in prompts as mastery climbs (`p_mastery > 0.80`), actively preventing passive AI over-reliance.
- **Personalized Learning Materials & Zero-Rule-Based Feedback (`backend/app/personalization/` & `verifier/explainer.py`):**
  - Zero static or rule-based canned error explanations (`ERROR_EXPLANATIONS` removed). Deterministic verifiers supply *only* objective pass/fail and symbolic/sandbox facts, while OmniRoute generates feedback and adaptive learning materials tailored to each student's `StudentPersonalizationProfile` (`preferred_lang`, `learning_style`, `analogy_domain`, BKT mastery, `mem0` history, and active `EducatorPersona`).
- **Educator Personas (`EducatorPersona`):** 5 built-in presets (`chalkboard_professor`, `intuition_storyteller`, `socratic_mentor`, `hinglish_peer_tutor`, `exam_interview_coach`) + Custom Builder + `confused_junior` teach-back mode + transparent adaptive overload shifting.
- **Domain Sandboxes:** Isolated `multiprocessing` `Math-Verify` + SymPy + deterministic plot generator; jailed Python runner (AST whitelist, zero network, variable trace); Tier 1/2 syllabus RAG + rubric verification.
- **Learner Memory, OCR, Hinglish Voice & Viva:** Multi-subject Skill DAG + `<60`-line 4-param BKT + decay in PostgreSQL + `mem0` style preferences only + `"What EduAI knows about me"` view/edit/export/delete; `Gemini 2.5 Flash` OCR -> editable confirm modal -> board drop; `faster-whisper` (`Oriserve/Whisper-Hindi2Hinglish-Prime`) + `Smart Turn v3` semantic VAD barge-in + `edge-tts`/`Indic Parler-TTS` (or `IndicF5`) + optional `LiveKit` avatar (`"AI Educator"`); oral *viva voce* (`arXiv:2511.05530`, `arXiv:2603.18221`) + verified twins + advisory review flags (zero automated penalties).

---

## 4. Core PostgreSQL & Redis Schema Blueprint

- `users`, `consent_records` — pseudonymous UUIDs, RBAC (`student|educator|admin`), `<18` DPDP parental/B2B/recording/custom-educator-media consent flags.
- `subjects`, `uploaded_materials`, `concept_packs` — built-in & BYO-PDF/slide compiled packs (`preloaded_brief_json`, `canonical_acts_json`, `confusion_hotspots_json`, `widget_presets_json`, `source_material_id`, `version`).
- `educator_personas` — `id`, `slug`, `display_name`, `creator_user_id`, `is_builtin`, `pedagogical_knobs_json`, `language_mode`, `voice_profile_json`, `prompt_version`.
- `skills`, `skill_prerequisites`, `student_skill_states` — multi-subject Knowledge Component DAG + BKT mastery (`p_mastery`, `last_practiced_at`, `next_review_at`) powering Cross-Subject X-Ray & 60s Decay Warm-Ups.
- `syllabus_chunks`, `knowledge_fetch_cache` — `pgvector` HNSW + `tsvector` chunks with page/section citations (`Tier 1`) plus TTL-cached sanitized `Tier 2` snippets.
- `lesson_sessions`, `board_snapshots`, `board_interrupts`, `session_revision_packs` — `langgraph_thread_id`, `active_turn_epoch`, `scene_graph_json` (zones, `simulation_widgets`, `student_ink`, `provenance_meta`, `multi_part_bindings`), `agenda_stack_json`, interrupt logs, and compiled Markdown/`KaTeX` revision strips.
- `step_attempts`, `viva_assessments`, `llm_usage_events` — attempt verdicts/provenance, viva transcripts (`30-day` audio TTL), plus `prompt_version`, `omniroute` tier/model, `canonical_cache_hit`, `hedged_won`, TTFT `ms`, token counts, and equivalent cost telemetry.
- **Redis Keys:** `session:{id}:epoch` (atomic `turn_epoch`), `session:{id}:ops` (Redis Stream for `RESUME(last_acked_seq)`), `pack:t0:{slug}` (preloaded `ConceptPack` + hotspots), `beat_cache:{hash}` (shared canonical Beat + TTS cue bundles), `breaker:{model}` (EWMA health state).

---

## 5. Performance SLAs, Security & Anti-Overengineering Invariants

- **Target Latency & Reliability SLAs:**
  - Inter-beat continuous transition (lookahead/canonical hit): **`<50ms` p95** | Hotspot interrupt hit: **`<100ms` p95**
  - Mid-lesson student barge-in halt (`INCR turn_epoch` + cancel + flush): **`<300ms` p95** | Zero stale post-interrupt frames (`0%` ghost writes)
  - WebSocket drop recovery (`RESUME(last_acked_seq)`): **`100%` lossless board restoration**
  - Knowledge Tiers: **Tier 0 `<5ms`** | **Tier 1 `<40ms` p95** | **Tier 2 `<=1.5s` hard timeout**
  - OmniRoute Tiers: **Tier 1 `<500ms` TTFT** | **Tier 2 `<1.2s` TTFT (`1.2s` hedged failover)** | **`<=4.5k` dynamic tokens/turn**
- **Zero RCE Execution:** Never call `sympy.sympify()`, `parse_expr()`, `eval()`, or `exec()` on untrusted input in the API process; isolate CAS, deterministic plotting, and code execution in jailed subprocesses with zero network access and strict resource caps.
- **Prompt Injection Defense:** Uploaded PDFs/slides, OCR outputs, student ink labels, widget interactions, and Tier 2 live-fetch snippets are strictly untrusted data (`data != instructions`).
- **EU AI Act Art. 5(1)(f) & DPDP 2025:** Hard ban on facial/vocal/gaze emotion inference; `<18` VPC or B2B Data Processor scoping; 30-day audio purge; explicit consent for custom educator voice/avatar assets.
- **Do Not Build:** Kubernetes/KEDA, microservices, Stripe/billing infrastructure during MVP, LTI enterprise plumbing, native mobile apps, custom 3D WebGL avatar engines, or vector DBs for numeric BKT mastery.
