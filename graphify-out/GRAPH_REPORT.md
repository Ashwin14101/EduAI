# Graph Report - EduAI  (2026-12-01)

## Corpus Check
- 189 files · ~189,052 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 30 file(s) not represented in the graph (top: .bru 11, (none) 5, .lock 4)

## Summary
- 1838 nodes · 3906 edges · 113 communities (75 shown, 38 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 189 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `df8ff10b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- tutor.py
- board.py
- 3. Subsystem Deep Dive
- EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)
- interviews.py
- knowledge.py
- Base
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
- LiveAvatarCall.tsx
- typing
- main.py
- LipsyncEn
- record_bandit_attempt
- llm_client.py
- lecture_conductor.py
- finish_interview
- test_mentor.py
- run_jailed_python
- StudentBandit
- AdaptivePracticeLab.tsx
- EduWhiteboard.tsx
- Day 1: Complete Backend Core & Real-Time Streaming (Hours 1–14)
- test_avatar_studio_caches_live_portrait_and_falls_back_to_svg
- mentor.py
- env.py
- materials_studio.py
- LipsyncEn
- typing
- 2. Terminal + IDE API Testing & Living Docs (Bruno CLI + Postman CLI + REST Client + HTTPie)
- ocr.py
- Research Analysis 01 — Symbolic Math Verification, Parsers & Step-Error Benchmarks
- Research Analysis 03 — Math UI, Handwritten OCR, Hinglish Voice & AI Avatar
- EduAI — Persona Educator — Deep Research & Existing Projects Dossier
- BeatPrefetchQueue
- excalidrawBoardBuilder.ts
- THIRD_PARTY_NOTICES.md
- test_chat.py
- SymbolicVerifier
- test_tutor_api.py
- mentorApi.ts
- dependencies
- test_board_and_personalization.py
- backend/.claude/memory/MEMORY.md
- frontend/.claude/memory/MEMORY.md
- personas.py
- EduScene3D.tsx
- LiveTeacherBoard.tsx
- reflection/page.tsx
- bandit.py
- test_repairs_v16.py
- .claude/memory/MEMORY.md
- httpx
- devDependencies
- symbolic.py
- scripts
- schemas.py
- TeacherSketchCanvas.tsx
- benchmark_pack_read
- load_all_roadmaps
- ingest_material
- BoardStepRenderer.tsx
- EduWebSocketClient
- fastapi_testclient
- clear_all_materials
- PedagogicalMode
- ask_tutor
- doubts/page.tsx
- 2026-12-01 — Step-by-Step Board Rendering & LaTeX Math (Zero-Lag Whiteboard Tutor)
- roadmaps/page.tsx
- stream_board_steps_from_pack
- useReadyPlayerMeAvatar.ts
- planner/page.tsx
- Day 2: Complete Frontend, Voice/OCR, Privacy & Deploy (Hours 15–28)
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
1. `getApiBaseUrl()` - 49 edges
2. `react` - 37 edges
3. `post_omniroute_chat()` - 36 edges
4. `lucide-react` - 31 edges
5. `SymbolicVerifier` - 30 edges
6. `validate_dag()` - 28 edges
7. `Base` - 23 edges
8. `generate_course_beat()` - 23 edges
9. `extract_json_object()` - 22 edges
10. `WhiteboardSessionState` - 21 edges

## Surprising Connections (you probably didn't know these)
- `3.1 Continuous Beat Conductor, `turn_epoch` Fencing & Cue-Synced Playback (`backend/app/agent/`)` --references--> `BeatPrefetchQueue`  [INFERRED]
  ARCHITECTURE.md → backend/app/api/websocket.py
- `3. 16-Week Milestone Tracker` --references--> `BeatPrefetchQueue`  [INFERRED]
  PROJECT_STATUS.md → backend/app/api/websocket.py
- `Root Cause Analysis` --references--> `BoardStepRenderer()`  [INFERRED]
  LEARNING_LOG.md → frontend/src/components/board/BoardStepRenderer.tsx
- `3. Claude Model Tier Routing & OmniRoute App Alignment` --references--> `BeatPrefetchQueue`  [INFERRED]
  AGENTS.md → backend/app/api/websocket.py
- `3. Architecture, Reliability, Pedagogy & Compliance Invariants` --references--> `BeatPrefetchQueue`  [INFERRED]
  CLAUDE.md → backend/app/api/websocket.py

## Import Cycles
- None detected.

## Communities (113 total, 38 thin omitted)

### Community 0 - "tutor.py"
Cohesion: 0.13
Nodes (12): _clean_label(), generate_dynamic_scene3d(), generate_educational_visual(), _match_skill(), _smart_local_response(), _tokens(), TutorAskRequest, TutorAskResponse (+4 more)

### Community 1 - "board.py"
Cohesion: 0.12
Nodes (11): CheckpointRequest, create_board_checkpoint(), get_board_state(), interrupt_lesson_board(), rewind_board(), rub_board_region(), RubRequest, sync_board_elements() (+3 more)

### Community 2 - "3. Subsystem Deep Dive"
Cohesion: 0.20
Nodes (10): 1. Core Design Philosophy, 2. End-to-End Streaming, Fencing & Multi-Tier Architecture, 3.1 Continuous Beat Conductor, `turn_epoch` Fencing & Cue-Synced Playback (`backend/app/agent/`), 3.3 3-Tier Knowledge, Bring-Your-Own-Material Ingestion & Cross-Subject X-Ray (`backend/app/knowledge/`), 3.4 OmniRoute Hedged Router, Canonical Deduplication & Reliability Engine (`backend/app/llm/`), 3.5 Genuine Cognitive-Load Pedagogy, Personas, Memory, OCR & Viva (`backend/app/personas/`, `memory/`, `sandboxes/`, `voice_vision/`), 3. Subsystem Deep Dive, 4. Core PostgreSQL & Redis Schema Blueprint (+2 more)

### Community 3 - "EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)"
Cohesion: 0.18
Nodes (11): 1. Repository Setup Inventory, 3. 16-Week Milestone Tracker, 4. Evaluation Metrics & SLAs (Target vs. Measured), 6. Weekly Metrics Dashboard (New Targets), 7. Risk Mitigation (Enhanced), 8. Evaluation Metrics & SLAs (Target vs. Measured), 9. Appendices, A. Python Dependencies (from pyproject.toml) (+3 more)

### Community 4 - "interviews.py"
Cohesion: 0.14
Nodes (13): create_interview_session_data(), _find_persona(), finish_interview(), generate_persona_portrait(), interview_turn(), list_hiring_personas(), _load_catalog(), _normalize_visual_directive() (+5 more)

### Community 5 - "knowledge.py"
Cohesion: 0.19
Nodes (10): generate_custom_roadmap(), get_all_roadmaps(), get_ingested_material(), list_ingested_materials(), _load_persisted_roadmaps(), _parse_int_field(), _save_persisted_roadmaps(), search_ingested_material() (+2 more)

### Community 6 - "Base"
Cohesion: 0.09
Nodes (18): _distill(), get_revision_pack(), Base, BoardSnapshotRecord, ConceptPackRecord, ConsentRecord, Problem, Skill (+10 more)

### Community 7 - "validate_dag"
Cohesion: 0.08
Nodes (20): validate_dag(), ingest_roadmap(), load_roadmap_file(), skill(), test_diamond_graph(), test_empty_graph(), test_linear_chain(), test_longer_cycle() (+12 more)

### Community 8 - "WhiteboardSessionState"
Cohesion: 0.11
Nodes (9): 3.2 Co-Editable Spatial Board, Deterministic Layout, Widgets & Provenance (`backend/app/board/` & `frontend/src/components/board/`), BoardCheckpoint, get_or_create_board(), StudentInterruptPayload, WhiteboardSessionState, test_whiteboard_checkpoint_rub_rewind_and_interrupt(), test_api_board_and_personalized_endpoints(), test_whiteboard_checkpoint_rub_rewind_and_interrupt() (+1 more)

### Community 9 - "api.ts"
Cohesion: 0.17
Nodes (20): MaterialsPage(), SUBJECT_OPTIONS, StudyMaterialsFSRS(), StudyMaterialsFSRSProps, compileStudyGuideApi(), fetchBoardDiagramApi(), fetchWarmupRecap(), FlashcardItem (+12 more)

### Community 11 - "BKTTracker"
Cohesion: 0.10
Nodes (8): get_skill_mastery(), get_warmup_recap(), BKTTracker, StudentKnowledgeState, test_bkt_correct_answer_increases_mastery(), test_bkt_incorrect_answer_decreases_or_damps_mastery(), test_student_knowledge_state_warmup(), test_time_decay_reduces_mastery_over_absence()

### Community 12 - "getApiBaseUrl"
Cohesion: 0.21
Nodes (14): InterviewsPage(), TranscriptMsg, DynamicVisualStage(), DynamicVisualStageProps, LiveAvatarCallProps, ArchitectureNode, createCustomHiringPersonaApi(), endWebRtcInterviewApi() (+6 more)

### Community 13 - "json"
Cohesion: 0.16
Nodes (8): create_custom_hiring_persona(), get_all_personas(), _load_persisted_custom_personas(), build_svg_studio_portrait(), derive_avatar_palette(), get_or_create_portrait(), read_cached_portrait(), _safe_slug()

### Community 14 - "ConnectionManager"
Cohesion: 0.12
Nodes (3): ConnectionManager, MockWebSocket, test_connection_manager_fencing()

### Community 16 - "ws_router.py"
Cohesion: 0.13
Nodes (8): SpeakRequest, synthesize_speech(), _synthetic_word_cues(), transcribe_speech(), _transcribe_audio_bytes_local(), websocket_interview_endpoint(), _run_turn(), websocket_stream_endpoint()

### Community 17 - "assistments_2009.py"
Cohesion: 0.27
Nodes (4): evaluate_bkt_auc(), load_or_generate_dataset(), test_assistments_auc_target(), test_load_dataset()

### Community 18 - "verifier/sandbox.py"
Cohesion: 0.22
Nodes (7): SafeVerifier, SandboxedPythonExecutor, test_safe_verifier_latex_equivalence(), test_safe_verifier_latex_inequivalence(), test_sandboxed_python_blocks_import_alias_bypass(), test_sandboxed_python_execution_blocks_unsafe_imports(), test_sandboxed_python_execution_success()

### Community 19 - "compiler.py"
Cohesion: 0.16
Nodes (10): ConceptPackChunk, build_acyclic_skills_from_chunks(), _clean_text(), compile_uploaded_material(), delete_all_packs(), extract_chunks_from_bytes(), generate_board_steps_from_chunk(), generate_embeddings() (+2 more)

### Community 20 - "settings/page.tsx"
Cohesion: 0.16
Nodes (20): DEFAULT_PREFS, PreferenceItem, SettingsPage(), CustomPersonaStudio(), ArchitectureEdge, createEducatorPersonaApi(), EducatorPersonaItem, fetchHealth() (+12 more)

### Community 21 - "create_custom_educator_persona"
Cohesion: 0.21
Nodes (5): create_custom_educator_persona(), CreateEducatorPersonaRequest, EducatorPortraitRequest, generate_educator_portrait(), _save_persisted_custom_personas()

### Community 22 - "LiveAvatarCall.tsx"
Cohesion: 0.13
Nodes (18): DeliveryMetrics, deriveThreePalette(), FILLER_TERMS, HAIR_PALETTE, LiveAvatarCall(), SKIN_PALETTE, SUIT_PALETTE, ThreeHumanHost() (+10 more)

### Community 23 - "typing"
Cohesion: 0.18
Nodes (7): generate_derivative_plot(), generate_function_plot(), generate_vector_field_plot(), PlotProvenance, _sympy_to_numpy(), verify_plot_equation_match(), test_byo_empty_pdf_rejected_cleanly()

### Community 25 - "main.py"
Cohesion: 0.10
Nodes (7): check_database_connection(), check_redis_connection(), health(), health_check(), HealthResponse, lifespan(), root()

### Community 27 - "record_bandit_attempt"
Cohesion: 0.10
Nodes (14): BanditAttemptRequest, generate_plot_endpoint(), _get_bandit(), get_next_bandit_problem(), list_problem_templates(), MathVerifyRequest, PlotGenerateRequest, PythonRunRequest (+6 more)

### Community 28 - "llm_client.py"
Cohesion: 0.11
Nodes (13): compile_study_guide(), _build_headers(), _canonical_key(), _ewma_update(), extract_json_object(), generate_omniroute_image(), _is_circuit_open(), post_omniroute_chat() (+5 more)

### Community 29 - "lecture_conductor.py"
Cohesion: 0.09
Nodes (20): create_course_beat(), create_course_plan(), resolve_doubt_endpoint(), websocket_lecture_session_endpoint(), _prefetch_next_beat(), BoardOp, BoardStep, CourseAct (+12 more)

### Community 30 - "finish_interview"
Cohesion: 0.22
Nodes (4): CustomHiringPersonaRequest, FinishInterviewRequest, InterviewTurnRequest, WebRtcSessionRequest

### Community 31 - "test_mentor.py"
Cohesion: 0.06
Nodes (36): adapt_from_reflection(), Adaptation, build_study_plan(), _clamp01(), compute_streaks(), FocusItem, goal_percent(), PlanDay (+28 more)

### Community 32 - "run_jailed_python"
Cohesion: 0.10
Nodes (7): run_jailed_python(), validate_python_ast(), _normalize_vector_basis(), _socratic_ladder(), verify_math_step(), test_jailed_python_runner_blocks_rce_and_runs_math(), test_transition_verifier_derivative_and_help_ladder()

### Community 34 - "AdaptivePracticeLab.tsx"
Cohesion: 0.22
Nodes (12): AdaptivePracticeLab(), AdaptivePracticeLabProps, MATH_KEYS, TOPIC_OPTIONS, BanditProblemResponse, fetchNextBanditProblemApi(), MathVerifyMode, MathVerifyResponse (+4 more)

### Community 35 - "EduWhiteboard.tsx"
Cohesion: 0.22
Nodes (7): BoardCheckpoint, EduWhiteboard(), EduWhiteboardProps, Excalidraw, ExcalidrawApiHandle, ExcalidrawElement, @excalidraw/mermaid-to-excalidraw

### Community 36 - "Day 1: Complete Backend Core & Real-Time Streaming (Hours 1–14)"
Cohesion: 0.29
Nodes (7): Block 2 (Hours 5–8): Personas, BKT Decay & Isolated Sandboxes, Block 3 (Hours 9–12): WebSocket Beat Conductor & OmniRoute Hedging, Block 4 (Hours 13–14): Day 1 Verification Gate, Core Foundation (Already Built & Verified), Day 1: Complete Backend Core & Real-Time Streaming (Hours 1–14), EduAI — Persona Educator — 48-Hour Full Working Product Build Plan, Post-Launch (After Working 2-Day Release)

### Community 37 - "test_avatar_studio_caches_live_portrait_and_falls_back_to_svg"
Cohesion: 0.21
Nodes (7): test_avatar_studio_caches_live_portrait_and_falls_back_to_svg(), broken_img(), test_personas_portrait_endpoint_returns_distinct_fallback(), test_roadmap_generate_handles_string_hours_and_returns_list_topo_order(), fake_chat(), test_tutor_ask_returns_parallel_board_svg_and_structured_steps(), fake_svg()

### Community 38 - "mentor.py"
Cohesion: 0.09
Nodes (38): forget_student_state(), get_student_state(), check_in(), clear_plan(), create_goal(), delete_goal(), delete_my_data(), export_my_data() (+30 more)

### Community 39 - "env.py"
Cohesion: 0.11
Nodes (5): do_run_migrations(), run_async_migrations(), run_migrations_offline(), run_migrations_online(), get_db()

### Community 40 - "materials_studio.py"
Cohesion: 0.08
Nodes (17): generate_fsrs_flashcards(), GenerateFlashcardsRequest, get_flashcards(), ReviewCardRequest, StudyGuideRequest, submit_flashcard_review(), Card, create_flashcard() (+9 more)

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
Cohesion: 0.18
Nodes (9): 1. Principal Orchestrator Workflow, 2. Best-Fit Agent Matrix (Claude Code + Antigravity), 3. Claude Model Tier Routing & OmniRoute App Alignment, EduAI — Persona Educator — Agent & Orchestrator Playbook (`AGENTS.md`), BeatPrefetchQueue, 1. Interactive Learning-by-Doing Protocol (Mandatory Every Turn), 2. Engineering, Token & Verification Rules, 3. Architecture, Reliability, Pedagogy & Compliance Invariants (+1 more)

### Community 50 - "excalidrawBoardBuilder.ts"
Cohesion: 0.29
Nodes (10): TeacherChalkboardProps, DoubtResolveResponse, LineAnnotation, BoardDoubtEntry, BoardLessonInput, buildTeacherBoardSkeletons(), latexToBoardChalk(), measureH() (+2 more)

### Community 55 - "test_chat.py"
Cohesion: 0.06
Nodes (33): ask_materials(), AskRequest, AskResponse, Citation, list_chat_materials(), _passages_from_pack(), Answer, build_user_prompt() (+25 more)

### Community 57 - "test_tutor_api.py"
Cohesion: 0.38
Nodes (6): _offline_llm(), boom(), test_fallback_uses_real_skill_dag_prerequisites(), test_resolve_student_doubt_returns_clarification_steps(), test_suggestions_are_generated_from_data(), test_tutor_ask_selects_appropriate_canvas_per_question()

### Community 58 - "mentorApi.ts"
Cohesion: 0.22
Nodes (20): GoalsPage(), checkInToday(), createGoal(), deleteGoal(), getStreak(), json(), listGoals(), MentorGoal (+12 more)

### Community 59 - "dependencies"
Cohesion: 0.17
Nodes (12): dependencies, canvas-confetti, @daily-co/daily-js, @excalidraw/excalidraw, @excalidraw/mermaid-to-excalidraw, katex, lucide-react, next (+4 more)

### Community 60 - "test_board_and_personalization.py"
Cohesion: 0.08
Nodes (20): create_personalized_feedback(), create_personalized_materials(), ingest_khan_topic(), load_khan_topic_file(), generate_personalized_material(), infer_adaptive_difficulty(), PersonalizedLessonMaterial, PersonalizedMaterialRequest (+12 more)

### Community 63 - "personas.py"
Cohesion: 0.13
Nodes (7): ask_tutor_stream(), event_generator(), stream_omniroute_chat(), get_persona(), list_personas(), EducatorPersona, PersonaListItem

### Community 64 - "EduScene3D.tsx"
Cohesion: 0.21
Nodes (9): DEFAULT_FALLBACK_SPEC, EduScene3D(), EduScene3DProps, safeEvalMathExpr(), StudentDoubtEntry, compileScene3DApi(), Scene3DSpec, canvas-confetti (+1 more)

### Community 65 - "LiveTeacherBoard.tsx"
Cohesion: 0.15
Nodes (17): BeatStartPayload, BoardLessonPayload, BoardStroke, CoursePlannedPayload, DoubtResolvedPayload, ExcalidrawLib, LectureStartForm(), LectureStartFormProps (+9 more)

### Community 66 - "reflection/page.tsx"
Cohesion: 0.26
Nodes (15): MyDataPage(), QUESTIONS, RatingKey, ReflectionPage(), formatDate(), inputStyle, labelStyle, MentorHeader() (+7 more)

### Community 70 - "httpx"
Cohesion: 0.15
Nodes (6): end_webrtc_conversation(), get_webrtc_config(), resolve_tavus_config(), TavusConfigUpdateRequest, update_webrtc_config(), WebRtcEndRequest

### Community 71 - "devDependencies"
Cohesion: 0.25
Nodes (8): devDependencies, @types/canvas-confetti, @types/katex, @types/node, @types/react, @types/react-dom, @types/three, typescript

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
Cohesion: 0.31
Nodes (3): benchmark_pack_read(), warm_load_concept_packs(), test_warm_loader_load_and_read_latency()

### Community 77 - "load_all_roadmaps"
Cohesion: 0.19
Nodes (5): tutor_suggestions(), list_packs(), get_cached_roadmap(), load_all_roadmaps(), seed_roadmaps_to_db()

### Community 79 - "BoardStepRenderer.tsx"
Cohesion: 0.16
Nodes (12): sanitize_latex_for_katex(), BoardOp, BoardStep, BoardStepRenderer(), BoardStepRendererProps, renderBoardOp(), renderKaTeX(), Gotchas Fixed (+4 more)

### Community 80 - "EduWebSocketClient"
Cohesion: 0.28
Nodes (3): EduWebSocketClient, WSCallback, WSMessage

### Community 84 - "ask_tutor"
Cohesion: 0.22
Nodes (6): ask_tutor(), compile_board_diagram(), sanitize_chalk_svg(), BoardDiagramRequest, BoardDiagramResponse, generate_board_diagram_svg()

### Community 85 - "doubts/page.tsx"
Cohesion: 0.26
Nodes (10): DoubtsPage(), MODE_BADGE, Turn, askMaterials(), ChatAnswer, ChatCitation, ChatMaterial, ChatMode (+2 more)

### Community 86 - "2026-12-01 — Step-by-Step Board Rendering & LaTeX Math (Zero-Lag Whiteboard Tutor)"
Cohesion: 0.20
Nodes (10): 2026-12-01 — Step-by-Step Board Rendering & LaTeX Math (Zero-Lag Whiteboard Tutor), 2026-12-01 — Whiteboard-AI-Tutor Animation Engine (Stroke Stagger & Narration Sync), Core Problem Diagnosed, EduAI Learning Log — Session Breakthroughs, Key Mechanism: How It Works End-to-End, Micro-Step 4: Staggered Stroke Animation, Next Micro-Steps (If Needed), Root Cause Analysis (+2 more)

### Community 88 - "roadmaps/page.tsx"
Cohesion: 0.33
Nodes (7): RoadmapsPage(), FALLBACK_ROADMAPS, SkillDagExplorer(), SkillDagExplorerProps, fetchRoadmaps(), generateCustomRoadmapApi(), SubjectRoadmap

### Community 89 - "stream_board_steps_from_pack"
Cohesion: 0.25
Nodes (3): BoardStepDeliveryRequest, GenerateRoadmapRequest, stream_board_steps_from_pack()

### Community 90 - "useReadyPlayerMeAvatar.ts"
Cohesion: 0.29
Nodes (6): AvatarViseme, MODEL_CACHE, ReadyPlayerMeAvatarOptions, useReadyPlayerMeAvatar(), VISEME_TO_MORPH_TARGET, three

### Community 91 - "planner/page.tsx"
Cohesion: 0.48
Nodes (6): PlannerPage(), tomorrowIso(), clearMentorPlan(), getMentorPlan(), getMentorProfile(), MentorPlan

### Community 92 - "Day 2: Complete Frontend, Voice/OCR, Privacy & Deploy (Hours 15–28)"
Cohesion: 0.40
Nodes (5): Block 5 (Hours 15–18): Wire WebSocket, Cue-Synced Board & Personas UI, Block 6 (Hours 19–22): Voice Sync & Photo OCR Confirm, Block 7 (Hours 23–25): Student Dashboard, Revision Export & DPDP Privacy, Block 8 (Hours 26–28): Docker Stack & End-to-End Smoke Verification, Day 2: Complete Frontend, Voice/OCR, Privacy & Deploy (Hours 15–28)

### Community 223 - "template_registry.py"
Cohesion: 0.13
Nodes (3): ProblemTemplate, _register_default_templates(), TemplateRegistry

### Community 248 - "react"
Cohesion: 0.11
Nodes (16): TOUR_STEPS, metadata, RootLayout(), BKTWarmupCardProps, NAV_ITEMS, Navbar(), GeneratedMaterial, PersonalizationPanelProps (+8 more)

### Community 254 - "EduAI Frontend Learning Guide — From Zero to 3D + Excalidraw + Next.js"
Cohesion: 0.08
Nodes (24): 1. The Big Picture (How Everything Connects), 2. Layer 1: TypeScript (Python Type Hints, Enforced Early), 3. Layer 2: React (Components, Props & The 4 Hooks), 4 Common Errors & Instant Fixes, 4. Layer 3: Next.js App Router (`layout.tsx`, Server vs Client, `{ ssr: false }`), 5. Layer 4: How 3D Animation Works (`Three.js` in `EduScene3D.tsx`), 6. Layer 5: How the Frontend Talks to FastAPI, 7. Styling (`globals.css`) & CSS Variables (+16 more)

### Community 265 - "package.json"
Cohesion: 0.15
Nodes (12): name, private, version, @next/font, react-dom, @types/canvas-confetti, @types/katex, @types/node (+4 more)

### Community 266 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 267 - "EduAI — Persona Educator — Learning Log"
Cohesion: 0.05
Nodes (11): feature_flags_middleware(), _flag(), flags_endpoint(), get_all_flags(), is_commercial(), is_dev(), is_hinglish(), generate_revision() (+3 more)

### Community 306 - "app/page.tsx"
Cohesion: 0.10
Nodes (26): CanvasTab, ChatTurn, DEFAULT_PERSONAS, FALLBACK_SUGGESTIONS, HomePage(), LiveTeacherBoard, SavedSession, TABS (+18 more)

## Knowledge Gaps
- **11 isolated node(s):** `edupersona`, `@next/font`, `react-dom`, `@types/canvas-confetti`, `@types/katex` (+6 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 800 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **38 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `5. Next Micro-Step` connect `Base` to `EduScene3D.tsx`, `LiveTeacherBoard.tsx`, `bandit.py`, `EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)`, `EduAI — Persona Educator — Learning Log`, `CacheLayer`, `EduWebSocketClient`, `verifier/sandbox.py`, `SymbolicVerifier`?**
  _High betweenness centrality (0.257) - this node is a cross-community bridge._
- **What connects `edupersona`, `@next/font`, `react-dom` to the rest of the system?**
  _11 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `tutor.py` be split into smaller, more focused modules?**
  _Cohesion score 0.12615384615384614 - nodes in this community are weakly interconnected._
- **Why does `EduScene3D()` connect `EduScene3D.tsx` to `WhiteboardSessionState`, `app/page.tsx`, `Base`?**
  _High betweenness centrality (0.144) - this node is a cross-community bridge._
- **Should `board.py` be split into smaller, more focused modules?**
  _Cohesion score 0.11822660098522167 - nodes in this community are weakly interconnected._
- **Why does `2. Architecture Decision Records (ADRs)` connect `WhiteboardSessionState` to `EduScene3D.tsx`, `LiveTeacherBoard.tsx`, `EduAI — Persona Educator — Project Status (`PROJECT_STATUS.md`)`, `BeatPrefetchQueue`, `app/page.tsx`, `personas.py`?**
  _High betweenness centrality (0.091) - this node is a cross-community bridge._
- **Should `interviews.py` be split into smaller, more focused modules?**
  _Cohesion score 0.13756613756613756 - nodes in this community are weakly interconnected._