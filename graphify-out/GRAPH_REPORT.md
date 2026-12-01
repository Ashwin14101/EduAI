# Graph Report - EduAI  (2026-12-01)

## Corpus Check
- 168 files · ~177,900 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 28 file(s) not represented in the graph (top: .bru 11, (none) 5, .lock 4)

## Summary
- 1553 nodes · 3143 edges · 103 communities (68 shown, 35 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 186 edges (avg confidence: 0.93)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `eb20ae3a`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- tutor.py
- board.py
- 3. Subsystem Deep Dive
- EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)
- interviews.py
- knowledge.py
- ConceptPackRecord
- validate_dag
- flags.py
- api.ts
- build_dynamic_scene3d_spec
- BKTTracker
- getApiBaseUrl
- personas.py
- ConnectionManager
- CacheLayer
- ws_router.py
- assistments_2009.py
- verifier/sandbox.py
- compiler.py
- settings/page.tsx
- test_revision.py
- SoraAgentHost.tsx
- typing
- main.py
- LipsyncEn
- record_bandit_attempt
- llm_client.py
- lecture_conductor.py
- resolve_student_doubt
- fastapi_testclient
- python_runner.py
- StudentBandit
- AdaptivePracticeLab.tsx
- EduWhiteboard.tsx
- Day 1: Complete Backend Core & Real-Time Streaming (Hours 1–14)
- test_avatar_studio_caches_live_portrait_and_falls_back_to_svg
- models.py
- test_advanced_modules.py
- materials_studio.py
- LipsyncEn
- database.py
- 2. Terminal + IDE API Testing & Living Docs (Bruno CLI + Postman CLI + REST Client + HTTPie)
- ocr.py
- Research Analysis 01 — Symbolic Math Verification, Parsers & Step-Error Benchmarks
- Research Analysis 03 — Math UI, Handwritten OCR, Hinglish Voice & AI Avatar
- EduAI — Persona Educator — Deep Research & Existing Projects Dossier
- BeatPrefetchQueue
- excalidrawBoardBuilder.ts
- THIRD_PARTY_NOTICES.md
- test_interviews_webrtc.py
- SymbolicVerifier
- test_tutor_api.py
- plan_continuous_course
- dependencies
- test_board_and_personalization.py
- backend/.claude/memory/MEMORY.md
- frontend/.claude/memory/MEMORY.md
- stream_omniroute_chat
- EduScene3D.tsx
- LiveTeacherBoard.tsx
- os
- bandit.py
- config.py
- .claude/memory/MEMORY.md
- verify_math_step
- devDependencies
- get_all_flags
- scripts
- schemas.py
- TeacherSketchCanvas.tsx
- benchmark_pack_read
- load_all_roadmaps
- ingest_material
- Base
- EduWebSocketClient
- EduAI — Persona Educator — Learning Log
- test_websocket.py
- list_packs
- test_continuous_lecture_and_custom_roadmap
- GenerateRoadmapRequest
- template_registry.py
- react
- EduAI Frontend Learning Guide — From Zero to 3D + Excalidraw + Next.js
- package.json
- compilerOptions
- test_tutor_api.py
- app/page.tsx
- next.config.mjs
- edudata-core
- edupersona

## God Nodes (most connected - your core abstractions)
1. `getApiBaseUrl()` - 45 edges
2. `post_omniroute_chat()` - 34 edges
3. `SymbolicVerifier` - 30 edges
4. `validate_dag()` - 29 edges
5. `react` - 28 edges
6. `lucide-react` - 25 edges
7. `extract_json_object()` - 22 edges
8. `WhiteboardSessionState` - 21 edges
9. `TestSymbolicVerifier` - 21 edges
10. `EduAI — Persona Educator — Learning Log` - 20 edges

## Surprising Connections (you probably didn't know these)
- `3.1 Continuous Beat Conductor, `turn_epoch` Fencing & Cue-Synced Playback (`backend/app/agent/`)` --references--> `BeatPrefetchQueue`  [INFERRED]
  ARCHITECTURE.md → backend/app/api/websocket.py
