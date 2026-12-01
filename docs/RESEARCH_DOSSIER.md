# EduAI — Persona Educator — Deep Research & Existing Projects Dossier

> **Architecture Scope Note (v2.0):** While Track 1–4 research began around Mathematics verification (`Math-Verify`/SymPy), BKT/mem0 memory, Math UI/Hinglish voice, and LangGraph/DPDP compliance, **EduAI — Persona Educator (v2.0)** generalizes those verified foundations into a **multi-subject agentic teaching platform** with a live interruptible/rewindable spatial board and configurable Educator Personas (see [../ARCHITECTURE.md](../ARCHITECTURE.md)).

All URLs, licenses, architectures, and metrics below were verified via live web research on 2026-11-19.
**Full Subagent Research Reports:**
- [01 — Symbolic Verifier, Parsers & Benchmarks](research/01_symbolic_verifier_and_benchmarks.md)
- [02 — Open-Source Tutors, Knowledge Tracing & Learner Memory](research/02_tutors_knowledge_tracing_and_memory.md)
- [03 — Math UI, Handwritten OCR, Hinglish Voice & AI Avatar](research/03_math_ui_ocr_voice_and_avatar.md)
- [04 — Pedagogy Evidence, LangGraph, Oral Viva & DPDP/EU Compliance](research/04_pedagogy_langgraph_viva_and_dpdp.md)

---

## 1. Symbolic Math Verification, Parsers & Step-Error Benchmarks

| Project / Paper | URL | License / Venue | Role | How It Works Under the Hood |
| :--- | :--- | :--- | :--- | :--- |
| **HuggingFace Math-Verify** | https://github.com/huggingface/Math-Verify | Apache-2.0 | **Integrate (Core)** | Wraps `latex2sympy2_extended` with target extraction (`\boxed{...}`), domain normalization (intervals, `FiniteSet`, matrices, flipped inequalities), `equals()` + numeric tolerances, and `SIGALRM` timeouts. |
| **latex2sympy2_extended** | https://github.com/huggingface/latex2sympy2_extended | MIT | **Integrate (via Math-Verify)** | ANTLR4 grammar converting messy/partial LaTeX into SymPy ASTs without Python `eval()`. |
| **SymPy (`parse_latex`, `equals`)** | https://github.com/sympy/sympy | BSD-3-Clause | **Integrate (Subprocess)** | `equals()` tests `simplify(a-b)==0`, derivative constancy, and random high-precision point evaluation. **Danger:** `sympify()` / `parse_expr()` call `eval()`—never run on raw student text. |
| **Verify-then-Generate (VtG)** | https://github.com/eth-lre/verify-then-generate | CC BY-SA 4.0 / EMNLP 2024 (`arXiv:2407.09136`) | **Study + Dataset** | 1,002 teacher-annotated math chains; verifies steps first, then passes the exact diagnosis to the LLM tutor to prevent hallucinated feedback. |
| **PRM800K** | https://github.com/openai/prm800k | MIT | **Study Schema / Eval** | 800k `.jsonl` step trajectories labeled `+1/0/-1` with `human_completion` branches; template for our 150-problem JEE error dataset schema. |
| **VerifyBench** | https://github.com/ZJU-REAL/VerifyBench | MIT / ICLR 2026 | **Benchmark** | Evaluates reference-based symbolic/LLM verifiers including `VerifyBench-Hard` disagreement edge cases. |
| **ProcessBench** | https://github.com/QwenLM/ProcessBench | ACL 2025 (`arXiv:2412.06559`, check root license) | **Benchmark** | 3,400 competition math error-localization trajectories; benchmark for first-wrong-step detection. |
| **LeanTutor / PeanoFormalizer** | https://leantutor.org / https://github.com/manooshree/PeanoFormalizer | AAAI-26 (`arXiv:2506.08321`) | **Study Architecture** | Pipeline: Autoformalizer -> Proof-Checker -> Next-Step -> NL Hint. Lean is too heavy for Class 11–12 JEE, but validates our verify-first pipeline. |

