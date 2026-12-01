# Graph Report - EduAI  (2026-12-01)

## Corpus Check
- 169 files · ~180,001 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 29 file(s) not represented in the graph (top: .bru 11, (none) 5, .lock 4)

## Summary
- 1571 nodes · 3175 edges · 102 communities (69 shown, 33 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 189 edges (avg confidence: 0.93)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `bb3efc53`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- tutor.py
- board.py
- EduAI — Persona Educator — System Architecture (`ARCHITECTURE.md`)
- EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)
- interviews.py
- knowledge.py
- ConceptPackRecord
- validate_dag
- WhiteboardSessionState
- api.ts
- _generate_doubt_board_strokes
- BKTTracker
- getApiBaseUrl
- json
- ConnectionManager
- CacheLayer
- ws_router.py
- assistments_2009.py
- verifier/sandbox.py
- compiler.py
- settings/page.tsx
- create_custom_educator_persona
- SoraAgentHost.tsx
- typing
- Any
- main.py
- LipsyncEn
- record_bandit_attempt
- llm_client.py
- lecture_conductor.py
- finish_interview
- fastapi_testclient
- python_runner.py
- StudentBandit
- AdaptivePracticeLab.tsx
- EduWhiteboard.tsx
- Day 1: Complete Backend Core & Real-Time Streaming (Hours 1–14)
- test_avatar_studio_caches_live_portrait_and_falls_back_to_svg
- models.py
- env.py
- materials_studio.py
- LipsyncEn
- database.py
- 2. Terminal + IDE API Testing & Living Docs (Bruno CLI + Postman CLI + REST Client + HTTPie)
- ocr.py
- Research Analysis 01 — Symbolic Math Verification, Parsers & Step-Error Benchmarks
- Research Analysis 03 — Math UI, Handwritten OCR, Hinglish Voice & AI Avatar
- EduAI — Persona Educator — Deep Research & Existing Projects Dossier
- EduAI — Persona Educator — Claude Code Contract (`CLAUDE.md`)
- excalidrawBoardBuilder.ts
- THIRD_PARTY_NOTICES.md
- test_whiteboard_and_personalization.py
- SymbolicVerifier
- test_tutor_api.py
- sanitize_latex_for_katex
- dependencies
- test_board_and_personalization.py
- backend/.claude/memory/MEMORY.md
- frontend/.claude/memory/MEMORY.md
- personas.py
- EduScene3D.tsx
- LiveTeacherBoard.tsx
- os
- bandit.py
- config.py
- .claude/memory/MEMORY.md
- test_sandboxes_and_bkt.py
- devDependencies
- TeacherChalkboard.tsx
- scripts
- schemas.py
- TeacherSketchCanvas.tsx
- benchmark_pack_read
- load_all_roadmaps
- ingest_material
- BoardStepRenderer.tsx
- EduWebSocketClient
- 3. Subsystem Deep Dive
- clear_all_materials
- PedagogicalMode
- wsClient.ts
- template_registry.py
- react
- EduAI Frontend Learning Guide — From Zero to 3D + Excalidraw + Next.js
- package.json
- compilerOptions
- EduAI — Persona Educator — Learning Log
- app/page.tsx
- next.config.mjs
- edudata-core
- edupersona

## God Nodes (most connected - your core abstractions)
1. `getApiBaseUrl()` - 45 edges
2. `post_omniroute_chat()` - 34 edges
3. `SymbolicVerifier` - 30 edges
4. `validate_dag()` - 29 edges
5. `react` - 29 edges
6. `lucide-react` - 25 edges
7. `extract_json_object()` - 22 edges
8. `generate_course_beat()` - 22 edges
9. `WhiteboardSessionState` - 21 edges
10. `TestSymbolicVerifier` - 21 edges

## Surprising Connections (you probably didn't know these)
- `3.1 Continuous Beat Conductor, `turn_epoch` Fencing & Cue-Synced Playback (`backend/app/agent/`)` --references--> `BeatPrefetchQueue`  [INFERRED]
  ARCHITECTURE.md → backend/app/api/websocket.py