- `Entry C7.6 — SQLAlchemy Model Definitions (2026-11-25)` --references--> `Base`  [INFERRED]
  LEARNING_LOG.md → backend/app/core/database.py
- `Entry C7.3 — Redis Cache Layer (2026-11-25)` --references--> `json()`  [INFERRED]
  LEARNING_LOG.md → backend/tests/test_interviews_webrtc.py
- `3. Claude Model Tier Routing & OmniRoute App Alignment` --references--> `BeatPrefetchQueue`  [INFERRED]
  AGENTS.md → backend/app/api/websocket.py
- `3. Architecture, Reliability, Pedagogy & Compliance Invariants` --references--> `BeatPrefetchQueue`  [INFERRED]
  CLAUDE.md → backend/app/api/websocket.py

## Import Cycles
- None detected.

## Communities (103 total, 35 thin omitted)

### Community 0 - "tutor.py"
Cohesion: 0.18
Nodes (8): _clean_label(), _match_skill(), _smart_local_response(), _tokens(), TutorAskRequest, TutorAskResponse, VisualImageRequest, search_pack_chunks()

### Community 1 - "board.py"
Cohesion: 0.06
Nodes (20): 3.2 Co-Editable Spatial Board, Deterministic Layout, Widgets & Provenance (`backend/app/board/` & `frontend/src/components/board/`), CheckpointRequest, create_board_checkpoint(), get_board_state(), interrupt_lesson_board(), rewind_board(), rub_board_region(), RubRequest (+12 more)

### Community 2 - "3. Subsystem Deep Dive"
Cohesion: 0.20
Nodes (10): 1. Core Design Philosophy, 2. End-to-End Streaming, Fencing & Multi-Tier Architecture, 3.1 Continuous Beat Conductor, `turn_epoch` Fencing & Cue-Synced Playback (`backend/app/agent/`), 3.3 3-Tier Knowledge, Bring-Your-Own-Material Ingestion & Cross-Subject X-Ray (`backend/app/knowledge/`), 3.4 OmniRoute Hedged Router, Canonical Deduplication & Reliability Engine (`backend/app/llm/`), 3.5 Genuine Cognitive-Load Pedagogy, Personas, Memory, OCR & Viva (`backend/app/personas/`, `memory/`, `sandboxes/`, `voice_vision/`), 3. Subsystem Deep Dive, 4. Core PostgreSQL & Redis Schema Blueprint (+2 more)

### Community 3 - "EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)"
Cohesion: 0.20
Nodes (10): 1. Repository Setup Inventory, 4. Evaluation Metrics & SLAs (Target vs. Measured), 6. Weekly Metrics Dashboard (New Targets), 7. Risk Mitigation (Enhanced), 8. Evaluation Metrics & SLAs (Target vs. Measured), 9. Appendices, A. Python Dependencies (from pyproject.toml), B. Core Files Summary (+2 more)

### Community 4 - "interviews.py"
Cohesion: 0.08
Nodes (23): create_interview_session_data(), CustomHiringPersonaRequest, end_webrtc_conversation(), _find_persona(), finish_interview(), FinishInterviewRequest, generate_persona_portrait(), get_webrtc_config() (+15 more)

### Community 5 - "knowledge.py"
Cohesion: 0.19
Nodes (10): generate_custom_roadmap(), get_all_roadmaps(), get_ingested_material(), list_ingested_materials(), _load_persisted_roadmaps(), _parse_int_field(), _save_persisted_roadmaps(), search_ingested_material() (+2 more)

### Community 6 - "ConceptPackRecord"
Cohesion: 0.20
Nodes (7): _distill(), get_revision_pack(), BoardSnapshotRecord, ConceptPackRecord, Block 1 (Hours 1–4): Knowledge Packs, DB Persistence & BYO-PDF Compiler, Entry Day 1 Block 1 — Multi-Subject Skill DAGs, BYO-PDF Compiler & Asyncpg Pool Fix (2026-11-27), 5. Next Micro-Step