> **Critical Gap We Build Ourselves:** `Math-Verify` checks *pairwise* expression equivalence ($a = b$). In JEE calculus, step $t+1$ is an *operation* on step $t$ (differentiating, substituting $u = g(x)$, adding $+C$, or $\hat{i}, \hat{j}, \hat{k}$ vectors). We build a **Transition Verifier** using SymPy `diff()`, `integrate()`, and vector normalization inside an isolated `multiprocessing` worker with wall-clock/memory timeouts.

---

## 2. Open-Source AI Tutors, Knowledge Tracing & Learner Memory

| Project / Paper | URL | License / Venue | Role | How It Works Under the Hood |
| :--- | :--- | :--- | :--- | :--- |
| **HKUDS/DeepTutor** | https://github.com/HKUDS/DeepTutor | Apache-2.0 | **Study Architecture** | Python backend + TS/React UI with inspectable 3-tier learner memory (L1 raw trace -> L2 summary -> L3 mastery profile) plus GraphRAG/MCP tools. |
| **Open TutorAI CE** | https://github.com/Open-TutorAi/open-tutor-ai-CE | BSD-3-Clause | **Study Patterns** | FastAPI + SvelteKit + Docker Compose + Ollama local LLM + onboarding flow. |
| **BloomTutor** | https://github.com/Li-Evan/BloomTutor | MIT | **Study Patterns** | Lightweight Socratic "2 Sigma" tutor prompt/loop structure. |
| **TASA** | https://github.com/YANGWU001/TASA | Research-only (`arXiv:2511.15163`, AAAI 2026 Workshop) | **Study Methodology Only** | Combines forgetting curves with KT mastery in prompts. Do **not** copy code (non-OSI research-only license). |
| **pykt-toolkit** | https://github.com/pykt-team/pykt-toolkit | MIT | **Integrate (Offline Eval)** | Standardized `data_preprocess.py` + 15+ PyTorch DLKT baselines (`DKT`, `SAKT`, `AKT`, `simpleKT`) on `ASSISTments 2009`. |
| **CAHLR/pyBKT** | https://github.com/CAHLR/pyBKT | MIT | **Avoid in Runtime** | C++/Eigen BKT fails silently in isolated Python 3.12/NumPy 2.x builds, falling back to ~550x slower pure Python. Use a clean <60-line Python/NumPy 4-param BKT + decay updater instead. |
| **ASSISTments 2009–2010** | https://doi.org/10.6084/m9.figshare.25309000 | CC BY 4.0 mirror | **Integrate (Dataset)** | ~4,217 students, ~346,860 interactions, 123 skills; standard math KT benchmark. (Avoid `EdNet` for commercial tracks due to CC BY-NC 4.0.) |
| **mem0ai/mem0** | https://github.com/mem0ai/mem0 | Apache-2.0 | **Integrate (Episodic Only)** | Extracts conversational facts (`ADD`/`UPDATE`/`DELETE`/`NOOP`) into PostgreSQL `pgvector`. Use *only* for style/preference notes; keep numeric mastery & mistake counts in PostgreSQL tables. |
| **EduPersona Benchmark** | https://arxiv.org/abs/2510.04648 | AAAI 2026 Workshop | **Disambiguate** | Evaluates simulated LLM *student agents* across 10 Big Five personas—orthogonal to our student-facing tutor. |

---

## 3. Math UI, Handwritten OCR, Hinglish Voice & AI Avatar