- `3. Architecture, Reliability, Pedagogy & Compliance Invariants` --references--> `BeatPrefetchQueue`  [INFERRED]
  CLAUDE.md → backend/app/api/websocket.py
- `3. 16-Week Milestone Tracker` --references--> `BeatPrefetchQueue`  [INFERRED]
  PROJECT_STATUS.md → backend/app/api/websocket.py
- `Entry C7.6 — SQLAlchemy Model Definitions (2026-11-25)` --references--> `Base`  [INFERRED]
  LEARNING_LOG.md → backend/app/core/database.py
- `3. Claude Model Tier Routing & OmniRoute App Alignment` --references--> `BeatPrefetchQueue`  [INFERRED]
  AGENTS.md → backend/app/api/websocket.py

## Import Cycles
- None detected.

## Communities (102 total, 33 thin omitted)

### Community 0 - "tutor.py"
Cohesion: 0.09
Nodes (17): ask_tutor(), ask_tutor_stream(), event_generator(), _clean_label(), create_course_plan(), generate_dynamic_scene3d(), generate_educational_visual(), _match_skill() (+9 more)

### Community 1 - "board.py"
Cohesion: 0.12
Nodes (11): CheckpointRequest, create_board_checkpoint(), get_board_state(), interrupt_lesson_board(), rewind_board(), rub_board_region(), RubRequest, sync_board_elements() (+3 more)

### Community 2 - "EduAI — Persona Educator — System Architecture (`ARCHITECTURE.md`)"
Cohesion: 0.40
Nodes (5): 1. Core Design Philosophy, 2. End-to-End Streaming, Fencing & Multi-Tier Architecture, 4. Core PostgreSQL & Redis Schema Blueprint, 5. Performance SLAs, Security & Anti-Overengineering Invariants, EduAI — Persona Educator — System Architecture (`ARCHITECTURE.md`)

### Community 3 - "EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)"
Cohesion: 0.18
Nodes (11): 1. Repository Setup Inventory, 3. 16-Week Milestone Tracker, 4. Evaluation Metrics & SLAs (Target vs. Measured), 6. Weekly Metrics Dashboard (New Targets), 7. Risk Mitigation (Enhanced), 8. Evaluation Metrics & SLAs (Target vs. Measured), 9. Appendices, A. Python Dependencies (from pyproject.toml) (+3 more)

### Community 4 - "interviews.py"
Cohesion: 0.11
Nodes (17): create_interview_session_data(), end_webrtc_conversation(), _find_persona(), generate_persona_portrait(), get_webrtc_config(), interview_turn(), list_hiring_personas(), _load_catalog() (+9 more)

### Community 5 - "knowledge.py"
Cohesion: 0.16
Nodes (11): generate_custom_roadmap(), GenerateRoadmapRequest, get_all_roadmaps(), get_ingested_material(), list_ingested_materials(), _load_persisted_roadmaps(), _parse_int_field(), _save_persisted_roadmaps() (+3 more)

### Community 6 - "ConceptPackRecord"
Cohesion: 0.15
Nodes (12): _distill(), get_revision_pack(), BoardSnapshotRecord, ConceptPackRecord, Problem, StepAttempt, Student, _seed() (+4 more)

### Community 7 - "validate_dag"
Cohesion: 0.07
Nodes (24): validate_dag(), ingest_khan_topic(), load_khan_topic_file(), ingest_roadmap(), load_roadmap_file(), skill(), test_diamond_graph(), test_empty_graph() (+16 more)

### Community 8 - "WhiteboardSessionState"
Cohesion: 0.15
Nodes (8): 3.2 Co-Editable Spatial Board, Deterministic Layout, Widgets & Provenance (`backend/app/board/` & `frontend/src/components/board/`), BoardCheckpoint, get_or_create_board(), StudentInterruptPayload, WhiteboardSessionState, test_whiteboard_checkpoint_rub_rewind_and_interrupt(), test_whiteboard_checkpoint_rub_rewind_and_interrupt(), 2. Architecture Decision Records (ADRs)

