# EduAI — Persona Educator — 48-Hour Full Working Product Build Plan

> **Sprint Mode (v3.0 — 2-Day Parallel Build):** Replace slow multi-week sequencing with parallel execution across Backend Core, Interactive Frontend + Voice/OCR, and Production Docker Packaging.

---

## Core Foundation (Already Built & Verified)
- **Backend Core & DB:** `backend/app/main.py`, `core/database.py`, `db/models.py`, `core/migrations.py`, `core/flags.py`
- **Concepts & DAG:** `concepts/schemas.py`, `concepts/dag_validator.py` (Kahn's BFS), `concepts/ingest_roadmap_sh.py`, `data/roadmaps/cs_backend.json`
- **Memory & Verifier:** `memory/bandit.py` (`ThompsonBandit`, `StudentBandit`), `verifier/symbolic.py` (`Math-Verify` + SymPy), `verifier/explainer.py`, `personalization/materials.py`
- **Frontend Studio:** `app/page.tsx`, `components/3d/EduScene3D.tsx` (Three.js 3D surfaces), `components/board/EduWhiteboard.tsx` (Excalidraw + Mermaid + KaTeX + Circle-to-Ask), `components/personalization/PersonalizationPanel.tsx`

---

## Day 1: Complete Backend Core & Real-Time Streaming (Hours 1–14)

### Block 1 (Hours 1–4): Knowledge Packs, DB Persistence & BYO-PDF Compiler
- Multi-subject roadmaps (`math`, `cs`, `science`) validated via Kahn's algorithm + CLI/API Postgres seeder
- Real `redis.asyncio` + L0 in-memory Tier 0 cache (`<5ms` pack hits)
- `POST /api/v1/knowledge/materials/ingest` supporting PDF (`pypdf` / `docling`) and Markdown/Text + chunk citation search (`<40ms` Tier 1)
- Persistent `ConceptPackRecord` and `BoardSnapshotRecord` tables saving `WhiteboardSessionState` across restarts

### Block 2 (Hours 5–8): Personas, BKT Decay & Isolated Sandboxes
- `backend/app/personas/` (5 Educator Personas + Custom Persona builder)
- `backend/app/memory/bkt.py` (4-parameter Bayesian Knowledge Tracing + 60s decay warm-up + Cognitive-Load faded scaffolding)
- `backend/app/sandboxes/` (jailed Python runner with CPU/memory caps & zero network + deterministic plot generator with provenance tags)

### Block 3 (Hours 9–12): WebSocket Beat Conductor & OmniRoute Hedging
- Upgrade `core/llm_client.py` with `1.2s` hedged failover racing + canonical Beat dedup + `session_trace.jsonl` recorder
- WebSocket `/ws/session/{session_id}` streaming `ConceptArc -> Act -> Beat`, lookahead prefetch (`<50ms`), atomic `turn_epoch` interrupt fencing (`<300ms`), Redis Streams `RESUME(seq)`, and 4 pedagogical modes (`lecture`, `interactive_sim`, `socratic_practice`, `flip_teach_back`)

### Block 4 (Hours 13–14): Day 1 Verification Gate
- `pytest` unit & integration coverage for DAG cycle rejection, sandbox RCE blocks, PDF ingest, and WebSocket `turn_epoch` interrupt/resume
- `ruff` + `mypy` + `pytest` green

---

## Day 2: Complete Frontend, Voice/OCR, Privacy & Deploy (Hours 15–28)

### Block 5 (Hours 15–18): Wire WebSocket, Cue-Synced Board & Personas UI
- Connect `page.tsx` and `EduWhiteboard.tsx` to live `/ws/session/{id}` (`RESUME` on drop, real Circle-to-Ask interrupt)
- Provenance Popover (inspect SymPy steps / sandbox stdout), Persona Switcher + Custom Builder, Spot-the-Flaw Eraser challenge
- Real file upload in `materials/page.tsx` connected to `/api/v1/knowledge/materials/ingest`

### Block 6 (Hours 19–22): Voice Sync & Photo OCR Confirm
- `/api/v1/voice/tts` (`edge-tts` `WordBoundary` cue timestamps) + `/api/v1/voice/stt` (`faster-whisper` / browser speech fallback)
- `/api/v1/ocr/extract` (`Gemini 2.5 Flash` vision) + Frontend editable Confirm Modal before dropping onto Excalidraw
- Low-bandwidth text + board mode toggle

### Block 7 (Hours 23–25): Student Dashboard, Revision Export & DPDP Privacy
- Session Revision Strip & flashcard Markdown export
- `"What EduAI Knows About Me"` dashboard in `settings/page.tsx` (view/edit/export/delete mastery + `<18` DPDP consent toggle)
- Advisory explainable integrity summary (zero biometric/emotion inference)

### Block 8 (Hours 26–28): Docker Stack & End-to-End Smoke Verification
- `infra/docker-compose.yml` bringing up `postgres` (`pgvector`), `redis`, `backend`, `frontend` with healthchecks
- Full smoke test across upload PDF → 3D/Excalidraw lesson → voice/interrupt → OCR → export revision pack

---

## Post-Launch (After Working 2-Day Release)
- Live WebRTC talking video avatar (`LiveKit` / `Tavus`)
- Offline human pilot study (`20–30` students), seeded cheating evaluation, and `ASSISTments 2009` AUC benchmark sweep