### Community 7 - "validate_dag"
Cohesion: 0.06
Nodes (24): validate_dag(), ingest_khan_topic(), load_khan_topic_file(), ingest_roadmap(), load_roadmap_file(), skill(), test_diamond_graph(), test_empty_graph() (+16 more)

### Community 8 - "flags.py"
Cohesion: 0.23
Nodes (5): _flag(), is_commercial(), is_dev(), is_hinglish(), Entry C7.4 — Feature Flags (2026-11-25)

### Community 9 - "api.ts"
Cohesion: 0.16
Nodes (22): MaterialsPage(), SUBJECT_OPTIONS, StudyMaterialsFSRS(), StudyMaterialsFSRSProps, ArchitectureEdge, compileStudyGuideApi(), FlashcardItem, generateFlashcardsApi() (+14 more)

### Community 10 - "build_dynamic_scene3d_spec"
Cohesion: 0.15
Nodes (8): generate_dynamic_scene3d(), build_dynamic_scene3d_spec(), compile_scene3d_spec(), _generate_doubt_board_strokes(), _generate_handwriting_points(), Scene3DCompileRequest, stream_live_board_strokes(), test_dynamic_3d_compiler_handles_arbitrary_domains()

### Community 11 - "BKTTracker"
Cohesion: 0.11
Nodes (8): get_skill_mastery(), get_warmup_recap(), BKTTracker, StudentKnowledgeState, test_bkt_correct_answer_increases_mastery(), test_bkt_incorrect_answer_decreases_or_damps_mastery(), test_student_knowledge_state_warmup(), test_time_decay_reduces_mastery_over_absence()

### Community 12 - "getApiBaseUrl"
Cohesion: 0.18
Nodes (16): InterviewsPage(), TranscriptMsg, DynamicVisualStage(), DynamicVisualStageProps, DeliveryMetrics, LiveAvatarCallProps, ArchitectureNode, createCustomHiringPersonaApi() (+8 more)

### Community 13 - "personas.py"
Cohesion: 0.08
Nodes (16): create_custom_hiring_persona(), create_custom_educator_persona(), CreateEducatorPersonaRequest, EducatorPortraitRequest, generate_educator_portrait(), get_all_personas(), _load_persisted_custom_personas(), _save_persisted_custom_personas() (+8 more)

### Community 15 - "CacheLayer"
Cohesion: 0.22
Nodes (3): CacheLayer, test_all_subject_roadmaps_acyclic_and_tier0_cached(), Entry C7.3 — Redis Cache Layer (2026-11-25)

### Community 16 - "ws_router.py"
Cohesion: 0.11
Nodes (9): SpeakRequest, synthesize_speech(), _synthetic_word_cues(), transcribe_speech(), PedagogicalMode, _transcribe_audio_bytes_local(), websocket_interview_endpoint(), _run_turn() (+1 more)

### Community 17 - "assistments_2009.py"
Cohesion: 0.27
Nodes (4): evaluate_bkt_auc(), load_or_generate_dataset(), test_assistments_auc_target(), test_load_dataset()

### Community 18 - "verifier/sandbox.py"
Cohesion: 0.18
Nodes (7): SafeVerifier, SandboxedPythonExecutor, test_safe_verifier_latex_equivalence(), test_safe_verifier_latex_inequivalence(), test_sandboxed_python_blocks_import_alias_bypass(), test_sandboxed_python_execution_blocks_unsafe_imports(), test_sandboxed_python_execution_success()

### Community 19 - "compiler.py"
Cohesion: 0.19
Nodes (7): ConceptPackChunk, build_acyclic_skills_from_chunks(), _clean_text(), compile_uploaded_material(), extract_chunks_from_bytes(), generate_embeddings(), search_pack_chunks_hybrid()

### Community 20 - "settings/page.tsx"
Cohesion: 0.14
Nodes (20): DEFAULT_PREFS, PreferenceItem, SettingsPage(), CustomPersonaStudio(), createEducatorPersonaApi(), EducatorPersonaItem, fetchBoardDiagramApi(), fetchHealth() (+12 more)