| Project / Tool | URL | License / Cost | Role | How It Works Under the Hood |
| :--- | :--- | :--- | :--- | :--- |
| **MathLive** | https://github.com/arnog/mathlive | MIT | **Integrate (MVP)** | `<math-field>` browser Web Component exporting clean LaTeX & MathJSON; load in Next.js with `'use client'` + `dynamic(..., { ssr: false })`. |
| **KaTeX** | https://github.com/KaTeX/KaTeX | MIT | **Integrate (MVP)** | Synchronous TeX-to-HTML/MathML renderer (`rehype-katex` SSR saves ~75 KB gzipped JS). |
| **Gemini 2.5 Flash** | https://ai.google.dev/gemini-api/docs/pricing | API ($0.30/1M in tokens) | **Integrate (OCR + LLM)** | Dynamic multimodal vision reads skewed/lined handwritten notebook photos into JSON LaTeX steps; outperforms printed-only `pix2tex` (MIT) and copyleft `Texify` (GPLv3). |
| **Qwen2.5-VL-7B** | https://github.com/QwenLM/Qwen2.5-VL | Apache-2.0 | **Stretch / Self-Host OCR** | ~4.4–6 GB 4-bit VRAM; dynamic-resolution vision encoder with community math LoRA recipes. |
| **faster-whisper** | https://github.com/SYSTRAN/faster-whisper | MIT | **Integrate (MVP STT)** | CTranslate2 Whisper (~4x faster, ~3 GB `int8`). Needs Hinglish `initial_prompt` to prevent script collapse. |
| **Whisper-Hindi2Hinglish-Prime** | https://huggingface.co/Oriserve/Whisper-Hindi2Hinglish-Prime | Apache-2.0 | **Integrate (Hinglish Upgrade)** | 2B-param `large-v3` fine-tuned on ~550 hrs Indian audio; cuts Hinglish WER ~39%–50% vs stock Whisper (CTranslate2-convertible). |
| **edge-tts / Indic Parler-TTS** | https://github.com/rany2/edge-tts / https://github.com/ai4bharat/indic-parler-tts | MIT / Apache-2.0 | **MVP -> Prod TTS** | `edge-tts` gives 0-VRAM Romanized Hinglish prosody for prototyping (unofficial endpoint); swap to self-hosted `Indic Parler-TTS` (~1 GB quantized) or `Kokoro-82M` for SLA production. |
| **LiveKit Agents + Tavus / LiveAvatar** | https://github.com/livekit/agents | Apache-2.0 ($0 Build Plan) | **Week 11 Avatar Viva** | WebRTC agent loop wiring STT->LLM->TTS->avatar plugins (`Tavus` $59/mo, `LiveAvatar` $99/mo); self-host `MuseTalk` (MIT, `arXiv:2410.10122`, 30+ FPS on V100/4090) later for unit economics. |
| **ManimCE** | https://github.com/ManimCommunity/manim | MIT | **Stretch Only** | Python + FFmpeg + TeX Live + Cairo worker queued via Redis; exports MP4 board animations asynchronously. |

---

## 4. Pedagogy, Orchestration, Oral Viva & Regulatory Compliance

- **Empirical Pedagogy Evidence:**
  - *Kestin et al. (2025, Scientific Reports, `doi:10.1038/s41598-025-97652-6`):* Scaffolded tutor achieved **>2x median learning gains** vs active-learning class ($N=194$).
  - *Bastani et al. (2025, PNAS, `doi:10.1073/pnas.2422633122`):* Unrestricted GPT caused a **-17% drop** on unassisted exams; a guarded hint-only tutor avoided harm.
  - *Pardos & Bhandari (2024, PLOS ONE, `doi:10.1371/journal.pone.0304013`):* Raw ChatGPT hints failed **32%** of checks; verification/self-consistency dropped algebra errors near **0%**.
- **Socratic Supervisor & Viva Papers:**
  - *Answer-Withholding Supervisor (`arXiv:2608.12292`, Aug 2026):* Non-LLM policy state machine controlling help-ladder depth + deterministic solution strippers + per-turn contract judge.
  - *Oral Viva Simulators (`arXiv:2511.05530` & NYU Stern `arXiv:2603.18221`):* Adaptive oral probes + multi-model rubric grading (<\$1/exam) for human-in-the-loop instructor review.
- **Orchestration Stack:** `LangGraph` + `AsyncPostgresSaver` (`thread_id`) + FastAPI `StreamingResponse` (`stream_mode=["messages", "updates"]`) + Next.js `ReadableStream` SSE + `langfuse>=3.3.3` `CallbackHandler` with explicit `flush()`.
- **Compliance Guardrails:**
  - **India DPDP Rules 2025** (notified Nov 13–14, 2025; full enforcement May 13, 2027): Users `<18` (Sec 2(f)) require **Verifiable Parental Consent** (Rule 10, e.g., DigiLocker token) and **no behavioral tracking/monitoring** (Sec 9(3)). Use B2B Data Processor contracts under Fourth Schedule for school pilots and disable optional telemetry for direct minors.
  - **EU AI Act Art. 5(1)(f)** (active Feb 2, 2025): Hard ban on biometric emotion inference (face, vocal stress, gaze) in education.