### Community 9 - "api.ts"
Cohesion: 0.12
Nodes (27): MaterialsPage(), SUBJECT_OPTIONS, StudyMaterialsFSRS(), StudyMaterialsFSRSProps, ArchitectureEdge, compileStudyGuideApi(), fetchBoardDiagramApi(), fetchWarmupRecap() (+19 more)

### Community 11 - "BKTTracker"
Cohesion: 0.10
Nodes (8): get_skill_mastery(), get_warmup_recap(), BKTTracker, StudentKnowledgeState, test_bkt_correct_answer_increases_mastery(), test_bkt_incorrect_answer_decreases_or_damps_mastery(), test_student_knowledge_state_warmup(), test_time_decay_reduces_mastery_over_absence()

### Community 12 - "getApiBaseUrl"
Cohesion: 0.14
Nodes (26): InterviewsPage(), TranscriptMsg, DynamicVisualStage(), DynamicVisualStageProps, DeliveryMetrics, deriveThreePalette(), FILLER_TERMS, HAIR_PALETTE (+18 more)

### Community 13 - "json"
Cohesion: 0.15
Nodes (8): create_custom_hiring_persona(), build_svg_studio_portrait(), derive_avatar_palette(), get_or_create_portrait(), read_cached_portrait(), _safe_slug(), generate_omniroute_image(), _recover_truncated_json()

### Community 14 - "ConnectionManager"
Cohesion: 0.11
Nodes (3): ConnectionManager, MockWebSocket, test_connection_manager_fencing()

### Community 15 - "CacheLayer"
Cohesion: 0.10
Nodes (5): CacheLayer, test_webrtc_session_tavus_live_mock_and_end(), json(), test_all_subject_roadmaps_acyclic_and_tier0_cached(), Entry C7.3 — Redis Cache Layer (2026-11-25)

### Community 16 - "ws_router.py"
Cohesion: 0.13
Nodes (8): SpeakRequest, synthesize_speech(), _synthetic_word_cues(), transcribe_speech(), _transcribe_audio_bytes_local(), websocket_interview_endpoint(), _run_turn(), websocket_stream_endpoint()

### Community 17 - "assistments_2009.py"
Cohesion: 0.27
Nodes (4): evaluate_bkt_auc(), load_or_generate_dataset(), test_assistments_auc_target(), test_load_dataset()

### Community 18 - "verifier/sandbox.py"
Cohesion: 0.17
Nodes (7): SafeVerifier, SandboxedPythonExecutor, test_safe_verifier_latex_equivalence(), test_safe_verifier_latex_inequivalence(), test_sandboxed_python_blocks_import_alias_bypass(), test_sandboxed_python_execution_blocks_unsafe_imports(), test_sandboxed_python_execution_success()

### Community 19 - "compiler.py"
Cohesion: 0.16
Nodes (9): ConceptPackChunk, build_acyclic_skills_from_chunks(), _clean_text(), compile_uploaded_material(), delete_all_packs(), extract_chunks_from_bytes(), generate_embeddings(), search_pack_chunks() (+1 more)

### Community 20 - "settings/page.tsx"
Cohesion: 0.23
Nodes (11): DEFAULT_PREFS, PreferenceItem, SettingsPage(), CustomPersonaStudio(), createEducatorPersonaApi(), EducatorPersonaItem, fetchPersonasApi(), generateEducatorPortraitApi() (+3 more)

### Community 21 - "create_custom_educator_persona"
Cohesion: 0.16
Nodes (6): create_custom_educator_persona(), CreateEducatorPersonaRequest, EducatorPortraitRequest, generate_educator_portrait(), get_all_personas(), _save_persisted_custom_personas()

### Community 22 - "SoraAgentHost.tsx"
Cohesion: 0.14
Nodes (15): ContinuousLecturePanel(), ContinuousLecturePanelProps, SoraAgentHost(), SoraAgentHostProps, VISEME_OPENNESS, SPEED_OPTIONS, VoiceCuePlayer(), VoiceCuePlayerProps (+7 more)