### Community 21 - "test_revision.py"
Cohesion: 0.20
Nodes (9): Problem, StepAttempt, Student, client(), _seed(), _run(), test_revision_pack_404(), test_revision_pack_ok() (+1 more)

### Community 22 - "SoraAgentHost.tsx"
Cohesion: 0.10
Nodes (24): deriveThreePalette(), FILLER_TERMS, HAIR_PALETTE, LiveAvatarCall(), SKIN_PALETTE, SUIT_PALETTE, ThreeHumanHost(), VISEME_OPENNESS (+16 more)

### Community 23 - "typing"
Cohesion: 0.16
Nodes (8): generate_plot_endpoint(), generate_derivative_plot(), generate_function_plot(), generate_vector_field_plot(), PlotProvenance, _sympy_to_numpy(), verify_plot_equation_match(), test_byo_empty_pdf_rejected_cleanly()

### Community 25 - "main.py"
Cohesion: 0.11
Nodes (6): check_database_connection(), check_redis_connection(), health(), health_check(), HealthResponse, root()

### Community 27 - "record_bandit_attempt"
Cohesion: 0.09
Nodes (13): BanditAttemptRequest, _get_bandit(), get_next_bandit_problem(), list_problem_templates(), MathVerifyRequest, PlotGenerateRequest, PythonRunRequest, record_bandit_attempt() (+5 more)

### Community 28 - "llm_client.py"
Cohesion: 0.14
Nodes (11): _build_headers(), _canonical_key(), _ewma_update(), generate_omniroute_image(), _is_circuit_open(), post_omniroute_chat(), _race_one(), _record_trace() (+3 more)

### Community 29 - "lecture_conductor.py"
Cohesion: 0.12
Nodes (14): ask_tutor(), compile_board_diagram(), create_course_beat(), _prefetch_next_beat(), sanitize_chalk_svg(), BoardDiagramRequest, BoardDiagramResponse, CourseAct (+6 more)

### Community 30 - "resolve_student_doubt"
Cohesion: 0.32
Nodes (4): resolve_doubt_endpoint(), DoubtResolveRequest, DoubtResolveResponse, resolve_student_doubt()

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
Cohesion: 0.16
Nodes (7): test_avatar_studio_caches_live_portrait_and_falls_back_to_svg(), broken_img(), test_personas_portrait_endpoint_returns_distinct_fallback(), test_roadmap_generate_handles_string_hours_and_returns_list_topo_order(), fake_chat(), test_tutor_ask_returns_parallel_board_svg_and_structured_steps(), fake_svg()

### Community 39 - "test_advanced_modules.py"
Cohesion: 0.22
Nodes (7): Card, create_flashcard(), list_flashcards(), Rating, review_flashcard(), Scheduler, test_fsrs_flashcard_scheduling()

### Community 40 - "materials_studio.py"
Cohesion: 0.09
Nodes (9): compile_study_guide(), generate_fsrs_flashcards(), GenerateFlashcardsRequest, get_flashcards(), ReviewCardRequest, StudyGuideRequest, submit_flashcard_review(), extract_json_object() (+1 more)

### Community 42 - "database.py"
Cohesion: 0.10
Nodes (6): do_run_migrations(), run_async_migrations(), run_migrations_offline(), run_migrations_online(), upgrade(), get_db()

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

### Community 49 - "BeatPrefetchQueue"
Cohesion: 0.17
Nodes (10): 1. Principal Orchestrator Workflow, 2. Best-Fit Agent Matrix (Claude Code + Antigravity), 3. Claude Model Tier Routing & OmniRoute App Alignment, EduAI — Persona Educator — Agent & Orchestrator Playbook (`AGENTS.md`), BeatPrefetchQueue, 1. Interactive Learning-by-Doing Protocol (Mandatory Every Turn), 2. Engineering, Token & Verification Rules, 3. Architecture, Reliability, Pedagogy & Compliance Invariants (+2 more)