### Community 23 - "typing"
Cohesion: 0.18
Nodes (7): generate_derivative_plot(), generate_function_plot(), generate_vector_field_plot(), PlotProvenance, _sympy_to_numpy(), verify_plot_equation_match(), test_byo_empty_pdf_rejected_cleanly()

### Community 24 - "Any"
Cohesion: 0.12
Nodes (5): 1. Principal Orchestrator Workflow, 2. Best-Fit Agent Matrix (Claude Code + Antigravity), 3. Claude Model Tier Routing & OmniRoute App Alignment, EduAI — Persona Educator — Agent & Orchestrator Playbook (`AGENTS.md`), BeatPrefetchQueue

### Community 25 - "main.py"
Cohesion: 0.10
Nodes (7): check_database_connection(), check_redis_connection(), health(), health_check(), HealthResponse, lifespan(), root()

### Community 27 - "record_bandit_attempt"
Cohesion: 0.12
Nodes (12): BanditAttemptRequest, generate_plot_endpoint(), _get_bandit(), get_next_bandit_problem(), list_problem_templates(), MathVerifyRequest, PlotGenerateRequest, PythonRunRequest (+4 more)

### Community 28 - "llm_client.py"
Cohesion: 0.14
Nodes (10): _build_headers(), _canonical_key(), _ewma_update(), _is_circuit_open(), post_omniroute_chat(), _race_one(), _record_trace(), resolve_omniroute_api_key() (+2 more)

### Community 29 - "lecture_conductor.py"
Cohesion: 0.09
Nodes (20): create_course_beat(), websocket_lecture_session_endpoint(), _prefetch_next_beat(), extract_json_object(), BoardDiagramRequest, BoardOp, BoardStep, CourseAct (+12 more)

### Community 30 - "finish_interview"
Cohesion: 0.15
Nodes (6): CustomHiringPersonaRequest, finish_interview(), FinishInterviewRequest, InterviewTurnRequest, TavusConfigUpdateRequest, WebRtcEndRequest

### Community 31 - "fastapi_testclient"
Cohesion: 0.13
Nodes (4): client(), client(), test_revision_pack_404(), test_revision_pack_ok()

### Community 32 - "python_runner.py"
Cohesion: 0.23
Nodes (3): run_jailed_python(), validate_python_ast(), test_jailed_python_runner_blocks_rce_and_runs_math()

### Community 34 - "AdaptivePracticeLab.tsx"
Cohesion: 0.23
Nodes (11): AdaptivePracticeLab(), AdaptivePracticeLabProps, MATH_KEYS, TOPIC_OPTIONS, BanditProblemResponse, fetchNextBanditProblemApi(), MathVerifyMode, MathVerifyResponse (+3 more)

### Community 35 - "EduWhiteboard.tsx"
Cohesion: 0.24
Nodes (8): BoardCheckpoint, EduWhiteboard(), EduWhiteboardProps, Excalidraw, ExcalidrawApiHandle, ExcalidrawElement, @excalidraw/excalidraw, @excalidraw/mermaid-to-excalidraw

### Community 36 - "Day 1: Complete Backend Core & Real-Time Streaming (Hours 1–14)"
Cohesion: 0.17
Nodes (12): Block 2 (Hours 5–8): Personas, BKT Decay & Isolated Sandboxes, Block 3 (Hours 9–12): WebSocket Beat Conductor & OmniRoute Hedging, Block 4 (Hours 13–14): Day 1 Verification Gate, Block 5 (Hours 15–18): Wire WebSocket, Cue-Synced Board & Personas UI, Block 6 (Hours 19–22): Voice Sync & Photo OCR Confirm, Block 7 (Hours 23–25): Student Dashboard, Revision Export & DPDP Privacy, Block 8 (Hours 26–28): Docker Stack & End-to-End Smoke Verification, Core Foundation (Already Built & Verified) (+4 more)

### Community 37 - "test_avatar_studio_caches_live_portrait_and_falls_back_to_svg"
Cohesion: 0.11
Nodes (11): compile_board_diagram(), sanitize_chalk_svg(), BoardDiagramResponse, generate_board_diagram_svg(), test_avatar_studio_caches_live_portrait_and_falls_back_to_svg(), broken_img(), test_personas_portrait_endpoint_returns_distinct_fallback(), test_roadmap_generate_handles_string_hours_and_returns_list_topo_order() (+3 more)