### Community 50 - "excalidrawBoardBuilder.ts"
Cohesion: 0.29
Nodes (10): TeacherChalkboardProps, DoubtResolveResponse, LineAnnotation, BoardDoubtEntry, BoardLessonInput, buildTeacherBoardSkeletons(), latexToBoardChalk(), measureH() (+2 more)

### Community 56 - "SymbolicVerifier"
Cohesion: 0.06
Nodes (4): SymbolicVerifier, VerificationResult, verify_answer(), TestSymbolicVerifier

### Community 57 - "test_tutor_api.py"
Cohesion: 0.38
Nodes (6): _offline_llm(), boom(), test_fallback_uses_real_skill_dag_prerequisites(), test_resolve_student_doubt_returns_clarification_steps(), test_suggestions_are_generated_from_data(), test_tutor_ask_selects_appropriate_canvas_per_question()

### Community 58 - "plan_continuous_course"
Cohesion: 0.21
Nodes (5): create_course_plan(), websocket_lecture_session_endpoint(), CoursePlanRequest, CoursePlanResponse, plan_continuous_course()

### Community 59 - "dependencies"
Cohesion: 0.17
Nodes (12): dependencies, canvas-confetti, @daily-co/daily-js, @excalidraw/excalidraw, @excalidraw/mermaid-to-excalidraw, katex, lucide-react, next (+4 more)

### Community 60 - "test_board_and_personalization.py"
Cohesion: 0.10
Nodes (16): create_personalized_feedback(), create_personalized_materials(), generate_personalized_material(), infer_adaptive_difficulty(), PersonalizedLessonMaterial, PersonalizedMaterialRequest, build_personalized_prompt_preview(), FeedbackRequest (+8 more)

### Community 63 - "stream_omniroute_chat"
Cohesion: 0.22
Nodes (4): ask_tutor_stream(), event_generator(), generate_educational_visual(), get_persona()

### Community 64 - "EduScene3D.tsx"
Cohesion: 0.21
Nodes (9): DEFAULT_FALLBACK_SPEC, EduScene3D(), EduScene3DProps, safeEvalMathExpr(), StudentDoubtEntry, compileScene3DApi(), Scene3DSpec, katex (+1 more)

### Community 65 - "LiveTeacherBoard.tsx"
Cohesion: 0.18
Nodes (12): BeatStartPayload, BoardLessonPayload, BoardStroke, CoursePlannedPayload, DoubtResolvedPayload, ExcalidrawLib, LectureStartForm(), LectureStartFormProps (+4 more)

### Community 66 - "os"
Cohesion: 0.28
Nodes (4): generate_revision(), get_url(), init_migration_env(), Entry C7.5 — DB Package & Alembic Migrations (2026-11-25)

### Community 70 - "verify_math_step"
Cohesion: 0.18
Nodes (4): _normalize_vector_basis(), _socratic_ladder(), verify_math_step(), test_transition_verifier_derivative_and_help_ladder()

### Community 71 - "devDependencies"
Cohesion: 0.25
Nodes (8): devDependencies, @types/canvas-confetti, @types/katex, @types/node, @types/react, @types/react-dom, @types/three, typescript

### Community 72 - "get_all_flags"
Cohesion: 0.29
Nodes (4): feature_flags_middleware(), flags_endpoint(), get_all_flags(), Entry C7.7 — Alembic Init + Create All Verification (2026-11-26)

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
Cohesion: 0.29
Nodes (3): get_cached_roadmap(), load_all_roadmaps(), seed_roadmaps_to_db()

### Community 79 - "Base"
Cohesion: 0.29
Nodes (3): Base, ConsentRecord, lifespan()

### Community 81 - "EduAI — Persona Educator — Learning Log"
Cohesion: 0.29
Nodes (7): EduAI — Persona Educator — Learning Log, Entry C7.1 — pyproject.toml (2026-11-25), Entry C7.5 — Universal Multimodal OCR & Study Material Extraction Pipeline (2026-11-30), Entry C7.6 — SQLAlchemy Model Definitions (2026-11-25), Entry Template (Copy for Each Verified Concept), Entry W2-A — Skill DAG Validator with Kahn's BFS Topological Sort (2026-11-29), Status