### Community 39 - "env.py"
Cohesion: 0.20
Nodes (4): do_run_migrations(), run_async_migrations(), run_migrations_offline(), run_migrations_online()

### Community 40 - "materials_studio.py"
Cohesion: 0.08
Nodes (18): compile_study_guide(), generate_fsrs_flashcards(), GenerateFlashcardsRequest, get_flashcards(), ReviewCardRequest, StudyGuideRequest, submit_flashcard_review(), Card (+10 more)

### Community 44 - "2. Terminal + IDE API Testing & Living Docs (Bruno CLI + Postman CLI + REST Client + HTTPie)"
Cohesion: 0.29
Nodes (6): 1. Localhost Viewing Inside Antigravity IDE (Pro Setup), 2. Terminal + IDE API Testing & Living Docs (Bruno CLI + Postman CLI + REST Client + HTTPie), A. Bruno (`bruno-api-client.bruno` in IDE + `bru` CLI in Terminal), B. Postman CLI (`postman`) in Terminal, C. Inline IDE REST Client (`humao.rest-client`) & Terminal HTTPie (`http`), EduAI — Pro IDE & Terminal Developer Workflow (`IDE_DEV_WORKFLOW.md`)

### Community 46 - "Research Analysis 01 — Symbolic Math Verification, Parsers & Step-Error Benchmarks"
Cohesion: 0.40
Nodes (4): 1. Key Findings, 2. Verified Resource Table, 3. Architecture Decisions & Unresolved Gaps, Research Analysis 01 — Symbolic Math Verification, Parsers & Step-Error Benchmarks

### Community 47 - "Research Analysis 03 — Math UI, Handwritten OCR, Hinglish Voice & AI Avatar"
Cohesion: 0.40
Nodes (4): 1. Key Findings, 2. Verified Resource Table, 3. Decisions & Open Gaps to Benchmark, Research Analysis 03 — Math UI, Handwritten OCR, Hinglish Voice & AI Avatar

### Community 48 - "EduAI — Persona Educator — Deep Research & Existing Projects Dossier"
Cohesion: 0.40
Nodes (5): 1. Symbolic Math Verification, Parsers & Step-Error Benchmarks, 2. Open-Source AI Tutors, Knowledge Tracing & Learner Memory, 3. Math UI, Handwritten OCR, Hinglish Voice & AI Avatar, 4. Pedagogy, Orchestration, Oral Viva & Regulatory Compliance, EduAI — Persona Educator — Deep Research & Existing Projects Dossier

### Community 49 - "EduAI — Persona Educator — Claude Code Contract (`CLAUDE.md`)"
Cohesion: 0.50
Nodes (4): 1. Interactive Learning-by-Doing Protocol (Mandatory Every Turn), 2. Engineering, Token & Verification Rules, 3. Architecture, Reliability, Pedagogy & Compliance Invariants, EduAI — Persona Educator — Claude Code Contract (`CLAUDE.md`)

### Community 50 - "excalidrawBoardBuilder.ts"
Cohesion: 0.43
Nodes (7): DoubtResolveResponse, BoardDoubtEntry, buildTeacherBoardSkeletons(), latexToBoardChalk(), measureH(), Skel, wrapChalkText()

### Community 55 - "test_whiteboard_and_personalization.py"
Cohesion: 0.22
Nodes (4): infer_adaptive_difficulty(), test_infer_adaptive_difficulty_levels(), test_adaptive_difficulty_levels(), test_api_board_and_personalized_endpoints()

### Community 56 - "SymbolicVerifier"
Cohesion: 0.05
Nodes (5): _normalize_vector_basis(), SymbolicVerifier, VerificationResult, verify_answer(), TestSymbolicVerifier

### Community 57 - "test_tutor_api.py"
Cohesion: 0.38
Nodes (6): _offline_llm(), boom(), test_fallback_uses_real_skill_dag_prerequisites(), test_resolve_student_doubt_returns_clarification_steps(), test_suggestions_are_generated_from_data(), test_tutor_ask_selects_appropriate_canvas_per_question()