### Community 84 - "test_continuous_lecture_and_custom_roadmap"
Cohesion: 0.50
Nodes (3): test_continuous_lecture_and_custom_roadmap(), test_mit_interview_personas_and_custom_session(), offline()

### Community 223 - "template_registry.py"
Cohesion: 0.11
Nodes (4): ProblemTemplate, _register_default_templates(), TemplateRegistry, Entry C7.2 — Health Check Endpoint (2026-11-25)

### Community 248 - "react"
Cohesion: 0.09
Nodes (22): TOUR_STEPS, metadata, RootLayout(), RoadmapsPage(), FALLBACK_ROADMAPS, SkillDagExplorer(), SkillDagExplorerProps, BKTWarmupCardProps (+14 more)

### Community 254 - "EduAI Frontend Learning Guide — From Zero to 3D + Excalidraw + Next.js"
Cohesion: 0.08
Nodes (23): 1. The Big Picture (How Everything Connects), 2. Layer 1: TypeScript (Python Type Hints, Enforced Early), 3. Layer 2: React (Components, Props & The 4 Hooks), 4 Common Errors & Instant Fixes, 4. Layer 3: Next.js App Router (`layout.tsx`, Server vs Client, `{ ssr: false }`), 5. Layer 4: How 3D Animation Works (`Three.js` in `EduScene3D.tsx`), 6. Layer 5: How the Frontend Talks to FastAPI, 7. Styling (`globals.css`) & CSS Variables (+15 more)

### Community 265 - "package.json"
Cohesion: 0.14
Nodes (13): name, private, version, canvas-confetti, @next/font, react-dom, @types/canvas-confetti, @types/katex (+5 more)

### Community 266 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 306 - "app/page.tsx"
Cohesion: 0.10
Nodes (23): CanvasTab, ChatTurn, DEFAULT_PERSONAS, FALLBACK_SUGGESTIONS, HomePage(), LiveTeacherBoard, SavedSession, TABS (+15 more)

## Knowledge Gaps
- **11 isolated node(s):** `edupersona`, `@next/font`, `react-dom`, `@types/canvas-confetti`, `@types/katex` (+6 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 711 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **35 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `5. Next Micro-Step` connect `ConceptPackRecord` to `EduScene3D.tsx`, `LiveTeacherBoard.tsx`, `os`, `bandit.py`, `EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)`, `get_all_flags`, `Base`, `CacheLayer`, `EduWebSocketClient`, `verifier/sandbox.py`, `SymbolicVerifier`?**
  _High betweenness centrality (0.140) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `SymbolicVerifier` (e.g. with `TestSymbolicVerifier` and `5. Next Micro-Step`) actually correct?**
  _`SymbolicVerifier` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `edupersona`, `@next/font`, `react-dom` to the rest of the system?**
  _11 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `board.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06448087431693988 - nodes in this community are weakly interconnected._
- **Why does `Entry C7.7 — Live Step-by-Step Teacher Chalkboard, Inline Student Doubt Barge-In & Database Hygiene (2026-11-28)` connect `SoraAgentHost.tsx` to `LiveTeacherBoard.tsx`, `EduAI — Persona Educator — Learning Log`, `resolve_student_doubt`?**
  _High betweenness centrality (0.093) - this node is a cross-community bridge._
- **Should `interviews.py` be split into smaller, more focused modules?**
  _Cohesion score 0.0783673469387755 - nodes in this community are weakly interconnected._
- **Why does `resolve_student_doubt()` connect `resolve_student_doubt` to `tutor.py`, `materials_studio.py`, `build_dynamic_scene3d_spec`, `ws_router.py`, `SoraAgentHost.tsx`, `plan_continuous_course`, `llm_client.py`, `lecture_conductor.py`, `stream_omniroute_chat`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._