### Community 59 - "dependencies"
Cohesion: 0.17
Nodes (12): dependencies, canvas-confetti, @daily-co/daily-js, @excalidraw/excalidraw, @excalidraw/mermaid-to-excalidraw, katex, lucide-react, next (+4 more)

### Community 60 - "test_board_and_personalization.py"
Cohesion: 0.12
Nodes (13): create_personalized_feedback(), create_personalized_materials(), generate_personalized_material(), PersonalizedLessonMaterial, PersonalizedMaterialRequest, build_personalized_prompt_preview(), FeedbackRequest, generate_personalized_feedback() (+5 more)

### Community 63 - "personas.py"
Cohesion: 0.18
Nodes (5): _load_persisted_custom_personas(), get_persona(), list_personas(), EducatorPersona, PersonaListItem

### Community 64 - "EduScene3D.tsx"
Cohesion: 0.31
Nodes (8): DEFAULT_FALLBACK_SPEC, EduScene3D(), EduScene3DProps, safeEvalMathExpr(), compileScene3DApi(), Scene3DSpec, canvas-confetti, three

### Community 65 - "LiveTeacherBoard.tsx"
Cohesion: 0.20
Nodes (11): BeatStartPayload, BoardLessonPayload, BoardStroke, CoursePlannedPayload, DoubtResolvedPayload, ExcalidrawLib, LectureStartForm(), LectureStartFormProps (+3 more)

### Community 66 - "os"
Cohesion: 0.17
Nodes (7): Base, generate_revision(), get_url(), init_migration_env(), ConsentRecord, Entry C7.5 — DB Package & Alembic Migrations (2026-11-25), 5. Next Micro-Step

### Community 70 - "test_sandboxes_and_bkt.py"
Cohesion: 0.21
Nodes (5): update_bkt_mastery(), _socratic_ladder(), verify_math_step(), test_bkt_mastery_and_decay(), test_transition_verifier_derivative_and_help_ladder()

### Community 71 - "devDependencies"
Cohesion: 0.25
Nodes (8): devDependencies, @types/canvas-confetti, @types/katex, @types/node, @types/react, @types/react-dom, @types/three, typescript

### Community 72 - "TeacherChalkboard.tsx"
Cohesion: 0.33
Nodes (5): StudentDoubtEntry, TeacherChalkboardProps, LineAnnotation, BoardLessonInput, katex

### Community 73 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, lint, start, typecheck

### Community 74 - "schemas.py"
Cohesion: 0.06
Nodes (22): ActBase, ActCreate, ActRead, BeatBase, BeatCreate, BeatRead, ConceptBase, ConceptCreate (+14 more)

### Community 75 - "TeacherSketchCanvas.tsx"
Cohesion: 0.47
Nodes (5): buildTopicFallbackSketch(), ParsedSketchLayer, parseSvgIntoStepLayers(), TeacherSketchCanvas(), TeacherSketchCanvasProps

### Community 76 - "benchmark_pack_read"
Cohesion: 0.22
Nodes (3): benchmark_pack_read(), warm_load_concept_packs(), test_warm_loader_load_and_read_latency()

### Community 77 - "load_all_roadmaps"
Cohesion: 0.18
Nodes (5): tutor_suggestions(), list_packs(), get_cached_roadmap(), load_all_roadmaps(), seed_roadmaps_to_db()

### Community 79 - "BoardStepRenderer.tsx"
Cohesion: 0.40
Nodes (5): BoardOp, BoardStep, BoardStepRenderer(), BoardStepRendererProps, renderBoardOp()

### Community 81 - "3. Subsystem Deep Dive"
Cohesion: 0.40
Nodes (5): 3.1 Continuous Beat Conductor, `turn_epoch` Fencing & Cue-Synced Playback (`backend/app/agent/`), 3.3 3-Tier Knowledge, Bring-Your-Own-Material Ingestion & Cross-Subject X-Ray (`backend/app/knowledge/`), 3.4 OmniRoute Hedged Router, Canonical Deduplication & Reliability Engine (`backend/app/llm/`), 3.5 Genuine Cognitive-Load Pedagogy, Personas, Memory, OCR & Viva (`backend/app/personas/`, `memory/`, `sandboxes/`, `voice_vision/`), 3. Subsystem Deep Dive

### Community 223 - "template_registry.py"
Cohesion: 0.11
Nodes (4): ProblemTemplate, _register_default_templates(), TemplateRegistry, Entry C7.2 — Health Check Endpoint (2026-11-25)

### Community 248 - "react"
Cohesion: 0.09
Nodes (22): TOUR_STEPS, metadata, RootLayout(), RoadmapsPage(), FALLBACK_ROADMAPS, SkillDagExplorer(), SkillDagExplorerProps, BKTWarmupCardProps (+14 more)

### Community 254 - "EduAI Frontend Learning Guide — From Zero to 3D + Excalidraw + Next.js"
Cohesion: 0.08
Nodes (24): 1. The Big Picture (How Everything Connects), 2. Layer 1: TypeScript (Python Type Hints, Enforced Early), 3. Layer 2: React (Components, Props & The 4 Hooks), 4 Common Errors & Instant Fixes, 4. Layer 3: Next.js App Router (`layout.tsx`, Server vs Client, `{ ssr: false }`), 5. Layer 4: How 3D Animation Works (`Three.js` in `EduScene3D.tsx`), 6. Layer 5: How the Frontend Talks to FastAPI, 7. Styling (`globals.css`) & CSS Variables (+16 more)

### Community 265 - "package.json"
Cohesion: 0.14
Nodes (13): name, private, version, @daily-co/daily-js, @next/font, react-dom, @types/canvas-confetti, @types/katex (+5 more)

### Community 266 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 267 - "EduAI — Persona Educator — Learning Log"
Cohesion: 0.06
Nodes (17): feature_flags_middleware(), _flag(), flags_endpoint(), get_all_flags(), is_commercial(), is_dev(), is_hinglish(), EduAI — Persona Educator — Learning Log (+9 more)

### Community 306 - "app/page.tsx"
Cohesion: 0.10
Nodes (23): CanvasTab, ChatTurn, DEFAULT_PERSONAS, FALLBACK_SUGGESTIONS, HomePage(), LiveTeacherBoard, SavedSession, TABS (+15 more)

## Knowledge Gaps
- **11 isolated node(s):** `edupersona`, `@next/font`, `react-dom`, `@types/canvas-confetti`, `@types/katex` (+6 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 721 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **33 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `5. Next Micro-Step` connect `os` to `EduScene3D.tsx`, `LiveTeacherBoard.tsx`, `bandit.py`, `EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)`, `ConceptPackRecord`, `EduAI — Persona Educator — Learning Log`, `CacheLayer`, `EduWebSocketClient`, `verifier/sandbox.py`, `SymbolicVerifier`?**
  _High betweenness centrality (0.158) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `SymbolicVerifier` (e.g. with `TestSymbolicVerifier` and `5. Next Micro-Step`) actually correct?**
  _`SymbolicVerifier` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `edupersona`, `@next/font`, `react-dom` to the rest of the system?**
  _11 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `tutor.py` be split into smaller, more focused modules?**
  _Cohesion score 0.09309309309309309 - nodes in this community are weakly interconnected._
- **Why does `Entry C7.7 — Live Step-by-Step Teacher Chalkboard, Inline Student Doubt Barge-In & Database Hygiene (2026-11-28)` connect `SoraAgentHost.tsx` to `LiveTeacherBoard.tsx`, `EduAI — Persona Educator — Learning Log`, `lecture_conductor.py`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **Should `board.py` be split into smaller, more focused modules?**
  _Cohesion score 0.11822660098522167 - nodes in this community are weakly interconnected._
- **Why does `resolve_student_doubt()` connect `lecture_conductor.py` to `tutor.py`, `_generate_doubt_board_strokes`, `compiler.py`, `SoraAgentHost.tsx`, `llm_client.py`, `personas.py`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._